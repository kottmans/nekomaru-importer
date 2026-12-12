/** The data types Mozilla accepts as required. */
export const DATA_TYPES: string[];
/** What keeps `manifest` from being signed as the release of `packageVersion` (and `tag`). */
export function releaseProblems(manifest: unknown, packageVersion: string, tag?: string): string[];
/** The command's options, or a usage error. */
export function parseArguments(args: string[]): {
  options?: { tag?: string; manifest?: string; package?: string };
  error?: string;
};
/** Run the check as a command: 0 for a release, 1 otherwise, 2 for a usage error. */
export function main(args: string[]): number;
