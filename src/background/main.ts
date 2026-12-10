import { encodeTagName, getErrorMessage, getUrl } from "~/utils";
import { describeCommand, describeError } from "~/logging";
import { importCapability, readReport, tagTypesOf } from "~/tagImport";
import { recordFetch, sourceToSend } from "~/attribution";
import {
  BrowserCommand,
  PostUploadCommandData,
  PostUploadInfo,
  SetPostUploadInfoData,
  PostUpdateCommandData,
  FetchCommandData,
  FindSimilarCommandData,
  GetOperationsCommandData,
  ScrapedPostDetails,
  SimpleSimilarPost,
} from "~/models";
import { OperationRecord, OperationRegistry, snapshot } from "~/operations";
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

/** Change an operation and tell any open popup. No popup being open is not an error. */
function publish(instanceId: string, postKey: string, change: (record: OperationRecord) => void): OperationRecord {
  const record = registry.update(instanceId, postKey, change);
  browser.runtime.sendMessage(new BrowserCommand("operation_updated", snapshot(record))).catch(() => undefined);
  return record;
}

/** Referrers to send with content fetches made here, as the popup's hook does for its own. */
const referrers = new Map<string, string>();
const extraInfoSpec: WebRequest.OnBeforeSendHeadersOptions[] = ["requestHeaders", "blocking"];
if (isChrome) extraInfoSpec.push("extraHeaders");
browser.webRequest?.onBeforeSendHeaders.addListener(
  (details: WebRequest.OnBeforeSendHeadersDetailsType): WebRequest.BlockingResponse => {
    const referrer = referrers.get(details.url);
    if (!referrer) return {};
    return { requestHeaders: [...(details.requestHeaders ?? []), { name: "Referer", value: referrer }] };
  },
  { urls: ["<all_urls>"] },
  extraInfoSpec,
);

/**
 * The post's staged content token on this instance, staging it if there is none or `again`
 * is set. Every URL fetched for it is kept with the operation (see ~/attribution).
 */
async function stagedToken(szuru: SzurubooruApi, post: ScrapedPostDetails, instanceId: string, again = false) {
  const known = registry.get(instanceId, post.key)?.contentToken ?? post.instanceSpecificData[instanceId]?.contentToken;
  if (known && !again) return known;
  if (post.referrer) referrers.set(post.contentUrl, post.referrer);
  const fetched: { urls: string[]; incomplete: boolean } = { urls: [], incomplete: false };
  try {
    const result = await szuru.uploadTempFile(post.contentUrl, post.uploadMode, (finalUrl, redirected) => {
      recordFetch(post, post.contentUrl, finalUrl, redirected);
      fetched.urls.push(post.contentUrl, finalUrl);
      fetched.incomplete ||= redirected;
    });
    publish(instanceId, post.key, (r) => {
      r.contentToken = result.token;
      r.fetchedUrls = [...new Set([...(r.fetchedUrls ?? []), ...fetched.urls])];
      r.fetchChainIncomplete = r.fetchChainIncomplete || fetched.incomplete || undefined;
    });
    return result.token;
  } finally {
    referrers.delete(post.contentUrl);
  }
}

/** Add what staging fetched, possibly in an earlier operation, to the post's own record. */
function mergeFetches(post: ScrapedPostDetails, instanceId: string) {
  const record = registry.get(instanceId, post.key);
  for (const url of record?.fetchedUrls ?? []) recordFetch(post, url);
  if (record?.fetchChainIncomplete) post.fetchChainIncomplete = true;
}

async function uploadPost(data: PostUploadCommandData) {
  const instanceId = data.selectedSite.id;
  const post = data.post;
  const info: PostUploadInfo = {
    state: "uploading",
  };
  const pushInfo = () =>
    publish(instanceId, post.key, (r) => {
      r.upload = { ...info };
    });

  try {
    const szuru = SzurubooruApi.createFromConfig(data.selectedSite, data.timeouts);

    pushInfo();

    // Content uploads stage the file here, so that closing the popup does not stop them.
    let contentToken =
      post.uploadMode == "content"
        ? await stagedToken(szuru, post, instanceId)
        : (registry.get(instanceId, post.key)?.contentToken ?? post.instanceSpecificData[instanceId]?.contentToken);
    mergeFetches(post, instanceId);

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
        contentToken = await stagedToken(szuru, post, instanceId, true);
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
      publish(instanceId, post.key, (r) => {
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
  if (current?.similar && current.similar.state != "error") return snapshot(current);

  publish(instanceId, post.key, (r) => {
    r.similar = { state: "searching" };
  });
  const szuru = SzurubooruApi.createFromConfig(data.selectedSite, data.timeouts);
  let record: OperationRecord;
  try {
    let token = await stagedToken(szuru, post, instanceId);
    let res;
    try {
      res = await szuru.reverseSearchToken(token);
    } catch (ex: any) {
      if (ex?.name != "MissingOrExpiredRequiredFileError") throw ex;
      token = await stagedToken(szuru, post, instanceId, true);
      res = await szuru.reverseSearchToken(token);
    }
    record = publish(instanceId, post.key, (r) => {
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
    record = publish(instanceId, post.key, (r) => {
      r.similar = { state: "error", error: getErrorMessage(ex) };
    });
  }
  return snapshot(record);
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
      return registry.find(instanceIds, postKeys).map(snapshot);
    }
  }
}

browser.runtime.onMessage.addListener(messageHandler);
