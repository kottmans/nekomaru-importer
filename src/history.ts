/**
 * Operation history kept in extension storage, so that results outlive a browser restart
 * and an add-on reload (T-013; ARCHITECTURE §3b, DEC-009; REQ-023 to REQ-025).
 *
 * The history is a reduced copy of the background page's operation records: no user name,
 * token, header, staged token, fetched URL, content URL, media, tag, pool or note is
 * stored, and errors are kept only as a safe description. Posts are matched by a hash of
 * their key, which holds the content URL.
 */
import type { OperationRecord } from "~/operations";
import type { PostUploadInfo, PostUploadState, SimpleSimilarPost } from "~/models";

export const HISTORY_KEY = "history";
export const HISTORY_LIMIT = 100;
export const HISTORY_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const TITLE_MAX = 200;
export const PAGE_MAX = 500;
export const TEXT_MAX = 300;
export const SIMILAR_MAX = 10;

export type ImportState = "uploading" | "uploaded" | "duplicate" | "error" | "unknown";
export type SearchState = "searching" | "done" | "error" | "interrupted";
const IMPORT_STATES: readonly string[] = ["uploading", "uploaded", "duplicate", "error", "unknown"];
const SEARCH_STATES: readonly string[] = ["searching", "done", "error", "interrupted"];

export interface HistoryEntry {
  /** SHA-256 of the instance ID and the post key, in hex. */
  id: string;
  /** For an image the user chose: the same hash of the scrape's key (T-014). */
  scrapedId?: string;
  instanceId: string;
  kind: "import" | "search";
  title: string;
  pageUrl: string;
  state: ImportState | SearchState;
  /** The created post, or the post already on the instance. */
  postId?: number;
  similar?: { exactPostId?: number; similarPosts: SimpleSimilarPost[] };
  error?: string;
  warnings?: string[];
  startedAt: number;
  updatedAt: number;
  revision: number;
}

/** Why an import's outcome is unknown after a restart; the popup adds what to do. */
export const RESTARTED_MESSAGE = "The browser or the add-on restarted before the instance answered.";

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

/** Query parameters with names like these may carry a secret, and are not stored. */
const SENSITIVE_PARAMETER = /token|key|auth|sig|session|sid|pass|secret|code/i;

/** A page URL fit to store: http(s) only, without user information, fragment or sensitive parameters. */
export function safePageUrl(text: string | undefined): string {
  let url: URL;
  try {
    url = new URL(text ?? "");
  } catch {
    return "";
  }
  if (url.protocol != "http:" && url.protocol != "https:") return "";
  url.username = "";
  url.password = "";
  url.hash = "";
  for (const name of [...new Set(url.searchParams.keys())]) {
    if (SENSITIVE_PARAMETER.test(name)) url.searchParams.delete(name);
  }
  return truncate(url.href, PAGE_MAX);
}

/**
 * An error or warning reduced before it is stored: credentials after Token, Basic or
 * Bearer removed, every URL without user information, query and fragment, every long
 * opaque run removed, whitespace collapsed, at most 300 characters.
 */
export function safeDescription(text: string | undefined): string | undefined {
  if (!text) return undefined;
  let s = String(text);
  s = s.replace(/\b(Token|Basic|Bearer)\s+\S+/gi, "$1 [removed]");
  s = s.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi, (match) => {
    try {
      const url = new URL(match);
      return `${url.protocol}//${url.host}${url.pathname}`;
    } catch {
      return "[address]";
    }
  });
  s = s.replace(/[A-Za-z0-9+/=_-]{24,}/g, "[removed]");
  s = s.replace(/\s+/g, " ").trim();
  return s ? truncate(s, TEXT_MAX) : undefined;
}

/** The hash a post's entry is stored under. */
export async function entryId(instanceId: string, postKey: string): Promise<string> {
  const data = new TextEncoder().encode(`${instanceId}\n${postKey}`);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** What the background page knows of a post, besides its operation record. */
export interface PostFacts {
  name?: string;
  pageUrl?: string;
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
  const upload = record.upload;
  let kind: HistoryEntry["kind"];
  let state: HistoryEntry["state"];
  let postId: number | undefined;
  let error: string | undefined;
  if (upload) {
    kind = "import";
    if (upload.state == "error" && record.exactPostId && !upload.error) {
      state = "duplicate";
      postId = record.exactPostId;
    } else {
      state = upload.state;
      postId = upload.state == "uploaded" ? upload.instancePostId : undefined;
      error = upload.error;
    }
  } else if (record.similar) {
    kind = "search";
    state = record.similar.state;
    error = record.similar.state == "error" ? record.similar.error : undefined;
    postId = record.similar.state == "done" ? record.exactPostId : undefined;
  } else {
    return undefined;
  }
  const result = record.similar?.state == "done" ? record.similar.result : undefined;
  const similar = result
    ? { exactPostId: result.exactPostId, similarPosts: result.similarPosts.slice(0, SIMILAR_MAX) }
    : previous?.similar;
  const warnings = [upload?.updateTagsState?.error, upload?.poolsError]
    .map(safeDescription)
    .filter((x): x is string => !!x);
  return {
    id: ids.id,
    scrapedId: ids.scrapedId,
    instanceId: record.instanceId,
    kind,
    title: truncate(post.name ?? "", TITLE_MAX),
    pageUrl: safePageUrl(post.pageUrl),
    state,
    postId,
    similar: similar ? { ...similar, similarPosts: [...similar.similarPosts] } : undefined,
    error: safeDescription(error),
    warnings: warnings.length ? warnings : undefined,
    startedAt: previous?.startedAt ?? now,
    updatedAt: now,
    revision: record.revision,
  };
}

/** Whether two entries say the same, apart from their times. */
export function sameEntry(a: HistoryEntry | undefined, b: HistoryEntry | undefined): boolean {
  const strip = (e: HistoryEntry | undefined) => e && JSON.stringify({ ...e, startedAt: 0, updatedAt: 0, revision: 0 });
  return strip(a) === strip(b);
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
    if (entry.error) upload.error = entry.error;
    if (entry.state == "uploaded" && entry.postId) upload.instancePostId = entry.postId;
    if (entry.warnings?.length) upload.poolsError = entry.warnings.join(" ");
    record.upload = upload;
    if (entry.state == "duplicate" && entry.postId) record.exactPostId = entry.postId;
  } else if (entry.state == "error") {
    record.similar = { state: "error", error: entry.error };
  } else if (entry.state == "done" && entry.postId) {
    record.exactPostId = entry.postId;
  }
  // A search that did not finish is left out, so the popup can search again.
  if (entry.similar && entry.state != "interrupted" && entry.state != "searching") {
    record.similar ??= { state: "done", result: { ...entry.similar } };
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

const isNumber = (x: unknown): x is number => typeof x == "number" && Number.isFinite(x);
const isText = (x: unknown): x is string => typeof x == "string";

/** A stored value as an entry, re-reduced, or undefined when it is not one. */
export function readEntry(value: unknown): HistoryEntry | undefined {
  if (!value || typeof value != "object") return undefined;
  const v = value as Record<string, unknown>;
  if (!isText(v.id) || !/^[0-9a-f]{64}$/.test(v.id) || !isText(v.instanceId)) return undefined;
  if (v.kind != "import" && v.kind != "search") return undefined;
  const states = v.kind == "import" ? IMPORT_STATES : SEARCH_STATES;
  if (!isText(v.state) || !states.includes(v.state)) return undefined;
  if (!isNumber(v.startedAt) || !isNumber(v.updatedAt) || !isNumber(v.revision)) return undefined;
  const similar = v.similar as Record<string, unknown> | undefined;
  const similarPosts = Array.isArray(similar?.similarPosts)
    ? (similar!.similarPosts as Record<string, unknown>[])
        .filter((x) => x && isNumber(x.postId) && isNumber(x.distance))
        .slice(0, SIMILAR_MAX)
        .map((x) => ({ postId: x.postId as number, distance: x.distance as number }))
    : undefined;
  const warnings = Array.isArray(v.warnings)
    ? v.warnings
        .filter(isText)
        .map(safeDescription)
        .filter((x): x is string => !!x)
    : [];
  return {
    id: v.id,
    scrapedId: isText(v.scrapedId) && /^[0-9a-f]{64}$/.test(v.scrapedId) ? v.scrapedId : undefined,
    instanceId: truncate(v.instanceId, 100),
    kind: v.kind as HistoryEntry["kind"],
    title: isText(v.title) ? truncate(v.title, TITLE_MAX) : "",
    pageUrl: safePageUrl(isText(v.pageUrl) ? v.pageUrl : ""),
    state: v.state as HistoryEntry["state"],
    postId: isNumber(v.postId) ? v.postId : undefined,
    similar: similarPosts
      ? { exactPostId: isNumber(similar?.exactPostId) ? similar!.exactPostId : undefined, similarPosts }
      : undefined,
    error: isText(v.error) ? safeDescription(v.error) : undefined,
    warnings: warnings.length ? warnings : undefined,
    startedAt: v.startedAt,
    updatedAt: v.updatedAt,
    revision: v.revision,
  };
}

/** The part of `browser.storage.local` the store uses. */
export interface HistoryStorage {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

/**
 * The stored history. Only the background page writes it, through one queue, so writes
 * never overlap. Loading marks operations that a restart interrupted.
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

  /** Read the stored entries once; an import or search a restart interrupted is marked so. */
  load(): Promise<void> {
    this.loading ??= (async () => {
      let stored: unknown;
      try {
        stored = (await this.storage.get(HISTORY_KEY))[HISTORY_KEY];
      } catch (ex) {
        this.onError(ex);
      }
      const read = Array.isArray(stored) ? stored.map(readEntry) : [];
      const entries = read.filter((x): x is HistoryEntry => !!x);
      let changed = entries.length != read.length;
      for (const entry of entries) {
        if (entry.state == "uploading") {
          entry.state = "unknown";
          entry.error = RESTARTED_MESSAGE;
          changed = true;
        } else if (entry.state == "searching") {
          entry.state = "interrupted";
          changed = true;
        }
      }
      this.entries = entries;
      if (this.prune() || changed) this.save();
    })();
    return this.loading;
  }

  /** The entries, newest first. */
  async list(): Promise<HistoryEntry[]> {
    await this.load();
    if (this.prune()) this.save();
    return [...this.entries].sort((a, b) => b.updatedAt - a.updatedAt).map((e) => structuredClone(e));
  }

  async get(id: string): Promise<HistoryEntry | undefined> {
    await this.load();
    const entry = this.entries.find((e) => e.id == id);
    return entry && structuredClone(entry);
  }

  /** Store an entry in place of the one with its ID. */
  async put(entry: HistoryEntry): Promise<void> {
    await this.load();
    this.entries = this.entries.filter((e) => e.id != entry.id);
    this.entries.push(structuredClone(entry));
    this.prune();
    await this.save();
  }

  async clear(): Promise<void> {
    await this.load();
    this.entries = [];
    await this.enqueue(() => this.storage.remove(HISTORY_KEY));
  }

  /** Remove the entries of instances the options no longer list. */
  async keepInstances(instanceIds: readonly string[]): Promise<void> {
    await this.load();
    const before = this.entries.length;
    this.entries = this.entries.filter((e) => instanceIds.includes(e.instanceId));
    if (this.entries.length != before) await this.save();
  }

  /** Drop entries past the age limit and the oldest past the count limit. */
  private prune(): boolean {
    const before = this.entries.length;
    const oldest = this.now() - HISTORY_MAX_AGE_MS;
    this.entries = this.entries
      .filter((e) => e.updatedAt >= oldest)
      .sort((a, b) => a.updatedAt - b.updatedAt)
      .slice(-HISTORY_LIMIT);
    return this.entries.length != before;
  }

  private save(): Promise<void> {
    const snapshot = structuredClone(this.entries);
    return this.enqueue(() => this.storage.set({ [HISTORY_KEY]: snapshot }));
  }

  private enqueue(write: () => Promise<void>): Promise<void> {
    this.writes = this.writes.then(write).catch((ex) => this.onError(ex));
    return this.writes;
  }
}
