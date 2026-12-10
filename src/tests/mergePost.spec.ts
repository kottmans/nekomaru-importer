import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import type { ScrapedPostDetails } from "~/models";
import { cfg, usePopupStore } from "~/stores";
import { applyRecord } from "~/operations";
import MergePost from "~/popup/pages/MergePost.vue";

// The merge editor with the extension APIs and the szurubooru API replaced by fakes. The
// automatic source entries it appends must never include a URL the content was fetched from
// (nekomaru's SEC-001 source rules, importer T-008).

const sent = vi.hoisted(() => ({ commands: [] as { name: string; data: any }[] }));

vi.hoisted(() => {
  const browserFake = {
    runtime: {
      sendMessage: async (cmd: { name: string; data: unknown }) => {
        sent.commands.push(JSON.parse(JSON.stringify(cmd)));
      },
      onMessage: { addListener: () => undefined },
    },
    storage: { local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined } },
  };
  (globalThis as Record<string, unknown>).browser = browserFake;
  (globalThis as Record<string, unknown>).__browserFake = browserFake;
});

vi.mock("webextension-polyfill", () => {
  const fake = (globalThis as Record<string, unknown>).__browserFake as Record<string, unknown>;
  return { ...fake, default: fake };
});

const api = vi.hoisted(() => ({
  existing: undefined as unknown,
  staged: [] as string[],
  stagingFetches: [] as string[],
}));

vi.mock("~/api", () => ({
  default: {
    createFromConfig: () => ({
      getPost: async () => api.existing,
      uploadTempFile: async (
        url: string,
        _mode: unknown,
        onFetch?: (finalUrl: string, redirected: boolean) => void,
      ) => {
        api.staged.push(url);
        for (const finalUrl of api.stagingFetches) onFetch?.(finalUrl, false);
        return { token: "merge-token" };
      },
    }),
  },
}));

const SITE = "00000000-0000-4000-8000-000000000000";
const PAGE = "https://booru.example/posts/7";
const MEDIA = "https://cdn.example/data/abc.png?key=secret";
const EXISTING = "https://artist.example/work/1";

function scraped(source: string, extra: Partial<ScrapedPostDetails> = {}): ScrapedPostDetails {
  return {
    id: "scraped",
    key: "page\nmedia\nname",
    name: "[test] Post",
    tags: [],
    pools: [],
    notes: [],
    contentUrl: MEDIA,
    pageUrl: PAGE,
    rating: "safe",
    source,
    uploadMode: "url",
    instanceSpecificData: { [SITE]: {} },
    // As the constructor records the scraped content URL.
    fetchedUrls: [MEDIA],
    fetchChainIncomplete: false,
    ...extra,
  } as unknown as ScrapedPostDetails;
}

async function openMerge(post: ScrapedPostDetails) {
  const pop = usePopupStore();
  pop.posts.splice(0, pop.posts.length, post);
  pop.selectedPostId = post.id;
  const wrapper = mount(MergePost, {
    props: { siteId: SITE, postId: 12 },
    global: {
      stubs: {
        PopupSection: { template: "<div><slot /></div>" },
        CompactTags: true,
        TagInput: true,
        PostContentDisplay: true,
        FontAwesomeIcon: true,
      },
      mocks: { $router: { back: () => undefined } },
    },
  });
  await flushPromises();
  return { wrapper, pop };
}

async function merge(wrapper: Awaited<ReturnType<typeof openMerge>>["wrapper"]) {
  await wrapper
    .findAll("button")
    .find((b) => b.text() == "Merge changes")!
    .trigger("click");
  await flushPromises();
  const update = sent.commands.find((c) => c.name == "update_post");
  return update?.data.updateRequest as { source?: string; contentToken?: string };
}

beforeEach(() => {
  setActivePinia(createPinia());
  sent.commands = [];
  api.staged = [];
  api.stagingFetches = [];
  api.existing = {
    id: 12,
    version: 3,
    source: EXISTING,
    safety: "safe",
    tags: [],
    contentUrl: "https://booru.example/data/posts/12.png",
    canvasWidth: 10,
    canvasHeight: 10,
  };
  cfg.value.sites = [{ id: SITE, domain: "https://booru.example", username: "user", authToken: "t" }] as never;
  cfg.value.selectedSiteId = SITE;
  cfg.value.merge.appendSource = true;
  cfg.value.merge.addMissingTags = false;
  cfg.value.merge.mergeSafety = false;
});

describe("merging into an existing post (T-008, SEC-001)", () => {
  it("appends the page but never the fetched media URL", async () => {
    const { wrapper } = await openMerge(scraped(`${PAGE}\n${MEDIA}`));

    expect((wrapper.find("textarea").element as HTMLTextAreaElement).value).toBe(`${EXISTING}\n${PAGE}`);
    const request = await merge(wrapper);
    expect(request.source).toBe(`${EXISTING}\n${PAGE}`);
  });

  it("drops a URL the background page fetched while staging, even when keeping the current content", async () => {
    const final = "https://cdn.example/final.png";
    const post = scraped(`${PAGE}\n${final}`, { resolution: [1, 1] });
    const { wrapper, pop } = await openMerge(post);
    // The staged token arrives with what staging fetched (see ~/operations).
    applyRecord(pop.posts, {
      instanceId: SITE,
      postKey: post.key,
      contentToken: "search-token",
      fetchedUrls: [MEDIA, final],
      updatedAt: 1,
      revision: 1,
    });

    const request = await merge(wrapper);

    expect(api.staged).toEqual([]);
    expect(request.contentToken).toBeUndefined();
    expect(request.source).toBe(`${EXISTING}\n${PAGE}`);
  });

  it("drops a URL first fetched when the merge stages the new content", async () => {
    const final = "https://cdn.example/redirected.png";
    api.stagingFetches = [final];
    const { wrapper } = await openMerge(scraped(`${PAGE}\n${final}`));

    const request = await merge(wrapper);

    expect(api.staged).toEqual([MEDIA]);
    expect(request.contentToken).toBe("merge-token");
    expect(request.source).toBe(`${EXISTING}\n${PAGE}`);
  });

  it("keeps sources the user typed and those already on the post", async () => {
    const { wrapper } = await openMerge(scraped(`${PAGE}\n${MEDIA}`));
    await wrapper.find("textarea").setValue(`${EXISTING}\n${PAGE}\nhttps://typed.example/\n${EXISTING}/again`);

    const request = await merge(wrapper);

    expect(request.source).toBe(`${EXISTING}\n${PAGE}\nhttps://typed.example/\n${EXISTING}/again`);
  });

  it("appends nothing automatically when a fetch went through hops it could not see", async () => {
    const { wrapper } = await openMerge(scraped(`${PAGE}\n${MEDIA}`, { fetchChainIncomplete: true }));

    const request = await merge(wrapper);

    expect(request.source).toBeUndefined();
  });
});
