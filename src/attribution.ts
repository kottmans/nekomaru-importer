/**
 * The extension never sends a URL it fetched content from as a post's source (nekomaru's
 * SEC-001 source rules, importer T-008). Such a URL can carry credentials in its path or
 * query. The extension keeps every URL it requested or reached for a post's content; any
 * source entry that is the same URL is dropped. When a fetch was redirected through hops
 * the extension cannot see, the chain cannot be established and no automatic source is
 * sent at all.
 */

/** Scheme and host lowercased (the host in IDNA form), the default port, path and query. */
export function comparableUrl(text: string): string | undefined {
  let url: URL;
  try {
    url = new URL(text.trim());
  } catch {
    return undefined;
  }
  if (url.protocol != "http:" && url.protocol != "https:") return undefined;
  return `${url.protocol}//${url.host}${url.pathname}${url.search}`;
}

export interface FetchRecord {
  /** Every URL requested or reached for the content. */
  fetchedUrls?: string[];
  /** Set when a fetch was redirected through hops that could not be seen. */
  fetchChainIncomplete?: boolean;
}

/** Note a content fetch: the URL asked for and the response's final URL. */
export function recordFetch(record: FetchRecord, requested: string, finalUrl?: string, redirected = false): void {
  const urls = (record.fetchedUrls ??= []);
  for (const url of [requested, finalUrl]) {
    if (url && !urls.includes(url)) urls.push(url);
  }
  if (redirected) record.fetchChainIncomplete = true;
}

/** The source to send: the composed entries less every fetched URL. */
export function sourceToSend(source: string | undefined, record: FetchRecord, extraFetched: string[] = []): string {
  if (record.fetchChainIncomplete) return "";
  const fetched = new Set(
    [...(record.fetchedUrls ?? []), ...extraFetched].map(comparableUrl).filter((x): x is string => !!x),
  );
  return (source ?? "")
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .filter((entry) => entry && !fetched.has(comparableUrl(entry) ?? ""))
    .join("\n");
}

/**
 * A merge's source: the edited source less every automatically added entry that is a fetched
 * URL. `automatic` holds the entries the merge added on its own; entries already on the post
 * and entries the user typed are kept as they are.
 */
export function mergedSource(edited: string | undefined, automatic: readonly string[], record: FetchRecord): string {
  const added = new Set(automatic.map((entry) => entry.trim()).filter(Boolean));
  const allowed = new Set(sourceToSend([...added].join("\n"), record).split("\n"));
  return (edited ?? "")
    .split(/\r?\n/)
    .filter((entry) => !added.has(entry.trim()) || allowed.has(entry.trim()))
    .join("\n");
}
