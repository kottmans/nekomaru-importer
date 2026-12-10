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
import { describeCategoryProgress } from "~/tagCategories";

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

const searchError = (description: string) => ({ name: "SearchError", title: "Search error", description });
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * One regular expression per alternative in an anonymous tag query, parsed as the server
 * parses it (server/szurubooru/search/parser.py and configs/util.py): the query is
 * lowercased; an unescaped leading `-` negates, an unescaped `:` makes a named token,
 * unescaped `,` separates alternatives, an unescaped `..` makes a range, which tag names
 * reject, and an unescaped `*` is a wildcard. A backslash escapes one of `*\:-.,`.
 */
function parseTagQuery(query: string): RegExp[] {
  const text = query.toLowerCase();
  if (/\s/.test(text) || text.startsWith("-") || /(?<!\\):/.test(text)) {
    throw searchError(`Not a single list of tag names: ${text}`);
  }
  return text.split(/(?<!\\),/).map((term) => {
    if (/(?<!\\)\.(?<!\\)\./.test(term)) {
      throw searchError("Ranged criterion is invalid in this context. Did you forget to escape the dots?");
    }
    let pattern = "";
    for (let i = 0; i < term.length; i++) {
      let char = term[i];
      if (char == "\\") {
        char = term[++i];
        if (char === undefined || !"*\\:-.,".includes(char)) {
          throw searchError("Unknown escape sequence");
        }
        pattern += escapeRegExp(char);
      } else {
        pattern += char == "*" ? ".*" : escapeRegExp(char);
      }
    }
    return new RegExp(`^${pattern}$`, "i");
  });
}

/**
 * An instance with tag categories and full, versioned tags. Tag search follows the
 * server's query syntax, orders by first name and enforces the server's page limit.
 */
class FakeInstance {
  categories: TagCategory[] = ["general", "artist", "character", "copyright", "circle"].map((name) => ({
    name,
    version: 1,
    color: "#000000",
    usages: 0,
    default: name == "general",
  }));
  tags: Tag[] = [];
  postTags: MicroTag[] = [];

  createPost = vi.fn(async () => ({ id: POST_ID, tags: this.postTags }));
  getTagCategories = vi.fn(async () => ({ results: this.categories.map((x) => ({ ...x })) }));
  getTags = vi.fn(async (query: string, offset = 0, limit = 100) => {
    const terms = parseTagQuery(query);
    const matches = this.tags
      .filter((t) => t.names.some((n) => terms.some((term) => term.test(n))))
      .sort((a, b) => a.names[0].localeCompare(b.names[0]));
    const results = matches.slice(offset, offset + Math.min(limit, SERVER_PAGE_LIMIT));
    return {
      query,
      offset,
      limit,
      total: matches.length,
      results: results.map((t) => ({ ...t, names: [...t.names] })),
    };
  });
  updateTag = vi.fn(async (tag: Tag) => {
    const stored = this.find(tag.names[0]);
    if (!stored || stored.version != tag.version) {
      throw { name: "IntegrityError", title: "Integrity violation", description: "Someone else modified this." };
    }
    stored.category = tag.category;
    stored.version++;
    return { ...stored };
  });
  getPools = vi.fn(async () => ({ query: "", offset: 0, limit: 1, total: 0, results: [] }));
  createPool = vi.fn(async () => ({}));

  /** A tag stored on the instance, not on the post. */
  storeTag(names: string[], category: string, version = 1) {
    this.tags.push({
      names,
      category,
      usages: 1,
      version,
      creationTime: new Date(0),
      suggestions: [],
      implications: [],
    });
  }

  /** A tag the post response lists in `postCategory`, stored with `storedCategory`. */
  addTag(name: string, postCategory: string, storedCategory = postCategory, version = 1) {
    this.postTags.push({ names: [name], category: postCategory, usages: 1 });
    this.storeTag([name], storedCategory, version);
  }

  /** The tag with this name, as the server resolves `tag/<name>`. */
  find(name: string) {
    return this.tags.find((t) => t.names.some((n) => n.toLowerCase() == name.toLowerCase()));
  }

  storedCategory(name: string) {
    return this.find(name)?.category;
  }

  setDefaultCategory(name: string) {
    if (!this.categories.some((x) => x.name == name)) {
      this.categories.push({ name, version: 1, color: "#000000", usages: 0, default: false });
    }
    this.categories.forEach((x) => (x.default = x.name == name));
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

const typed = (category: string, ...names: string[]) => names.map((name) => new TagDetails([name], category));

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

/** The lines the category step logs. */
const categoryLog = () =>
  consoleOutput.filter((line) => line.startsWith("Couldn't set tag categories") || line.startsWith("Not adding the"));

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

  it("leaves tags alone when the default category changes during the upload", async () => {
    instance.addTag("some_artist", "general");
    // The first read plans against "general"; by the next read the default is "unsorted".
    const read = instance.getTagCategories.getMockImplementation()!;
    instance.getTagCategories.mockImplementationOnce(async () => {
      const result = await read();
      instance.setDefaultCategory("unsorted");
      return result;
    });

    const info = await upload(scrapedPost(typed("artist", "some_artist")));

    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.storedCategory("some_artist")).toBe("general");
    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, totalChanged: 0 });
    expect(categoryLog()).toEqual([
      "Not adding the 'artist' category to the tag 'some_artist' because the tag or the instance's categories changed during the upload.",
    ]);
  });

  it("follows a default category renamed during the upload", async () => {
    instance.addTag("some_artist", "general");
    const read = instance.getTagCategories.getMockImplementation()!;
    instance.getTagCategories.mockImplementationOnce(async () => {
      const result = await read();
      instance.categories.find((x) => x.name == "general")!.name = "misc";
      instance.find("some_artist")!.category = "misc";
      return result;
    });

    const info = await upload(scrapedPost(typed("artist", "some_artist")));

    expect(instance.storedCategory("some_artist")).toBe("artist");
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, totalChanged: 1 });
  });

  it("does not write to another tag that has taken a name the post listed", async () => {
    // The post listed old_name; it has since been merged into other_tag, which kept the
    // name as an alias. The lookup by name now finds other_tag, which the post never had.
    instance.postTags.push({ names: ["old_name"], category: "general", usages: 1 });
    instance.storeTag(["other_tag", "old_name"], "general", 4);

    const info = await upload(scrapedPost(typed("artist", "old_name")));

    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.storedCategory("other_tag")).toBe("general");
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, totalChanged: 0 });
  });

  it("finds tag names containing search syntax exactly", async () => {
    const names = ["re:zero", "k-on!", "...", "-leading_dash", "star*name", "comma,name", "back\\slash", "dr._slump"];
    names.forEach((name) => instance.addTag(name, "general"));
    // Tags a wildcard or a range would also match: more than one page of them.
    for (let i = 0; i < 150; i++) {
      instance.storeTag([`star${i}name`], "general");
    }

    const info = await upload(scrapedPost(typed("copyright", ...names)));

    expect(names.filter((name) => instance.storedCategory(name) != "copyright")).toEqual([]);
    expect(instance.tags.filter((t) => t.names[0].startsWith("star") && t.category != "general")).toHaveLength(1);
    expect(instance.updateTag).toHaveBeenCalledTimes(names.length);
    expect(instance.getTags.mock.calls.map(([, offset]) => offset)).toEqual([0]);
    expect(info.updateTagsState).toEqual({ total: names.length, current: names.length, totalChanged: names.length });
  });

  it("moves every planned tag when the plan is larger than one page of results", async () => {
    const names = Array.from({ length: 101 }, (_, i) => `artist_${String(i).padStart(3, "0")}`);
    names.forEach((name) => instance.addTag(name, "general"));

    const info = await upload(scrapedPost(typed("artist", ...names)));

    expect(instance.updateTag).toHaveBeenCalledTimes(101);
    expect(names.filter((name) => instance.storedCategory(name) != "artist")).toEqual([]);
    expect(instance.getTags).toHaveBeenCalledTimes(3);
    for (const [, offset, limit] of instance.getTags.mock.calls) {
      expect(offset).toBe(0);
      expect(limit).toBeLessThanOrEqual(SERVER_PAGE_LIMIT);
    }
    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({ total: 101, current: 101, totalChanged: 101 });
  });

  it("counts and writes each planned tag once when a response repeats a tag", async () => {
    instance.addTag("some_artist", "general");
    instance.addTag("some_character", "general");
    const search = instance.getTags.getMockImplementation()!;
    instance.getTags.mockImplementation(async (...args) => {
      const page = await search(...args);
      return { ...page, total: page.total * 2, results: [...page.results, ...page.results.map((t) => ({ ...t }))] };
    });

    const info = await upload(
      scrapedPost([...typed("artist", "some_artist"), ...typed("character", "some_character")]),
    );

    expect(instance.updateTag).toHaveBeenCalledTimes(2);
    expect(info.updateTagsState).toEqual({ total: 2, current: 2, totalChanged: 2 });
    expect(ext.infos.every((x) => (x.updateTagsState?.current ?? 0) <= (x.updateTagsState?.total ?? 0))).toBe(true);
  });

  it("finishes with a clear state when no planned tag is found", async () => {
    // The post listed the tag, but it was deleted before the lookup.
    instance.postTags.push({ names: ["deleted_tag"], category: "general", usages: 1 });

    const info = await upload(scrapedPost(typed("artist", "deleted_tag")));

    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, totalChanged: 0 });
    expect(describeCategoryProgress(info.updateTagsState)).toEqual({
      note: "Left 1 tag unchanged because it changed on the instance during the upload",
    });
  });

  it("keeps the post uploaded and adds it to its pool when the category lookup fails", async () => {
    instance.addTag("some_artist", "general");
    instance.getTagCategories.mockRejectedValue({
      name: "AuthError",
      title: "Not authorized",
      description: "Insufficient privileges.",
      config: { headers: { Authorization: `Token ${AUTH_TOKEN}` } },
    });

    const info = await upload(scrapedPost(typed("artist", "some_artist"), [new PoolDetails(["some_pool"])]));

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.updateTagsState).toEqual({ total: 0, error: "Insufficient privileges." });
    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
    // The failure is logged in a fixed form, never with the request that failed. (The
    // handler's inherited log of every incoming command is importer T-006.)
    expect(categoryLog()).toEqual(["Couldn't set tag categories (AuthError)."]);
  });

  const unexpectedRejections: [string, unknown][] = [
    ["null", null],
    ["undefined", undefined],
    ["a string", "raw text"],
    ["a named object with no text", { name: "WeirdError", data: { detail: "raw response" } }],
    ["a name that is not an identifier", { name: "Bad name <b>", message: 42 }],
  ];
  for (const [label, rejection] of unexpectedRejections) {
    it(`keeps the post uploaded when the category step rejects with ${label}`, async () => {
      instance.addTag("some_artist", "general");
      instance.getTagCategories.mockImplementation(() => Promise.reject(rejection));

      const info = await upload(scrapedPost(typed("artist", "some_artist"), [new PoolDetails(["some_pool"])]));

      expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
      expect(info.error).toBeUndefined();
      expect(info.updateTagsState).toEqual({ total: 0, error: "The instance returned an unexpected error." });
      expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
      const expectedName = label == "a named object with no text" ? "WeirdError" : "unknown error";
      expect(categoryLog()).toEqual([`Couldn't set tag categories (${expectedName}).`]);
    });
  }

  it("passes on error text as one bounded line and keeps it out of the log", async () => {
    instance.addTag("some_artist", "general");
    const description = `First line\nsecond line\twith diagnostic ${"x".repeat(300)}`;
    instance.getTagCategories.mockRejectedValue({ name: "ServerError", title: "", description });

    const info = await upload(scrapedPost(typed("artist", "some_artist")));

    const error = info.updateTagsState?.error ?? "";
    expect(error.startsWith("First line second line with diagnostic xxx")).toBe(true);
    expect(error).toHaveLength(200);
    expect(categoryLog()).toEqual(["Couldn't set tag categories (ServerError)."]);
  });

  it("reports the writes made before a tag changes between its lookup and its update", async () => {
    instance.addTag("some_artist", "general");
    instance.addTag("some_character", "general");
    // Another client edits some_character after this lookup returns it.
    const search = instance.getTags.getMockImplementation()!;
    instance.getTags.mockImplementation(async (...args) => {
      const page = await search(...args);
      instance.find("some_character")!.version++;
      return page;
    });

    const info = await upload(
      scrapedPost(
        [...typed("artist", "some_artist"), ...typed("character", "some_character")],
        [new PoolDetails(["some_pool"])],
      ),
    );

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.updateTagsState).toEqual({
      total: 2,
      current: 2,
      totalChanged: 1,
      error: "Someone else modified this.",
    });
    expect(instance.storedCategory("some_artist")).toBe("artist");
    expect(instance.storedCategory("some_character")).toBe("general");
    expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
    expect(describeCategoryProgress(info.updateTagsState)).toEqual({
      updated: "Updated 1 tag before the error",
      failed: "Couldn't set tag categories. Someone else modified this.",
    });
  });

  it("still reports a failed post creation as a failed upload", async () => {
    instance.addTag("some_artist", "general");
    instance.createPost.mockRejectedValue({ name: "InvalidPostContentError", title: "", description: "Bad content." });

    const info = await upload(scrapedPost(typed("artist", "some_artist")));

    expect(info).toMatchObject({ state: "error", error: "Bad content." });
    expect(instance.getTagCategories).not.toHaveBeenCalled();
  });

  it("makes no category requests when the option is off", async () => {
    instance.addTag("some_artist", "general");

    const info = await upload(scrapedPost(typed("artist", "some_artist")), false);

    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toBeUndefined();
    expect(instance.getTagCategories).not.toHaveBeenCalled();
    expect(instance.getTags).not.toHaveBeenCalled();
    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.storedCategory("some_artist")).toBe("general");
  });
});
