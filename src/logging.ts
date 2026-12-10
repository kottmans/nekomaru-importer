/**
 * Safe console descriptions. Commands carry the instance configuration, including its API
 * token, and request errors carry their request configuration, including the
 * `Authorization` header, so neither is ever written to the console as an object. These
 * helpers build a one-line description from individually read, checked fields instead.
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

/**
 * A one-line description of a failure, naming the operation, endpoint and status when the
 * error is a request error, and never including headers or request configuration.
 */
export function describeError(ex: unknown): string {
  // A szurubooru error response: {name, title, description}.
  const name = text(read(ex, "name"));
  const description = text(read(ex, "description"));
  if (name && description) {
    return `${name}: ${description}`;
  }

  // An axios error: method, URL and status from its parts, never its config as a whole.
  if (read(ex, "isAxiosError") === true) {
    const config = read(ex, "config");
    const method = (text(read(config, "method")) ?? "request").toUpperCase();
    const where = endpoint(read(config, "url"), read(config, "baseURL")) ?? "unknown endpoint";
    const status = read(read(ex, "response"), "status");
    const reason =
      typeof status == "number"
        ? `HTTP ${status}`
        : (text(read(ex, "code")) ?? text(read(ex, "message")) ?? "no response");
    return `${method} ${where} failed: ${reason}`;
  }

  const message = text(read(ex, "message"));
  if (message) {
    return name ? `${name}: ${message}` : message;
  }
  return typeof ex == "string" && ex.trim() != "" ? ex.trim() : "Unknown error";
}

/** The command's name only; its data can hold the instance configuration. */
export function describeCommand(cmd: unknown): string {
  return text(read(cmd, "name")) ?? "unnamed command";
}
