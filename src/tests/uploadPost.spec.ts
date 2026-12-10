import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MicroTag, Tag, TagCategory } from "~/api/models";
import {
  BrowserCommand,
  PoolDetails,
  PostUploadCommandData,
  PostUploadInfo,
  ScrapedPostDetails,
  SzuruSiteConfig,
  TagDetails,
} from "~/models";

// These tests drive the background page's upload handler through its message listener,
// with the extension APIs and the szurubooru API replaced by in-memory fakes.

const AUTH_TOKEN = "placeholder-token";
const POST_ID = 41;

const ext = vi.hoisted(() => ({
  listener: undefined as ((cmd: unknown) => Promise<unknown>) | undefined,
  infos: [] as PostUploadInfo[],
}));

vi.hoisted(() => {
  const browserFake = {
    runtime: {
      onMessage: {
        addListener: (fn: (cmd: unknown) => Promise<unknown>) => {
          ext.listener = fn;
        },
      },
      sendMessage: async (cmd: { name: string; data: { info: PostUploadInfo } }) => {
        if (cmd.name == "set_post_upload_info") {
          // The handler mutates and resends one object, so record a copy of each message.
          ext.infos.push(JSON.parse(JSON.stringify(cmd.data.info)));
        }
      },
      getURL: (path: string) => path,
    },
    notifications: { onClicked: { addListener: () => undefined }, create: () => undefined, clear: () => undefined },
    tabs: { create: () => undefined },
  };
  (globalThis as Record<string, unknown>).browser = browserFake;
  (globalThis as Record<string, unknown>).__browserFake = browserFake;
});

vi.mock("webextension-polyfill", () => {
  const fake = (globalThis as Record<string, unknown>).__browserFake as Record<string, unknown>;
  return { ...fake, default: fake };
});

const api = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("~/api", () => ({
  default: { createFromConfig: () => api.current },
}));

const SERVER_PAGE_LIMIT = 100;

/** An instance with tag categories and full, versioned tags, enforcing the server's page limit. */
class FakeInstance {
  categories: TagCategory[] = ["general", "artist", "character", "copyright", "circle"].map((name) => ({
    name,
    version: 1,
    color: "#000000",
    usages: 0,
    default: name == "general",
  }));
  tags = new Map<string, Tag>();
  postTags: MicroTag[] = [];

  createPost = vi.fn(async () => ({ id: POST_ID, tags: this.postTags }));
  getTagCategories = vi.fn(async () => ({ results: this.categories }));
  getTags = vi.fn(async (query: string, offset = 0, limit = 100) => {
    const names = query.split(",").map((x) => x.replace(/\\:/g, ":"));
    const matches = [...this.tags.values()].filter((t) => t.names.some((n) => names.includes(n)));
    const results = matches.slice(offset, offset + Math.min(limit, SERVER_PAGE_LIMIT));
    return { query, offset, limit, total: matches.length, results: results.map((t) => ({ ...t })) };
  });
  updateTag = vi.fn(async (tag: Tag) => {
    const stored = this.tags.get(tag.names[0]);
    if (!stored || stored.version != tag.version) {
      throw { name: "IntegrityError", title: "Integrity violation", description: "Someone else modified this." };
    }
    stored.category = tag.category;
    stored.version++;
    return { ...stored };
  });
  getPools = vi.fn(async () => ({ query: "", offset: 0, limit: 1, total: 0, results: [] }));
  createPool = vi.fn(async () => ({}));

  /** A tag the post response lists in `postCategory`, stored with `storedCategory`. */
  addTag(name: string, postCategory: string, storedCategory = postCategory, version = 1) {
    this.postTags.push({ names: [name], category: postCategory, usages: 1 });
    this.tags.set(name, {
      names: [name],
      category: storedCategory,
      usages: 1,
      version,
      creationTime: new Date(0),
      suggestions: [],
      implications: [],
    });
  }

  storedCategory(name: string) {
    return this.tags.get(name)?.category;
  }
}

function scrapedPost(tags: TagDetails[], pools: PoolDetails[] = []): ScrapedPostDetails {
  return {
    id: "scraped-post",
    tags,
    pools,
    instanceSpecificData: {},
    contentUrl: "https://source.example/image.png",
  } as unknown as ScrapedPostDetails;
}

const site = {
  id: "00000000-0000-4000-8000-000000000000",
  domain: "https://booru.example",
  username: "user",
  authToken: AUTH_TOKEN,
} as SzuruSiteConfig;

async function upload(post: ScrapedPostDetails, setTagCategories = true): Promise<PostUploadInfo> {
  ext.infos = [];
  const data = new PostUploadCommandData(post, site, false, setTagCategories);
  await ext.listener?.(new BrowserCommand("upload_post", data));
  return ext.infos[ext.infos.length - 1];
}

let instance: FakeInstance;
let consoleOutput: string[];

beforeAll(async () => {
  await import("~/background/main");
  expect(ext.listener).toBeDefined();
});

beforeEach(() => {
  instance = new FakeInstance();
  api.current = instance;
  consoleOutput = [];
  for (const method of ["log", "dir", "error"] as const) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      consoleOutput.push(args.map((x) => (typeof x == "string" ? x : JSON.stringify(x))).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("uploading a post with typed tags", () => {
  it("keeps a category assigned after the post was created", async () => {
    // The post response still lists both tags in the default category, but someone has
    // since moved some_artist to "circle". The fresh resources have newer versions.
    instance.addTag("some_artist", "general", "circle", 3);
    instance.addTag("some_character", "general", "general", 7);

    const info = await upload(
      scrapedPost([new TagDetails(["some_artist"], "artist"), new TagDetails(["some_character"], "character")]),
    );

    expect(instance.updateTag).toHaveBeenCalledTimes(1);
    expect(instance.updateTag.mock.calls[0][0]).toMatchObject({
      names: ["some_character"],
      category: "character",
      version: 7,
    });
    expect(instance.storedCategory("some_artist")).toBe("circle");
    expect(instance.storedCategory("some_character")).toBe("character");
    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.updateTagsState).toEqual({ total: 2, current: 2, totalChanged: 1 });
  });

  it("moves every planned tag when the plan is larger than one page of results", async () => {
    const names = Array.from({ length: 101 }, (_, i) => `artist_${String(i).padStart(3, "0")}`);
    names.forEach((name) => instance.addTag(name, "general"));

    const info = await upload(scrapedPost(names.map((name) => new TagDetails([name], "artist"))));

    expect(instance.updateTag).toHaveBeenCalledTimes(101);
    expect(names.filter((name) => instance.storedCategory(name) != "artist")).toEqual([]);
    for (const [, offset, limit] of instance.getTags.mock.calls) {
      expect(limit).toBeLessThanOrEqual(SERVER_PAGE_LIMIT);
      expect(offset).toBeGreaterThanOrEqual(0);
    }
    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({ total: 101, current: 101, totalChanged: 101 });
  });

  it("keeps the post uploaded and adds it to its pool when the category lookup fails", async () => {
    instance.addTag("some_artist", "general");
    instance.getTagCategories.mockRejectedValue({
      name: "AuthError",
      title: "Not authorized",
      description: "Insufficient privileges.",
      config: { headers: { Authorization: `Token ${AUTH_TOKEN}` } },
    });

    const info = await upload(
      scrapedPost([new TagDetails(["some_artist"], "artist")], [new PoolDetails(["some_pool"])]),
    );

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.updateTagsState).toEqual({ total: 0, error: "Insufficient privileges." });
    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
    // The failure is logged by its message alone, never with the request that failed. (The
    // handler's inherited log of every incoming command is importer T-006.)
    const categoryLog = consoleOutput.filter((line) => line.includes("tag categories"));
    expect(categoryLog).toEqual(["Couldn't set tag categories: Insufficient privileges."]);
  });

  it("keeps the post uploaded when a tag changes between its lookup and its update", async () => {
    instance.addTag("some_artist", "general");
    instance.addTag("some_character", "general");
    // Another client edits some_artist after this lookup returns it.
    const getTags = instance.getTags.getMockImplementation()!;
    instance.getTags.mockImplementation(async (...args) => {
      const page = await getTags(...args);
      instance.tags.get("some_artist")!.version++;
      return page;
    });

    const info = await upload(
      scrapedPost(
        [new TagDetails(["some_artist"], "artist"), new TagDetails(["some_character"], "character")],
        [new PoolDetails(["some_pool"])],
      ),
    );

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.updateTagsState).toMatchObject({ total: 2, error: "Someone else modified this." });
    expect(instance.storedCategory("some_artist")).toBe("general");
    expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
  });

  it("still reports a failed post creation as a failed upload", async () => {
    instance.addTag("some_artist", "general");
    instance.createPost.mockRejectedValue({ name: "InvalidPostContentError", title: "", description: "Bad content." });

    const info = await upload(scrapedPost([new TagDetails(["some_artist"], "artist")]));

    expect(info).toMatchObject({ state: "error", error: "Bad content." });
    expect(instance.getTagCategories).not.toHaveBeenCalled();
  });

  it("makes no category requests when the option is off", async () => {
    instance.addTag("some_artist", "general");

    const info = await upload(scrapedPost([new TagDetails(["some_artist"], "artist")]), false);

    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toBeUndefined();
    expect(instance.getTagCategories).not.toHaveBeenCalled();
    expect(instance.getTags).not.toHaveBeenCalled();
    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.storedCategory("some_artist")).toBe("general");
  });
});
