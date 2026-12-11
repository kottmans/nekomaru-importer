/**
 * Operations kept in the background page, so that their results outlive the popup
 * (IMPORT-001; ARCHITECTURE §3a, DEC-007). One record per instance and post, found by the
 * post's key, which is the same on every scrape of a page.
 */
import type { InstanceSpecificData, PostUploadInfo, SimpleImageSearchResult } from "~/models";
import { recordFetch, type FetchRecord } from "~/attribution";

export interface SimilarState {
  state: "searching" | "done" | "error";
  result?: SimpleImageSearchResult;
  error?: string;
}

export interface OperationRecord {
  instanceId: string;
  postKey: string;
  /** The key from the scrape, when the user chose another image (T-014). */
  scrapedKey?: string;
  /**
   * The image the user chose. Kept in memory only, never in the history: it may be a
   * signed address (ARCHITECTURE §3b).
   */
  chosenContentUrl?: string;
  upload?: PostUploadInfo;
  similar?: SimilarState;
  /** The staged content's token on this instance. */
  contentToken?: string;
  /** The address the token's content was staged from; the token serves only that address (T-014). */
  stagedUrl?: string;
  /** URLs requested or reached while staging (see ~/attribution). */
  fetchedUrls?: string[];
  fetchChainIncomplete?: boolean;
  /** The post this file already is on the instance. */
  exactPostId?: number;
  updatedAt: number;
  /**
   * Increases with every change to any record, also within one millisecond; the popup
   * ignores a record older than the one it last applied (see applyRecord).
   */
  revision: number;
}

/** A post's key: its page URL, its content URL as scraped, and its name in the popup. */
export function postKeyOf(pageUrl: string, contentUrl: string, name: string): string {
  return [pageUrl, contentUrl, name].join("\n");
}

/**
 * The key of an image the user chose (T-014). It never equals a scraped post's key, even
 * for the address the page reader gave before the popup replaced it with a redirect target
 * or a preferred address: that key's results and staged file belong to the other image.
 * Its form says so (T-015): a structure with an explicit mode, after a NUL character. A
 * scraped key starts with its page's address, which can hold no NUL, or with the line
 * break that follows an empty one, so no title or address can make the two equal.
 */
export function chosenKeyOf(pageUrl: string, contentUrl: string, name: string): string {
  return "\u0000" + JSON.stringify({ mode: "chosen", pageUrl, contentUrl, name });
}

/**
 * The key the same chosen image had before T-015, or undefined for any other key. The
 * history may hold an outcome under it from an earlier version of the add-on. That form
 * could coincide with a scraped key, so what it holds is never taken as certain.
 */
export function legacyChosenKeyOf(key: string): string | undefined {
  if (!key.startsWith("\u0000")) return undefined;
  try {
    const value = JSON.parse(key.slice(1));
    const parts = [value?.pageUrl, value?.contentUrl, value?.name];
    if (value?.mode != "chosen" || !parts.every((part) => typeof part == "string")) return undefined;
    return [...parts, "chosen"].join("\n");
  } catch {
    return undefined;
  }
}

export class OperationRegistry {
  private readonly records = new Map<string, OperationRecord>();
  private lastRevision = 0;

  constructor(
    private readonly limit = 200,
    private readonly maxAgeMs = 24 * 60 * 60 * 1000,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get(instanceId: string, postKey: string): OperationRecord | undefined {
    this.prune();
    return this.records.get(id(instanceId, postKey));
  }

  /** Change a record, creating it if needed; the most recently changed records are kept. */
  update(instanceId: string, postKey: string, change: (record: OperationRecord) => void): OperationRecord {
    const key = id(instanceId, postKey);
    const record = this.records.get(key) ?? { instanceId, postKey, updatedAt: 0, revision: 0 };
    change(record);
    record.updatedAt = this.now();
    // Counted on from the clock in microseconds, so that it also increases across a restart.
    record.revision = this.lastRevision = Math.max(this.lastRevision + 1, record.updatedAt * 1000);
    this.records.delete(key);
    this.records.set(key, record);
    this.prune();
    return record;
  }

  /** The records of these posts, also those made with an image chosen in place of theirs. */
  find(instanceIds: readonly string[], postKeys: readonly string[]): OperationRecord[] {
    this.prune();
    return [...this.records.values()].filter(
      (r) =>
        instanceIds.includes(r.instanceId) &&
        (postKeys.includes(r.postKey) || (!!r.scrapedKey && postKeys.includes(r.scrapedKey))),
    );
  }

  private prune() {
    const oldest = this.now() - this.maxAgeMs;
    for (const [key, record] of this.records) {
      if (record.updatedAt < oldest) this.records.delete(key);
    }
    while (this.records.size > this.limit) {
      this.records.delete(this.records.keys().next().value as string);
    }
  }
}

const id = (instanceId: string, postKey: string) => `${instanceId}\n${postKey}`;

/** A copy that can be sent in a message. */
export function snapshot(record: OperationRecord): OperationRecord {
  return JSON.parse(JSON.stringify(record));
}

interface PostWithData extends FetchRecord {
  key: string;
  instanceSpecificData: { [instanceId: string]: InstanceSpecificData };
}

/**
 * Show a record on the popup's posts that have its key. A record older than the one last
 * applied is ignored: a reply to `get_operations` or `find_similar` can arrive after a newer
 * `operation_updated` broadcast. A staged token comes with every URL fetched for it, so that
 * a merge using the token can filter its sources (see ~/attribution).
 */
export function applyRecord(posts: readonly PostWithData[], record: OperationRecord): void {
  for (const post of posts) {
    if (!post.key || post.key != record.postKey) continue;
    const data = (post.instanceSpecificData[record.instanceId] ??= {});
    if (data.revision !== undefined && record.revision < data.revision) continue;
    data.revision = record.revision;
    if (record.upload) data.uploadState = record.upload;
    for (const url of record.fetchedUrls ?? []) recordFetch(post, url);
    if (record.fetchChainIncomplete) post.fetchChainIncomplete = true;
    if (record.contentToken) data.contentToken = record.contentToken;
    if (record.similar) {
      data.similarState = record.similar.state;
      // A new search replaces the previous result.
      if (record.similar.state == "searching") data.reverseSearchResult = undefined;
      if (record.similar.state == "done" && record.similar.result) {
        data.reverseSearchResult = record.similar.result;
        data.genericError = undefined;
      }
      if (record.similar.state == "error") {
        data.genericError = `Couldn't reverse search. ${record.similar.error ?? ""}`.trim();
      }
    }
    if (record.exactPostId) {
      data.reverseSearchResult = {
        similarPosts: data.reverseSearchResult?.similarPosts ?? [],
        exactPostId: record.exactPostId,
      };
    }
  }
}
