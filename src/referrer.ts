/**
 * Referrers for the background page's own content fetches (T-011). Each fetch that needs
 * one carries a marker header with a random ID; the background page's `webRequest` hook
 * swaps that header for the `Referer` registered under the ID. A request without the
 * marker, such as one from a tab, is never changed, and overlapping fetches of the same URL
 * each keep their own Referer.
 */
import type { WebRequest } from "webextension-polyfill";

export const REFERRER_MARKER = "X-Nekomaru-Referrer-Request";

const isMarker = (header: WebRequest.HttpHeadersItemType) => header.name.toLowerCase() == REFERRER_MARKER.toLowerCase();

/**
 * Whether a request comes from one of this extension's own pages, such as the popup
 * showing a post's image. A tab's request never does, whatever URL it asks for, so the
 * popup's Referer for a post is never given to a page's request for the same image.
 * Firefox names the requesting document (`documentUrl`, `originUrl`), Chrome its origin
 * (`initiator`). `base` is `browser.runtime.getURL("")`.
 */
export function fromExtensionPage(
  details: { documentUrl?: string; originUrl?: string; initiator?: string },
  base: string,
): boolean {
  const from = details.documentUrl ?? details.originUrl ?? details.initiator;
  if (!from) return false;
  const origin = base.replace(/\/+$/, "");
  return from == origin || from.startsWith(origin + "/");
}

/** Whether a request carries the marker of a background page fetch. */
export function isMarked(details: { requestHeaders?: WebRequest.HttpHeaders }): boolean {
  return (details.requestHeaders ?? []).some(isMarker);
}

/** The headers for a marked request: the marker removed, the registered Referer set. */
export function markedHeaders(
  details: { requestHeaders?: WebRequest.HttpHeaders },
  referrers: ReadonlyMap<string, string>,
): WebRequest.BlockingResponse {
  const headers = details.requestHeaders ?? [];
  const marker = headers.find(isMarker);
  if (!marker) return {};
  const referrer = referrers.get(marker.value ?? "");
  const kept = headers.filter((h) => !isMarker(h) && !(referrer && h.name.toLowerCase() == "referer"));
  if (referrer) kept.push({ name: "Referer", value: referrer });
  return { requestHeaders: kept };
}
