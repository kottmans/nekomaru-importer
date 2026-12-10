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
