/**
 * The retry the user starts after an upload whose outcome is unknown or that failed
 * (T-013; ARCHITECTURE §3b "Safe retry", DEC-009; REQ-026). It first looks for the post:
 * by content, with a reverse search of the file, then by source. Nothing is uploaded
 * directly unless the content check worked and both checks found nothing.
 */

/** The content check: the exact match found, none, or why it could not be made. */
export type ContentCheck = { postId?: number } | { failed: string };
/**
 * The source check: every post found, and why some address could not be looked for (a
 * failed search, or no address that may be sent). A failure never discards what an
 * earlier search found.
 */
export type SourceCheck = { postIds: number[]; failed?: string };

export type RetryDecision =
  /** The post exists: link to it and upload nothing. */
  | { action: "link"; postId: number }
  /** Nothing found and the file was checked: upload, noting a source not fully checked. */
  | { action: "upload"; sourceFailed: boolean }
  /** Ask the user before uploading. */
  | {
      action: "confirm";
      reason: "unchecked" | "source";
      postIds: number[];
      contentError?: string;
      sourceFailed: boolean;
    };

export const isPostId = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;

export function retryDecision(content: ContentCheck, source: SourceCheck | undefined): RetryDecision {
  if (!("failed" in content) && isPostId(content.postId)) return { action: "link", postId: content.postId };
  const postIds = [...new Set((source?.postIds ?? []).filter(isPostId))];
  const sourceFailed = !!source?.failed;
  if ("failed" in content) {
    return { action: "confirm", reason: "unchecked", postIds, contentError: content.failed, sourceFailed };
  }
  if (postIds.length) return { action: "confirm", reason: "source", postIds, sourceFailed };
  return { action: "upload", sourceFailed };
}

/** szurubooru's query escape: a backslash before each of `* \ : - . ,`. */
export function escapeQueryValue(value: string): string {
  return value.replace(/[*\\:\-.,]/g, (c) => "\\" + c);
}

/** The query that finds posts whose source holds `url` among its entries. */
export function sourceQuery(url: string): string {
  return `source:*${escapeQueryValue(url)}*`;
}

/**
 * The addresses to look for by source, http(s) only, each once, at most three. `sendable`
 * must hold only what cannot be an address the content was fetched from: the page's link
 * as the history keeps it, and the page and source less every fetched address when all of
 * them are known (`sourceToSend`). A search query reaches the instance and its logs, with
 * no staged file that lets the instance check it (T-008, T-013-F004).
 */
export function sourcesToCheck(sendable: string): string[] {
  const result: string[] = [];
  for (const entry of sendable.split(/\r?\n/).map((x) => x.trim())) {
    if (!/^https?:\/\/\S+$/i.test(entry) || result.includes(entry)) continue;
    result.push(entry);
    if (result.length == 3) break;
  }
  return result;
}
