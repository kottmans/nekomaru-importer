/**
 * The retry the user starts after an upload whose outcome is unknown or that failed
 * (T-013; ARCHITECTURE §3b "Safe retry", DEC-009; REQ-026). It first looks for the post:
 * by content, with a reverse search of the file, then by source. Nothing is uploaded
 * directly unless the content check worked and both checks found nothing.
 */

/** The content check: the exact match found, none, or why it could not be made. */
export type ContentCheck = { postId?: number } | { failed: string };
/** The source check: the posts found, or why the search failed. */
export type SourceCheck = { postIds: number[] } | { failed: string };

export type RetryDecision =
  /** The post exists: link to it and upload nothing. */
  | { action: "link"; postId: number }
  /** Nothing found and the file was checked: upload, noting a failed source search. */
  | { action: "upload"; sourceFailed: boolean }
  /** Ask the user before uploading. */
  | {
      action: "confirm";
      reason: "unchecked" | "source";
      postIds: number[];
      contentError?: string;
      sourceFailed: boolean;
    };

export function retryDecision(content: ContentCheck, source: SourceCheck | undefined): RetryDecision {
  if (!("failed" in content) && content.postId) return { action: "link", postId: content.postId };
  const postIds = source && "postIds" in source ? [...new Set(source.postIds)] : [];
  const sourceFailed = !!source && "failed" in source;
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

/** The addresses to look for by source: the page and the source sent, http(s) only, at most three. */
export function sourcesToCheck(pageUrl: string | undefined, sentSource: string): string[] {
  const entries = [pageUrl ?? "", ...sentSource.split(/\r?\n/)].map((x) => x.trim());
  const result: string[] = [];
  for (const entry of entries) {
    if (!/^https?:\/\/\S+$/i.test(entry) || result.includes(entry)) continue;
    result.push(entry);
    if (result.length == 3) break;
  }
  return result;
}
