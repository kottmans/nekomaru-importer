import { describe, expect, it } from "vitest";
import {
  HISTORY_KEY,
  HISTORY_LIMIT,
  HISTORY_MAX_AGE_MS,
  HISTORY_VERSION,
  HistoryStore,
  NOTE_TEXT,
  RESTARTED_MESSAGE,
  describeEntry,
  entryFromRecord,
  entryId,
  pageLink,
  readEntry,
  recordFromEntry,
  sameEntry,
  siteOf,
  type HistoryEntry,
  type HistoryStorage,
} from "~/history";
import type { OperationRecord } from "~/operations";

const ID = "a".repeat(64);
const NOW = 1_800_000_000_000;
const SECRET = "SECRETvalue123";

function fakeStorage(initial: Record<string, unknown> = {}) {
  const items: Record<string, unknown> = JSON.parse(JSON.stringify(initial));
  const writes: unknown[] = [];
  const failures = { set: false, remove: false };
  const storage: HistoryStorage = {
    get: async (key) => (key in items ? { [key]: JSON.parse(JSON.stringify(items[key])) } : {}),
    set: async (values) => {
      if (failures.set) throw new Error("set failed");
      writes.push(JSON.parse(JSON.stringify(values)));
      Object.assign(items, JSON.parse(JSON.stringify(values)));
    },
    remove: async (key) => {
      if (failures.remove) throw new Error("remove failed");
      delete items[key];
    },
  };
  return { storage, items, writes, failures };
}

function entry(n: number, extra: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    v: HISTORY_VERSION,
    id: n.toString(16).padStart(64, "0"),
    instanceId: "instance",
    kind: "import",
    site: "danbooru",
    pageUrl: `https://danbooru.donmai.us/posts/${n}`,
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

describe("what crosses into storage (REQ-025)", () => {
  it("names only the page readers' sites", () => {
    expect(siteOf("[danbooru] Post 1")).toBe("danbooru");
    expect(siteOf("[E-hentai] Gallery")).toBe("e-hentai");
    expect(siteOf("[fallback] Upload as URL")).toBe("");
    expect(siteOf(`[${SECRET}] Post`)).toBe("");
    expect(siteOf("no brackets")).toBe("");
  });

  it("keeps a post page's link rebuilt from the site's host and the post's number alone", () => {
    for (const [site, page, link] of [
      [
        "danbooru",
        `https://danbooru.donmai.us/posts/123?q=blue_hair&token=${SECRET}#c`,
        "https://danbooru.donmai.us/posts/123",
      ],
      ["danbooru", "http://safebooru.donmai.us/posts/5/", "https://safebooru.donmai.us/posts/5"],
      ["moebooru", `https://yande.re/post/show/123/${SECRET}-tags`, "https://yande.re/post/show/123"],
      ["moebooru", "https://konachan.net/post/show/9", "https://konachan.net/post/show/9"],
      [
        "gelbooru",
        `https://gelbooru.com/index.php?page=post&s=view&id=5&tags=${SECRET}&api_key=${SECRET}`,
        "https://gelbooru.com/index.php?page=post&s=view&id=5",
      ],
      ["e621", "https://e926.net/posts/77?q=x", "https://e926.net/posts/77"],
      ["zerochan", `https://www.zerochan.net/4096?${SECRET}`, "https://www.zerochan.net/4096"],
      ["pixiv", "https://www.pixiv.net/en/artworks/123?p=1", "https://www.pixiv.net/en/artworks/123"],
      ["pixiv", "https://www.pixiv.net/artworks/123", "https://www.pixiv.net/artworks/123"],
      [
        "twitter",
        `https://twitter.com/${SECRET.slice(0, 12)}/status/1234567890123456789/photo/1`,
        "https://twitter.com/i/status/1234567890123456789",
      ],
    ]) {
      expect(pageLink(site, page)).toBe(link);
      // What is kept reads back as itself, so a stored link survives being read again.
      expect(pageLink(site, link)).toBe(link);
    }
  });

  it("keeps no link for another host, another path, a value that is not a post number, or another site", () => {
    for (const [site, page] of [
      ["danbooru", "https://booru.example/posts/1"],
      ["danbooru", "https://danbooru.donmai.us.evil.example/posts/1"],
      ["danbooru", "https://danbooru.donmai.us./posts/1"],
      ["danbooru", "https://danbooru.donmai.us:8443/posts/1"],
      ["danbooru", "https://u:p@danbooru.donmai.us/posts/1"],
      ["danbooru", `https://danbooru.donmai.us/posts/${SECRET}`],
      ["danbooru", `https://danbooru.donmai.us/posts/1/${SECRET}`],
      ["danbooru", `https://danbooru.donmai.us/${SECRET}/posts/1`],
      ["danbooru", "https://danbooru.donmai.us/posts/1234567890123"],
      ["danbooru", "https://yande.re/post/show/1"],
      ["moebooru", "https://danbooru.donmai.us/posts/1"],
      ["moebooru", `https://yande.re/post/show/1/a/${SECRET}`],
      ["gelbooru", "https://gelbooru.com/index.php?page=post&s=list&id=5"],
      ["gelbooru", `https://gelbooru.com/index.php?page=post&s=view&id=${SECRET}`],
      ["pixiv", `https://www.pixiv.net/${SECRET}/artworks/1`],
      ["twitter", `https://x.com/${"a".repeat(16)}/status/1`],
      ["zerochan", `https://www.zerochan.net/${SECRET}`],
      ["philomena", "https://derpibooru.org/images/1"],
      ["reddit", "https://www.reddit.com/r/x/comments/abc/"],
      ["", "https://danbooru.donmai.us/posts/1"],
      ["__proto__", "https://danbooru.donmai.us/posts/1"],
      ["constructor", "https://danbooru.donmai.us/posts/1"],
      ["danbooru", "javascript:alert(1)"],
      ["danbooru", "not a url"],
      ["danbooru", ""],
    ]) {
      expect(pageLink(site, page)).toBe("");
    }
    expect(pageLink("danbooru", undefined)).toBe("");
  });

  it("matches a post by a hash of its key", async () => {
    const id = await entryId("instance", "page\ncontent\nname");
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    expect(id).toBe(await entryId("instance", "page\ncontent\nname"));
    expect(id).not.toBe(await entryId("other", "page\ncontent\nname"));
    expect(id).not.toContain("content");
  });

  it("stores none of a failure's text, the title or a page no site recognized", () => {
    const stored = entryFromRecord(
      record({ upload: { state: "error", error: `Token ${SECRET} at https://cdn.example/${SECRET}.png` } }),
      { name: `[fallback] ${SECRET}`, pageUrl: `https://cdn.example/${SECRET}/page` },
      { id: ID },
      undefined,
      NOW,
    );
    expect(JSON.stringify(stored)).not.toContain(SECRET);
    expect(stored).toMatchObject({ site: "", pageUrl: "", notes: ["failed"] });
  });

  it("stores only valid post IDs and distances from an instance's answer", () => {
    const stored = entryFromRecord(
      record({
        similar: {
          state: "done",
          result: {
            exactPostId: { nested: SECRET } as never,
            similarPosts: [
              { postId: { nested: SECRET } as never, distance: 0.1 },
              { postId: 3, distance: SECRET as never },
              { postId: 4, distance: 0.2, extra: SECRET } as never,
              { postId: 1.5, distance: 0.1 },
              { postId: -2, distance: 0.1 },
            ],
          },
        },
        exactPostId: { nested: SECRET } as never,
      }),
      {},
      { id: ID },
      undefined,
      NOW,
    );
    expect(JSON.stringify(stored)).not.toContain(SECRET);
    expect(stored?.postId).toBeUndefined();
    expect(stored?.similar).toEqual({ exactPostId: undefined, similarPosts: [{ postId: 4, distance: 0.2 }] });
  });

  it("reads back only well-formed entries, built again from their values", () => {
    const tampered = {
      ...entry(1),
      notes: ["failed", SECRET],
      extra: SECRET,
      site: SECRET,
      similar: { similarPosts: [{ postId: 2, distance: 0, more: { SECRET } }], exactPostId: { SECRET } },
    };
    const read = readEntry(tampered);
    expect(JSON.stringify(read)).not.toContain(SECRET);
    expect(read).toMatchObject({ notes: ["failed"], site: "", pageUrl: "" });
    for (const bad of [
      null,
      "text",
      { ...entry(1), id: "short" },
      { ...entry(1), instanceId: "has spaces" },
      { ...entry(1), kind: "other" },
      { ...entry(1), state: "searching" },
      { ...entry(1), updatedAt: "now" },
    ]) {
      expect(readEntry(bad)).toBeUndefined();
    }
  });

  it("keeps only the outcome of an entry of the first form", () => {
    const first = {
      id: ID,
      instanceId: "instance",
      kind: "import",
      title: `Post ${SECRET}`,
      pageUrl: "https://danbooru.donmai.us/posts/1",
      state: "unknown",
      error: `No answer from ${SECRET}`,
      warnings: [SECRET],
      startedAt: 1,
      updatedAt: 2,
      revision: 3,
    };
    const read = readEntry(first);
    expect(JSON.stringify(read)).not.toContain(SECRET);
    expect(read).toEqual({
      v: HISTORY_VERSION,
      id: ID,
      scrapedId: undefined,
      instanceId: "instance",
      kind: "import",
      site: "",
      pageUrl: "",
      state: "unknown",
      postId: undefined,
      similar: undefined,
      notes: ["unanswered"],
      startedAt: 1,
      updatedAt: 2,
      revision: 3,
    });
    expect(readEntry({ ...first, error: RESTARTED_MESSAGE })?.notes).toEqual(["restarted"]);
  });

  it("keeps of an entry stored under the earlier link rule only the link the rule allows now", () => {
    const earlier = { ...entry(1), pageUrl: `https://danbooru.donmai.us/posts/1?q=${SECRET}` };
    expect(readEntry(earlier)?.pageUrl).toBe("https://danbooru.donmai.us/posts/1");
    for (const pageUrl of [`https://booru.example/${SECRET}/posts/1`, `https://danbooru.donmai.us/${SECRET}`]) {
      const read = readEntry({ ...entry(1), pageUrl });
      expect(read?.pageUrl).toBe("");
      expect(JSON.stringify(read)).not.toContain(SECRET);
    }
  });
});

describe("an entry from an operation record", () => {
  const post = { name: "[danbooru] Post", pageUrl: "https://danbooru.donmai.us/posts/1?token=x" };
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
      { kind: "import", state: "error", notes: ["failed"] },
    ],
    ["an unknown outcome", { upload: { state: "unknown", error: "No answer." } }, { notes: ["unanswered"] }],
    ["a search running", { similar: { state: "searching" } }, { kind: "search", state: "searching" }],
    [
      "a search with an exact match",
      { similar: { state: "done", result: { exactPostId: 3, similarPosts: [] } }, exactPostId: 3 },
      { kind: "search", state: "done", postId: 3 },
    ],
    ["a failed search", { similar: { state: "error", error: "Down." } }, { notes: ["search-failed"] }],
  ])("keeps %s", (_label, r, expected) => {
    expect(make(r)).toMatchObject({
      ...expected,
      v: HISTORY_VERSION,
      site: "danbooru",
      pageUrl: "https://danbooru.donmai.us/posts/1",
    });
  });

  it("keeps a stored import when a record holds only a search (T-015-F002)", () => {
    const stored = make({ upload: { state: "unknown", error: "No answer." } })!;
    const result = { exactPostId: 3, similarPosts: [{ postId: 3, distance: 0 }] };

    expect(make({ similar: { state: "done", result } }, stored)).toMatchObject({
      kind: "import",
      state: "unknown",
      notes: ["unanswered"],
      similar: result,
    });
    expect(make({ similar: { state: "searching" } }, stored)).toMatchObject({ kind: "import", state: "unknown" });
    const search = make({ similar: { state: "done", result } })!;
    expect(make({ similar: { state: "error", error: "Down." } }, search)).toMatchObject({ kind: "search" });
  });

  it("keeps nothing for a record without an upload or a search, or of a malformed instance", () => {
    expect(make({})).toBeUndefined();
    expect(
      entryFromRecord(record({ instanceId: "bad id", upload: { state: "uploading" } }), post, { id: ID }, undefined, 1),
    ).toBeUndefined();
  });

  it("keeps at most ten similar posts, and notes for steps that failed after creation", () => {
    const similarPosts = Array.from({ length: 15 }, (_, i) => ({ postId: i + 1, distance: 0.1 }));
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
    expect(kept?.notes).toEqual(["tags-failed", "pools-failed"]);
    expect(JSON.stringify(kept)).not.toContain("Token");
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

  it("gives an unknown outcome back with the text of its notes", () => {
    expect(
      recordFromEntry(entry(4, { state: "unknown", postId: undefined, notes: ["restarted", "pools-failed"] }), "key"),
    ).toMatchObject({
      upload: { state: "unknown", error: RESTARTED_MESSAGE, poolsError: NOTE_TEXT["pools-failed"] },
    });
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

    expect(list.map((e) => [e.revision, e.state, e.notes])).toEqual([
      [3, "uploaded", undefined],
      [2, "interrupted", undefined],
      [1, "unknown", ["restarted"]],
    ]);
    await store.put(entry(4));
    expect((items[HISTORY_KEY] as HistoryEntry[]).map((e) => e.state)).toEqual([
      "unknown",
      "interrupted",
      "uploaded",
      "uploaded",
    ]);
  });

  it("rewrites storage when what it holds is not exactly the entries read from it", async () => {
    const { storage, items, writes } = fakeStorage({
      [HISTORY_KEY]: [
        { ...entry(1), extra: { nested: SECRET } },
        { ...entry(2), v: undefined, title: SECRET, error: SECRET, state: "error" },
      ],
    });
    const store = new HistoryStore(storage, () => NOW);

    await store.list();
    await new Promise((resolve) => setTimeout(resolve));

    expect(writes).toHaveLength(1);
    expect(JSON.stringify(items)).not.toContain(SECRET);
    expect((items[HISTORY_KEY] as HistoryEntry[]).map((e) => [e.v, e.notes])).toEqual([
      [HISTORY_VERSION, undefined],
      [HISTORY_VERSION, ["failed"]],
    ]);
  });

  it("does not write when storage already holds exactly its entries", async () => {
    const { storage, writes } = fakeStorage({ [HISTORY_KEY]: [readEntry(entry(1))] });
    await new HistoryStore(storage, () => NOW).list();
    await new Promise((resolve) => setTimeout(resolve));
    expect(writes).toHaveLength(0);
  });

  it(`keeps at most ${HISTORY_LIMIT} entries and none older than 30 days`, async () => {
    const { storage, items } = fakeStorage({
      [HISTORY_KEY]: [entry(0, { updatedAt: NOW - HISTORY_MAX_AGE_MS - 1 })],
    });
    const store = new HistoryStore(storage, () => NOW);

    for (let n = 1; n <= HISTORY_LIMIT + 5; n++) await store.put(entry(n));

    const kept = items[HISTORY_KEY] as HistoryEntry[];
    expect(kept).toHaveLength(HISTORY_LIMIT);
    expect(kept[0].revision).toBe(6);
    expect(kept.some((e) => e.revision == 0)).toBe(false);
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

  it("says when it could not be cleared, and keeps its entries", async () => {
    const { storage, items, failures } = fakeStorage();
    const errors: unknown[] = [];
    const store = new HistoryStore(
      storage,
      () => NOW,
      (ex) => errors.push(ex),
    );
    await store.put(entry(1));
    failures.remove = true;

    await expect(store.clear()).rejects.toThrow("remove failed");

    expect(await store.list()).toHaveLength(1);
    expect(items[HISTORY_KEY]).toHaveLength(1);
    expect(errors).toHaveLength(1);
  });

  it("says when an entry could not be written, and goes on writing", async () => {
    const { storage, items, failures } = fakeStorage();
    const store = new HistoryStore(storage, () => NOW);
    failures.set = true;
    await expect(store.put(entry(1))).rejects.toThrow("set failed");
    failures.set = false;

    await store.put(entry(2));

    expect((items[HISTORY_KEY] as HistoryEntry[]).map((e) => e.revision)).toEqual([1, 2]);
  });

  it("writes one at a time, the last change last", async () => {
    const { storage, writes } = fakeStorage();
    const store = new HistoryStore(storage, () => NOW);

    await Promise.all([store.put(entry(1, { state: "uploading" })), store.put(entry(1, { state: "uploaded" }))]);

    const last = writes.at(-1) as Record<string, HistoryEntry[]>;
    expect(last[HISTORY_KEY].map((e) => e.state)).toEqual(["uploaded"]);
  });

  it("keeps the entry it writes when the history is full of later entries, and returns it (T-013-F002)", async () => {
    const full = Array.from({ length: HISTORY_LIMIT }, (_, n) =>
      readEntry(entry(n + 1, { updatedAt: NOW + 1_000_000 + n })),
    );
    const { storage, items } = fakeStorage({ [HISTORY_KEY]: full });
    const store = new HistoryStore(storage, () => NOW);
    const written = await store.put(entry(500, { state: "uploading", updatedAt: NOW }));

    expect(written).toMatchObject({ id: entry(500).id, state: "uploading" });
    const stored = items[HISTORY_KEY] as HistoryEntry[];
    expect(stored).toHaveLength(HISTORY_LIMIT);
    expect(stored.map((e) => e.id)).toContain(entry(500).id);
    // The oldest of the others made room.
    expect(stored.map((e) => e.id)).not.toContain(entry(1).id);
  });

  it("writes nothing over a history it cannot read, and reads it again on next use (T-013-F002)", async () => {
    const errors: unknown[] = [];
    const { storage, items, writes } = fakeStorage({ [HISTORY_KEY]: [readEntry(entry(1, { state: "uploading" }))] });
    let broken = true;
    const store = new HistoryStore(
      { ...storage, get: (key) => (broken ? Promise.reject(new Error("broken")) : storage.get(key)) },
      () => NOW,
      (ex) => errors.push(ex),
    );
    await expect(store.list()).rejects.toThrow("broken");
    await expect(store.put(entry(2))).rejects.toThrow("broken");
    await expect(store.keepInstances([])).rejects.toThrow("broken");
    await expect(store.clear()).rejects.toThrow("broken");
    expect(writes).toEqual([]);
    expect((items[HISTORY_KEY] as HistoryEntry[]).map((e) => e.id)).toEqual([entry(1).id]);
    expect(errors.length).toBeGreaterThan(0);

    broken = false;
    await store.put(entry(2));
    // The entry the restart interrupted is kept, marked so, next to the new one.
    expect((items[HISTORY_KEY] as HistoryEntry[]).map((e) => [e.id, e.state])).toEqual([
      [entry(1).id, "unknown"],
      [entry(2).id, "uploaded"],
    ]);
  });
});
