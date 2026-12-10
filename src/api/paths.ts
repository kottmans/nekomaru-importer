/** The request path of a tag: its name encoded once, as the instance's web client does. */
export function tagPath(name: string): string {
  return "tag/" + encodeURIComponent(name);
}

/**
 * Whether a name holds a percent escape. An instance on upstream szurubooru decodes a tag
 * path twice, so it looks up such a name as another one (nekomaru T-021 decodes it once).
 */
export function hasPercentEscape(name: string): boolean {
  return /%[0-9A-Fa-f]{2}/.test(name);
}
