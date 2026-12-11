<script setup lang="ts">
import { useDark } from "@vueuse/core";
import { cloneDeep } from "lodash";
import { ScrapeResults } from "neo-scraper";
import { getUrl, encodeTagName, getErrorMessage, getPostInfoSummary } from "~/utils";
import {
  BrowserCommand,
  ScrapedPostDetails,
  TagDetails,
  SimilarPostInfo,
  SimpleSimilarPost,
  SimpleImageSearchResult,
  PostUploadCommandData,
  SzuruSiteConfig,
  PoolDetails,
  FindSimilarCommandData,
  GetOperationsCommandData,
  RetryUploadCommandData,
  defaultTimeouts,
} from "~/models";
import { isMobile } from "~/env";
import { DeepReadonly } from "vue";
import { cfg, usePopupStore } from "~/stores";
import SzurubooruApi from "~/api";
import { contentAddressAfter, contentDetails, headWithDeadline } from "~/api/source";
import { describeCategoryProgress } from "~/tagCategories";
import { describeError } from "~/logging";
import { describeTagImport } from "~/tagImport";
import { recordFetch } from "~/attribution";
import { applyRecord, postKeyOf, type OperationRecord } from "~/operations";
import {
  chooseImage,
  imageCandidates,
  imageLabel,
  parseImageAddress,
  restoreRecords,
  useScrapedImage,
  type FoundImage,
} from "~/imageChoice";

const pop = usePopupStore();
const enableAutoSearch = ref(true);

const selectedSite = computed(() => {
  if (cfg.value.selectedSiteId) {
    return cfg.value.sites.find((x) => x.id == cfg.value.selectedSiteId);
  }
});

const szuru = computed(() => {
  return selectedSite.value ? SzurubooruApi.createFromConfig(selectedSite.value) : undefined;
});

// (Reactive) shorthand for `main.selectedPost.instanceSpecificData.get(config.selectedSiteId)`.
// This should only be used as if it were readonly, because the instanceId might change.
const instanceSpecificData = readonly(
  computed(() => {
    if (pop.selectedPost && cfg.value.selectedSiteId) {
      return pop.selectedPost.instanceSpecificData[cfg.value.selectedSiteId];
    }
  }),
);

const tagImportStatus = computed(() =>
  describeTagImport(
    instanceSpecificData.value?.uploadState?.tagImport,
    instanceSpecificData.value?.uploadState?.tagImportUnknown,
  ),
);

const categoryStatus = computed(() =>
  describeCategoryProgress(instanceSpecificData.value?.uploadState?.updateTagsState),
);

watch(
  () => pop.selectedPostId,
  (value) => {
    // Call findSimilar if wanted.
    if (cfg.value.autoSearchSimilar && enableAutoSearch.value) {
      let selectedPost = pop.posts.find((x) => x.id == value);
      if (selectedPost) findSimilar(selectedPost);
    }
  },
);

watch(
  () => cfg.value.selectedSiteId,
  async (value, oldValue) => {
    // If changed
    if (value != oldValue) {
      // Update selectedSiteId in config
      cfg.value.selectedSiteId = value;
      // Call findSimilar if wanted.
      if (cfg.value.autoSearchSimilar && pop.selectedPost) {
        findSimilar(pop.selectedPost);
      }
    }
  },
);

function openOptionsPage() {
  browser.runtime.openOptionsPage();
}

async function getSelectedTabIds(): Promise<number[]> {
  const selectedTabs = await browser.tabs.query({
    highlighted: true,
    currentWindow: true,
  });

  if (selectedTabs.length > 0 && selectedTabs[0].id) {
    return selectedTabs.filter((tab) => tab.id).map((tab) => tab.id as number);
  }
  throw new Error("No active tab.");
}

async function grabPost() {
  // Get active tab
  const selectedTabIds = await getSelectedTabIds();

  let scrapeResults: ScrapeResults = new ScrapeResults();
  for (const selectedTabId of selectedTabIds) {
    // Send 'grab_post' to the content script on the active tabs
    const x = await browser.tabs.sendMessage(selectedTabId, new BrowserCommand("grab_post"));
    // We need to create a new ScrapeResults object and fill it with our data, because the get_posts()
    // method gets 'lost' when sent from the contentscript to the popup (it gets JSON.stringified and any prototype defines are lost there)
    const results: ScrapeResults = Object.assign(new ScrapeResults(), x);

    for (const result of results.results) {
      const res = scrapeResults.results.find((r) => r.engine === result.engine);
      if (res) res.posts.push(...result.posts);
      else scrapeResults.results.push(result);
    }
  }

  // How many posts each reader found, never the posts: they hold the page's addresses,
  // signed media addresses included (T-016).
  const found = scrapeResults.results.map((r) => `${r.posts.length} by ${r.engine}`).join(", ");
  console.log(`The page readers found ${found || "no posts"}.`);

  // Clear current posts array
  pop.posts.splice(0);

  for (const result of scrapeResults.results) {
    for (const i in result.posts) {
      const vm = new ScrapedPostDetails(result.posts[i]);
      const name = result.posts[i].name ?? `Post ${parseInt(i) + 1}`; // parseInt() is required!
      vm.name = `[${result.engine}] ${name}`;
      // Before fetchPostsInfo can change contentUrl, so that every scrape gives the same key.
      vm.key = postKeyOf(vm.pageUrl, vm.contentUrl, vm.name);
      vm.scrapedKey = vm.key;

      if (!cfg.value.addAllParsedTags) {
        vm.tags.splice(0);
      }

      if (cfg.value.alwaysUploadAsContent && vm.name !== "[fallback] Upload as URL") {
        vm.uploadMode = "content";
      }

      // Add current pageUrl to the source if either
      // a. user has addPageUrlToSource set to true
      // b. source is empty
      if (cfg.value.addPageUrlToSource || vm.source == "") {
        if (vm.source != "") vm.source += "\n";
        vm.source += vm.pageUrl;
      }

      // Initialize instanceSpecificData with an empty object.
      for (const site of cfg.value.sites) {
        vm.instanceSpecificData[site.id] = {};
      }

      // Remove ignored tags
      // The complexity for this is quite bad but all the other ways I tried were even worse
      vm.tags = vm.tags.filter((tag) =>
        cfg.value.tagIgnores.every(
          (ignoredTag) => tag.name != ignoredTag.names[0], // no getters after deserializing
        ),
      );

      pop.posts.push(vm);
    }
  }

  if (pop.posts.length > 0) {
    // Show what the background page still has for these posts, from before the popup closed.
    await restoreOperations();

    // Hack so that findSimilar does not trigger when we set selectedPostId, due to the watch(...).
    // This because we might change the contentUrl in fetchPostInfo, after which we'd need to call findSimilar again.
    // In which case it would be better to just call it once.
    enableAutoSearch.value = false;
    pop.selectedPostId = pop.posts[0].id;

    if (cfg.value.loadTagCounts) {
      loadTagCounts();
    }

    if (cfg.value.fetchPostInfo) {
      await fetchPostsInfo();
    }

    // Delayed call to findSimilar, as fetchPostInfo might change the post's contentUrl.
    enableAutoSearch.value = true;
    if (cfg.value.autoSearchSimilar) {
      findSimilar(pop.selectedPost);
    }
  }
}

async function restoreOperations(switchImages = true) {
  try {
    const records: OperationRecord[] | undefined = await browser.runtime.sendMessage(
      new BrowserCommand(
        "get_operations",
        new GetOperationsCommandData(
          cfg.value.sites.map((x) => x.id),
          [...new Set(pop.posts.flatMap((x) => [x.key, x.scrapedKey]).filter(Boolean))],
        ),
      ),
    );
    // A post last imported with an image the user chose shows that image (T-014).
    restoreRecords(pop.posts, records ?? [], switchImages);
  } catch (ex) {
    console.error(`Couldn't read earlier operations: ${describeError(ex)}`);
  }
}

// ---------- choosing the image (T-014, REQ-027) ----------
const imageChoiceOpen = ref(false);
const foundImages = ref<FoundImage[]>([]);
const listedImage = ref("");
const typedImageAddress = ref("");
const imageChoiceError = ref("");
const imageChoiceBusy = ref(false);
const imageOptions = computed(() =>
  pop.selectedPost ? imageCandidates(foundImages.value, pop.selectedPost.contentUrl) : [],
);

/** Show the chooser, with the images the content script finds on the page. */
async function openImageChoice() {
  imageChoiceOpen.value = true;
  imageChoiceError.value = "";
  const found: FoundImage[] = [];
  try {
    for (const tabId of await getSelectedTabIds()) {
      const images: FoundImage[] | undefined = await browser.tabs.sendMessage(tabId, new BrowserCommand("list_images"));
      found.push(...(images ?? []));
    }
  } catch (ex) {
    console.error(`Couldn't list the page's images: ${describeError(ex)}`);
  }
  foundImages.value = found;
  listedImage.value = imageOptions.value[0]?.url ?? "";
}

/**
 * Use the image at `url` for the selected post. Its details are read as for a scraped
 * image; when that fails the user is told, and can still import it or choose another.
 */
async function useImage(url: string) {
  const post = pop.selectedPost;
  if (!post) return;
  imageChoiceError.value = "";
  imageChoiceBusy.value = true;
  try {
    chooseImage(post, url);
    const error = await updatePostWithRemoteInfo(post, url);
    if (error) {
      const reason = /[.!?]$/.test(error) ? error : `${error}.`;
      imageChoiceError.value = `Couldn't load the image at this address: ${reason} Check the address, or choose another image.`;
    }
    await restoreOperations(false);
    if (cfg.value.autoSearchSimilar) findSimilar(post);
  } finally {
    imageChoiceBusy.value = false;
  }
}

function useListedImage() {
  if (listedImage.value) useImage(listedImage.value);
}

function useTypedImage() {
  const parsed = parseImageAddress(typedImageAddress.value, pop.selectedPost?.pageUrl);
  if ("error" in parsed) {
    imageChoiceError.value = parsed.error;
    return;
  }
  typedImageAddress.value = "";
  useImage(parsed.url);
}

async function usePageImage() {
  const post = pop.selectedPost;
  if (!post) return;
  imageChoiceError.value = "";
  useScrapedImage(post);
  await restoreOperations(false);
  if (cfg.value.autoSearchSimilar) findSimilar(post);
}

/** After an unknown outcome or a failure, Import checks for the post first (REQ-026). */
const retrying = computed(() => {
  const state = instanceSpecificData.value?.uploadState?.state;
  return state == "unknown" || state == "error";
});

async function upload(confirmed = false) {
  if (!cfg.value.selectedSiteId || !pop.selectedPost) return;
  const instanceSpecificData = (pop.selectedPost.instanceSpecificData[cfg.value.selectedSiteId] ??= {});

  // Don't try to upload if an exact copy is already on the server.
  if (instanceSpecificData.reverseSearchResult?.exactPostId) return;
  if (instanceSpecificData.uploadState?.checking || instanceSpecificData.uploadState?.state == "uploading") return;

  // A retry the user starts looks for the post before uploading again (ARCHITECTURE §3b).
  const retry = confirmed || retrying.value;
  const previous = instanceSpecificData.uploadState;
  instanceSpecificData.uploadState = retry
    ? { ...previous!, checking: !confirmed, retry: undefined }
    : { state: "uploading" };

  // The background page stages the content and creates the post; its progress arrives as
  // operation updates, also in a popup opened later (ARCHITECTURE §3a).
  try {
    const args = [
      cloneDeep(toRaw(pop.selectedPost)),
      <SzuruSiteConfig>cloneDeep(selectedSite.value),
      cfg.value.sendUploadNotifications,
      cfg.value.setTagCategories,
      cloneDeep(cfg.value.timeouts),
    ] as const;
    if (retry) {
      const cmdData = new RetryUploadCommandData(...args);
      cmdData.confirmed = confirmed;
      await browser.runtime.sendMessage(new BrowserCommand("retry_upload", cmdData));
    } else {
      await browser.runtime.sendMessage(new BrowserCommand("upload_post", new PostUploadCommandData(...args)));
    }
  } catch (ex: unknown) {
    instanceSpecificData.uploadState = { state: "error", error: getErrorMessage(ex) };
  }
}

function removeTag(tag: TagDetails) {
  if (pop.selectedPost) {
    const idx = pop.selectedPost.tags.indexOf(tag);
    if (idx != -1) {
      pop.selectedPost.tags.splice(idx, 1);
    }
  }
}

function removePool(pool: PoolDetails) {
  if (pop.selectedPost) {
    const idx = pop.selectedPost.pools.indexOf(pool);
    if (idx != -1) {
      pop.selectedPost.pools.splice(idx, 1);
    }
  }
}

function getActiveSitePostUrl(postId: number): string {
  if (!selectedSite.value) return "";
  return getUrl(selectedSite.value.domain, "post", postId.toString());
}

function getSimilarPosts(data?: DeepReadonly<SimpleImageSearchResult>): SimilarPostInfo[] {
  if (!data) return [];

  const lst: SimilarPostInfo[] = [];

  for (const similarPost of data.similarPosts) {
    if (data.exactPostId == similarPost.postId) {
      continue;
    }

    lst.push(new SimilarPostInfo(similarPost.postId, Math.round(100 - similarPost.distance * 100)));
  }

  return lst;
}

function addTag(tag: TagDetails) {
  if (pop.selectedPost) {
    // Only add tag if it doesn't already exist
    if (tag.name.length > 0 && pop.selectedPost.tags.find((x) => x.name == tag.name) == undefined) {
      pop.selectedPost.tags.push(tag);

      // Add implications for the tag
      if (cfg.value.addTagImplications) {
        pop.selectedPost.tags.push(...tag.implications);
      }
    }
  }
}

function addPool(pool: PoolDetails) {
  if (pop.selectedPost) {
    // Only add pool if it doesn't already exist
    if (pool.name.length > 0 && pop.selectedPost.pools.find((x) => x.name == pool.name) == undefined) {
      pop.selectedPost.pools.push(pool);
    }
  }
}

async function clickFindSimilar() {
  if (pop.selectedPost) return await findSimilar(pop.selectedPost);
}

async function findSimilar(post: ScrapedPostDetails | undefined) {
  if (!post || !selectedSite.value || !cfg.value.selectedSiteId) return;
  const instanceSpecificData = (post.instanceSpecificData[cfg.value.selectedSiteId] ??= {});

  // Don't search again while a search runs, or after it found its result unless an upload's
  // outcome is unknown: the post may have been created since that search (REQ-015).
  if (instanceSpecificData.similarState == "searching") return;
  if (instanceSpecificData.reverseSearchResult && instanceSpecificData.uploadState?.state != "unknown") return;

  instanceSpecificData.similarState = "searching";
  instanceSpecificData.genericError = undefined;
  instanceSpecificData.reverseSearchResult = undefined;
  try {
    // Runs in the background page, so that closing the popup does not cancel it.
    const record: OperationRecord | undefined = await browser.runtime.sendMessage(
      new BrowserCommand(
        "find_similar",
        new FindSimilarCommandData(
          cloneDeep(toRaw(post)),
          <SzuruSiteConfig>cloneDeep(selectedSite.value),
          cloneDeep(cfg.value.timeouts),
        ),
      ),
    );
    if (record) applyRecord(pop.posts, record);
  } catch (ex: unknown) {
    instanceSpecificData.similarState = "error";
    instanceSpecificData.genericError = "Couldn't reverse search. " + getErrorMessage(ex);
  }
}

async function loadTagCounts() {
  const allTags = pop.posts.flatMap((x) => x.tags);

  for (let i = 0; i < allTags.length; i += 100) {
    const query = allTags
      .slice(i, i + 101)
      .map((x) => encodeTagName(x.name))
      .join();

    const resp = await szuru.value?.getTags(query);

    // Not the best code, but it works I guess?
    if (resp) {
      for (let post of pop.posts)
        for (let tag of resp.results) {
          const postTag = post.tags.find((postTag) => tag.names.includes(postTag.name));
          if (postTag) postTag.usages = tag.usages;
        }
    }
  }
}

/** Read the content's size and type; the reason it failed, or undefined when it worked. */
async function updatePostWithRemoteInfo(post: ScrapedPostDetails, contentUrl: string): Promise<string | undefined> {
  // We are missing cookies/etc which means that the request might fail.
  // If you want access to the cookies/session/etc then you need to execute this code inside the content script.
  try {
    // This request follows redirects. Its URLs are kept so that none of them is sent as
    // the post's source (see ~/attribution). It has the source fetch's deadline, so that a
    // slow source site cannot hold up the popup (T-011).
    const res = await headWithDeadline(contentUrl, cfg.value.timeouts?.fetch ?? defaultTimeouts.fetch);
    recordFetch(post, contentUrl, res.url, res.redirected);
    // A missing file must not become the content; a refusal of HEAD itself says nothing
    // about the file, so its headers are not read (T-014, see contentDetails).
    const details = contentDetails(res);
    if (details.subType) post.contentSubType = details.subType;
    if (details.size) post.contentSize = details.size;

    // Update url if it changes. The url can change when:
    // a. the extraContentUrl was successfully loaded
    // b. because of redirects
    // A refused HEAD request keeps the address asked for (T-015, see contentAddressAfter).
    const address = contentAddressAfter(contentUrl, res);
    if (address != post.contentUrl) {
      // The developer needs to make sure that the remote server can load this URL if `post.uploadMode == 'url'`!
      // Not the address itself: a fetched address can carry a signature (T-014).
      console.log("Using the content address the request ended at.");
      post.contentUrl = address;
    }

    return undefined;
  } catch (ex) {
    console.error(`Couldn't read the content's details: ${describeError(ex)}`);
    return getErrorMessage(ex);
  }
}

async function fetchPostsInfo() {
  for (const post of pop.posts) {
    if (!post.contentSize || post.extraContentUrl) {
      let ok = false;
      if (post.extraContentUrl) {
        // Prioritize info from extraContentUrl.
        ok = (await updatePostWithRemoteInfo(post, post.extraContentUrl)) === undefined;
      }
      if (!ok) {
        // Fall back to normal contentUrl if we can't get the data from the extraContentUrl.
        await updatePostWithRemoteInfo(post, post.contentUrl);
      }
    }
  }
}

function onResolutionLoaded(res: any) {
  // This no longer checks for `!pop.selectedPost.resolution` because the resolution can change if the contentUrl is updated.
  if (pop.selectedPost) {
    pop.selectedPost.resolution = res;
  }
}

onMounted(() => {
  if (pop.posts.length == 0) {
    grabPost();
  }
});

useDark();
</script>

<template>
  <div class="popup-messages">
    <div class="messages">
      <!--
        Error messages
      -->

      <div v-if="cfg.sites.length == 0" class="bg-danger">
        <span>No szurubooru servers configured!</span>
      </div>

      <div v-if="!szuru && cfg.sites.length != 0" class="bg-danger">
        <span>No target server selected!</span>
      </div>

      <div v-if="instanceSpecificData?.reverseSearchResult?.exactPostId" class="bg-danger has-merge-button">
        <a :href="getActiveSitePostUrl(instanceSpecificData.reverseSearchResult?.exactPostId)">
          Post already uploaded ({{ instanceSpecificData.reverseSearchResult.exactPostId }})
        </a>

        <!-- TODO: Maybe a 5px gap here? -->

        <div style="display: flex; background: purple; border-radius: 0 2px 2px 0">
          <router-link
            :to="{
              name: 'merge',
              params: {
                siteId: cfg.selectedSiteId,
                postId: instanceSpecificData?.reverseSearchResult?.exactPostId,
              },
            }"
            style="padding: 5px 20px"
            >Merge</router-link
          >
        </div>
      </div>

      <!--
        Only show error when it's not undefined and not empty.
        TODO: Maybe remove this in favor of genericError?
      -->
      <div
        v-if="instanceSpecificData?.uploadState?.state == 'error' && instanceSpecificData.uploadState.error?.length"
        class="bg-danger"
      >
        <span>Couldn't upload post. {{ instanceSpecificData.uploadState.error }}</span>
      </div>

      <div v-if="instanceSpecificData?.uploadState?.state == 'unknown'" class="bg-danger">
        <span
          >Outcome unknown: {{ instanceSpecificData.uploadState.error }} The post may have been created; Check and retry
          looks for it before uploading again.</span
        >
      </div>

      <div v-if="instanceSpecificData?.uploadState?.checking">
        <span>Checking whether the post is already on the instance…</span>
      </div>

      <div v-if="instanceSpecificData?.uploadState?.retry" class="bg-danger retry-prompt">
        <span v-if="instanceSpecificData.uploadState.retry.reason == 'unchecked'"
          >Couldn't look for the file on the instance: {{ instanceSpecificData.uploadState.retry.contentError }}</span
        >
        <span v-else>The file isn't on the instance, but posts with this source are:</span>
        <span v-if="instanceSpecificData.uploadState.retry.postIds.length">
          <a
            v-for="postId in instanceSpecificData.uploadState.retry.postIds"
            :key="postId"
            :href="getActiveSitePostUrl(postId)"
            style="margin-left: 5px"
            >Post {{ postId }}</a
          >
        </span>
        <span v-if="instanceSpecificData.uploadState.retry.sourceFailed">{{
          instanceSpecificData.uploadState.retry.postIds.length
            ? " Some addresses could not be looked for."
            : " Posts with this source could not all be looked for either."
        }}</span>
        <span v-else-if="!instanceSpecificData.uploadState.retry.postIds.length">
          No post with this source was found.</span
        >
        <button class="primary" @click="upload(true)">Upload anyway</button>
      </div>

      <div v-if="instanceSpecificData?.uploadState?.retryNote">
        <span>{{ instanceSpecificData.uploadState.retryNote }}</span>
      </div>

      <div v-if="instanceSpecificData?.genericError" class="bg-danger">
        <span>{{ instanceSpecificData.genericError }}</span>
      </div>

      <!--
        Success messages
      -->

      <!-- TODO: Clicking a link doesn't actually open it in a new tab, see https://stackoverflow.com/questions/8915845 -->
      <div
        v-if="
          instanceSpecificData?.uploadState?.state == 'uploaded' && instanceSpecificData?.uploadState.instancePostId
        "
        class="bg-success"
      >
        <a :href="getActiveSitePostUrl(instanceSpecificData.uploadState.instancePostId)"
          >Uploaded post {{ instanceSpecificData.uploadState.instancePostId }}</a
        >
      </div>

      <div v-if="instanceSpecificData?.uploadState?.poolsError" class="bg-danger">
        <span>{{ instanceSpecificData.uploadState.poolsError }}</span>
      </div>

      <div v-if="categoryStatus.updated" class="bg-success">
        <span>{{ categoryStatus.updated }}</span>
      </div>

      <div v-if="categoryStatus.failed" class="bg-danger">
        <span>{{ categoryStatus.failed }}</span>
      </div>

      <!--
        Info messages
      -->

      <div v-if="instanceSpecificData?.uploadState?.state == 'uploading'"><span>Uploading...</span></div>

      <div v-if="categoryStatus.note">
        <span>{{ categoryStatus.note }}</span>
      </div>

      <div v-if="tagImportStatus">
        <span>{{ tagImportStatus }}</span>
      </div>

      <div
        v-if="
          instanceSpecificData?.similarState == 'searching' &&
          (instanceSpecificData?.uploadState == undefined || instanceSpecificData.uploadState.state == 'unknown')
        "
      >
        <span>Searching for similar posts...</span>
      </div>

      <div
        v-if="
          instanceSpecificData?.reverseSearchResult?.similarPosts.length == 0 &&
          (instanceSpecificData.uploadState == undefined || instanceSpecificData.uploadState.state == 'unknown')
        "
      >
        <span>No similar posts found</span>
      </div>

      <div
        v-for="similarPost in getSimilarPosts(instanceSpecificData?.reverseSearchResult)"
        :key="similarPost.id"
        class="has-merge-button"
      >
        <a :href="getActiveSitePostUrl(similarPost.id)"
          >Post {{ similarPost.id }} looks {{ similarPost.percentage }}% similar</a
        >

        <!-- TODO: Maybe a 5px gap here? -->

        <div style="display: flex; background: purple; border-radius: 0 2px 2px 0">
          <router-link
            :to="{
              name: 'merge',
              params: {
                siteId: cfg.selectedSiteId,
                postId: similarPost.id,
              },
            }"
            style="padding: 5px 20px"
            >Merge</router-link
          >
        </div>
      </div>
    </div>
  </div>

  <div v-if="pop.selectedPost" class="popup-columns" :class="{ mobile: isMobile }">
    <div class="popup-left">
      <PopupSection>
        <template #header>
          <span>Basic info</span>
          <span style="display: flex; gap: 10px; align-items: center">
            <router-link to="/history">History</router-link>
            <font-awesome-icon icon="fa-solid fa-cog" class="cursor-pointer" @click="openOptionsPage" />
          </span>
        </template>

        <div class="section-row" v-if="pop.selectedPost?.resolution || pop.selectedPost?.contentSize">
          <PostInfoSummary v-model="pop.selectedPost" />
        </div>

        <div class="section-row">
          <span class="section-label">Safety</span>

          <div style="display: flex; gap: 10px">
            <label>
              <input type="radio" value="safe" v-model="pop.selectedPost.rating" />
              Safe
            </label>

            <label>
              <input type="radio" value="sketchy" v-model="pop.selectedPost.rating" />
              Sketchy
            </label>

            <label>
              <input type="radio" value="unsafe" v-model="pop.selectedPost.rating" />
              Unsafe
            </label>
          </div>
        </div>

        <div v-if="cfg.popup.showSource" class="section-row">
          <span class="section-label">Source</span>
          <textarea v-model="pop.selectedPost.source"></textarea>
        </div>
      </PopupSection>

      <PopupSection header="Tags" toggleable v-model="cfg.popup.expandTags">
        <div class="section-row">
          <TagInput :szuru="szuru" @add-tag="addTag" />
        </div>

        <div class="section-row">
          <CompactTags
            :tags="pop.selectedPost.tags"
            :show-remove-tag="true"
            :show-usages="cfg.loadTagCounts"
            @remove-tag="removeTag"
          />
        </div>
      </PopupSection>

      <PopupSection v-if="cfg.popup.showPools" header="Pools" toggleable v-model="cfg.popup.expandPools">
        <div class="section-row">
          <PoolInput :szuru="szuru" @add-pool="addPool" />
        </div>

        <div class="section-row">
          <CompactPools
            :pools="pop.selectedPost.pools"
            :show-remove-pool="true"
            show-post-count
            @remove-pool="removePool"
          />
        </div>
      </PopupSection>

      <div v-if="cfg.popup.showInstancePicker" class="popup-section">
        <div class="section-row">
          <select v-model="cfg.selectedSiteId">
            <option v-for="site in cfg.sites" :key="site.id" :value="site.id">
              {{ site.domain }}
            </option>
          </select>
        </div>
      </div>
    </div>

    <div class="popup-right">
      <div class="popup-section">
        <select v-model="pop.selectedPostId">
          <!-- &#160;&#160; is used because duplicate space characters are usually removed by the browser. -->
          <option v-for="post in pop.posts" :key="post.id" :value="post.id">
            {{ post.name }} &#160;-&#160; {{ getPostInfoSummary(post) }}
          </option>
        </select>
      </div>

      <div class="popup-section image-choice">
        <div v-if="pop.selectedPost.chosenContentUrl" class="section-row">
          <span>Importing an image you chose.</span>
          <button @click="usePageImage">Use the page's image</button>
        </div>
        <button v-if="!imageChoiceOpen" @click="openImageChoice">Choose another image</button>
        <template v-else>
          <div class="section-row">
            <label for="image-choice-list" class="section-label">Images on the page</label>
            <div v-if="imageOptions.length" style="display: flex; gap: 5px">
              <select id="image-choice-list" v-model="listedImage">
                <option v-for="image in imageOptions" :key="image.url" :value="image.url">
                  {{ imageLabel(image) }}
                </option>
              </select>
              <button :disabled="imageChoiceBusy || !listedImage" @click="useListedImage">Use this image</button>
            </div>
            <span v-else id="image-choice-list">No other images found on the page.</span>
          </div>
          <div class="section-row">
            <label for="image-choice-address" class="section-label">Image address</label>
            <div style="display: flex; gap: 5px">
              <input
                id="image-choice-address"
                v-model="typedImageAddress"
                type="url"
                placeholder="https://…"
                @keydown.enter.prevent="useTypedImage"
              />
              <button :disabled="imageChoiceBusy" @click="useTypedImage">Use this address</button>
            </div>
          </div>
        </template>
        <div v-if="imageChoiceError" class="bg-danger image-choice-error" role="alert">{{ imageChoiceError }}</div>
      </div>

      <div class="popup-section">
        <div style="display: flex; gap: 5px">
          <button v-if="!cfg.autoSearchSimilar" class="primary" @click="clickFindSimilar">Find similar</button>
          <button class="primary full" @click="upload()">{{ retrying ? "Check and retry" : "Import" }}</button>
          <!-- TODO: Add button to open this popup in fullscreen. -->
        </div>
      </div>

      <div class="popup-section">
        <PostContentDisplay
          :content-url="pop.selectedPost.contentUrl"
          :content-type="pop.selectedPost.contentType"
          @on-resolution-loaded="onResolutionLoaded"
        />
      </div>
    </div>
  </div>

  <div v-else class="p-3 flex items-center gap-3">
    <span>No content found</span>
    <font-awesome-icon icon="fa-solid fa-cog" class="cursor-pointer" @click="openOptionsPage" />
  </div>
</template>

<style scoped lang="scss">
.popup-left {
  flex: 1 0 300px;
}

.popup-right {
  flex: 1 1 auto;
}

.has-merge-button {
  display: flex;
  justify-content: space-between;
}
</style>
