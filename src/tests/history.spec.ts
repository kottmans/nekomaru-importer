import { describe, expect, it } from "vitest";
import {
  HISTORY_KEY,
  HISTORY_LIMIT,
  HISTORY_MAX_AGE_MS,
  HistoryStore,
  RESTARTED_MESSAGE,
  describeEntry,
  entryFromRecord,
  entryId,
  readEntry,
  recordFromEntry,
  safeDescription,
  safePageUrl,
  sameEntry,
  type HistoryEntry,
  type HistoryStorage,
} from "~/history";
import type { OperationRecord } from "~/operations";

const ID = "a".repeat(64);
const NOW = 1_800_000_000_000;

function fakeStorage(initial: Record<string, unknown> = {}) {
  const items: Record<string, unknown> = JSON.parse(JSON.stringify(initial));
  const writes: unknown[] = [];
  const storage: HistoryStorage = {
    get: async (key) => (key in items ? { [key]: JSON.parse(JSON.stringify(items[key])) } : {}),
    set: async (values) => {
      writes.push(JSON.parse(JSON.stringify(values)));
      Object.assign(items, JSON.parse(JSON.stringify(values)));
    },
    remove: async (key) => {
      delete items[key];
    },
  };
  return { storage, items, writes };
}

function entry(n: number, extra: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: n.toString(16).padStart(64, "0"),
    instanceId: "instance",
    kind: "import",
    title: `Post ${n}`,
    pageUrl: `https://booru.example/posts/${n}`,
    state: "uploaded",
    postId: n,
    startedAt: NOW - 1000,
    updatedAt: NOW - 1000 + n,
    revision: n,
    ...extra,
  };
}

function record(extra: Partial<OperationRecord>): OperationRecord {
  return { instanceId: "instance", postKey: "key", updatedAt: NOW, revision: 7, ...extra };
}

describe("reducing what is stored (REQ-025)", () => {
  it("removes credentials, URL queries and long opaque runs from a description", () => {
    expect(safeDescription("Token dXNlcjp0b2tlbg== was refused")).toBe("Token [removed] was refused");
    expect(safeDescription("basic abc and Bearer xyz")).toBe("basic [removed] and Bearer [removed]");
    expect(safeDescription("Couldn't fetch https://u:p@cdn.example/a/b.png?token=x#y.")).toBe(
      "Couldn't fetch https://cdn.example/a/b.png",
    );
    expect(safeDescription("id 0123456789abcdef0123456789abcdef here")).toBe("id [removed] here");
    expect(safeDescription("  spread \n over\tlines ")).toBe("spread over lines");
    expect(safeDescription("x".repeat(20) + " " + "word ".repeat(100))).toHaveLength(300);
    expect(safeDescription(undefined)).toBeUndefined();
    expect(safeDescription("   ")).toBeUndefined();
  });

  it("keeps a page URL without user information, fragment or sensitive parameters", () => {
    expect(safePageUrl("https://u:p@booru.example/index.php?page=post&s=view&id=5&api_key=k&PHPSESSID=s&sig=z#c")).toBe(
      "https://booru.example/index.php?page=post&s=view&id=5",
    );
    expect(safePageUrl("https://booru.example/posts/1?auth_token=a&access_code=b&password=c")).toBe(
      "https://booru.example/posts/1",
    );
    expect(safePageUrl("javascript:alert(1)")).toBe("");
    expect(safePageUrl("not a url")).toBe("");
    expect(safePageUrl("https://booru.example/" + "p".repeat(600))).toHaveLength(500);
  });

  it("matches a post by a hash of its key", async () => {
    const id = await entryId("instance", "page\ncontent\nname");
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).toBe(await entryId("instance", "page\ncontent\nname"));
    expect(id).not.toBe(await entryId("other", "page\ncontent\nname"));
    expect(id).not.toContain("content");
  });

  it("reads back only well-formed entries, reduced again", () => {
    expect(readEntry({ ...entry(1), error: "Token secret", extra: "dropped" })).toMatchObject({
      error: "Token [removed]",
    });
    expect(readEntry({ ...entry(1) })).not.toHaveProperty("extra");
    for (const bad of [
      null,
      "text",
      { ...entry(1), id: "short" },
      { ...entry(1), kind: "other" },
      { ...entry(1), state: "searching" },
      { ...entry(1), updatedAt: "now" },
    ]) {
      expect(readEntry(bad)).toBeUndefined();
    }
  });
});

describe("an entry from an operation record", () => {
  const post = { name: "[engine] Post", pageUrl: "https://booru.example/posts/1?token=x" };
  const make = (r: Partial<OperationRecord>, previous?: HistoryEntry) =>
    entryFromRecord(record(r), post, { id: ID }, previous, NOW);

  it.each<[string, Partial<OperationRecord>, Partial<HistoryEntry>]>([
    ["an upload running", { upload: { state: "uploading" } }, { kind: "import", state: "uploading" }],
    [
      "a created post",
      { upload: { state: "uploaded", instancePostId: 5 } },
      { kind: "import", state: "uploaded", postId: 5 },
    ],
    ["a duplicate", { upload: { state: "error" }, exactPostId: 9 }, { kind: "import", state: "duplicate", postId: 9 }],
    [
      "a failure",
      { upload: { state: "error", error: "Bad content." }, exactPostId: 9 },
      { kind: "import", state: "error", error: "Bad content." },
    ],
    ["an unknown outcome", { upload: { state: "unknown", error: "No answer." } }, { state: "unknown" }],
    ["a search running", { similar: { state: "searching" } }, { kind: "search", state: "searching" }],
    [
      "a search with an exact match",
      { similar: { state: "done", result: { exactPostId: 3, similarPosts: [] } }, exactPostId: 3 },
      { kind: "search", state: "done", postId: 3 },
    ],
    ["a failed search", { similar: { state: "error", error: "Down." } }, { state: "error", error: "Down." }],
  ])("keeps %s", (_label, r, expected) => {
    expect(make(r)).toMatchObject({ ...expected, title: "[engine] Post", pageUrl: "https://booru.example/posts/1" });
  });

  it("keeps nothing for a record without an upload or a search", () => {
    expect(make({})).toBeUndefined();
  });

  it("keeps at most ten similar posts, and warnings after creation reduced", () => {
    const similarPosts = Array.from({ length: 15 }, (_, i) => ({ postId: i, distance: 0.1 }));
    const kept = make({
      similar: { state: "done", result: { similarPosts } },
      upload: {
        state: "uploaded",
        instancePostId: 2,
        poolsError: "Couldn't add the post to the pool 'p': Token abc",
        updateTagsState: { total: 1, error: "Stopped." },
      },
    });
    expect(kept?.similar?.similarPosts).toHaveLength(10);
    expect(kept?.warnings).toEqual(["Stopped.", "Couldn't add the post to the pool 'p': Token [removed]"]);
  });

  it("keeps the start time and an earlier search result", () => {
    const previous = entry(1, { startedAt: 5, similar: { similarPosts: [{ postId: 4, distance: 0.2 }] } });
    expect(make({ upload: { state: "uploading" } }, previous)).toMatchObject({
      startedAt: 5,
      similar: { similarPosts: [{ postId: 4, distance: 0.2 }] },
    });
  });

  it("compares entries without their times", () => {
    const a = entry(1);
    expect(sameEntry(a, { ...a, updatedAt: 1, startedAt: 2, revision: 3 })).toBe(true);
    expect(sameEntry(a, { ...a, state: "error" })).toBe(false);
    expect(sameEntry(a, undefined)).toBe(false);
  });
});

describe("a record from a stored entry", () => {
  it("gives a finished import back to the popup", () => {
    expect(recordFromEntry(entry(4), "key")).toEqual({
      instanceId: "instance",
      postKey: "key",
      updatedAt: entry(4).updatedAt,
      revision: 4,
      upload: { state: "uploaded", instancePostId: 4 },
    });
  });

  it("gives a duplicate back as the exact post", () => {
    expect(recordFromEntry(entry(4, { state: "duplicate" }), "key")).toMatchObject({
      upload: { state: "error" },
      exactPostId: 4,
    });
  });

  it("gives an unknown outcome back with its message and warnings", () => {
    expect(
      recordFromEntry(entry(4, { state: "unknown", postId: undefined, error: "E", warnings: ["W"] }), "key"),
    ).toMatchObject({ upload: { state: "unknown", error: "E", poolsError: "W" } });
  });

  it("leaves out a search a restart interrupted, so it can run again", () => {
    const interrupted = recordFromEntry(
      entry(4, { kind: "search", state: "interrupted", postId: undefined, similar: { similarPosts: [] } }),
      "key",
    );
    expect(interrupted).not.toHaveProperty("similar");
    expect(interrupted).not.toHaveProperty("upload");
  });

  it("gives a finished search back with its result", () => {
    const similar = { exactPostId: 2, similarPosts: [{ postId: 2, distance: 0 }] };
    expect(recordFromEntry(entry(2, { kind: "search", state: "done", similar }), "key")).toMatchObject({
      exactPostId: 2,
      similar: { state: "done", result: similar },
    });
  });
});

describe("describing an entry", () => {
  it.each<[Partial<HistoryEntry>, string]>([
    [{ state: "uploaded" }, "Imported"],
    [{ state: "duplicate" }, "Already on the instance"],
    [{ state: "error" }, "Failed"],
    [{ state: "unknown" }, "Outcome unknown"],
    [{ kind: "search", state: "interrupted" }, "Search interrupted"],
    [{ kind: "search", state: "error" }, "Search failed"],
    [{ kind: "search", state: "done", postId: undefined, similar: { similarPosts: [] } }, "No similar posts"],
    [
      { kind: "search", state: "done", postId: undefined, similar: { similarPosts: [{ postId: 1, distance: 1 }] } },
      "Similar posts found (1)",
    ],
  ])("%j as %s", (extra, text) => {
    expect(describeEntry(entry(1, extra))).toBe(text);
  });
});

describe("the stored history", () => {
  it("marks an import and a search a restart interrupted", async () => {
    const { storage, items } = fakeStorage({
      [HISTORY_KEY]: [
        entry(1, { state: "uploading", postId: undefined }),
        entry(2, { kind: "search", state: "searching", postId: undefined }),
        entry(3),
        { broken: true },
      ],
    });
    const store = new HistoryStore(storage, () => NOW);

    const list = await store.list();

    expect(list.map((e) => [e.title, e.state, e.error])).toEqual([
      ["Post 3", "uploaded", undefined],
      ["Post 2", "interrupted", undefined],
      ["Post 1", "unknown", RESTARTED_MESSAGE],
    ]);
    await store.put(entry(4));
    expect((items[HISTORY_KEY] as HistoryEntry[]).map((e) => e.state)).toEqual([
      "unknown",
      "interrupted",
      "uploaded",
      "uploaded",
    ]);
  });

  it(`keeps at most ${HISTORY_LIMIT} entries and none older than 30 days`, async () => {
    const { storage, items } = fakeStorage({
      [HISTORY_KEY]: [entry(0, { updatedAt: NOW - HISTORY_MAX_AGE_MS - 1 })],
    });
    const store = new HistoryStore(storage, () => NOW);

    for (let n = 1; n <= HISTORY_LIMIT + 5; n++) await store.put(entry(n));

    const kept = items[HISTORY_KEY] as HistoryEntry[];
    expect(kept).toHaveLength(HISTORY_LIMIT);
    expect(kept[0].title).toBe("Post 6");
    expect(kept.some((e) => e.title == "Post 0")).toBe(false);
  });

  it("replaces an entry with the same ID", async () => {
    const store = new HistoryStore(fakeStorage().storage, () => NOW);
    await store.put(entry(1, { state: "uploading" }));
    await store.put(entry(1, { state: "uploaded" }));

    expect((await store.list()).map((e) => e.state)).toEqual(["uploaded"]);
  });

  it("is cleared, and keeps only the instances still configured", async () => {
    const { storage, items } = fakeStorage();
    const store = new HistoryStore(storage, () => NOW);
    await store.put(entry(1));
    await store.put(entry(2, { instanceId: "removed" }));

    await store.keepInstances(["instance"]);
    expect((await store.list()).map((e) => e.instanceId)).toEqual(["instance"]);

    await store.clear();
    expect(items).not.toHaveProperty(HISTORY_KEY);
    expect(await store.list()).toEqual([]);
  });

  it("writes one at a time, the last change last", async () => {
    const { storage, writes } = fakeStorage();
    const store = new HistoryStore(storage, () => NOW);

    await Promise.all([store.put(entry(1, { state: "uploading" })), store.put(entry(1, { state: "uploaded" }))]);

    const last = writes.at(-1) as Record<string, HistoryEntry[]>;
    expect(last[HISTORY_KEY].map((e) => e.state)).toEqual(["uploaded"]);
  });

  it("starts empty when storage cannot be read, and reports it", async () => {
    const errors: unknown[] = [];
    const store = new HistoryStore(
      { ...fakeStorage().storage, get: async () => Promise.reject(new Error("broken")) },
      () => NOW,
      (ex) => errors.push(ex),
    );
    expect(await store.list()).toEqual([]);
    expect(errors).toHaveLength(1);
  });
});
