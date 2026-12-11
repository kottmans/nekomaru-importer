import { encodeTagName, getErrorMessage, getUrl } from "~/utils";
import { describeCommand, describeError } from "~/logging";
import { importCapability, readReport, tagTypesOf } from "~/tagImport";
import { recordFetch, sourceToSend } from "~/attribution";
import { REFERRER_MARKER, markedHeaders } from "~/referrer";
import {
  BrowserCommand,
  PostUploadCommandData,
  PostUploadInfo,
  SetPostUploadInfoData,
  PostUpdateCommandData,
  FetchCommandData,
  FindSimilarCommandData,
  GetOperationsCommandData,
  RetryUploadCommandData,
  ScrapedPostDetails,
  SimpleSimilarPost,
} from "~/models";
import { OperationRecord, OperationRegistry, snapshot } from "~/operations";
import { HistoryStore, entryFromRecord, entryId, recordFromEntry, sameEntry, type HistoryStorage } from "~/history";
import { retryDecision, sourceQuery, sourcesToCheck, type ContentCheck, type SourceCheck } from "~/retry";
import { isUnanswered } from "~/api/errors";
import { isChrome } from "~/env";
import type { WebRequest } from "webextension-polyfill";
import { PostAlreadyUploadedError, UpdatePoolRequest } from "~/api/models";
import SzurubooruApi from "~/api";
import { applyCategoryUpdates, describeCategoryFailure, unchangedReasons } from "~/tagCategories";

// Only on dev mode
if (import.meta.hot) {
  // @ts-expect-error for background HMR
  import("/@vite/client");
  // load latest content script
  import("./contentScriptHMR");
}

browser.notifications.onClicked.addListener((url) => {
  if (url) {
    browser.tabs.create({ url });
    browser.notifications.clear(url);
  }
});

/** Operations whose results outlive the popup (ARCHITECTURE §3a). */
const registry = new OperationRegistry();

/** In memory, for a background page without extension storage, such as in tests. */
function memoryStorage(): HistoryStorage {
  const items: Record<string, unknown> = {};
  return {
    get: async (key) => (key in items ? { [key]: structuredClone(items[key]) } : {}),
    set: async (values) => void Object.assign(items, structuredClone(values)),
    remove: async (key) => void delete items[key],
  };
}

/**
 * Results kept in extension storage, so that they outlive a browser restart and an add-on
 * reload (ARCHITECTURE §3b). Loading marks an import or search that a restart interrupted.
 */
const history = new HistoryStore(
  (browser.storage?.local as HistoryStorage | undefined) ?? memoryStorage(),
  () => Date.now(),
  (ex) => console.error(`Couldn't keep the history: ${describeError(ex)}`),
);
history.load();

/**
 * The instances the options list, from the stored configuration (a JSON text), or
 * undefined when it cannot be read as such. A list with any row lacking an ID is not
 * read at all, so that a malformed row is never taken for a removed instance.
 */
function configuredInstanceIds(config: unknown): string[] | undefined {
  try {
    const value = typeof config == "string" ? JSON.parse(config) : config;
    const sites = value?.sites;
    if (!Array.isArray(sites)) return undefined;
    const ids: unknown[] = sites.map((site: { id?: unknown }) => site?.id);
    return ids.every((id): id is string => typeof id == "string" && id.length > 0) ? (ids as string[]) : undefined;
  } catch {
    return undefined;
  }
}

/** The instances the options list now, or undefined when that cannot be read. */
async function currentInstanceIds(): Promise<string[] | undefined> {
  try {
    return configuredInstanceIds((await browser.storage?.local?.get("config"))?.config);
  } catch {
    return undefined;
  }
}

/**
 * Every change the background page makes to the history, one at a time and in order:
 * records' entries, clearing and the removal of an instance's entries. So a clear or a
 * removal is never undone by an entry computed before it.
 */
let historyWork: Promise<unknown> = Promise.resolve();
function inHistoryOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = historyWork.then(work);
  historyWork = result.catch(() => undefined);
  return result;
}

/** Remove the entries of instances the options no longer list, when the list can be read. */
const forgetRemovedInstances = (ids?: string[]) =>
  inHistoryOrder(async () => {
    const listed = ids ?? (await currentInstanceIds());
    if (listed) await history.keepInstances(listed);
  });

// An instance removed while the background page was not running loses its history too.
forgetRemovedInstances().catch((ex) => console.error(`Couldn't keep the history: ${describeError(ex)}`));

// Removing an instance in the options removes its history.
browser.storage?.onChanged?.addListener((changes, area) => {
  if (area != "local" || !changes.config) return;
  const ids = configuredInstanceIds(changes.config.newValue);
  if (ids) forgetRemovedInstances(ids).catch((ex) => console.error(`Couldn't keep the history: ${describeError(ex)}`));
});

type PublishedPost = Pick<
  ScrapedPostDetails,
  "key" | "scrapedKey" | "chosenContentUrl" | "name" | "pageUrl" | "contentUrl" | "extraContentUrl" | "fetchedUrls"
>;

/**
 * Keep a reduced copy of a record in the history (~/history), when what it says changed.
 * Resolves once storage holds it, or when there is nothing to keep, such as for an instance
 * the options no longer list; rejects when it could not be written.
 */
function remember(instanceId: string, post: PublishedPost, record: OperationRecord): Promise<void> {
  return inHistoryOrder(async () => {
    const listed = await currentInstanceIds();
    if (listed && !listed.includes(instanceId)) return;
    const id = await entryId(instanceId, post.key);
    const scrapedId =
      post.scrapedKey && post.scrapedKey != post.key ? await entryId(instanceId, post.scrapedKey) : undefined;
    const previous = await history.get(id);
    const entry = entryFromRecord(record, post, { id, scrapedId }, previous, Date.now());
    if (entry && !sameEntry(entry, previous)) await history.put(entry);
  });
}

/**
 * Change a post's operation and tell any open popup. No popup being open is not an error.
 * The record notes an image the user chose, so that a reopened popup shows it (T-014), and
 * a reduced copy goes to the history (T-013); `saved` settles when that write does.
 */
function update(
  instanceId: string,
  post: PublishedPost,
  change: (record: OperationRecord) => void,
): { record: OperationRecord; saved: Promise<void> } {
  const record = registry.update(instanceId, post.key, (r) => {
    if (post.scrapedKey && post.scrapedKey != post.key) r.scrapedKey = post.scrapedKey;
    if (post.chosenContentUrl) r.chosenContentUrl = post.chosenContentUrl;
    change(r);
  });
  browser.runtime.sendMessage(new BrowserCommand("operation_updated", snapshot(record))).catch(() => undefined);
  return { record, saved: remember(instanceId, post, snapshot(record)) };
}

/** `update`, for a change whose history entry nothing waits for. */
function publish(instanceId: string, post: PublishedPost, change: (record: OperationRecord) => void): OperationRecord {
  const { record, saved } = update(instanceId, post, change);
  saved.catch((ex) => console.error(`Couldn't keep the history: ${describeError(ex)}`));
  return record;
}

/**
 * The records the popup asks for: those in memory, and for a key with none of its own, one
 * built from its stored entry. A record of an image the user chose is found by the page's
 * key too, but does not stand in for that key's own stored outcome (T-013-F006). An entry
 * made with an image the user chose is not matched by the page's key, because the chosen
 * address is not stored (ARCHITECTURE §3b).
 */
async function operationsFor(instanceIds: string[], postKeys: string[]): Promise<OperationRecord[]> {
  const live = registry.find(instanceIds, postKeys).map(snapshot);
  const stored: OperationRecord[] = [];
  for (const instanceId of instanceIds) {
    for (const postKey of postKeys) {
      if (live.some((r) => r.instanceId == instanceId && r.postKey == postKey)) continue;
      const entry = await history.get(await entryId(instanceId, postKey));
      if (entry) stored.push(recordFromEntry(entry, postKey));
    }
  }
  return [...live, ...stored];
}

/** Referrers of content fetches made here, by the ID in each fetch's marker (~/referrer). */
const referrers = new Map<string, string>();
const extraInfoSpec: WebRequest.OnBeforeSendHeadersOptions[] = ["requestHeaders", "blocking"];
if (isChrome) extraInfoSpec.push("extraHeaders");
browser.webRequest?.onBeforeSendHeaders.addListener(
  (details: WebRequest.OnBeforeSendHeadersDetailsType): WebRequest.BlockingResponse =>
    markedHeaders(details, referrers),
  { urls: ["<all_urls>"] },
  extraInfoSpec,
);

/** A staged file's token with every URL fetched for it, kept together (SEC-001). */
interface StagedFile {
  token: string;
  fetchedUrls: string[];
  fetchChainIncomplete: boolean;
}

/**
 * The staged file the background page keeps for the post on this instance, if any. A token
 * from anywhere else, such as the popup's copy of the post, is never used: without what was
 * fetched for it, the post's source could not be filtered. Nor is a token staged from
 * another address than the post's content now (T-014): it holds another file.
 */
function keptFile(instanceId: string, post: Pick<ScrapedPostDetails, "key" | "contentUrl">): StagedFile | undefined {
  const record = registry.get(instanceId, post.key);
  if (!record?.contentToken || record.stagedUrl !== post.contentUrl) return undefined;
  return {
    token: record.contentToken,
    fetchedUrls: [...(record.fetchedUrls ?? [])],
    fetchChainIncomplete: !!record.fetchChainIncomplete,
  };
}

/**
 * The post's staged file on this instance, staging it if none is kept or `again` is set.
 * Every URL fetched for it, by the browser or by the instance, is kept with its token.
 */
async function stagedFile(szuru: SzurubooruApi, post: ScrapedPostDetails, instanceId: string, again = false) {
  const kept = keptFile(instanceId, post);
  if (kept && !again) return kept;
  // This fetch alone gets the post's Referer, through its own marker (see ~/referrer).
  const marker = post.referrer && browser.webRequest ? crypto.randomUUID() : undefined;
  if (marker) referrers.set(marker, post.referrer!);
  const fetched: { urls: string[]; incomplete: boolean } = { urls: [post.contentUrl], incomplete: false };
  try {
    const result = await szuru.uploadTempFile(
      post.contentUrl,
      post.uploadMode,
      (finalUrl, redirected) => {
        fetched.urls.push(finalUrl);
        fetched.incomplete ||= redirected;
      },
      marker ? { [REFERRER_MARKER]: marker } : undefined,
    );
    const record = publish(instanceId, post, (r) => {
      r.contentToken = result.token;
      r.stagedUrl = post.contentUrl;
      r.fetchedUrls = [...new Set([...(r.fetchedUrls ?? []), ...fetched.urls])];
      r.fetchChainIncomplete = r.fetchChainIncomplete || fetched.incomplete || undefined;
    });
    return <StagedFile>{
      token: result.token,
      fetchedUrls: [...(record.fetchedUrls ?? [])],
      fetchChainIncomplete: !!record.fetchChainIncomplete,
    };
  } finally {
    if (marker) referrers.delete(marker);
  }
}

/** Add what was fetched for a staged file to the post, which filters its source. */
function useFile(post: ScrapedPostDetails, file: StagedFile | undefined): string | undefined {
  if (!file) return undefined;
  for (const url of file.fetchedUrls) recordFetch(post, url);
  if (file.fetchChainIncomplete) post.fetchChainIncomplete = true;
  return file.token;
}

/** Said when an import does not start because the history could not be written. */
export const NOT_STARTED_MESSAGE =
  "The import was not started, because the history could not be saved. The history lets a retry " +
  "check for the post after a restart. Try again.";

async function uploadPost(data: PostUploadCommandData, retryNote?: string) {
  const instanceId = data.selectedSite.id;
  const post = data.post;
  const info: PostUploadInfo = {
    state: "uploading",
  };
  if (retryNote) info.retryNote = retryNote;
  const pushInfo = () =>
    publish(instanceId, post, (r) => {
      r.upload = { ...info };
    });

  try {
    const szuru = SzurubooruApi.createFromConfig(data.selectedSite, data.timeouts);

    // The history holds the start before any request that can create the post, so that
    // after a restart the outcome shows as unknown and a retry checks first (§3b).
    try {
      await update(instanceId, post, (r) => {
        r.upload = { ...info };
      }).saved;
    } catch (ex: unknown) {
      console.error(`Couldn't keep the history: ${describeError(ex)}`);
      info.state = "error";
      info.error = NOT_STARTED_MESSAGE;
      pushInfo();
      return;
    }

    // Content uploads stage the file here, so that closing the popup does not stop them.
    let contentToken = useFile(
      post,
      post.uploadMode == "content" ? await stagedFile(szuru, post, instanceId) : keptFile(instanceId, post),
    );

    if (!contentToken) {
      // TODO: If donmai URL is the source then we need to do the uploadTempFileFromContent here!
      console.log("contentToken is undefined. This could be a problem for some sources!");
    }

    // An instance that imports tags categorizes them itself (T-008).
    const capability = await importCapability(szuru);
    const tagOptions =
      capability == "on" ? { tagTypes: tagTypesOf(post.tags) } : capability == "absent" ? {} : { withTags: false };
    // Never send a URL the content was fetched from as the source (see ~/attribution).
    const send = () =>
      szuru.createPost(post, contentToken, {
        ...tagOptions,
        source: sourceToSend(post.source, post, contentToken ? [] : [post.contentUrl]),
      });
    let createdPost;
    try {
      try {
        createdPost = await send();
      } catch (ex: any) {
        // A staged file can expire; stage it again once and retry.
        if (!contentToken || ex?.name != "MissingOrExpiredRequiredFileError") throw ex;
        contentToken = useFile(post, await stagedFile(szuru, post, instanceId, true));
        createdPost = await send();
      }
    } catch (ex: unknown) {
      if (!isUnanswered(ex)) throw ex;
      // The instance may have created the post without the answer reaching us (REQ-015).
      console.error(`Couldn't tell whether the post was created: ${describeError(ex)}`);
      info.state = "unknown";
      info.error = getErrorMessage(ex);
      pushInfo();
      return;
    }

    info.state = "uploaded";
    info.instancePostId = createdPost.id;
    info.tagImport = capability == "on" ? readReport(createdPost) : undefined;
    info.tagImportUnknown = capability == "unknown" || undefined;
    pushInfo();

    // Give new tags the category they have on the source site. Only tags still in the
    // instance's default category qualify, whatever that category is named. A failure here
    // leaves the post uploaded and the remaining post-processing running.
    const tagsWithCategory = post.tags.filter((x) => x.category);
    if (capability == "absent" && data.setTagCategories !== false && tagsWithCategory.length != 0) {
      try {
        const result = await applyCategoryUpdates(szuru, createdPost.tags, tagsWithCategory, (progress) => {
          info.updateTagsState = progress;
          pushInfo();
        });

        for (const skipped of result.skipped) {
          console.log(
            `Not adding the '${skipped.category}' category to the tag '${skipped.name}' because the szurubooru instance does not have this category.`,
          );
        }
        for (const unchanged of result.unchanged) {
          console.log(
            `Not adding the '${unchanged.category}' category to the tag '${unchanged.name}' because ${unchangedReasons[unchanged.reason]}.`,
          );
        }
      } catch (ex: unknown) {
        const failure = describeCategoryFailure(ex);
        console.error(failure.log);
        info.updateTagsState = { ...(info.updateTagsState ?? { total: 0 }), error: failure.message };
        pushInfo();
      }
    }

    // Add the post to its pools. Each is tried; a failure leaves the post uploaded.
    const poolFailures: string[] = [];
    for (const scrapedPool of post.pools) {
      // Attention! Don't use the .name getter as it does not exist. Just use names[0].
      const poolName = scrapedPool.names[0];
      try {
        await addToPool(szuru, poolName, createdPost.id);
      } catch (ex: unknown) {
        console.error(`Couldn't add the post to a pool: ${describeError(ex)}`);
        poolFailures.push(`Couldn't add the post to the pool '${poolName}': ${getErrorMessage(ex)}`);
      }
    }
    if (poolFailures.length) {
      info.poolsError = poolFailures.join(" ");
      pushInfo();
    }

    if (data.sendNotifications && browser.notifications) {
      const createdPostUrl = getUrl(data.selectedSite.domain, "post", createdPost.id.toString());
      browser.notifications.create(createdPostUrl, {
        type: "basic",
        iconUrl: browser.runtime.getURL("assets/icon-128.png"),
        title: data.selectedSite.domain,
        message: `Uploaded ${post.contentUrl}`,
      });
    }
  } catch (ex: any) {
    console.error(`Couldn't upload post: ${describeError(ex)}`);
    if (ex?.name == "PostAlreadyUploadedError") {
      const otherPostId = (ex as PostAlreadyUploadedError).otherPostId;
      publish(instanceId, post, (r) => {
        r.exactPostId = otherPostId;
      });
      // We don't set an error message, because we have a different message for posts that are already uploaded.
    } else {
      // Set generic error message.
      info.error = getErrorMessage(ex);
    }
    info.state = "error";
    pushInfo();
  }
}

async function addToPool(szuru: SzurubooruApi, poolName: string, postId: number) {
  const existingPools = await szuru.getPools(encodeTagName(poolName), 0, 1, ["id", "posts", "version"]);

  if (existingPools.results.length == 0) {
    // Pool does not exist. Create a new pool and add the post to it in one API call.
    console.log(`Creating new pool ${poolName} and adding post ${postId}.`);
    await szuru.createPool(poolName, "default", [postId]);
  } else {
    // Pool exists, so add it to the existing pool.
    const existingPool = existingPools.results[0];
    const posts = existingPool.posts.map((x) => x.id);
    posts.push(postId);

    console.log(`Adding post ${postId} to existing pool ${existingPool.id}`);

    const updateRequest = <UpdatePoolRequest>{
      version: existingPool.version,
      posts,
    };

    await szuru.updatePool(existingPool.id, updateRequest);
  }
}

/** Find Similar, run here so that closing the popup does not cancel it. */
async function findSimilar(data: FindSimilarCommandData): Promise<OperationRecord> {
  const instanceId = data.selectedSite.id;
  const post = data.post;
  const current = registry.get(instanceId, post.key);
  // A search runs once and a finished one is kept, unless it failed or an upload's outcome
  // is unknown: the post may have been created since that search (REQ-015).
  const searchAgain =
    !current?.similar ||
    current.similar.state == "error" ||
    (current.similar.state == "done" && current.upload?.state == "unknown");
  if (current && !searchAgain) return snapshot(current);

  publish(instanceId, post, (r) => {
    r.similar = { state: "searching" };
  });
  const szuru = SzurubooruApi.createFromConfig(data.selectedSite, data.timeouts);
  let record: OperationRecord;
  try {
    let res;
    try {
      res = await szuru.reverseSearchToken((await stagedFile(szuru, post, instanceId)).token);
    } catch (ex: any) {
      if (ex?.name != "MissingOrExpiredRequiredFileError") throw ex;
      res = await szuru.reverseSearchToken((await stagedFile(szuru, post, instanceId, true)).token);
    }
    record = publish(instanceId, post, (r) => {
      r.similar = {
        state: "done",
        result: {
          exactPostId: res.exactPost?.id,
          similarPosts: res.similarPosts.map((x) => <SimpleSimilarPost>{ postId: x.post.id, distance: x.distance }),
        },
      };
      if (res.exactPost) r.exactPostId = res.exactPost.id;
    });
  } catch (ex: unknown) {
    console.error(`Couldn't reverse search: ${describeError(ex)}`);
    record = publish(instanceId, post, (r) => {
      r.similar = { state: "error", error: getErrorMessage(ex) };
    });
  }
  return snapshot(record);
}

/**
 * A retry the user started (ARCHITECTURE §3b, "Safe retry"). The post is looked for by its
 * file, then by its source; it is uploaded directly only when the file was checked and
 * neither check found it. Otherwise the user decides, and "Upload anyway" comes back
 * `confirmed`. Nothing here runs without the user's request.
 */
async function retryUpload(data: RetryUploadCommandData) {
  if (data.confirmed) return uploadPost(data);
  const instanceId = data.selectedSite.id;
  const post = data.post;
  // After a restart, only the history knows how the earlier attempt ended.
  const stored = registry.get(instanceId, post.key)
    ? undefined
    : await history.get(await entryId(instanceId, post.key));
  const before: PostUploadInfo = registry.get(instanceId, post.key)?.upload ??
    (stored && recordFromEntry(stored, post.key).upload) ?? { state: "unknown" };
  const show = (change: Partial<PostUploadInfo>) =>
    publish(instanceId, post, (r) => {
      r.upload = { ...before, checking: undefined, retry: undefined, retryNote: undefined, ...change };
    });
  show({ checking: true });

  const szuru = SzurubooruApi.createFromConfig(data.selectedSite, data.timeouts);
  let content: ContentCheck;
  try {
    let res;
    try {
      // What staging fetched is added to the post, so that no such address is searched for.
      res = await szuru.reverseSearchToken(useFile(post, await stagedFile(szuru, post, instanceId))!);
    } catch (ex: any) {
      if (ex?.name != "MissingOrExpiredRequiredFileError") throw ex;
      res = await szuru.reverseSearchToken(useFile(post, await stagedFile(szuru, post, instanceId, true))!);
    }
    content = { postId: res.exactPost?.id };
  } catch (ex: unknown) {
    console.error(`Couldn't look for the post by its file: ${describeError(ex)}`);
    content = { failed: getErrorMessage(ex) };
  }

  let source: SourceCheck | undefined;
  if ("failed" in content || !content.postId) {
    // Only what may be sent as a source is searched for: the page and the source, less
    // every address the content was fetched from (T-008). Each address is searched on its
    // own, and a failure keeps what the others found.
    const sendable = sourceToSend(
      [post.pageUrl ?? "", post.source ?? ""].join("\n"),
      post,
      post.uploadMode == "content" ? [] : [post.contentUrl],
    );
    const addresses = sourcesToCheck(sendable);
    source = { postIds: [], failed: addresses.length ? undefined : "No address could be searched for." };
    for (const url of addresses) {
      try {
        source.postIds.push(...(await szuru.findPostIds(sourceQuery(url))));
      } catch (ex: unknown) {
        console.error(`Couldn't look for the post by its source: ${describeError(ex)}`);
        source.failed ??= getErrorMessage(ex);
      }
    }
  }

  const decision = retryDecision(content, source);
  switch (decision.action) {
    case "link":
      publish(instanceId, post, (r) => {
        r.exactPostId = decision.postId;
        r.upload = { state: "error" };
      });
      return;
    case "upload":
      return uploadPost(
        data,
        decision.sourceFailed
          ? "The file was not on the instance; posts with this source could not all be looked for."
          : undefined,
      );
    case "confirm":
      show({
        retry: {
          reason: decision.reason,
          postIds: decision.postIds,
          contentError: decision.contentError,
          sourceFailed: decision.sourceFailed,
        },
      });
      return;
  }
}

async function updatePost(data: PostUpdateCommandData) {
  const info: PostUploadInfo = {
    state: "uploading",
    instancePostId: data.postId,
  };

  const pushInfo = () =>
    browser.runtime.sendMessage(
      new BrowserCommand(
        "set_post_update_info",
        new SetPostUploadInfoData(data.selectedSite.id, `merge-${data.postId}`, info),
      ),
    );

  try {
    const szuru = SzurubooruApi.createFromConfig(data.selectedSite);

    pushInfo();

    await szuru.updatePost(data.postId, data.updateRequest);

    info.state = "uploaded";
    pushInfo();
  } catch (ex: any) {
    console.error(`Couldn't update post: ${describeError(ex)}`);
    info.state = "error";
    info.error = getErrorMessage(ex);
    pushInfo();
  }
}

/**
 * Executes fetch in the background page. This allows us to do "forbidden" stuff, like ignoring CORS headers.
 * @param data
 * @returns
 */
async function executeFetch(data: FetchCommandData) {
  return await fetch(data.url, data.options);
}

async function messageHandler(cmd: BrowserCommand): Promise<any> {
  console.log(`Background received message: ${describeCommand(cmd)}`);

  switch (cmd.name) {
    case "upload_post":
      return uploadPost(cmd.data);
    case "update_post":
      return updatePost(cmd.data);
    case "fetch":
      return executeFetch(cmd.data);
    case "find_similar":
      return findSimilar(cmd.data);
    case "get_operations": {
      const { instanceIds, postKeys } = <GetOperationsCommandData>cmd.data;
      return operationsFor(instanceIds, postKeys);
    }
    case "retry_upload":
      return retryUpload(cmd.data);
    case "get_history":
      // After the changes already queued, so that the list shows them.
      return inHistoryOrder(() => history.list());
    case "clear_history":
      // Rejects when storage could not be cleared, which the history page shows.
      return inHistoryOrder(() => history.clear());
  }
}

browser.runtime.onMessage.addListener(messageHandler);
