/**
 * Errors for requests that got no answer from the instance (IMPORT-001; ARCHITECTURE §3a).
 * They are plain objects in the instance's error shape, so they carry no request
 * configuration and are shown like any instance error.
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

export interface UnansweredError {
  name: typeof TIMEOUT | typeof NETWORK | typeof GATEWAY;
  title: string;
  description: string;
}

/**
 * The error to throw for a failed request: the instance's own error if it answered, an
 * unanswered error if it did not, otherwise the original. A converted error keeps, for the
 * console only, the method, endpoint and status of the request (see ~/logging).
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
  return undefined;
}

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
