/**
 * Choosing or correcting the image an import sends (T-014, REQ-027). The page reader can
 * pick the wrong image or miss one; the user can then pick another image found on the
 * page, or enter the image's address. The chosen image goes through the same staging,
 * upload and duplicate checks as a scraped one, and, being fetched, is never sent as the
 * post's source (see ~/attribution).
 */
import type { ContentType } from "neo-scraper";
import { applyRecord, chosenKeyOf, postKeyOf, type OperationRecord } from "~/operations";

/** An image or video the content script found on the page. */
export interface FoundImage {
  url: string;
  width?: number;
  height?: number;
}

/** What the page reader found for a post, kept so that the user can go back to it. */
export interface ScrapedContent {
  contentUrl: string;
  extraContentUrl: string | undefined;
  contentType: ContentType;
  contentSubType: string | undefined;
  contentSize: number | undefined;
  resolution?: [number, number];
}

/** The fields of a post that choosing an image changes. */
export interface ChoosablePost extends ScrapedContent {
  key: string;
  scrapedKey: string;
  name: string;
  pageUrl: string;
  chosenContentUrl?: string;
  scraped?: ScrapedContent;
  fetchedUrls: string[];
  instanceSpecificData: { [instanceId: string]: object };
}

/** Images smaller than this on either side are icons or spacers, not content. */
export const MIN_SIDE = 32;
/** The most images the chooser lists. */
export const MAX_CANDIDATES = 50;

const VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "m4v", "ogv", "mkv"];

/** The image address the user entered, made absolute against the page, or why it cannot be used. */
export function parseImageAddress(text: string, pageUrl?: string): { url: string } | { error: string } {
  const trimmed = text.trim();
  if (!trimmed) return { error: "Enter the image's address." };
  let url: URL;
  try {
    url = new URL(trimmed, pageUrl || undefined);
  } catch {
    return { error: "That is not an address. Copy the image's address from the page, starting with https://." };
  }
  if (url.protocol != "http:" && url.protocol != "https:") {
    return { error: "Only http and https addresses can be imported." };
  }
  if (url.username || url.password) {
    return { error: "Remove the user name and password from the address." };
  }
  return { url: url.href };
}

/** The images to offer: http(s) only, no duplicates or tiny images, largest first. */
export function imageCandidates(found: readonly FoundImage[], current: string): FoundImage[] {
  const seen = new Set<string>([current]);
  const result: FoundImage[] = [];
  for (const image of found) {
    let url: string;
    try {
      const parsed = new URL(image.url);
      if (parsed.protocol != "http:" && parsed.protocol != "https:") continue;
      if (parsed.username || parsed.password) continue;
      url = parsed.href;
    } catch {
      continue;
    }
    if (seen.has(url)) continue;
    if ((image.width && image.width < MIN_SIDE) || (image.height && image.height < MIN_SIDE)) continue;
    seen.add(url);
    result.push({ ...image, url });
  }
  const area = (image: FoundImage) => (image.width ?? 0) * (image.height ?? 0);
  // Stable: images of the same size keep the page's order.
  return result
    .map((image, index) => ({ image, index }))
    .sort((a, b) => area(b.image) - area(a.image) || a.index - b.index)
    .slice(0, MAX_CANDIDATES)
    .map((x) => x.image);
}

/** How an image is named in the chooser: its file name, then its size when known. */
export function imageLabel(image: FoundImage): string {
  let name: string;
  try {
    const url = new URL(image.url);
    const last = url.pathname.split("/").filter(Boolean).pop();
    name = last ? decodeURIComponentSafe(last) : url.host;
  } catch {
    name = image.url;
  }
  if (name.length > 60) name = name.slice(0, 57) + "…";
  return image.width && image.height ? `${name} (${image.width} × ${image.height})` : name;
}

function decodeURIComponentSafe(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** A video for the usual video file extensions, otherwise an image. */
export function contentTypeOf(url: string): ContentType {
  try {
    const ext = new URL(url).pathname.split(".").pop()?.toLowerCase() ?? "";
    return VIDEO_EXTENSIONS.includes(ext) ? "video" : "image";
  } catch {
    return "image";
  }
}

function forgetResults(post: ChoosablePost) {
  // Results and staged files belong to the image they were made for.
  for (const instanceId of Object.keys(post.instanceSpecificData)) post.instanceSpecificData[instanceId] = {};
}

/**
 * Use another image for the post. Its key changes with its content, so that its operations
 * and staged files are its own; `scrapedKey` stays, so that a reopened popup finds them.
 * Every URL fetched so far stays fetched, so that none of them becomes the source.
 */
export function chooseImage(post: ChoosablePost, url: string): void {
  post.scraped ??= {
    contentUrl: post.contentUrl,
    extraContentUrl: post.extraContentUrl,
    contentType: post.contentType,
    contentSubType: post.contentSubType,
    contentSize: post.contentSize,
    resolution: post.resolution,
  };
  if (url == post.scraped.contentUrl) {
    useScrapedImage(post);
    return;
  }
  post.contentUrl = url;
  post.extraContentUrl = undefined;
  post.contentType = contentTypeOf(url);
  post.contentSubType = undefined;
  post.contentSize = undefined;
  post.resolution = undefined;
  post.chosenContentUrl = url;
  if (!post.fetchedUrls.includes(url)) post.fetchedUrls.push(url);
  post.key = chosenKeyOf(post.pageUrl, url, post.name);
  forgetResults(post);
}

/** Go back to the image the page reader found. */
export function useScrapedImage(post: ChoosablePost): void {
  if (!post.scraped) return;
  Object.assign(post, post.scraped);
  post.scraped = undefined;
  post.chosenContentUrl = undefined;
  post.key = post.scrapedKey || postKeyOf(post.pageUrl, post.contentUrl, post.name);
  forgetResults(post);
}

/** A popup post as `restoreRecords` needs it. */
export type RestorablePost = ChoosablePost & Parameters<typeof applyRecord>[0][number];

/**
 * Show the operations the background page holds for the popup's posts (`get_operations`).
 * With `switchImages`, used after a scrape, a post whose most recent operation used an
 * image the user chose switches to that image first, so that the result is shown with the
 * image it belongs to. After the user chooses an image themselves, nothing is switched.
 */
export function restoreRecords(
  posts: RestorablePost[],
  records: readonly OperationRecord[],
  switchImages = true,
): void {
  for (const post of switchImages ? posts : []) {
    const own = records.filter(
      (r) =>
        r.postKey == post.key || r.postKey == post.scrapedKey || (!!r.scrapedKey && r.scrapedKey == post.scrapedKey),
    );
    const latest = own.reduce<OperationRecord | undefined>(
      (a, b) => (!a || b.revision > a.revision ? b : a),
      undefined,
    );
    if (latest?.chosenContentUrl && latest.postKey != post.key) chooseImage(post, latest.chosenContentUrl);
  }
  for (const record of [...records].sort((a, b) => a.revision - b.revision)) applyRecord(posts, record);
}
