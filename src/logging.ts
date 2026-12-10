/**
 * Safe console descriptions. Commands carry the instance configuration, including its API
 * token, and request errors carry their request configuration, including the
 * `Authorization` header, so neither is ever written to the console as an object. Text
 * that came from elsewhere, such as an instance's error description or an error's message,
 * can hold request data too and is never written either. These helpers build a one-line
 * description from known identifiers only: an error name, a method, an endpoint, a status.
 */

/** Read one property without letting a getter or proxy throw. */
function read(value: unknown, key: string): unknown {
  try {
    return typeof value == "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;
  } catch {
    return undefined;
  }
}

function text(value: unknown): string | undefined {
  return typeof value == "string" && value.trim() != "" ? value.trim() : undefined;
}

/** The URL's origin and path, without user information, query or fragment. */
function endpoint(url: unknown, baseURL: unknown): string | undefined {
  const raw = text(url);
  if (!raw) {
    return undefined;
  }
  try {
    const parsed = new URL(raw, text(baseURL));
    return parsed.origin + parsed.pathname;
  } catch {
    return undefined;
  }
}

/** An identifier such as an error name or an Axios error code; anything else is dropped. */
function identifier(value: unknown): string | undefined {
  const raw = text(value);
  return raw && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(raw) ? raw : undefined;
}

/**
 * A failed request as "<METHOD> <endpoint> failed: HTTP <status>", or with the Axios error
 * code when there was no response. `error` is an Axios error.
 */
export function describeRequest(error: unknown): string {
  const config = read(error, "config");
  const method = (identifier(read(config, "method")) ?? "request").toUpperCase();
  const where = endpoint(read(config, "url"), read(config, "baseURL")) ?? "unknown endpoint";
  const status = read(read(error, "response"), "status");
  const reason =
    typeof status == "number" && Number.isInteger(status)
      ? `HTTP ${status}`
      : (identifier(read(error, "code")) ?? "no response");
  return `${method} ${where} failed: ${reason}`;
}

/** The property holding the request a converted error came from (see ~/api/errors). */
export const REQUEST = "failedRequest";

/**
 * A one-line description of a failure: the error's name and, for a request error, the
 * method, endpoint and status. Never headers, request configuration, or any free text from
 * the error, such as an instance's description or an error message.
 */
export function describeError(ex: unknown): string {
  if (read(ex, "isAxiosError") === true) {
    return describeRequest(ex);
  }
  const constructorName = identifier(read(read(ex, "constructor"), "name"));
  const name =
    identifier(read(ex, "name")) ?? (constructorName != "Object" ? constructorName : undefined) ?? "Unknown error";
  const request = read(ex, REQUEST);
  return typeof request == "string" ? `${name}: ${request}` : name;
}

/** The command's name only; its data can hold the instance configuration. */
export function describeCommand(cmd: unknown): string {
  return text(read(cmd, "name")) ?? "unnamed command";
}
