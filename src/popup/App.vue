<script lang="ts" setup>
import { onMounted } from "vue";
import { isChrome } from "~/env";
import { BrowserCommand, SetPostUploadInfoData } from "~/models";
import { applyRecord, type OperationRecord } from "~/operations";
import { Runtime, WebRequest } from "webextension-polyfill";
import { cfg, useMergeStore, usePopupStore } from "~/stores";
import { refreshTagCategoryColorMap } from "~/dynamicStyle";
import { describeCommand } from "~/logging";
import { fromExtensionPage, isMarked } from "~/referrer";

const pop = usePopupStore();
const merge = useMergeStore();

let el: any;
watch(
  cfg,
  (value) => {
    el = refreshTagCategoryColorMap(value.tagCategories, el);
  },
  { immediate: true },
);

onMounted(() => {
  browser.runtime.onMessage.addListener((cmd: BrowserCommand, _sender: Runtime.MessageSender) => {
    console.log(`Popup received message: ${describeCommand(cmd)}`);

    switch (cmd.name) {
      case "operation_updated":
        // The background page keeps operations by post key (ARCHITECTURE §3a).
        applyRecord(pop.posts, <OperationRecord>cmd.data);
        break;
      case "set_post_update_info":
        {
          const data = <SetPostUploadInfoData>cmd.data;
          let existing = merge.uploadInfo.find((x) => x.instanceId == data.instanceId && x.postId == data.postId);
          if (existing) {
            existing.info = data.info;
          } else {
            merge.uploadInfo.push(data);
          }
        }
        break;
    }
  });

  let extraInfoSpec: WebRequest.OnBeforeSendHeadersOptions[] = ["requestHeaders", "blocking"];
  if (isChrome) {
    extraInfoSpec.push("extraHeaders");
  }

  // Add "Referer" header to all requests if post.referrer is set.
  // This is needed in some rare cases where websites disallow hotlinking to images.
  // This will probably stop working in Chrome sometime in 2023 due to the Manifest V3 webRequestBlocking bullshit.
  // Firefox users should be fine.
  browser.webRequest.onBeforeSendHeaders.addListener(
    (details: WebRequest.OnBeforeSendHeadersDetailsType): WebRequest.BlockingResponse => {
      // The background page sets the Referer of its own fetches (see ~/referrer). Returning
      // headers for those, or for any request left unchanged, could undo its change. A
      // tab's request is never changed: only the popup's own, such as its image preview.
      if (isMarked(details) || !fromExtensionPage(details, browser.runtime.getURL(""))) return {};

      // Find which ScrapedPost this belongs to, if any.
      const post = pop.getPostForContentUrl(details.url);
      if (post == undefined || !post.referrer) return {};

      // Neither address is logged: an image's address can carry a signature (T-016).
      console.log("Setting the Referer of a request for a post's image.");
      // TODO: If the headers already have a 'Referer' header this will _not_ override that.
      // As far as I am aware the 'img' tag doesn't set this header, so it shouldn't be a problem.
      return { requestHeaders: [...(details.requestHeaders ?? []), { name: "Referer", value: post.referrer }] };
    },
    { urls: ["<all_urls>"] },
    extraInfoSpec,
  );
});
</script>

<template>
  <div class="popup-container">
    <router-view />
  </div>
</template>

<style lang="scss">
@use "~/styles/main.scss";
@use "~/styles/popup.scss";
</style>
