/**
 * Handing scraped tags and their types to an instance that imports them (T-008).
 *
 * nekomaru's design (its ARC-001 and ARCHITECTURE §6a): an instance that offers tag
 * import reports `importTags` in `GET /api/info`. When it is true, the extension sends its
 * scraped tags with `tagTypes` and the instance applies its own mapping, aliases and
 * naming; when false, it sends no scraped tags; when absent, the instance lacks the
 * feature and the extension categorizes as T-007 left it; when the info request fails, the
 * extension cannot know, so it sends no scraped tags and says so.
 */
import type { TagDetails } from "~/models";

export type ImportCapability = "on" | "off" | "absent" | "unknown";

export interface InfoApi {
  getInfo(): Promise<unknown>;
}

export async function importCapability(api: InfoApi): Promise<ImportCapability> {
  let info: unknown;
  try {
    info = await api.getInfo();
  } catch {
    return "unknown";
  }
  const config = typeof info == "object" && info !== null ? (info as { config?: unknown }).config : undefined;
  const value =
    typeof config == "object" && config !== null ? (config as { importTags?: unknown }).importTags : undefined;
  if (value === true) return "on";
  if (value === false) return "off";
  return "absent";
}

/** Each scraped tag's type by its first name, or null when it has none. */
export function tagTypesOf(tags: readonly TagDetails[]): Record<string, string | null> {
  const types: Record<string, string | null> = {};
  for (const tag of tags) {
    const name = tag.names[0];
    if (name) types[name] = tag.category || null;
  }
  return types;
}

export interface TagImportReport {
  created: string[];
  categorized: string[];
  leftInDefault: string[];
  /** Names that became one tag with another name, or with an existing tag. */
  merged: string[];
  /** Names the instance does not accept as tag names. */
  rejected: string[];
}

/** The instance's report from a post response, if it has a usable one. */
export function readReport(response: unknown): TagImportReport | undefined {
  const report =
    typeof response == "object" && response !== null ? (response as { tagImport?: unknown }).tagImport : undefined;
  if (typeof report != "object" || report === null || (report as { enabled?: unknown }).enabled !== true)
    return undefined;
  const list = (key: string) => {
    const value = (report as Record<string, unknown>)[key];
    return Array.isArray(value) ? value.filter((x): x is string => typeof x == "string") : [];
  };
  const rejected = (report as { rejected?: unknown }).rejected;
  return {
    created: list("created"),
    categorized: list("categorized"),
    leftInDefault: list("leftInDefault"),
    merged: list("merged"),
    // Each rejected entry is { name, reason }.
    rejected: Array.isArray(rejected)
      ? rejected
          .map((x) => (typeof x == "object" && x !== null ? (x as { name?: unknown }).name : undefined))
          .filter((x): x is string => typeof x == "string")
      : [],
  };
}

const tags = (count: number) => `${count} tag${count == 1 ? "" : "s"}`;

/** The popup's line for a tag import, or undefined. */
export function describeTagImport(
  report?: { readonly [K in keyof TagImportReport]: readonly string[] },
  unknown = false,
): string | undefined {
  if (unknown) {
    return "Couldn't check the instance's tag import setting, so the post was uploaded without its scraped tags.";
  }
  if (!report) return undefined;
  const counts: [readonly string[] | undefined, string][] = [
    [report.created, "created"],
    [report.categorized, "categorized"],
    [report.merged, "merged with another name"],
    [report.rejected, "rejected as invalid names"],
    [report.leftInDefault, "left in the default category"],
  ];
  const parts = counts.filter(([list]) => list?.length).map(([list, what]) => `${tags(list!.length)} ${what}`);
  // A post without tags, or whose tags all existed already, needs no line.
  return parts.length ? `Imported tags: ${parts.join(", ")}` : undefined;
}
