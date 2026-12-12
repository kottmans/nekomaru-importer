import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MicroTag, Tag, TagCategory } from "~/api/models";
import {
  BrowserCommand,
  FindSimilarCommandData,
  GetOperationsCommandData,
  PoolDetails,
  PostUpdateCommandData,
  PostUploadCommandData,
  PostUploadInfo,
  RetryUploadCommandData,
  ScrapedPostDetails,
  SzuruSiteConfig,
  TagDetails,
} from "~/models";
import { describeCategoryProgress } from "~/tagCategories";
import { tagPath } from "~/api/paths";
import { chosenKeyOf, postKeyOf } from "~/operations";
import { chooseImage } from "~/imageChoice";
import { HISTORY_KEY, RESTARTED_MESSAGE, entryId } from "~/history";
import { NOT_STARTED_MESSAGE, UNLISTED_MESSAGE } from "~/background/main";

// These tests drive the background page's upload handler through its message listener,
// with the extension APIs and the szurubooru API replaced by in-memory fakes.

const AUTH_TOKEN = "placeholder-token";
const POST_ID = 41;

const ext = vi.hoisted(() => ({
  listener: undefined as ((cmd: unknown) => Promise<unknown>) | undefined,
  infos: [] as PostUploadInfo[],
  messages: [] as { name: string; data: any }[],
  headersHook: undefined as ((details: unknown) => unknown) | undefined,
  /** What the background page keeps in extension storage (T-013). */
  stored: {} as Record<string, unknown>,
  storageListener: undefined as ((changes: Record<string, unknown>, area: string) => void) | undefined,
  /** While set, every write to storage waits for it. */
  setGate: undefined as Promise<void> | undefined,
  failSet: false,
  failRemove: false,
  /** While set, the history cannot be read from storage. */
  failGet: false,
  /** The notifications the background page showed. */
  notifications: [] as unknown[],
}));

vi.hoisted(() => {
  const browserFake = {
    runtime: {
      onMessage: {
        addListener: (fn: (cmd: unknown) => Promise<unknown>) => {
          ext.listener = fn;
        },
      },
      sendMessage: async (cmd: { name: string; data: { upload?: PostUploadInfo } }) => {
        ext.messages.push(JSON.parse(JSON.stringify(cmd)));
        if (cmd.name == "operation_updated" && cmd.data.upload) {
          // Record a copy of each upload state the background page publishes.
          ext.infos.push(JSON.parse(JSON.stringify(cmd.data.upload)));
        }
      },
      getURL: (path: string) => path,
    },
    notifications: {
      onClicked: { addListener: () => undefined },
      create: (...args: unknown[]) => void ext.notifications.push(JSON.parse(JSON.stringify(args))),
      clear: () => undefined,
    },
    tabs: { create: () => undefined },
    storage: {
      local: {
        get: async (key: string) => {
          if (ext.failGet && key == "history") throw new Error("The storage read failed.");
          return key in ext.stored ? { [key]: JSON.parse(JSON.stringify(ext.stored[key])) } : {};
        },
        set: async (items: Record<string, unknown>) => {
          if (ext.failSet) throw new Error("The storage write failed.");
          if (ext.setGate) await ext.setGate;
          for (const [key, value] of Object.entries(items)) ext.stored[key] = JSON.parse(JSON.stringify(value));
        },
        remove: async (key: string) => {
          if (ext.failRemove) throw new Error("The storage removal failed.");
          delete ext.stored[key];
        },
      },
      onChanged: {
        addListener: (fn: (changes: Record<string, unknown>, area: string) => void) => {
          ext.storageListener = fn;
        },
      },
    },
    // The dev-mode content script loader runs too, because vitest sets import.meta.hot.
    webNavigation: { onCommitted: { addListener: () => undefined } },
    webRequest: {
      onBeforeSendHeaders: {
        addListener: (fn: (details: unknown) => unknown) => {
          ext.headersHook = fn;
        },
      },
    },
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

/** Python's `urllib.parse.unquote`: escapes to UTF-8 bytes, anything else kept. */
function unquote(text: string): string {
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  for (let i = 0; i < text.length;) {
    const hex = text.slice(i + 1, i + 3);
    if (text[i] == "%" && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 3;
    } else {
      const char = String.fromCodePoint(text.codePointAt(i)!);
      bytes.push(...encoder.encode(char));
      i += char.length;
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

const notFound = (name: string) => ({
  name: "TagNotFoundError",
  title: "Not found",
  description: `Tag ${name} not found.`,
});

/**
 * An instance with tag categories and full, versioned tags. `getTag` and `updateTag`
 * resolve a name as the server's `tag/<name>` does: an exact, case-insensitive match on
 * any of a tag's names.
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
  /**
   * How many times the server decodes a tag path: Waitress decodes it once, and upstream
   * szurubooru decodes the route parameter again; nekomaru T-021 decodes it once only.
   */
  pathDecodes = 1;

  /** The name the server looks up for a request to the extension's path for `name`. */
  nameAtPath(name: string) {
    let decoded = tagPath(name).slice("tag/".length);
    for (let i = 0; i < this.pathDecodes; i++) decoded = unquote(decoded);
    return decoded;
  }

  createPost = vi.fn(async (..._args: unknown[]): Promise<Record<string, unknown>> => ({
    id: POST_ID,
    tags: this.postTags,
  }));
  getInfo = vi.fn(async (): Promise<unknown> => ({ config: {} }));
  getTagCategories = vi.fn(async () => ({ results: this.categories.map((x) => ({ ...x })) }));
  getTag = vi.fn(async (name: string): Promise<unknown> => {
    const tag = this.find(this.nameAtPath(name));
    if (!tag) {
      throw notFound(this.nameAtPath(name));
    }
    return { ...tag, names: [...tag.names] };
  });
  getTags = vi.fn(async () => {
    throw new Error("The category step does not search tags.");
  });
  updateTag = vi.fn(async (tag: Tag) => {
    const stored = this.find(this.nameAtPath(tag.names[0]));
    if (!stored || stored.version != tag.version) {
      throw { name: "IntegrityError", title: "Integrity violation", description: "Someone else modified this." };
    }
    stored.category = tag.category;
    stored.version++;
    return { ...stored };
  });
  getPools = vi.fn(async () => ({ query: "", offset: 0, limit: 1, total: 0, results: [] }));
  createPool = vi.fn(async () => ({}));
  updatePost = vi.fn(async () => ({}));
  reverseSearchToken = vi.fn(async (_token: string): Promise<any> => ({ exactPost: undefined, similarPosts: [] }));
  findPostIds = vi.fn(async (_query: string): Promise<number[]> => []);
  uploadTempFile = vi.fn(
    async (
      _url: string,
      _mode: unknown,
      onFetch?: (finalUrl: string, redirected: boolean) => void,
      _fetchHeaders?: Record<string, string>,
    ) => {
      onFetch?.(_url, false);
      return { token: "restaged-token" };
    },
  );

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
    // The background page keeps operations by key; each test's post has its own.
    key: `post-${Math.random()}`,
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
  ext.messages = [];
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
  ext.setGate = undefined;
  ext.failSet = false;
  ext.failRemove = false;
  ext.failGet = false;
  ext.notifications = [];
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
      scrapedPost([...typed("artist", "some_artist"), ...typed("character", "some_character")]),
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
    expect(info.updateTagsState).toEqual({ total: 2, current: 2, unchanged: 1, totalChanged: 1 });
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
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 1, totalChanged: 0 });
    expect(categoryLog()).toEqual([
      "Not adding the 'artist' category to the tag 'some_artist' because its category or the instance's categories changed during the upload.",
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
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 0, totalChanged: 1 });
  });

  it("does not write to another tag that has taken a name the post listed", async () => {
    // The post listed old_name; it has since been merged into other_tag, which kept the
    // name as an alias. Fetching old_name now returns other_tag, which the post never had.
    instance.postTags.push({ names: ["old_name"], category: "general", usages: 1 });
    instance.storeTag(["other_tag", "old_name"], "general", 4);

    const info = await upload(scrapedPost(typed("artist", "old_name")));

    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.storedCategory("other_tag")).toBe("general");
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 1, totalChanged: 0 });
    expect(categoryLog()).toEqual([
      "Not adding the 'artist' category to the tag 'old_name' because its names changed on the instance during the upload.",
    ]);
  });

  it("fetches every tag by its literal name, whatever characters it contains", async () => {
    const names = [
      "ends_with\\",
      "next_tag",
      "(--wildcard--)",
      "re:zero",
      "...",
      "-leading_dash",
      "star*name",
      "comma,name",
      "100%",
      "fate/stay_night",
    ];
    names.forEach((name) => instance.addTag(name, "general"));
    for (let i = 0; i < 150; i++) {
      instance.storeTag([`star${i}name`], "general");
    }

    const info = await upload(scrapedPost(typed("copyright", ...names)));

    expect(instance.getTag.mock.calls.map(([name]) => name)).toEqual(names);
    expect(instance.getTags).not.toHaveBeenCalled();
    expect(names.filter((name) => instance.storedCategory(name) != "copyright")).toEqual([]);
    expect(instance.tags.filter((t) => t.category != "general")).toHaveLength(names.length);
    expect(info.updateTagsState).toEqual({
      total: names.length,
      current: names.length,
      unchanged: 0,
      totalChanged: names.length,
    });
  });

  it("leaves a tag named . or .. alone and carries on", async () => {
    ["..", ".", "some_artist"].forEach((name) => instance.addTag(name, "general"));

    const info = await upload(scrapedPost(typed("artist", "..", ".", "some_artist")));

    expect(instance.getTag.mock.calls.map(([name]) => name)).toEqual(["some_artist"]);
    expect(instance.storedCategory("..")).toBe("general");
    expect(instance.storedCategory("some_artist")).toBe("artist");
    expect(info.updateTagsState).toEqual({ total: 3, current: 3, unchanged: 2, totalChanged: 1 });
  });

  describe("names holding a percent escape (T-009)", () => {
    it("categorizes them on an instance that decodes the path once", async () => {
      instance.addTag("sample%20tag", "general");

      const info = await upload(scrapedPost(typed("artist", "sample%20tag")));

      expect(instance.storedCategory("sample%20tag")).toBe("artist");
      expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 0, totalChanged: 1 });
    });

    it("reports them as unaddressable, not missing, on an instance that decodes it twice", async () => {
      instance.pathDecodes = 2;
      instance.addTag("sample%20tag", "general");

      const info = await upload(scrapedPost(typed("artist", "sample%20tag")));

      expect(instance.updateTag).not.toHaveBeenCalled();
      expect(instance.storedCategory("sample%20tag")).toBe("general");
      expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 1, totalChanged: 0 });
      expect(categoryLog()).toEqual([
        "Not adding the 'artist' category to the tag 'sample%20tag' because the instance cannot look up its name in a request path.",
      ]);
    });

    it("leaves alone the other tag that a twice-decoded name reaches", async () => {
      instance.pathDecodes = 2;
      instance.addTag("x%41", "general");
      instance.storeTag(["xA"], "general");

      const info = await upload(scrapedPost(typed("artist", "x%41")));

      expect(instance.updateTag).not.toHaveBeenCalled();
      expect(instance.storedCategory("xA")).toBe("general");
      expect(info.updateTagsState).toMatchObject({ unchanged: 1, totalChanged: 0 });
      expect(categoryLog()).toEqual([
        "Not adding the 'artist' category to the tag 'x%41' because the instance cannot look up its name in a request path.",
      ]);
    });

    it("still categorizes a percent sign without an escape on either instance", async () => {
      instance.pathDecodes = 2;
      instance.addTag("100%", "general");

      await upload(scrapedPost(typed("artist", "100%")));

      expect(instance.storedCategory("100%")).toBe("artist");
    });
  });

  it("moves every planned tag when there are more than one page of them", async () => {
    const names = Array.from({ length: 101 }, (_, i) => `artist_${String(i).padStart(3, "0")}`);
    names.forEach((name) => instance.addTag(name, "general"));

    const info = await upload(scrapedPost(typed("artist", ...names)));

    expect(instance.getTag).toHaveBeenCalledTimes(101);
    expect(instance.updateTag).toHaveBeenCalledTimes(101);
    expect(names.filter((name) => instance.storedCategory(name) != "artist")).toEqual([]);
    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({ total: 101, current: 101, unchanged: 0, totalChanged: 101 });
    expect(ext.infos.every((x) => (x.updateTagsState?.current ?? 0) <= (x.updateTagsState?.total ?? 0))).toBe(true);
  });

  it("finishes with a clear state when a planned tag no longer exists", async () => {
    // The post listed the tag, but it was deleted before the fetch.
    instance.postTags.push({ names: ["deleted_tag"], category: "general", usages: 1 });

    const info = await upload(scrapedPost(typed("artist", "deleted_tag")));

    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 1, totalChanged: 0 });
    expect(describeCategoryProgress(info.updateTagsState)).toEqual({ note: "Left 1 tag unchanged" });
    expect(categoryLog()).toEqual([
      "Not adding the 'artist' category to the tag 'deleted_tag' because the instance no longer has a tag by that name.",
    ]);
  });

  it("does not write when the fetch returns something other than a tag", async () => {
    instance.addTag("some_artist", "general");
    instance.getTag.mockResolvedValue({ query: "", results: [] });

    const info = await upload(scrapedPost(typed("artist", "some_artist")));

    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(info.updateTagsState).toEqual({ total: 1, current: 1, unchanged: 1, totalChanged: 0 });
  });

  // IMPORT-001 hypothesis H3 (T-005), fixed by T-011: steps after creation never fail it.
  it("keeps the post uploaded when adding it to a pool fails afterwards", async () => {
    instance.getPools.mockRejectedValueOnce({ name: "ServerError", title: "", description: "Pool lookup failed." });

    const info = await upload(scrapedPost([], [new PoolDetails(["first_pool"]), new PoolDetails(["second_pool"])]));

    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.poolsError).toBe("Couldn't add the post to the pool 'first_pool': Pool lookup failed.");
    // The next pool is still tried.
    expect(instance.createPool).toHaveBeenCalledWith("second_pool", "default", [POST_ID]);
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
    // The failure is logged in a fixed form, never with the request that failed.
    expect(categoryLog()).toEqual(["Couldn't set tag categories (AuthError)."]);
  });

  let nameReads = 0;
  const unexpectedRejections: [string, unknown, string][] = [
    ["null", null, "unknown error"],
    ["undefined", undefined, "unknown error"],
    ["a string", "raw text", "unknown error"],
    ["a named object with no text", { name: "WeirdError", data: { detail: "raw response" } }, "WeirdError"],
    ["a name that is not an identifier", { name: "Bad name <b>", message: 42 }, "unknown error"],
    ["a description of control characters only", { name: "ServerError", description: "\u0000\u0007\n" }, "ServerError"],
    [
      "a name that changes after it is checked",
      {
        get name() {
          return nameReads++ == 0 ? "AuthError" : { toString: () => "Auth\nError" };
        },
      },
      "AuthError",
    ],
    [
      "fields that cannot become strings",
      {
        name: {
          toString() {
            throw new Error("no string");
          },
        },
        description: {
          toString() {
            throw new Error("no string");
          },
        },
      },
      "unknown error",
    ],
  ];
  for (const [label, rejection, logName] of unexpectedRejections) {
    it(`keeps the post uploaded when the category step rejects with ${label}`, async () => {
      nameReads = 0;
      instance.addTag("some_artist", "general");
      instance.getTagCategories.mockImplementation(() => Promise.reject(rejection));

      const info = await upload(scrapedPost(typed("artist", "some_artist"), [new PoolDetails(["some_pool"])]));

      expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
      expect(info.error).toBeUndefined();
      expect(info.updateTagsState).toEqual({ total: 0, error: "The instance returned an unexpected error." });
      expect(describeCategoryProgress(info.updateTagsState).failed).toBe(
        "Couldn't set tag categories. The instance returned an unexpected error.",
      );
      expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
      expect(categoryLog()).toEqual([`Couldn't set tag categories (${logName}).`]);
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

  it("reports what was done before a tag changes between its fetch and its update", async () => {
    instance.postTags.push({ names: ["deleted_tag"], category: "general", usages: 1 });
    instance.addTag("some_artist", "general");
    instance.addTag("some_character", "general");
    // Another client edits some_character after this fetch returns it.
    const fetch = instance.getTag.getMockImplementation()!;
    instance.getTag.mockImplementation(async (name) => {
      const tag = await fetch(name);
      if (name == "some_character") {
        instance.find("some_character")!.version++;
      }
      return tag;
    });

    const info = await upload(
      scrapedPost(
        [...typed("artist", "deleted_tag", "some_artist"), ...typed("character", "some_character")],
        [new PoolDetails(["some_pool"])],
      ),
    );

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(info.error).toBeUndefined();
    expect(info.updateTagsState).toEqual({
      total: 3,
      current: 3,
      unchanged: 1,
      totalChanged: 1,
      error: "Someone else modified this.",
    });
    expect(instance.storedCategory("some_artist")).toBe("artist");
    expect(instance.storedCategory("some_character")).toBe("general");
    expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
    expect(describeCategoryProgress(info.updateTagsState)).toEqual({
      updated: "Updated 1 tag before the error",
      failed: "Couldn't set tag categories. Someone else modified this.",
      note: "Left 1 tag unchanged",
    });
  });

  it("treats a failed tag fetch other than not found as the step's failure", async () => {
    instance.addTag("some_artist", "general");
    instance.addTag("some_character", "general");
    const fetch = instance.getTag.getMockImplementation()!;
    instance.getTag.mockImplementation(async (name) => {
      if (name == "some_character") {
        throw { name: "AuthError", title: "", description: "Insufficient privileges." };
      }
      return fetch(name);
    });

    const info = await upload(
      scrapedPost(
        [...typed("artist", "some_artist"), ...typed("character", "some_character")],
        [new PoolDetails(["some_pool"])],
      ),
    );

    expect(info.state).toBe("uploaded");
    expect(info.updateTagsState).toEqual({
      total: 2,
      current: 2,
      unchanged: 0,
      totalChanged: 1,
      error: "Insufficient privileges.",
    });
    expect(instance.createPool).toHaveBeenCalledWith("some_pool", "default", [POST_ID]);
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
    expect(instance.getTag).not.toHaveBeenCalled();
    expect(instance.updateTag).not.toHaveBeenCalled();
    expect(instance.storedCategory("some_artist")).toBe("general");
  });

  const ENCODED = btoa(`user:${AUTH_TOKEN}`);
  const leaked = () => consoleOutput.some((line) => line.includes(AUTH_TOKEN) || line.includes(ENCODED));
  const networkFailure = () => ({
    isAxiosError: true,
    name: "AxiosError",
    code: "ERR_NETWORK",
    message: "Network Error",
    config: {
      method: "post",
      url: "https://booru.example/api/posts",
      headers: { Authorization: `Token ${ENCODED}` },
    },
  });

  it("never writes the auth token to the console on a successful upload", async () => {
    instance.addTag("some_artist", "general");

    const info = await upload(scrapedPost(typed("artist", "some_artist")));

    expect(info.state).toBe("uploaded");
    expect(consoleOutput).toContain("Background received message: upload_post");
    expect(leaked()).toBe(false);
  });

  it("never writes the auth token to the console when a request fails without a server error", async () => {
    instance.createPost.mockRejectedValue(networkFailure());

    const info = await upload(scrapedPost([]));

    expect(info).toMatchObject({ state: "error", error: "Network Error" });
    expect(consoleOutput).toContain("Couldn't upload post: POST https://booru.example/api/posts failed: ERR_NETWORK");
    expect(leaked()).toBe(false);
  });

  it("never writes the auth token to the console when a post update fails", async () => {
    instance.updatePost.mockRejectedValue({ ...networkFailure(), response: { status: 502, data: "<html></html>" } });

    await ext.listener?.(
      new BrowserCommand("update_post", new PostUpdateCommandData(7, { version: 1 } as never, site)),
    );

    expect(consoleOutput).toContain("Background received message: update_post");
    expect(consoleOutput).toContain("Couldn't update post: POST https://booru.example/api/posts failed: HTTP 502");
    expect(leaked()).toBe(false);
  });

  it("never writes an instance's error text to the console, but shows it in the popup", async () => {
    const MARKER = "synthetic-description-marker";
    const echo = (name: string) => ({ name, title: `Title ${MARKER}`, description: `Echoed ${MARKER}` });
    instance.createPost.mockRejectedValueOnce(echo("ServerError"));
    const failed = await upload(scrapedPost([]));
    instance.getPools.mockRejectedValue(echo("PoolError"));
    const pooled = await upload(scrapedPost([], [new PoolDetails(["some_pool"])]));
    instance.reverseSearchToken.mockRejectedValue(echo("SearchError"));
    const searched = await ext.listener?.(
      new BrowserCommand("find_similar", new FindSimilarCommandData(scrapedPost([]), site)),
    );
    instance.updatePost.mockRejectedValue(echo("UpdateError"));
    await ext.listener?.(
      new BrowserCommand("update_post", new PostUpdateCommandData(7, { version: 1 } as never, site)),
    );

    expect(failed).toMatchObject({ state: "error", error: `Echoed ${MARKER}` });
    expect(pooled.poolsError).toContain(MARKER);
    expect(searched).toMatchObject({ similar: { state: "error", error: `Echoed ${MARKER}` } });
    expect(consoleOutput).toEqual(
      expect.arrayContaining([
        "Couldn't upload post: ServerError",
        "Couldn't add the post to a pool: PoolError",
        "Couldn't reverse search: SearchError",
        "Couldn't update post: UpdateError",
      ]),
    );
    expect(consoleOutput.filter((line) => line.includes(MARKER))).toEqual([]);
  });

  describe("against an instance that imports tags (T-008)", () => {
    const scraped = () => [...typed("artist", "some_artist"), new TagDetails(["solo"])];

    it("sends the scraped tags with their types and skips its own category step", async () => {
      instance.addTag("some_artist", "general");
      instance.getInfo.mockResolvedValue({ config: { importTags: true } });
      instance.createPost.mockResolvedValue({
        id: POST_ID,
        tags: instance.postTags,
        tagImport: {
          enabled: true,
          created: ["solo"],
          categorized: ["some_artist"],
          leftInDefault: ["solo"],
          merged: [],
          rejected: [],
        },
      });

      const info = await upload(scrapedPost(scraped()));

      const options = instance.createPost.mock.calls[0][2] as Record<string, unknown>;
      expect(options).toEqual({ tagTypes: { some_artist: "artist", solo: null }, source: "" });
      expect(instance.getTagCategories).not.toHaveBeenCalled();
      expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
      expect(info.tagImport).toEqual({
        created: ["solo"],
        categorized: ["some_artist"],
        leftInDefault: ["solo"],
        merged: [],
        rejected: [],
      });
      expect(info.updateTagsState).toBeUndefined();
    });

    it("sends no scraped tags when the instance turned tag import off", async () => {
      instance.addTag("some_artist", "general");
      instance.getInfo.mockResolvedValue({ config: { importTags: false } });

      const info = await upload(scrapedPost(scraped()));

      expect(instance.createPost.mock.calls[0][2]).toEqual({ withTags: false, source: "" });
      expect(instance.getTagCategories).not.toHaveBeenCalled();
      expect(info.state).toBe("uploaded");
      expect(info.tagImport).toBeUndefined();
    });

    it("categorizes as before when the instance lacks the feature", async () => {
      instance.addTag("some_artist", "general");

      const info = await upload(scrapedPost(scraped()));

      expect(instance.createPost.mock.calls[0][2]).toEqual({ source: "" });
      expect(instance.getTagCategories).toHaveBeenCalled();
      expect(info.updateTagsState).toMatchObject({ total: 1, totalChanged: 1 });
    });

    it("sends no scraped tags and says so when the setting cannot be read", async () => {
      instance.addTag("some_artist", "general");
      instance.getInfo.mockRejectedValue(new Error("Network Error"));

      const info = await upload(scrapedPost(scraped()));

      expect(instance.createPost.mock.calls[0][2]).toEqual({ withTags: false, source: "" });
      expect(instance.getTagCategories).not.toHaveBeenCalled();
      expect(info.state).toBe("uploaded");
      expect(info.tagImportUnknown).toBe(true);
    });
  });
});

describe("addresses kept out of the console and notifications (T-016)", () => {
  it("shows the post and the site in the notification, and logs no address", async () => {
    const media = "https://cdn.example/image.png?sig=NotifySecretN";
    const post = Object.assign(scrapedPost([]), {
      name: "[danbooru] Post 7",
      uploadMode: "content",
      contentUrl: media,
      pageUrl: "https://danbooru.donmai.us/posts/7?q=PageSecretP",
      source: "https://danbooru.donmai.us/posts/7?q=PageSecretP",
    });
    instance.uploadTempFile.mockImplementationOnce(async (_url, _mode, onFetch) => {
      onFetch?.("https://cdn2.example/final.png?sig=FinalSecretF", true);
      return { token: "a-token" };
    });

    ext.infos = [];
    await ext.listener?.(new BrowserCommand("upload_post", new PostUploadCommandData(post, site, true)));
    await ext.listener?.(new BrowserCommand("find_similar", new FindSimilarCommandData(post, site)));

    expect(ext.infos.at(-1)).toMatchObject({ state: "uploaded" });
    expect(ext.notifications).toHaveLength(1);
    expect(JSON.stringify(ext.notifications)).toContain(`Uploaded post ${POST_ID} from danbooru.`);
    for (const text of [JSON.stringify(ext.notifications), consoleOutput.join("\n")]) {
      expect(text).not.toMatch(/cdn\.example|cdn2\.example|NotifySecret|FinalSecret|PageSecret|danbooru\.donmai/);
    }
  });
});

describe("sending a post's source (T-008, SEC-001)", () => {
  const PAGE = "https://booru.example/posts/7";
  const MEDIA = "https://cdn.example/data/abc.png?key=secret";

  function post(source: string, contentUrl = MEDIA, extra: Partial<ScrapedPostDetails> = {}) {
    return Object.assign(scrapedPost([]), { source, contentUrl, fetchedUrls: [contentUrl], ...extra });
  }
  const sentSource = (call = 0) => (instance.createPost.mock.calls[call][2] as { source: string }).source;

  it("drops the source when the page is also the media URL", async () => {
    const info = await upload(post(MEDIA));

    expect(info.state).toBe("uploaded");
    expect(sentSource()).toBe("");
  });

  it("keeps the other entries of a multi-entry source and drops the fetched one", async () => {
    await upload(post(`${PAGE}\nHTTPS://CDN.EXAMPLE:443/data/abc.png?key=secret\nhttps://artist.example/`));

    expect(sentSource()).toBe(`${PAGE}\nhttps://artist.example/`);
  });

  it("keeps the page when the media came from elsewhere", async () => {
    await upload(post(PAGE));

    expect(sentSource()).toBe(PAGE);
  });

  it("sends no source when a fetch was redirected through hops it could not see", async () => {
    await upload(post(PAGE, MEDIA, { fetchChainIncomplete: true }));

    expect(sentSource()).toBe("");
  });

  it("still drops a URL fetched earlier after the content URL changed", async () => {
    const original = "https://cdn.example/sample.jpg";
    await upload(post(`${PAGE}\n${original}`, MEDIA, { fetchedUrls: [original, MEDIA] }));

    expect(sentSource()).toBe(PAGE);
  });

  it("drops the content URL the server fetches itself when no file was staged", async () => {
    await upload(post(`${PAGE}\n${MEDIA}`, MEDIA, { fetchedUrls: [] }));

    expect(instance.createPost.mock.calls[0][1]).toBeUndefined();
    expect(sentSource()).toBe(PAGE);
  });

  /** Stage the post's file in the background page, as Find Similar does, and forget the calls. */
  async function stageInBackground(p: ScrapedPostDetails, fetched: string[] = [p.contentUrl]) {
    instance.uploadTempFile.mockImplementationOnce(async (_url, _mode, onFetch) => {
      for (const url of fetched) onFetch?.(url, false);
      return { token: "staged-token" };
    });
    await ext.listener?.(new BrowserCommand("find_similar", new FindSimilarCommandData(p, site)));
    instance.uploadTempFile.mockClear();
    instance.reverseSearchToken.mockClear();
  }

  it("sends the staged token and filters by what was fetched for it", async () => {
    const final = "https://cdn.example/final.png";
    const staged = post(`${PAGE}\n${MEDIA}\n${final}`, MEDIA, { fetchedUrls: [] });
    await stageInBackground(staged, [MEDIA, final]);

    await upload(staged);

    expect(instance.uploadTempFile).not.toHaveBeenCalled();
    expect(instance.createPost.mock.calls[0][1]).toBe("staged-token");
    expect(sentSource()).toBe(PAGE);
  });

  describe("never reusing a token without what was fetched for it", () => {
    const popupToken = (p: ScrapedPostDetails) => {
      p.instanceSpecificData = { [site.id]: { contentToken: "popup-token" } } as never;
      return p;
    };

    it("stages content again instead of using the popup's token", async () => {
      const p = popupToken(post(`${PAGE}\n${MEDIA}`, MEDIA, { fetchedUrls: [], uploadMode: "content" }));

      await upload(p);

      expect(instance.uploadTempFile).toHaveBeenCalledTimes(1);
      expect(instance.createPost.mock.calls[0][1]).toBe("restaged-token");
      expect(sentSource()).toBe(PAGE);
    });

    it("lets the instance fetch the URL instead of using the popup's token", async () => {
      const p = popupToken(post(`${PAGE}\n${MEDIA}`, MEDIA, { fetchedUrls: [] }));

      await upload(p);

      expect(instance.uploadTempFile).not.toHaveBeenCalled();
      expect(instance.createPost.mock.calls[0][1]).toBeUndefined();
      expect(sentSource()).toBe(PAGE);
    });

    it("counts the URL the instance fetched when it staged the file itself", async () => {
      const p = post(`${PAGE}\n${MEDIA}`, MEDIA, { fetchedUrls: [] });
      // Staging from a URL: the instance fetches it, and the extension sees no response.
      await stageInBackground(p, []);

      await upload(p);

      expect(instance.createPost.mock.calls[0][1]).toBe("staged-token");
      expect(sentSource()).toBe(PAGE);
    });
  });

  describe("when the staged file has expired", () => {
    const expired = { name: "MissingOrExpiredRequiredFileError", title: "", description: "Expired." };
    const staged = async () => {
      const p = post(PAGE);
      await stageInBackground(p);
      return p;
    };

    it("stages the file once more and retries with the new token", async () => {
      const p = await staged();
      instance.createPost.mockRejectedValueOnce(expired);

      const info = await upload(p);

      expect(instance.uploadTempFile).toHaveBeenCalledTimes(1);
      expect(instance.uploadTempFile.mock.calls[0][0]).toBe(MEDIA);
      expect(instance.createPost).toHaveBeenCalledTimes(2);
      expect(instance.createPost.mock.calls[1][1]).toBe("restaged-token");
      expect(sentSource(1)).toBe(PAGE);
      expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    });

    it("sends no source on the retry when the new fetch was redirected", async () => {
      const p = await staged();
      instance.createPost.mockRejectedValueOnce(expired);
      instance.uploadTempFile.mockImplementationOnce(async (url, _mode, onFetch) => {
        onFetch?.("https://elsewhere.example/final.png", true);
        return { token: "restaged-token" };
      });

      await upload(p);

      expect(sentSource(1)).toBe("");
    });

    it("does not loop when the new file expires too", async () => {
      const p = await staged();
      instance.createPost.mockRejectedValue(expired);

      const info = await upload(p);

      expect(instance.uploadTempFile).toHaveBeenCalledTimes(1);
      expect(instance.createPost).toHaveBeenCalledTimes(2);
      expect(info.state).toBe("error");
    });

    it("does not restage on other errors", async () => {
      const p = await staged();
      instance.createPost.mockRejectedValue({ name: "InvalidPostContentError", title: "", description: "Bad." });

      await upload(p);

      expect(instance.uploadTempFile).not.toHaveBeenCalled();
      expect(instance.createPost).toHaveBeenCalledTimes(1);
    });
  });
});

describe("operations kept in the background page (T-011)", () => {
  const send = (name: string, data: unknown) => ext.listener?.(new BrowserCommand(name as never, data)) as Promise<any>;
  const operations = (post: ScrapedPostDetails) =>
    send("get_operations", new GetOperationsCommandData([site.id], [post.key]));

  it("publishes each change under the post's key, and gives it to a popup that asks later", async () => {
    const post = scrapedPost([]);
    const info = await upload(post);

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(ext.messages.every((m) => m.name == "operation_updated" && m.data.postKey == post.key)).toBe(true);
    const records = await operations(post);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ instanceId: site.id, upload: { state: "uploaded", instancePostId: POST_ID } });
    expect(await send("get_operations", new GetOperationsCommandData([site.id], ["another key"]))).toEqual([]);
  });

  for (const [label, error] of [
    [
      "times out",
      { name: "TimeoutError", title: "Timed out", description: "The instance didn't answer within 300 seconds." },
    ],
    [
      "cannot be reached",
      { name: "NetworkError", title: "No connection", description: "The instance could not be reached." },
    ],
    [
      "gets a gateway's answer instead of the instance's",
      {
        name: "GatewayError",
        title: "No answer",
        description: "The instance didn't answer: a gateway in front of it returned HTTP 504.",
      },
    ],
  ] as const) {
    it(`reports an unknown outcome when post creation ${label}`, async () => {
      instance.createPost.mockRejectedValue(error);

      const info = await upload(scrapedPost([]));

      expect(info).toEqual({ state: "unknown", error: error.description });
    });
  }

  it("still reports an instance error as a failed upload", async () => {
    instance.createPost.mockRejectedValue({ name: "ServerError", title: "", description: "Broken." });
    expect(await upload(scrapedPost([]))).toMatchObject({ state: "error", error: "Broken." });
  });

  it("keeps the exact duplicate an upload ran into", async () => {
    instance.createPost.mockRejectedValue({
      name: "PostAlreadyUploadedError",
      title: "",
      description: "Already uploaded.",
      otherPostId: 12,
    });
    const post = scrapedPost([]);

    expect(await upload(post)).toMatchObject({ state: "error" });
    expect((await operations(post))[0].exactPostId).toBe(12);
  });

  describe("the Referer of content fetched here", () => {
    const MARKER = "X-Nekomaru-Referrer-Request";
    const markerOf = (headers?: Record<string, string>) => headers?.[MARKER];
    const hook = (url: string, headers: { name: string; value: string }[]) =>
      ext.headersHook?.({ url, tabId: -1, requestHeaders: headers });
    const contentPost = (referrer: string) =>
      Object.assign(scrapedPost([]), { uploadMode: "content", referrer }) as ScrapedPostDetails;

    it("goes only with the fetch that carries its marker, which is removed", async () => {
      const post = contentPost("https://source.example/post/1");
      let duringFetch: unknown, tabDuringFetch: unknown, marker: string | undefined;
      instance.uploadTempFile.mockImplementationOnce(async (url, _mode, onFetch, headers?: Record<string, string>) => {
        marker = markerOf(headers);
        duringFetch = hook(url, [
          { name: "Accept", value: "*/*" },
          { name: MARKER, value: marker ?? "" },
        ]);
        // The same URL requested by a tab while the fetch runs.
        tabDuringFetch = hook(url, [{ name: "Accept", value: "*/*" }]);
        onFetch?.(url, false);
        return { token: "staged-here" };
      });

      await upload(post);

      expect(marker).toMatch(/^[0-9a-f-]{36}$/);
      expect(duringFetch).toEqual({
        requestHeaders: [
          { name: "Accept", value: "*/*" },
          { name: "Referer", value: "https://source.example/post/1" },
        ],
      });
      expect(tabDuringFetch).toEqual({});
      // Once the fetch has ended its marker no longer gives a Referer.
      expect(hook(post.contentUrl, [{ name: MARKER, value: marker! }])).toEqual({ requestHeaders: [] });
      expect(instance.createPost.mock.calls[0][1]).toBe("staged-here");
    });

    it("stays each fetch's own when fetches of the same URL overlap", async () => {
      const first = contentPost("https://source.example/post/1");
      const second = contentPost("https://source.example/post/2");
      const markers: string[] = [];
      let release: () => void = () => undefined;
      let firstStarted: () => void = () => undefined;
      const started = new Promise<void>((resolve) => (firstStarted = resolve));
      instance.uploadTempFile.mockImplementation(async (url, _mode, onFetch, headers?: Record<string, string>) => {
        markers.push(markerOf(headers)!);
        if (markers.length == 1) {
          // The first fetch ends only when released; the second at once.
          firstStarted();
          await new Promise<void>((r) => (release = r));
        }
        onFetch?.(url, false);
        return { token: `token-${markers.length}` };
      });
      const referrerOf = (marker: string) =>
        (hook(first.contentUrl, [{ name: MARKER, value: marker }]) as { requestHeaders: { value: string }[] })
          .requestHeaders[0]?.value;

      const firstUpload = upload(first);
      await started;
      await upload(second);

      // The second fetch has ended; the first, still running, keeps its own Referer.
      expect(markers[0]).not.toBe(markers[1]);
      expect(referrerOf(markers[0])).toBe("https://source.example/post/1");
      expect(referrerOf(markers[1])).toBeUndefined();
      release();
      await firstUpload;
      expect(referrerOf(markers[0])).toBeUndefined();
    });

    it("is not asked for when the post has no referrer", async () => {
      await upload(Object.assign(scrapedPost([]), { uploadMode: "content" }));

      expect(instance.uploadTempFile.mock.calls[0][3]).toBeUndefined();
    });
  });

  describe("Find Similar", () => {
    const findSimilar = (post: ScrapedPostDetails) => send("find_similar", new FindSimilarCommandData(post, site));

    it("stages, searches and keeps the result with the exact match", async () => {
      instance.reverseSearchToken.mockResolvedValue({
        exactPost: { id: 7 },
        similarPosts: [
          { post: { id: 7 }, distance: 0 },
          { post: { id: 8 }, distance: 0.2 },
        ],
      });
      const post = scrapedPost([]);

      const record = await findSimilar(post);

      expect(instance.reverseSearchToken).toHaveBeenCalledWith("restaged-token");
      expect(record).toMatchObject({
        exactPostId: 7,
        similar: {
          state: "done",
          result: {
            exactPostId: 7,
            similarPosts: [
              { postId: 7, distance: 0 },
              { postId: 8, distance: 0.2 },
            ],
          },
        },
      });
      expect(ext.messages.at(-1)).toMatchObject({ name: "operation_updated", data: { similar: { state: "done" } } });
    });

    it("does not search again once it has a result", async () => {
      const post = scrapedPost([]);
      await findSimilar(post);
      await findSimilar(post);

      expect(instance.reverseSearchToken).toHaveBeenCalledTimes(1);
      expect(instance.uploadTempFile).toHaveBeenCalledTimes(1);
    });

    it("keeps a failure as text and searches again when asked", async () => {
      instance.reverseSearchToken.mockRejectedValueOnce({
        name: "TimeoutError",
        title: "",
        description: "No answer in time.",
      });
      const post = scrapedPost([]);

      expect(await findSimilar(post)).toMatchObject({ similar: { state: "error", error: "No answer in time." } });
      expect(await findSimilar(post)).toMatchObject({ similar: { state: "done" } });
    });

    it("searches again after an upload whose outcome is unknown", async () => {
      const post = scrapedPost([]);
      await findSimilar(post);
      instance.createPost.mockRejectedValue({
        name: "GatewayError",
        title: "No answer",
        description: "The instance didn't answer: a gateway in front of it returned HTTP 502.",
      });
      expect(await upload(post)).toMatchObject({ state: "unknown" });
      instance.reverseSearchToken.mockResolvedValue({ exactPost: { id: 9 }, similarPosts: [] });

      const record = await findSimilar(post);

      expect(instance.reverseSearchToken).toHaveBeenCalledTimes(2);
      expect(record).toMatchObject({ exactPostId: 9, similar: { state: "done" } });
    });

    it("lets a later upload use its staged file and filter what staging fetched", async () => {
      const post = Object.assign(scrapedPost([]), {
        uploadMode: "content",
        source: "https://cdn.example/final.png\nhttps://booru.example/posts/7",
      });
      instance.uploadTempFile.mockImplementationOnce(async (_url, _mode, onFetch) => {
        onFetch?.("https://cdn.example/final.png", false);
        return { token: "from-search" };
      });

      await findSimilar(post);
      // The popup sends its own copy of the post, without what the background page fetched.
      await upload(Object.assign(scrapedPost([]), { key: post.key, uploadMode: "content", source: post.source }));

      expect(instance.uploadTempFile).toHaveBeenCalledTimes(1);
      expect(instance.createPost.mock.calls[0][1]).toBe("from-search");
      expect((instance.createPost.mock.calls[0][2] as { source: string }).source).toBe("https://booru.example/posts/7");
    });
  });
});

describe("importing an image the user chose (T-014)", () => {
  const send = (name: string, data: unknown) => ext.listener?.(new BrowserCommand(name as never, data)) as Promise<any>;
  // Each test has its own page: the background page keeps staged files by key across tests.
  let PAGE = "";
  const SCRAPED = "https://source.example/sample.jpg";
  const CHOSEN = "https://cdn.example/original.png";

  function scrapedThenChosen(): ScrapedPostDetails {
    PAGE = `https://source.example/post/${Math.random()}`;
    const post = Object.assign(scrapedPost([]), {
      name: "[engine] Post 1",
      pageUrl: PAGE,
      contentUrl: SCRAPED,
      uploadMode: "content",
      source: `${PAGE}\n${CHOSEN}`,
      fetchedUrls: [SCRAPED],
      contentType: "image",
    });
    post.key = postKeyOf(PAGE, SCRAPED, post.name);
    post.scrapedKey = post.key;
    return post;
  }

  it("stages and creates the post from the chosen image, never sending it as the source", async () => {
    const post = scrapedThenChosen();
    chooseImage(post, CHOSEN);

    const info = await upload(post);

    expect(info).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
    expect(instance.uploadTempFile).toHaveBeenCalledTimes(1);
    expect(instance.uploadTempFile.mock.calls[0][0]).toBe(CHOSEN);
    expect((instance.createPost.mock.calls[0][2] as { source: string }).source).toBe(PAGE);
  });

  it("keeps the operation under the chosen image's key, found again by the scraped key", async () => {
    const post = scrapedThenChosen();
    chooseImage(post, CHOSEN);
    await upload(post);

    const records = await send("get_operations", new GetOperationsCommandData([site.id], [post.scrapedKey]));

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      postKey: chosenKeyOf(PAGE, CHOSEN, post.name),
      scrapedKey: post.scrapedKey,
      chosenContentUrl: CHOSEN,
      upload: { state: "uploaded", instancePostId: POST_ID },
    });
  });

  it("never uses the file staged for the page's image", async () => {
    const post = scrapedThenChosen();
    await send("find_similar", new FindSimilarCommandData(post, site));
    expect(instance.uploadTempFile.mock.calls[0][0]).toBe(SCRAPED);

    chooseImage(post, CHOSEN);
    await upload(post);

    expect(instance.uploadTempFile).toHaveBeenCalledTimes(2);
    expect(instance.uploadTempFile.mock.calls[1][0]).toBe(CHOSEN);
    expect(instance.createPost.mock.calls[0][1]).not.toBe(instance.uploadTempFile.mock.results[0].value);
  });

  it("never uses a token staged from another address under the same key", async () => {
    // The popup made the key from the scraped address, then replaced the content with a
    // redirect target; the file staged for that target is not the scraped address's file.
    const post = scrapedThenChosen();
    post.contentUrl = "https://cdn.example/redirected.png";
    instance.uploadTempFile.mockImplementationOnce(async (url, _mode, onFetch) => {
      onFetch?.(url, false);
      return { token: "token-for-the-redirect-target" };
    });
    await send("find_similar", new FindSimilarCommandData(post, site));

    post.contentUrl = SCRAPED;
    await upload(post);

    expect(instance.uploadTempFile).toHaveBeenCalledTimes(2);
    expect(instance.uploadTempFile.mock.calls[1][0]).toBe(SCRAPED);
    expect(instance.createPost.mock.calls[0][1]).toBe("restaged-token");
  });

  it("lets the instance fetch a chosen image in URL mode, still leaving it out of the source", async () => {
    const post = Object.assign(scrapedThenChosen(), { uploadMode: "url" });
    chooseImage(post, CHOSEN);

    await upload(post);

    expect(instance.uploadTempFile).not.toHaveBeenCalled();
    expect(instance.createPost.mock.calls[0][0]).toMatchObject({ contentUrl: CHOSEN });
    expect((instance.createPost.mock.calls[0][2] as { source: string }).source).toBe(PAGE);
  });
});

describe("history in extension storage (T-013)", () => {
  const send = (name: string, data?: unknown) =>
    ext.listener?.(new BrowserCommand(name as never, data)) as Promise<any>;
  const entries = () => (ext.stored[HISTORY_KEY] ?? []) as any[];
  /** The stored entry of a post, once the background page has written it. */
  async function entryOf(post: ScrapedPostDetails, state?: string) {
    const id = await entryId(site.id, post.key);
    await vi.waitFor(() => expect(entries().find((e) => e.id == id && (!state || e.state == state))).toBeDefined());
    return entries().find((e) => e.id == id);
  }
  /** A browser restart or add-on reload: the background page starts again from storage. */
  async function restart() {
    vi.resetModules();
    await import("~/background/main");
  }
  const operations = (post: ScrapedPostDetails) =>
    send("get_operations", new GetOperationsCommandData([site.id], [post.key]));

  beforeEach(async () => {
    // The background page keeps its history in memory too: clear it there.
    await send("clear_history");
    for (const key of Object.keys(ext.stored)) delete ext.stored[key];
  });

  it("keeps a finished import, and shows it again after a restart", async () => {
    const post = Object.assign(scrapedPost([]), {
      name: "[danbooru] Post 1",
      pageUrl: "https://danbooru.donmai.us/posts/1?session=abc&id=1#top",
    });
    await upload(post);

    expect(await entryOf(post, "uploaded")).toMatchObject({
      kind: "import",
      postId: POST_ID,
      site: "danbooru",
      pageUrl: "https://danbooru.donmai.us/posts/1",
    });
    expect(await entryOf(post)).not.toHaveProperty("title");
    await restart();
    expect(await operations(post)).toEqual([
      expect.objectContaining({
        postKey: post.key,
        upload: expect.objectContaining({ state: "uploaded", instancePostId: POST_ID }),
      }),
    ]);
  });

  it("shows an import a restart interrupted as outcome unknown, never as success or failure", async () => {
    const post = scrapedPost([]);
    instance.createPost.mockImplementation(() => new Promise(() => undefined));
    void upload(post);
    await entryOf(post, "uploading");

    await restart();

    expect((await operations(post))[0].upload).toEqual({ state: "unknown", error: RESTARTED_MESSAGE });
    expect(await entryOf(post, "unknown")).toMatchObject({ notes: ["restarted"] });
    // Nothing is sent again by itself.
    expect(instance.createPost).toHaveBeenCalledTimes(1);
  });

  it("shows a search a restart interrupted as nothing, so it can run again", async () => {
    const post = scrapedPost([]);
    instance.reverseSearchToken.mockImplementation(() => new Promise(() => undefined));
    void send("find_similar", new FindSimilarCommandData(post, site));
    await entryOf(post, "searching");

    await restart();

    expect(await operations(post)).toEqual([expect.not.objectContaining({ similar: expect.anything() })]);
    expect(await entryOf(post, "interrupted")).toMatchObject({ kind: "search" });
  });

  it("stores no token, password, media address, title or raw error, after failures and answers (REQ-025)", async () => {
    const mediaUrl = "https://cdn.example/image.png?token=s3cr3t-value&sig=SigValueXY";
    const failing = Object.assign(scrapedPost([]), {
      name: "[fallback] TitleSecretZ",
      uploadMode: "content",
      contentUrl: mediaUrl,
      pageUrl: "https://user:pw@source.example/PathSecretP/post/1?access_token=PageSecretQ&id=1#frag",
      source: "https://source.example/post/1",
    });
    instance.uploadTempFile.mockImplementationOnce(async (_url, _mode, onFetch) => {
      onFetch?.(mediaUrl, false);
      return { token: "staged-secret-token-QWERTY" };
    });
    instance.createPost.mockRejectedValueOnce({
      name: "ServerError",
      title: "",
      description: `Failed with Token ${AUTH_TOKEN}SECRET at ${mediaUrl} id QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVo=`,
    });
    await upload(failing);
    await entryOf(failing, "error");

    const searched = Object.assign(scrapedPost([]), { uploadMode: "content", contentUrl: mediaUrl });
    instance.reverseSearchToken.mockRejectedValueOnce({
      name: "SearchError",
      title: "",
      description: "Rejected Basic dXNlcjpwYXNzd29yZA== while searching",
    });
    await send("find_similar", new FindSimilarCommandData(searched, site));
    await entryOf(searched, "error");

    // A malformed but successful answer: objects where post IDs and distances belong.
    const answered = Object.assign(scrapedPost([]), { name: "[danbooru] Post", uploadMode: "content" });
    instance.reverseSearchToken.mockResolvedValueOnce({
      exactPost: { id: { nested: "AnswerSecretA" } },
      similarPosts: [
        { post: { id: { nested: "AnswerSecretB" } }, distance: 0.1 },
        { post: { id: 12 }, distance: "AnswerSecretC" },
        { post: { id: 13 }, distance: 0.3 },
      ],
    });
    await send("find_similar", new FindSimilarCommandData(answered, site));
    expect((await entryOf(answered, "done")).similar).toEqual({ similarPosts: [{ postId: 13, distance: 0.3 }] });

    const stored = JSON.stringify(ext.stored);
    for (const secret of [
      AUTH_TOKEN,
      "s3cr3t-value",
      "SigValueXY",
      "staged-secret-token",
      "restaged-token",
      "PageSecretQ",
      "user:pw",
      "#frag",
      "QUJDREVG",
      "dXNlcjpwYXNz",
      "image.png?",
      "fetchedUrls",
      "contentToken",
      "TitleSecretZ",
      "PathSecretP",
      "cdn.example",
      "Failed with",
      "Rejected",
      "AnswerSecret",
    ]) {
      expect(stored).not.toContain(secret);
    }
    expect(entries().map((e) => [e.site, e.pageUrl, e.notes])).toEqual([
      ["", "", ["failed"]],
      ["", "", ["search-failed"]],
      ["danbooru", "", undefined],
    ]);
  });

  it("writes the start to storage before any request that can create the post (T-013-F002)", async () => {
    const post = scrapedPost([]);
    let release!: () => void;
    ext.setGate = new Promise((resolve) => (release = resolve));

    const uploading = upload(post);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(instance.createPost).not.toHaveBeenCalled();
    expect(instance.uploadTempFile).not.toHaveBeenCalled();

    ext.setGate = undefined;
    release();
    expect(await uploading).toMatchObject({ state: "uploaded" });
    expect(instance.createPost).toHaveBeenCalledTimes(1);
  });

  it("does not start an import whose start cannot be written, and says why", async () => {
    const post = scrapedPost([]);
    ext.failSet = true;

    const info = await upload(post);

    expect(info).toEqual({ state: "error", error: NOT_STARTED_MESSAGE });
    expect(instance.createPost).not.toHaveBeenCalled();
    expect(instance.uploadTempFile).not.toHaveBeenCalled();
  });

  it("keeps of a named reader's page only the site's post link, rebuilt (T-013-F001)", async () => {
    const pages = [
      [
        "[danbooru] Post",
        "https://danbooru.donmai.us/posts/7?q=x&auth=PageSecretA",
        "https://danbooru.donmai.us/posts/7",
      ],
      ["[danbooru] Post", "https://danbooru.donmai.us/posts/7/PageSecretB", ""],
      ["[moebooru] Post", "https://cdn.example/a1/PageSecretC?s=x1&id=y2", ""],
      ["[gelbooru] Post", "https://gelbooru.com/index.php?page=post&s=view&id=PageSecretD", ""],
    ];
    for (const [name, pageUrl, link] of pages) {
      const post = Object.assign(scrapedPost([]), { name, pageUrl });
      await upload(post);
      expect((await entryOf(post, "uploaded")).pageUrl).toBe(link);
    }
    expect(JSON.stringify(ext.stored)).not.toMatch(/PageSecret|cdn\.example/);
  });

  it("rewrites at startup a link stored under the earlier rule (T-013-F001)", async () => {
    const id = "c".repeat(64);
    ext.stored[HISTORY_KEY] = [
      {
        v: 2,
        id,
        instanceId: site.id,
        kind: "import",
        site: "danbooru",
        pageUrl: "https://booru.example/sig/LinkSecretL/1?id=LinkSecretM",
        state: "uploaded",
        postId: 3,
        startedAt: Date.now(),
        updatedAt: Date.now(),
        revision: 1,
      },
    ];

    await restart();

    await vi.waitFor(() => expect(entries()).toEqual([expect.objectContaining({ id, pageUrl: "" })]));
    expect(JSON.stringify(ext.stored)).not.toContain("LinkSecret");
  });

  it("does not start an import for an instance the options no longer list (T-013-F002)", async () => {
    ext.stored.config = JSON.stringify({ sites: [{ id: "another-instance" }] });

    const info = await upload(scrapedPost([]));

    expect(info).toEqual({ state: "error", error: UNLISTED_MESSAGE });
    expect(instance.uploadTempFile).not.toHaveBeenCalled();
    expect(instance.createPost).not.toHaveBeenCalled();
    expect(entries()).toEqual([]);
  });

  it("does not start an import whose entry the history would not keep (T-013-F002)", async () => {
    const data = new PostUploadCommandData(
      scrapedPost([]),
      { ...site, id: "not an id" as SzuruSiteConfig["id"] },
      false,
      false,
    );
    ext.infos = [];

    await ext.listener?.(new BrowserCommand("upload_post", data));

    expect(ext.infos.at(-1)).toEqual({ state: "error", error: NOT_STARTED_MESSAGE });
    expect(instance.uploadTempFile).not.toHaveBeenCalled();
    expect(instance.createPost).not.toHaveBeenCalled();
  });

  it("still answers for operations and retries while the history cannot be read", async () => {
    const post = Object.assign(scrapedPost([]), { uploadMode: "content" });
    ext.failGet = true;
    await restart();

    expect(await operations(post)).toEqual([]);
    const data = new RetryUploadCommandData(post, site, false);
    await send("retry_upload", data);

    expect(instance.reverseSearchToken).toHaveBeenCalled();
    // The retry's own upload cannot start without the history.
    expect(instance.createPost).not.toHaveBeenCalled();
  });

  it("keeps an import's start in a full history of later-dated entries (T-013-F002)", async () => {
    const later = Date.now() + 365 * 24 * 60 * 60 * 1000;
    ext.stored[HISTORY_KEY] = Array.from({ length: 100 }, (_, n) => ({
      v: 2,
      id: n.toString(16).padStart(64, "0"),
      instanceId: site.id,
      kind: "import",
      site: "",
      pageUrl: "",
      state: "uploaded",
      postId: n + 1,
      startedAt: later + n,
      updatedAt: later + n,
      revision: 1,
    }));
    await restart();
    const post = scrapedPost([]);
    const id = await entryId(site.id, post.key);
    let atCreation: string | undefined;
    instance.createPost.mockImplementationOnce(async () => {
      atCreation = entries().find((e) => e.id == id)?.state;
      return { id: POST_ID, tags: [] };
    });

    expect(await upload(post)).toMatchObject({ state: "uploaded" });

    expect(atCreation).toBe("uploading");
    expect(entries()).toHaveLength(100);
  });

  it("has storage take each import's start, even one the history holds in memory (T-013-F002)", async () => {
    const post = scrapedPost([]);
    let answer!: (value: Record<string, unknown>) => void;
    instance.createPost.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const first = upload(post);
    await entryOf(post, "uploading");
    // Storage no longer holds it, for example after being cleared outside the add-on.
    delete ext.stored[HISTORY_KEY];
    let storedAtCreation: string[] = [];
    instance.createPost.mockImplementationOnce(async () => {
      storedAtCreation = entries().map((e) => e.state);
      return { id: POST_ID, tags: [] };
    });

    await upload(post);
    answer({ id: POST_ID, tags: [] });
    await first;

    expect(storedAtCreation).toEqual(["uploading"]);
  });

  it("starts no import while the history cannot be read, and keeps what storage holds (T-013-F002)", async () => {
    const earlier = scrapedPost([]);
    // That import never gets an answer: a restart ends it.
    instance.createPost.mockImplementationOnce(() => new Promise(() => undefined));
    void upload(earlier);
    await entryOf(earlier, "uploading");
    ext.failGet = true;
    // A restart while that import ran, and storage then cannot be read.
    await restart();

    const post = scrapedPost([]);
    expect(await upload(post)).toEqual({ state: "error", error: NOT_STARTED_MESSAGE });
    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect(entries().map((e) => e.state)).toEqual(["uploading"]);

    ext.failGet = false;
    expect(await upload(post)).toMatchObject({ state: "uploaded" });
    // The earlier start is read and marked as interrupted, not written over.
    const earlierId = await entryId(site.id, earlier.key);
    expect(entries().find((e) => e.id == earlierId)).toMatchObject({ state: "unknown", notes: ["restarted"] });
  });

  it("is cleared on request", async () => {
    await upload(scrapedPost([]));
    await vi.waitFor(() => expect(entries()).toHaveLength(1));

    await send("clear_history");

    expect(ext.stored[HISTORY_KEY]).toBeUndefined();
    expect(await send("get_history")).toEqual([]);
  });

  it("says when the history could not be cleared, and keeps it (T-013-F005)", async () => {
    await upload(scrapedPost([]));
    await vi.waitFor(() => expect(entries()).toHaveLength(1));
    ext.failRemove = true;

    await expect(send("clear_history")).rejects.toThrow("The storage removal failed.");

    expect(entries()).toHaveLength(1);
    expect(await send("get_history")).toHaveLength(1);
  });

  it("drops an instance's entries when the options no longer list it", async () => {
    await upload(scrapedPost([]));
    await vi.waitFor(() => expect(entries()).toHaveLength(1));

    ext.storageListener?.({ config: { newValue: JSON.stringify({ sites: [{ id: site.id }] }) } }, "local");
    ext.storageListener?.({ config: { newValue: "not json" } }, "local");
    // A row without an ID, or with one the history would not keep, makes the list
    // unreadable, so nothing is taken as removed (T-013-F005).
    ext.storageListener?.({ config: { newValue: JSON.stringify({ sites: [{ name: "no id" }] }) } }, "local");
    ext.storageListener?.(
      { config: { newValue: JSON.stringify({ sites: [{ id: site.id }, { id: "  " }] }) } },
      "local",
    );
    ext.storageListener?.(
      { config: { newValue: JSON.stringify({ sites: [{ id: "another" }, { id: "a b" }] }) } },
      "local",
    );
    expect(await send("get_history")).toHaveLength(1);

    ext.storageListener?.({ config: { newValue: JSON.stringify({ sites: [{ id: "another" }] }) } }, "local");
    await vi.waitFor(() => expect(entries()).toHaveLength(0));
  });

  it("writes nothing for an instance removed while its import ran (T-013-F005)", async () => {
    const post = scrapedPost([]);
    let answer!: (value: Record<string, unknown>) => void;
    instance.createPost.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const uploading = upload(post);
    await entryOf(post, "uploading");

    ext.stored.config = JSON.stringify({ sites: [{ id: "another" }] });
    ext.storageListener?.({ config: { newValue: ext.stored.config } }, "local");
    await vi.waitFor(() => expect(entries()).toHaveLength(0));
    answer({ id: POST_ID, tags: [] });
    await uploading;
    await send("get_history");

    expect(entries()).toHaveLength(0);
  });

  it("drops at startup the entries of an instance removed while it was not running", async () => {
    await upload(scrapedPost([]));
    await vi.waitFor(() => expect(entries()).toHaveLength(1));
    ext.stored.config = JSON.stringify({ sites: [{ id: "another" }] });

    await restart();

    await vi.waitFor(() => expect(entries()).toHaveLength(0));
  });

  it("restores an image chosen before T-015 as an outcome to check, never as certain (T-015-F001)", async () => {
    const PAGE = "https://danbooru.donmai.us/posts/3";
    const CHOSEN = "https://cdn.example/original.png";
    const name = "[danbooru] Post 3";
    const stored = (key: string, state: string, kind = "import") =>
      entryId(site.id, key).then((id) => ({
        v: 2,
        id,
        instanceId: site.id,
        kind,
        site: "danbooru",
        pageUrl: PAGE,
        state,
        postId: 5,
        startedAt: Date.now(),
        updatedAt: Date.now(),
        revision: 1,
      }));
    const legacy = [PAGE, CHOSEN, name, "chosen"].join("\n");
    const other = [PAGE, "https://cdn.example/other.png", name, "chosen"].join("\n");
    ext.stored[HISTORY_KEY] = [await stored(legacy, "uploaded"), await stored(other, "done", "search")];
    await restart();

    const [record] = await send(
      "get_operations",
      new GetOperationsCommandData([site.id], [chosenKeyOf(PAGE, CHOSEN, name)]),
    );
    expect(record).toMatchObject({ postKey: chosenKeyOf(PAGE, CHOSEN, name), upload: { state: "unknown" } });
    expect(record.upload).not.toHaveProperty("instancePostId");
    expect(record).not.toHaveProperty("exactPostId");
    expect(record).not.toHaveProperty("contentToken");
    // A search under an earlier key is not restored; it can simply run again.
    expect(
      await send(
        "get_operations",
        new GetOperationsCommandData([site.id], [chosenKeyOf(PAGE, "https://cdn.example/other.png", name)]),
      ),
    ).toEqual([]);
  });

  it("keeps an image's earlier uncertain import next to a search under its new key (T-015-F001)", async () => {
    const PAGE = "https://danbooru.donmai.us/posts/4";
    const CHOSEN = "https://cdn.example/chosen.png";
    const name = "[danbooru] Post 4";
    const legacy = [PAGE, CHOSEN, name, "chosen"].join("\n");
    ext.stored[HISTORY_KEY] = [
      {
        v: 2,
        id: await entryId(site.id, legacy),
        instanceId: site.id,
        kind: "import",
        site: "danbooru",
        pageUrl: PAGE,
        state: "unknown",
        notes: ["restarted"],
        startedAt: Date.now(),
        updatedAt: Date.now(),
        revision: 1,
      },
    ];
    await restart();
    const post = Object.assign(scrapedPost([]), {
      name,
      pageUrl: PAGE,
      contentUrl: CHOSEN,
      uploadMode: "content",
      key: chosenKeyOf(PAGE, CHOSEN, name),
    });
    const lookup = async () => (await operations(post)).find((r: { postKey: string }) => r.postKey == post.key);

    // A live search under the new key.
    await send("find_similar", new FindSimilarCommandData(post, site));
    expect(await lookup()).toMatchObject({ similar: { state: "done" }, upload: { state: "unknown" } });
    // The same search, stored, after a restart. Its entry is written after the search
    // answers, so the restart waits for it.
    const id = await entryId(site.id, post.key);
    await vi.waitFor(() => expect(entries().find((e) => e.id == id && e.similar)).toBeDefined());
    await restart();
    expect(await lookup()).toMatchObject({ similar: { state: "done" }, upload: { state: "unknown" } });
    // An import under the new key replaces the earlier outcome.
    expect(await upload(post)).toMatchObject({ state: "uploaded" });
    expect(await lookup()).toMatchObject({ upload: { state: "uploaded", instancePostId: POST_ID } });
  });

  it("keeps a stored import outcome when a search runs after a restart (T-015-F002)", async () => {
    for (const [answer, expected] of [
      [
        { id: POST_ID, tags: [] },
        { state: "uploaded", instancePostId: POST_ID },
      ],
      [undefined, { state: "unknown" }],
    ] as const) {
      const post = scrapedPost([]);
      if (answer) {
        instance.createPost.mockResolvedValueOnce({ ...answer });
      } else {
        instance.createPost.mockRejectedValueOnce({ name: "TimeoutError", title: "", description: "No answer." });
      }
      await upload(post);
      // The outcome is stored after the import answers: the restart waits for it.
      await entryOf(post, expected.state);
      await restart();

      await send("find_similar", new FindSimilarCommandData(post, site));
      expect((await operations(post))[0]).toMatchObject({ similar: { state: "done" }, upload: expected });
      await restart();
      expect((await operations(post))[0]).toMatchObject({ upload: expected });
      expect((await entryOf(post)).kind).toBe("import");
    }
  });

  it("seeds a search from its own image's stored outcome, not a chosen image's (T-015-F002)", async () => {
    const PAGE = `https://source.example/post/${Math.random()}`;
    const post = Object.assign(scrapedPost([]), {
      name: "[danbooru] Post 1",
      pageUrl: PAGE,
      contentUrl: "https://source.example/sample.jpg",
      uploadMode: "content",
      fetchedUrls: ["https://source.example/sample.jpg"],
    });
    post.key = postKeyOf(PAGE, post.contentUrl, post.name);
    post.scrapedKey = post.key;
    instance.createPost.mockRejectedValueOnce({ name: "TimeoutError", title: "Timed out", description: "No answer." });
    await upload(post);
    await entryOf(post, "unknown");
    await restart();
    // After the restart, an image chosen on the same page is imported.
    const chosen = structuredClone(post);
    chooseImage(chosen, "https://cdn.example/original.png");
    expect(await upload(chosen)).toMatchObject({ state: "uploaded", instancePostId: POST_ID });

    await send("find_similar", new FindSimilarCommandData(post, site));

    const own = async () => (await operations(post)).find((r: { postKey: string }) => r.postKey == post.key);
    expect(await own()).toMatchObject({ upload: { state: "unknown" } });
    expect((await own()).upload.instancePostId).toBeUndefined();
    await restart();
    expect(await own()).toMatchObject({ upload: { state: "unknown" } });
    expect(await entryOf(post)).toMatchObject({ kind: "import", state: "unknown" });
  });

  it("keeps a stored import when the history could not be read as a search started (T-015-F002)", async () => {
    const post = scrapedPost([]);
    instance.createPost.mockRejectedValueOnce({ name: "TimeoutError", title: "Timed out", description: "No answer." });
    await upload(post);
    await entryOf(post, "unknown");
    // The restarted background page cannot read the history at first.
    ext.failGet = true;
    await restart();
    // It can again while the search runs.
    instance.reverseSearchToken.mockImplementationOnce(async () => {
      ext.failGet = false;
      return { exactPost: undefined, similarPosts: [] };
    });

    await send("find_similar", new FindSimilarCommandData(post, site));

    const id = await entryId(site.id, post.key);
    await vi.waitFor(() => expect(entries().find((e) => e.id == id)?.similar).toBeDefined());
    expect(await entryOf(post)).toMatchObject({ kind: "import", state: "unknown" });
    // The live record has the outcome too, so the popup offers Check and retry.
    await vi.waitFor(async () =>
      expect((await operations(post))[0]).toMatchObject({ similar: { state: "done" }, upload: { state: "unknown" } }),
    );
    await restart();
    expect((await operations(post))[0]).toMatchObject({ upload: { state: "unknown" } });
  });

  it("keeps the page image's stored outcome next to a live record of a chosen image (T-013-F006)", async () => {
    const PAGE = `https://source.example/post/${Math.random()}`;
    const post = Object.assign(scrapedPost([]), {
      name: "[danbooru] Post 1",
      pageUrl: PAGE,
      contentUrl: "https://source.example/sample.jpg",
      uploadMode: "content",
      fetchedUrls: ["https://source.example/sample.jpg"],
    });
    post.key = postKeyOf(PAGE, post.contentUrl, post.name);
    post.scrapedKey = post.key;
    instance.createPost.mockRejectedValueOnce({ name: "TimeoutError", title: "Timed out", description: "No answer." });
    await upload(post);
    await entryOf(post, "unknown");
    await restart();

    const chosen = structuredClone(post);
    chooseImage(chosen, "https://cdn.example/original.png");
    await send("find_similar", new FindSimilarCommandData(chosen, site));
    const records = await send("get_operations", new GetOperationsCommandData([site.id], [post.key]));

    expect(records).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ postKey: chosen.key, scrapedKey: post.key }),
        expect.objectContaining({ postKey: post.key, upload: expect.objectContaining({ state: "unknown" }) }),
      ]),
    );
  });
});

describe("a retry the user starts (T-013, REQ-026)", () => {
  const send = (name: string, data?: unknown) =>
    ext.listener?.(new BrowserCommand(name as never, data)) as Promise<any>;
  const retry = (post: ScrapedPostDetails, confirmed = false) => {
    const data = new RetryUploadCommandData(post, site, false);
    data.confirmed = confirmed;
    return send("retry_upload", data);
  };
  const operations = (post: ScrapedPostDetails) =>
    send("get_operations", new GetOperationsCommandData([site.id], [post.key]));
  const PAGE = "https://source.example/post/1";

  async function unknownFirst(): Promise<ScrapedPostDetails> {
    const post = Object.assign(scrapedPost([]), { uploadMode: "content", pageUrl: PAGE, source: PAGE });
    instance.createPost.mockRejectedValueOnce({
      name: "TimeoutError",
      title: "Timed out",
      description: "The instance didn't answer within 300 seconds.",
    });
    expect(await upload(post)).toMatchObject({ state: "unknown" });
    return post;
  }

  it("never uploads again by itself after an unknown outcome", async () => {
    const post = await unknownFirst();
    await operations(post);
    await send("find_similar", new FindSimilarCommandData(post, site));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(instance.createPost).toHaveBeenCalledTimes(1);
  });

  it("links to the post the file is already in, and uploads nothing", async () => {
    const post = await unknownFirst();
    instance.reverseSearchToken.mockResolvedValueOnce({ exactPost: { id: 77 }, similarPosts: [] });

    await retry(post);

    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect(instance.findPostIds).not.toHaveBeenCalled();
    expect((await operations(post))[0]).toMatchObject({ exactPostId: 77, upload: { state: "error" } });
  });

  it("uploads when neither the file nor its source is on the instance", async () => {
    const post = await unknownFirst();

    await retry(post);

    expect(instance.findPostIds).toHaveBeenCalledWith("source:*https\\://source\\.example/post/1*");
    expect(instance.createPost).toHaveBeenCalledTimes(2);
    expect((await operations(post))[0].upload).toMatchObject({ state: "uploaded", instancePostId: POST_ID });
  });

  it("asks before uploading when posts with this source exist", async () => {
    const post = await unknownFirst();
    instance.findPostIds.mockResolvedValueOnce([5, 5, 8]);

    await retry(post);

    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect((await operations(post))[0].upload).toMatchObject({
      state: "unknown",
      retry: { reason: "source", postIds: [5, 8], sourceFailed: false },
    });

    await retry(post, true);

    expect(instance.createPost).toHaveBeenCalledTimes(2);
  });

  it("asks before uploading when the file cannot be looked for", async () => {
    const post = await unknownFirst();
    instance.reverseSearchToken.mockRejectedValueOnce({
      name: "NetworkError",
      title: "No connection",
      description: "The instance could not be reached.",
    });

    await retry(post);

    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect((await operations(post))[0].upload).toMatchObject({
      retry: { reason: "unchecked", postIds: [], contentError: "The instance could not be reached." },
    });
  });

  it("uploads, saying so, when only the search by source failed", async () => {
    const post = await unknownFirst();
    instance.findPostIds.mockRejectedValueOnce({ name: "SearchError", title: "", description: "Bad query." });

    await retry(post);

    expect(instance.createPost).toHaveBeenCalledTimes(2);
    expect((await operations(post))[0].upload?.retryNote).toMatch(/could not all be looked for/);
  });

  it("asks, keeping a post found by source, when a later source search fails (T-013-F003)", async () => {
    const post = await unknownFirst();
    post.source = `${PAGE}\nhttps://other.example/post/2`;
    instance.findPostIds
      .mockResolvedValueOnce([5])
      .mockRejectedValueOnce({ name: "SearchError", title: "", description: "Bad query." });

    await retry(post);

    expect(instance.findPostIds).toHaveBeenCalledTimes(2);
    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect((await operations(post))[0].upload).toMatchObject({
      retry: { reason: "source", postIds: [5], sourceFailed: true },
    });
  });

  it("never searches for an address the content was fetched from (T-013-F004)", async () => {
    // A direct media page: the page is the media address, and staging was redirected
    // to another address that the source also names.
    const media = "https://cdn.example/image.png?sig=MediaSecretM";
    const final = "https://cdn2.example/image.png?sig=FinalSecretF";
    const post = Object.assign(await unknownFirst(), {
      pageUrl: media,
      contentUrl: media,
      source: `${media}\n${final}\n${PAGE}`,
      fetchedUrls: [media],
    });
    instance.uploadTempFile.mockImplementationOnce(async (_url, _mode, onFetch) => {
      onFetch?.(final, false);
      return { token: "token-for-the-media" };
    });

    await retry(post);

    const queries = instance.findPostIds.mock.calls.map((call) => call[0]);
    expect(queries).toEqual(["source:*https\\://source\\.example/post/1*"]);
    expect(JSON.stringify(queries)).not.toMatch(/MediaSecret|FinalSecret/);
  });

  it("uploads, saying so, when no address may be searched for", async () => {
    const media = "https://cdn.example/image.png?sig=MediaSecretM";
    const post = Object.assign(await unknownFirst(), {
      pageUrl: media,
      contentUrl: media,
      source: media,
      fetchedUrls: [media],
    });

    await retry(post);

    expect(instance.findPostIds).not.toHaveBeenCalled();
    expect(instance.createPost).toHaveBeenCalledTimes(2);
    expect((await operations(post))[0].upload?.retryNote).toMatch(/could not all be looked for/);
  });

  const queries = () => instance.findPostIds.mock.calls.map((call) => call[0]);
  const DANBOORU = "https://danbooru.donmai.us/posts/9";

  it("searches only the page's post link in URL mode, where the instance fetches the content (T-013-F004)", async () => {
    const post = Object.assign(await unknownFirst(), {
      name: "[danbooru] Post",
      uploadMode: "url",
      pageUrl: `${DANBOORU}?q=PageSecretQ`,
      contentUrl: "https://cdn.example/image.png",
      // The instance's fetch was redirected here, which the extension cannot see.
      source: `https://cdn2.example/image.png?sig=MediaSecretM\n${DANBOORU}`,
    });

    await retry(post);

    expect(queries()).toEqual(["source:*https\\://danbooru\\.donmai\\.us/posts/9*"]);
  });

  it("searches only the page's post link when staging failed after a redirect (T-013-F004)", async () => {
    const final = "https://cdn2.example/image.png?sig=FinalSecretF";
    const post = Object.assign(await unknownFirst(), {
      name: "[danbooru] Post",
      pageUrl: DANBOORU,
      // Another address than the one staged for the first attempt, so it is staged again.
      contentUrl: "https://cdn.example/other.png",
      source: `${final}\nhttps://other.example/post/2`,
    });
    instance.uploadTempFile.mockImplementationOnce(async (_url, _mode, onFetch) => {
      onFetch?.(final, true);
      throw { name: "DownloadError", title: "", description: "Staging failed." };
    });

    await retry(post);

    expect(queries()).toEqual(["source:*https\\://danbooru\\.donmai\\.us/posts/9*"]);
    // What the browser saw is kept with the post, as fetched.
    expect(post.fetchedUrls).toContain(final);
    expect(post.fetchChainIncomplete).toBe(true);
    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect((await operations(post))[0].upload).toMatchObject({ retry: { reason: "unchecked" } });
  });

  it("searches nothing when staging failed and the page has no post link (T-013-F004)", async () => {
    const post = Object.assign(await unknownFirst(), { contentUrl: "https://cdn.example/other.png" });
    instance.uploadTempFile.mockRejectedValueOnce({ name: "DownloadError", title: "", description: "Failed." });

    await retry(post);

    expect(instance.findPostIds).not.toHaveBeenCalled();
    expect(instance.createPost).toHaveBeenCalledTimes(1);
  });

  it("never takes a token kept from the instance's own fetch for this retry's fetch (T-013-F004)", async () => {
    const post = Object.assign(scrapedPost([]), {
      name: "[danbooru] Post",
      uploadMode: "url",
      pageUrl: DANBOORU,
      contentUrl: "https://cdn.example/image.png",
      source: "https://cdn2.example/image.png?sig=MediaSecretM\nhttps://other.example/post/2",
    });
    // Find Similar in URL mode keeps a token the instance staged itself.
    await send("find_similar", new FindSimilarCommandData(post, site));
    instance.createPost.mockRejectedValueOnce({ name: "TimeoutError", title: "Timed out", description: "No answer." });
    expect(await upload(post)).toMatchObject({ state: "unknown" });
    // The popup now asks for content mode, for the same address and key.
    post.uploadMode = "content";
    instance.uploadTempFile.mockRejectedValueOnce({ name: "DownloadError", title: "", description: "Failed." });

    await retry(post);

    expect(instance.uploadTempFile.mock.calls.at(-1)?.[1]).toBe("content");
    expect(queries()).toEqual(["source:*https\\://danbooru\\.donmai\\.us/posts/9*"]);
  });

  it("stages the file again in content mode, and then searches the source too (T-013-F004)", async () => {
    const post = Object.assign(await unknownFirst(), {
      name: "[danbooru] Post",
      pageUrl: DANBOORU,
      source: `${DANBOORU}\nhttps://other.example/post/2`,
    });
    const staged = instance.uploadTempFile.mock.calls.length;

    await retry(post);

    expect(instance.uploadTempFile.mock.calls.length).toBe(staged + 1);
    expect(queries()).toEqual([
      "source:*https\\://danbooru\\.donmai\\.us/posts/9*",
      "source:*https\\://other\\.example/post/2*",
    ]);
  });

  it("forgets this retry's fetch when staging again after it fails (T-013-F004)", async () => {
    const post = Object.assign(await unknownFirst(), {
      name: "[danbooru] Post",
      pageUrl: DANBOORU,
      source: "https://other.example/post/2",
    });
    instance.reverseSearchToken.mockRejectedValueOnce({
      name: "MissingOrExpiredRequiredFileError",
      title: "",
      description: "Expired.",
    });
    // The first staging works; the second fails before anything is fetched.
    instance.uploadTempFile
      .mockImplementationOnce(async (url, _mode, onFetch) => {
        onFetch?.(url, false);
        return { token: "first-token" };
      })
      .mockRejectedValueOnce({ name: "NetworkError", title: "", description: "Offline." });

    await retry(post);

    expect(queries()).toEqual(["source:*https\\://danbooru\\.donmai\\.us/posts/9*"]);
    expect((await operations(post))[0].upload).toMatchObject({ retry: { reason: "unchecked" } });
  });

  it("treats an exact match of any other shape, or an answer that is not one, as no check (T-013-F007)", async () => {
    for (const answer of [
      { exactPost: {}, similarPosts: [] },
      { exactPost: 77, similarPosts: [] },
      "not an answer",
      [],
      { unrelated: 1 },
      { exactPost: null, similarPosts: "none" },
    ]) {
      const post = await unknownFirst();
      instance.findPostIds.mockClear();
      instance.reverseSearchToken.mockResolvedValueOnce(answer);
      const created = instance.createPost.mock.calls.length;

      await retry(post);

      expect(instance.findPostIds).toHaveBeenCalled();
      expect(instance.createPost.mock.calls.length).toBe(created);
      expect((await operations(post))[0]).toMatchObject({ upload: { retry: { reason: "unchecked" } } });
    }
  });

  it("treats an exact match that is not a post ID as no check, and asks (T-013-F007)", async () => {
    const post = await unknownFirst();
    instance.reverseSearchToken.mockResolvedValueOnce({ exactPost: { id: "77" }, similarPosts: [] });

    await retry(post);

    expect(instance.findPostIds).toHaveBeenCalled();
    expect(instance.createPost).toHaveBeenCalledTimes(1);
    expect((await operations(post))[0]).toMatchObject({
      upload: { retry: { reason: "unchecked", contentError: expect.stringMatching(/could not be read/) } },
    });
  });
});
