/** The data types Mozilla accepts as required. */
export const DATA_TYPES: string[];
/** What keeps `manifest` from being signed as the release of `packageVersion` (and `tag`). */
export function releaseProblems(manifest: unknown, packageVersion: string, tag?: string): string[];
