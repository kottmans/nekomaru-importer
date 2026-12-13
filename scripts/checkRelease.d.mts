/** The data types Mozilla accepts as required. */
export const DATA_TYPES: string[];
/** What a release transmits, by the data type that declares it. */
export const RELEASE_DATA_FLOWS: Record<string, string>;
/**
 * What keeps `manifest` from being signed as the release of `packageVersion` (and `tag`),
 * with the add-on ID and the declaration the maintainer approved.
 */
export function releaseProblems(
  manifest: unknown,
  packageVersion: string,
  tag?: string,
  expected?: { id?: string; data?: string },
): string[];
/** The command's options, or a usage error. */
export function parseArguments(args: string[]): {
  options?: { tag?: string; manifest?: string; package?: string; expectId?: string; expectData?: string };
  error?: string;
};
/** Run the check as a command: 0 for a release, 1 otherwise, 2 for a usage error. */
export function main(args: string[]): number;
