import { encodeTagName, getErrorMessage, getUrl } from "~/utils";
import { describeCommand, describeError } from "~/logging";
import { importCapability, readReport, tagTypesOf } from "~/tagImport";
import { recordFetch, sourceToSend } from "~/attribution";
import {
  BrowserCommand,
  PostUploadCommandData,
  PostUploadInfo,
  SetPostUploadInfoData,
  SetExactPostId,
  PostUpdateCommandData,
  FetchCommandData,
} from "~/models";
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

async function uploadPost(data: PostUploadCommandData) {
  const info: PostUploadInfo = {
    state: "uploading",
  };

  const pushInfo = () =>
    browser.runtime.sendMessage(
      new BrowserCommand("set_post_upload_info", new SetPostUploadInfoData(data.selectedSite.id, data.post.id, info)),
    );

  try {
    const szuru = SzurubooruApi.createFromConfig(data.selectedSite);

    // Create and upload post
    pushInfo();

    let contentToken = data.post.instanceSpecificData[data.selectedSite.id]?.contentToken;

    if (!contentToken) {
      // TODO: If donmai URL is the source then we need to do the uploadTempFileFromContent here!
      console.log("contentToken is undefined. This could be a problem for some sources!");
    }

    // An instance that imports tags categorizes them itself (T-008).
    const capability = await importCapability(szuru);
    const tagOptions =
      capability == "on" ? { tagTypes: tagTypesOf(data.post.tags) } : capability == "absent" ? {} : { withTags: false };
    // Never send a URL the content was fetched from as the source (see ~/attribution).
    const send = () =>
      szuru.createPost(data.post, contentToken, {
        ...tagOptions,
        source: sourceToSend(data.post.source, data.post, contentToken ? [] : [data.post.contentUrl]),
      });
    let createdPost;
    try {
      createdPost = await send();
    } catch (ex: any) {
      // A staged file can expire; stage it again once and retry.
      if (!contentToken || ex?.name != "MissingOrExpiredRequiredFileError") throw ex;
      const restaged = await szuru.uploadTempFile(data.post.contentUrl, data.post.uploadMode, (finalUrl, redirected) =>
        recordFetch(data.post, data.post.contentUrl, finalUrl, redirected),
      );
      contentToken = restaged.token;
      createdPost = await send();
    }

    info.state = "uploaded";
    info.instancePostId = createdPost.id;
    info.tagImport = capability == "on" ? readReport(createdPost) : undefined;
    info.tagImportUnknown = capability == "unknown" || undefined;
    pushInfo();

    // Give new tags the category they have on the source site. Only tags still in the
    // instance's default category qualify, whatever that category is named. A failure here
    // leaves the post uploaded and the remaining post-processing running.
    const tagsWithCategory = data.post.tags.filter((x) => x.category);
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

    // TODO: This code shouldn't all be in the same try catch.
    // Add post to pools
    for (const scrapedPool of data.post.pools) {
      // Attention! Don't use the .name getter as it does not exist. Just use names[0].
      const existingPools = await szuru.getPools(encodeTagName(scrapedPool.names[0]), 0, 1, ["id", "posts", "version"]);

      if (existingPools.results.length == 0) {
        // Pool does not exist. Create a new pool and add the post to it in one API call.
        console.log(`Creating new pool ${scrapedPool.names[0]} and adding post ${createdPost.id}.`);
        await szuru.createPool(scrapedPool.names[0], "default", [createdPost.id]);
      } else {
        // Pool exists, so add it to the existing pool.
        const existingPool = existingPools.results[0];
        const posts = existingPool.posts.map((x) => x.id);
        posts.push(createdPost.id);

        console.log(`Adding post ${createdPost.id} to existing pool ${existingPool.id}`);

        const updateRequest = <UpdatePoolRequest>{
          version: existingPool.version,
          posts,
        };

        await szuru.updatePool(existingPool.id, updateRequest);
      }
    }

    if (data.sendNotifications && browser.notifications) {
      const createdPostUrl = getUrl(data.selectedSite.domain, "post", createdPost.id.toString());
      browser.notifications.create(createdPostUrl, {
        type: "basic",
        iconUrl: browser.runtime.getURL("assets/icon-128.png"),
        title: data.selectedSite.domain,
        message: `Uploaded ${data.post.contentUrl}`,
      });
    }
  } catch (ex: any) {
    console.error(`Couldn't upload post: ${describeError(ex)}`);
    if (ex?.name == "PostAlreadyUploadedError") {
      const otherPostId = (ex as PostAlreadyUploadedError).otherPostId;
      browser.runtime.sendMessage(
        new BrowserCommand("set_exact_post_id", new SetExactPostId(data.selectedSite.id, data.post.id, otherPostId)),
      );
      // We don't set an error message, because we have a different message for posts that are already uploaded.
    } else {
      // Set generic error message.
      info.error = getErrorMessage(ex);
    }
    info.state = "error";
    pushInfo();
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
  }
}

browser.runtime.onMessage.addListener(messageHandler);
