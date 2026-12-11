import { requestError } from "./errors";

/**
 * A HEAD request to the source site that ends after `seconds` (ARCHITECTURE §3a). It
 * follows redirects; a timeout or network failure is thrown as an unanswered error.
 */
export async function headWithDeadline(url: string, seconds: number): Promise<Response> {
  try {
    return await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(seconds * 1000) });
  } catch (ex) {
    throw requestError(ex, seconds, "The source site");
  }
}

/** What a HEAD answer says about the content; nothing when the server refused HEAD. */
export interface ContentDetails {
  size?: number;
  /** The media subtype in capitals, such as "PNG". */
  subType?: string;
}

/**
 * The content's address after a HEAD request for `requested`: the address the request
 * ended at, unless the answer is a refusal of HEAD itself (405 or 501), which says nothing
 * about the file or where it is. Then the requested address stays (T-015, T-014-F003).
 */
export function contentAddressAfter(requested: string, res: Pick<Response, "status" | "url">): string {
  if (res.status == 405 || res.status == 501 || !res.url) return requested;
  return res.url;
}

/**
 * Read a HEAD answer for the content's details (T-014). An error status other than a
 * refusal of HEAD itself (405, 501), and a web page, mean the address does not give the
 * file, and throw. A refusal is inconclusive: the address may well give the file, and the
 * answer's headers describe the refusal, so none of them is read.
 */
export function contentDetails(res: Pick<Response, "ok" | "status" | "headers">): ContentDetails {
  if (res.status == 405 || res.status == 501) return {};
  if (!res.ok) throw new Error(`The address answered HTTP ${res.status}.`);
  const details: ContentDetails = {};
  const type = res.headers.get("Content-Type");
  if (type) {
    if (type.indexOf("text/html") != -1) {
      // If we get a HTML page back it usually means that the request failed.
      // Not all sites (e.g. e-hentai) reply with a 403.
      throw new Error(
        "Received a text/html content type. This probably means that we don't have permission to access the resource.",
      );
    }
    const sub = type.split("/")[1];
    if (sub) details.subType = sub.toUpperCase();
  }
  const size = res.headers.get("Content-Length");
  if (size) details.size = parseInt(size);
  return details;
}
