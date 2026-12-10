/**
 * The errors a failed request throws (IMPORT-001; ARCHITECTURE §3a). An Axios error carries
 * its request configuration, `Authorization` header included, so none leaves the API client:
 * every one becomes the instance's own error, an unanswered error, or a request error. All
 * are plain objects in the instance's error shape, carry no request configuration, and are
 * shown like any instance error.
 */

import { REQUEST, describeRequest } from "~/logging";

/** No answer within the deadline. */
export const TIMEOUT = "TimeoutError";
/** No answer at all: the connection failed or was cut. */
export const NETWORK = "NetworkError";
/**
 * A proxy or gateway in front of the instance answered 502, 503 or 504 instead of it. The
 * instance never sends these itself, and may still have processed the request.
 */
export const GATEWAY = "GatewayError";
const GATEWAY_STATUSES = [502, 503, 504];
/** Any other failed request: an unexpected status or failure. Its outcome is known. */
export const REQUEST_FAILED = "RequestError";
/** A request the extension cancelled itself, such as an outdated autocomplete query. */
export const CANCELED = "CanceledError";

export interface UnansweredError {
  name: typeof TIMEOUT | typeof NETWORK | typeof GATEWAY;
  title: string;
  description: string;
}

/**
 * The error to throw for a failed request: the instance's own error if it answered, an
 * unanswered error if it did not, a request error for any other Axios failure, otherwise the
 * original (a browser fetch error, which carries no credentials). A converted error keeps,
 * for the console only, the method, endpoint and status of the request (see ~/logging).
 */
export function requestError(ex: unknown, seconds: number, what = "The instance"): unknown {
  const error = typeof ex == "object" && ex !== null ? (ex as Record<string, any>) : {};
  const converted = convert(error, seconds, what);
  if (!converted) return ex;
  if (error.isAxiosError === true) {
    Object.defineProperty(converted, REQUEST, { value: describeRequest(error), enumerable: false, configurable: true });
  }
  return converted;
}

function convert(error: Record<string, any>, seconds: number, what: string): object | undefined {
  const axiosError = error.isAxiosError === true;
  if (axiosError && error.code == "ERR_CANCELED") {
    return failure(CANCELED, "Cancelled", "The request was cancelled.");
  }
  const status = error.response?.status;
  if (GATEWAY_STATUSES.includes(status)) {
    return unanswered(GATEWAY, `${what} didn't answer: a gateway in front of it returned HTTP ${status}.`);
  }
  const answer = error.response?.data;
  if (answer && typeof answer == "object" && typeof answer.name == "string") return answer;
  if (error.code == "ECONNABORTED" || error.code == "ETIMEDOUT" || error.name == "TimeoutError") {
    return unanswered(TIMEOUT, `${what} didn't answer within ${seconds} seconds.`);
  }
  if (!error.response && (error.code == "ERR_NETWORK" || error.request || error.name == "TypeError")) {
    return unanswered(NETWORK, `${what} could not be reached.`);
  }
  if (axiosError) {
    const answered = typeof status == "number" && Number.isInteger(status);
    return failure(
      REQUEST_FAILED,
      "Request failed",
      answered ? `${what} answered HTTP ${status}.` : `The request to ${what.toLowerCase()} failed.`,
    );
  }
  return undefined;
}

const failure = (name: string, title: string, description: string) => ({ name, title, description });

/** Whether a request may have been processed without an answer reaching the extension. */
export function isUnanswered(ex: unknown): boolean {
  const name = typeof ex == "object" && ex !== null ? (ex as { name?: unknown }).name : undefined;
  return name == TIMEOUT || name == NETWORK || name == GATEWAY;
}

const TITLES = { [TIMEOUT]: "Timed out", [NETWORK]: "No connection", [GATEWAY]: "No answer" };

const unanswered = (name: UnansweredError["name"], description: string): UnansweredError => ({
  name,
  title: TITLES[name],
  description,
});
