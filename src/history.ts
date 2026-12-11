/**
 * Operation history kept in extension storage, so that results outlive a browser restart
 * and an add-on reload (T-013; ARCHITECTURE §3b, DEC-009; REQ-023 to REQ-025).
 *
 * What crosses into storage is fixed here, not filtered out of what the page or the
 * instance said. An entry holds only:
 *
 * - hashes of the post's key, which holds the content address;
 * - the instance's ID, checked against its format;
 * - the site's name, when it is one of the page readers' names;
 * - a link to the page, only for a post page of a site listed in POST_PAGES, rebuilt from
 *   the site's host and the post's number alone;
 * - states, post IDs and distances, each checked to be a value of its kind;
 * - notes from a fixed list, whose text is written here.
 *
 * No title, error text, user name, token, header, staged token, fetched address, tag, pool
 * or note text is stored. An older stored form is rewritten in this one when read.
 */
import type { OperationRecord } from "~/operations";
import type { PostUploadInfo, PostUploadState, SimpleSimilarPost } from "~/models";

export const HISTORY_KEY = "history";
export const HISTORY_VERSION = 2;
export const HISTORY_LIMIT = 100;
export const HISTORY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const SIMILAR_MAX = 10;

export type ImportState = "uploading" | "uploaded" | "duplicate" | "error" | "unknown";
export type SearchState = "searching" | "done" | "error" | "interrupted";
const IMPORT_STATES: readonly string[] = ["uploading", "uploaded", "duplicate", "error", "unknown"];
const SEARCH_STATES: readonly string[] = ["searching", "done", "error", "interrupted"];

/** What the history says about an outcome, in its own words (see NOTE_TEXT). */
export type HistoryNote = "restarted" | "unanswered" | "failed" | "search-failed" | "tags-failed" | "pools-failed";

export const NOTE_TEXT: Record<HistoryNote, string> = {
  restarted: "The browser or the add-on restarted before the instance answered.",
  unanswered: "The instance did not answer, so the post may have been created.",
  failed: "The import failed.",
  "search-failed": "The search failed.",
  "tags-failed": "Some tags may not have their category from the source site.",
  "pools-failed": "The post could not be added to every pool.",
};
const NOTES = Object.keys(NOTE_TEXT);

/** Why an import's outcome is unknown after a restart; the popup adds what to do. */
export const RESTARTED_MESSAGE = NOTE_TEXT.restarted;

/** The page readers' names (neo-scraper engines), lowercased; "fallback" is not a site. */
export const SITES: readonly string[] = [
  "animepictures",
  "bluesky",
  "danbooru",
  "e-hentai",
  "e621",
  "furaffinity",
  "gelbooru",
  "inkbunny",
  "moebooru",
  "nozomi",
  "philomena",
  "pixiv",
  "reddit",
  "rule34us",
  "sankakucomplex",
  "shimmie2",
  "shuushuu",
  "twitter",
  "zerochan",
];

export interface HistoryEntry {
  v: typeof HISTORY_VERSION;
  /** SHA-256 of the instance ID and the post key, in hex. */
  id: string;
  /** For an image the user chose: the same hash of the scrape's key (T-014). */
  scrapedId?: string;
  instanceId: string;
  kind: "import" | "search";
  /** One of SITES, or "" for a page no site's reader recognized. */
  site: string;
  /** See pageLink; "" when the page is not kept. */
  pageUrl: string;
  state: ImportState | SearchState;
  /** The created post, or the post already on the instance. */
  postId?: number;
  similar?: { exactPostId?: number; similarPosts: SimpleSimilarPost[] };
  notes?: HistoryNote[];
  startedAt: number;
  updatedAt: number;
  revision: number;
}

const HASH = /^[0-9a-f]{64}$/;
const INSTANCE_ID = /^[A-Za-z0-9_-]{1,100}$/;

/** Whether a value is an instance ID the history keeps entries for. */
export const isInstanceId = (x: unknown): x is string => typeof x == "string" && INSTANCE_ID.test(x);

const isPostId = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;
const isNumber = (x: unknown): x is number => typeof x == "number" && Number.isFinite(x);
const isText = (x: unknown): x is string => typeof x == "string";

/** The site a popup post's name gives ("[danbooru] Post 1"), when it is one of SITES. */
export function siteOf(name: string | undefined): string {
  const site = /^\[([^\]]{1,40})\]/.exec(name ?? "")?.[1]?.toLowerCase() ?? "";
  return SITES.includes(site) ? site : "";
}

/**
 * The post pages whose link the history keeps (T-013-F001): for each site's reader, the
 * exact hosts its posts are on, and the post page's path (with Gelbooru's fixed query) for
 * a post's number. A page address is under the control of whoever made the link and can
 * carry anything; only the host, matched exactly, and the number are taken from it.
 */
const POST_PAGES: Record<string, { hosts: readonly string[]; path(url: URL): string | undefined }> = {
  danbooru: {
    hosts: ["danbooru.donmai.us", "safebooru.donmai.us"],
    path: (url) => numbered(url, /^\/posts\/(\d{1,12})\/?$/, (id) => `/posts/${id}`),
  },
  moebooru: {
    hosts: ["yande.re", "konachan.com", "konachan.net"],
    // The words after the number are the post's tags, and are dropped.
    path: (url) => numbered(url, /^\/post\/show\/(\d{1,12})(?:\/[^/]*)?$/, (id) => `/post/show/${id}`),
  },
  gelbooru: {
    hosts: ["gelbooru.com"],
    path: (url) => {
      const q = url.searchParams;
      const id = q.get("id") ?? "";
      const post = url.pathname == "/index.php" && q.get("page") == "post" && q.get("s") == "view";
      return post && /^\d{1,12}$/.test(id) ? `/index.php?page=post&s=view&id=${id}` : undefined;
    },
  },
  e621: {
    hosts: ["e621.net", "e926.net"],
    path: (url) => numbered(url, /^\/posts\/(\d{1,12})\/?$/, (id) => `/posts/${id}`),
  },
  zerochan: {
    hosts: ["www.zerochan.net", "zerochan.net"],
    path: (url) => numbered(url, /^\/(\d{1,12})\/?$/, (id) => `/${id}`),
  },
  pixiv: {
    hosts: ["www.pixiv.net"],
    path: (url) => {
      const match = /^\/(en\/)?artworks\/(\d{1,12})\/?$/.exec(url.pathname);
      return match ? `/${match[1] ? "en/" : ""}artworks/${match[2]}` : undefined;
    },
  },
  twitter: {
    hosts: ["x.com", "twitter.com"],
    // The account name in the address is not kept; the post's number finds the post.
    path: (url) => numbered(url, /^\/[A-Za-z0-9_]{1,15}\/status\/(\d{1,20})(?:\/.*)?$/, (id) => `/i/status/${id}`),
  },
};

/** A post page's path rebuilt from the number `pattern` finds in the address's path. */
function numbered(url: URL, pattern: RegExp, build: (id: string) => string): string | undefined {
  const id = pattern.exec(url.pathname)?.[1];
  return id ? build(id) : undefined;
}

/**
 * The page link an entry keeps, or "": only a post page of the site the page was read as,
 * on one of that site's hosts (no user, password or port), rebuilt as
 * `https://<host><post page path>` from the post's number. Query, fragment and every other
 * part of the address are dropped. Also the only page address a retry may look for.
 */
export function pageLink(site: string, pageUrl: string | undefined): string {
  const page = Object.hasOwn(POST_PAGES, site) ? POST_PAGES[site] : undefined;
  if (!page) return "";
  let url: URL;
  try {
    url = new URL(pageUrl ?? "");
  } catch {
    return "";
  }
  if (url.protocol != "https:" && url.protocol != "http:") return "";
  if (url.username || url.password || url.port || !page.hosts.includes(url.hostname)) return "";
  const path = page.path(url);
  return path ? `https://${url.hostname}${path}` : "";
}

/** What the background page knows of a post that its entry uses. */
export interface PostFacts {
  name?: string;
  pageUrl?: string;
}

/** The hash a post's entry is stored under. */
export async function entryId(instanceId: string, postKey: string): Promise<string> {
  const data = new TextEncoder().encode(`${instanceId}\n${postKey}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Similar posts as stored: valid post IDs and finite distances only, at most ten. */
function storableSimilar(value: unknown): HistoryEntry["similar"] {
  if (!value || typeof value != "object") return undefined;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.similarPosts)) return undefined;
  const similarPosts = (v.similarPosts as unknown[])
    .filter((x): x is Record<string, unknown> => !!x && typeof x == "object")
    .filter((x) => isPostId(x.postId) && isNumber(x.distance))
    .slice(0, SIMILAR_MAX)
    .map((x) => ({ postId: x.postId as number, distance: x.distance as number }));
  return { exactPostId: isPostId(v.exactPostId) ? v.exactPostId : undefined, similarPosts };
}

function storableNotes(notes: readonly unknown[]): HistoryNote[] | undefined {
  const kept = [...new Set(notes.filter((n): n is HistoryNote => isText(n) && NOTES.includes(n)))];
  return kept.length ? kept : undefined;
}

/**
 * The entry for an operation record, or undefined when there is nothing to keep yet.
 * `previous` keeps the start time and a search result the record no longer holds.
 */
export function entryFromRecord(
  record: OperationRecord,
  post: PostFacts,
  ids: { id: string; scrapedId?: string },
  previous: HistoryEntry | undefined,
  now: number,
): HistoryEntry | undefined {
  if (!isInstanceId(record.instanceId) || !HASH.test(ids.id)) return undefined;
  const upload = record.upload;
  let kind: HistoryEntry["kind"];
  let state: string;
  let postId: unknown;
  const notes: HistoryNote[] = [];
  if (upload) {
    kind = "import";
    if (upload.state == "error" && isPostId(record.exactPostId) && !upload.error) {
      state = "duplicate";
      postId = record.exactPostId;
    } else {
      state = upload.state;
      postId = upload.state == "uploaded" ? upload.instancePostId : undefined;
      if (upload.state == "unknown") notes.push("unanswered");
      if (upload.state == "error") notes.push("failed");
    }
    if (upload.updateTagsState?.error) notes.push("tags-failed");
    if (upload.poolsError) notes.push("pools-failed");
  } else if (record.similar && previous?.kind == "import") {
    // A search does not end an import: the stored outcome stays, with the search's result
    // beside it, even when the record lacks it because the history could not be read as
    // the search started (T-015-F002).
    kind = "import";
    state = previous.state;
    postId = previous.postId;
    notes.push(...(previous.notes ?? []));
  } else if (record.similar) {
    kind = "search";
    state = record.similar.state;
    if (state == "error") notes.push("search-failed");
    postId = state == "done" ? record.exactPostId : undefined;
  } else {
    return undefined;
  }
  if (!(kind == "import" ? IMPORT_STATES : SEARCH_STATES).includes(state)) return undefined;
  const result = record.similar?.state == "done" ? record.similar.result : undefined;
  const site = siteOf(post.name);
  return {
    v: HISTORY_VERSION,
    id: ids.id,
    scrapedId: ids.scrapedId && HASH.test(ids.scrapedId) ? ids.scrapedId : undefined,
    instanceId: record.instanceId,
    kind,
    site,
    pageUrl: pageLink(site, post.pageUrl),
    state: state as HistoryEntry["state"],
    postId: isPostId(postId) ? postId : undefined,
    similar: storableSimilar(result ?? previous?.similar),
    notes: storableNotes(notes),
    startedAt: isNumber(previous?.startedAt) ? previous.startedAt : now,
    updatedAt: now,
    revision: isNumber(record.revision) ? record.revision : 0,
  };
}

/** Whether two entries say the same, apart from their times. */
export function sameEntry(a: HistoryEntry | undefined, b: HistoryEntry | undefined): boolean {
  const strip = (e: HistoryEntry | undefined) => e && JSON.stringify({ ...e, startedAt: 0, updatedAt: 0, revision: 0 });
  return strip(a) === strip(b);
}

/** The text of an entry's notes, or of those among `which`, as one message. */
export function notesText(entry: Pick<HistoryEntry, "notes">, which?: readonly HistoryNote[]): string | undefined {
  const text = (entry.notes ?? []).filter((n) => !which || which.includes(n)).map((n) => NOTE_TEXT[n]);
  return text.length ? text.join(" ") : undefined;
}

/**
 * An operation record for the popup, built from a stored entry (`get_operations` after a
 * restart). It carries no token, so a later import stages the content again.
 */
export function recordFromEntry(entry: HistoryEntry, postKey: string): OperationRecord {
  const record: OperationRecord = {
    instanceId: entry.instanceId,
    postKey,
    updatedAt: entry.updatedAt,
    revision: entry.revision,
  };
  if (entry.kind == "import") {
    const upload: PostUploadInfo = {
      state: (entry.state == "duplicate" ? "error" : entry.state) as PostUploadState,
    };
    const error = notesText(entry, ["restarted", "unanswered", "failed"]);
    if (error) upload.error = error;
    if (entry.state == "uploaded" && entry.postId) upload.instancePostId = entry.postId;
    const warnings = notesText(entry, ["tags-failed", "pools-failed"]);
    if (warnings) upload.poolsError = warnings;
    record.upload = upload;
    if (entry.state == "duplicate" && entry.postId) record.exactPostId = entry.postId;
  } else if (entry.state == "error") {
    record.similar = { state: "error", error: notesText(entry, ["search-failed"]) };
  } else if (entry.state == "done" && entry.postId) {
    record.exactPostId = entry.postId;
  }
  // A search that did not finish is left out, so the popup can search again.
  if (entry.similar && entry.state != "interrupted" && entry.state != "searching") {
    record.similar ??= {
      state: "done",
      result: { exactPostId: entry.similar.exactPostId, similarPosts: [...entry.similar.similarPosts] },
    };
  }
  return record;
}

/** How an entry is described in the history view. */
export function describeEntry(entry: HistoryEntry): string {
  if (entry.kind == "import") {
    return {
      uploading: "Importing",
      uploaded: "Imported",
      duplicate: "Already on the instance",
      error: "Failed",
      unknown: "Outcome unknown",
    }[entry.state as ImportState];
  }
  switch (entry.state as SearchState) {
    case "searching":
      return "Searching";
    case "error":
      return "Search failed";
    case "interrupted":
      return "Search interrupted";
    default: {
      if (entry.postId) return "Already on the instance";
      const count = entry.similar?.similarPosts.filter((x) => x.postId != entry.similar?.exactPostId).length ?? 0;
      return count ? `Similar posts found (${count})` : "No similar posts";
    }
  }
}

/**
 * A stored value as an entry in the current form, or undefined when it is not one. An
 * entry of the first form (before version 2) keeps its outcome only: its title, page
 * address and texts are dropped, since what they held cannot be checked now.
 */
export function readEntry(value: unknown): HistoryEntry | undefined {
  if (!value || typeof value != "object") return undefined;
  const v = value as Record<string, unknown>;
  if (!isText(v.id) || !HASH.test(v.id) || !isInstanceId(v.instanceId)) return undefined;
  if (v.kind != "import" && v.kind != "search") return undefined;
  const states = v.kind == "import" ? IMPORT_STATES : SEARCH_STATES;
  if (!isText(v.state) || !states.includes(v.state)) return undefined;
  if (!isNumber(v.startedAt) || !isNumber(v.updatedAt) || !isNumber(v.revision)) return undefined;
  const current = v.v === HISTORY_VERSION;
  const site = current && isText(v.site) && SITES.includes(v.site) ? v.site : "";
  let notes = current && Array.isArray(v.notes) ? storableNotes(v.notes) : undefined;
  if (!current) {
    // The first form's texts are replaced by the notes its state implies.
    const implied: HistoryNote[] = [];
    if (v.state == "unknown") implied.push(v.error == NOTE_TEXT.restarted ? "restarted" : "unanswered");
    if (v.state == "error") implied.push(v.kind == "import" ? "failed" : "search-failed");
    notes = storableNotes(implied);
  }
  return {
    v: HISTORY_VERSION,
    id: v.id,
    scrapedId: isText(v.scrapedId) && HASH.test(v.scrapedId) ? v.scrapedId : undefined,
    instanceId: v.instanceId,
    kind: v.kind as HistoryEntry["kind"],
    site,
    // An entry of this form written under the earlier, wider link rule keeps only what
    // the rule now allows.
    pageUrl: isText(v.pageUrl) ? pageLink(site, v.pageUrl) : "",
    state: v.state as HistoryEntry["state"],
    postId: isPostId(v.postId) ? v.postId : undefined,
    similar: storableSimilar(v.similar),
    notes,
    startedAt: v.startedAt,
    updatedAt: v.updatedAt,
    revision: v.revision,
  };
}

/** A value as storage keeps it, so that what is compared is what storage holds. */
const asStored = (value: unknown) => JSON.stringify(value);

/** The part of `browser.storage.local` the store uses. */
export interface HistoryStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * The stored history. Only the background page writes it, through one queue, so writes
 * never overlap. Loading marks operations that a restart interrupted, and rewrites what
 * storage holds when it is not exactly the entries read from it.
 */
export class HistoryStore {
  private entries: HistoryEntry[] = [];
  private loading?: Promise<void>;
  private writes: Promise<void> = Promise.resolve();

  constructor(
    private readonly storage: HistoryStorage,
    private readonly now: () => number = () => Date.now(),
    private readonly onError: (ex: unknown) => void = () => undefined,
  ) {}

  /**
   * Read the stored entries once; an import or search a restart interrupted is marked so.
   * When storage cannot be read, this rejects and the next use reads again: until then
   * nothing is written, since a write would replace entries that could not be read.
   */
  load(): Promise<void> {
    this.loading ??= (async () => {
      let stored: unknown;
      try {
        stored = (await this.storage.get(HISTORY_KEY))[HISTORY_KEY];
      } catch (ex) {
        this.loading = undefined;
        this.onError(ex);
        throw ex;
      }
      const entries = (Array.isArray(stored) ? stored.map(readEntry) : []).filter((x): x is HistoryEntry => !!x);
      for (const entry of entries) {
        if (entry.state == "uploading") {
          entry.state = "unknown";
          entry.notes = storableNotes(["restarted", ...(entry.notes ?? []).filter((n) => n != "unanswered")]);
        } else if (entry.state == "searching") {
          entry.state = "interrupted";
        }
      }
      this.entries = entries;
      this.prune();
      // Anything stored that is not exactly these entries, such as an older form or a
      // value that is no entry, is replaced.
      if (stored !== undefined && asStored(stored) !== asStored(this.entries)) this.save().catch(() => undefined);
    })();
    return this.loading;
  }

  /** The entries, newest first. */
  async list(): Promise<HistoryEntry[]> {
    await this.load();
    if (this.prune()) this.save().catch(() => undefined);
    return [...this.entries].sort((a, b) => b.updatedAt - a.updatedAt).map((e) => readEntry(e)!);
  }

  async get(id: string): Promise<HistoryEntry | undefined> {
    await this.load();
    const entry = this.entries.find((e) => e.id == id);
    return entry && readEntry(entry);
  }

  /**
   * Store an entry in place of the one with its ID. What is stored is the entry read back
   * (readEntry); a full history drops its oldest other entry, never this one. Resolves,
   * once storage holds it, with the entry as written; rejects when it could not be
   * written.
   */
  async put(entry: HistoryEntry): Promise<HistoryEntry | undefined> {
    await this.load();
    const checked = readEntry(entry);
    if (!checked) throw new Error("Not a history entry.");
    this.entries = this.entries.filter((e) => e.id != checked.id);
    this.entries.push(checked);
    this.prune(checked.id);
    // save() takes its snapshot now, so this is what storage will hold.
    const written = this.entries.find((e) => e.id == checked.id);
    await this.save();
    return written && readEntry(written);
  }

  /** Remove every entry. Rejects, keeping the entries, when storage could not be cleared. */
  async clear(): Promise<void> {
    await this.load();
    await this.enqueue(() => this.storage.remove(HISTORY_KEY));
    this.entries = [];
  }

  /** Remove the entries of instances the options no longer list. */
  async keepInstances(instanceIds: readonly string[]): Promise<void> {
    await this.load();
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => instanceIds.includes(e.instanceId));
    if (this.entries.length != before) await this.save();
  }

  /**
   * Drop entries past the age limit and the oldest past the count limit, keeping the entry
   * `keep` names whatever its time, as when the clock was set back (T-013-F002).
   */
  private prune(keep?: string): boolean {
    const before = this.entries.length;
    const oldest = this.now() - HISTORY_MAX_AGE_MS;
    const kept = this.entries.filter((e) => e.id == keep);
    const others = this.entries
      .filter((e) => e.id != keep && e.updatedAt >= oldest)
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .slice(-(HISTORY_LIMIT - kept.length));
    this.entries = [...others, ...kept].sort((a, b) => a.updatedAt - b.updatedAt);
    return this.entries.length != before;
  }

  private save(): Promise<void> {
    const snapshot = JSON.parse(asStored(this.entries));
    return this.enqueue(() => this.storage.set({ [HISTORY_KEY]: snapshot }));
  }

  /** Run a write after those before it. Its result rejects if it fails; the queue goes on. */
  private enqueue(write: () => Promise<void>): Promise<void> {
    const result = this.writes.then(write);
    this.writes = result.catch((ex) => this.onError(ex));
    return result;
  }
}
