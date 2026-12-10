import type { MicroTag, Tag, TagCategory } from "~/api/models";
import type { PostUploadInfo, TagDetails } from "~/models";
import { hasPercentEscape } from "~/api/paths";

/** The longest error text passed on to the popup, in characters. */
const MAX_ERROR_LENGTH = 200;
/** What the popup shows when a failure carries no usable text. */
const FALLBACK_ERROR = "The instance returned an unexpected error.";

export interface CategoryUpdate {
  /** The tag's first name, as the instance returned it. */
  name: string;
  /** The category the tag has on the source site. */
  category: string;
}

export interface CategoryPlan {
  /** Tags to move to their source category. */
  updates: CategoryUpdate[];
  /** Tags whose source category the instance does not have; they stay as they are. */
  skipped: CategoryUpdate[];
}

/**
 * Decide which tags of a newly uploaded post get the category they have on the source
 * site. Only tags still in the instance's default category qualify, whatever that
 * category is named, and only when the instance has a category with the source's name.
 * A tag that already has another category is never changed.
 */
export function planCategoryUpdates(
  postTags: readonly MicroTag[],
  scrapedTags: readonly TagDetails[],
  categories: readonly TagCategory[],
  enabled = true,
): CategoryPlan {
  const plan: CategoryPlan = { updates: [], skipped: [] };
  const defaultCategory = categories.find((x) => x.default)?.name;
  if (!enabled || defaultCategory === undefined) {
    return plan;
  }

  const known = new Set(categories.map((x) => x.name));
  for (const tag of postTags) {
    if (tag.category != defaultCategory) {
      continue;
    }
    const scraped = scrapedTags.find((x) => x.category && tag.names.includes(x.names[0]));
    if (!scraped?.category || scraped.category == defaultCategory) {
      continue;
    }
    const update = { name: tag.names[0], category: scraped.category };
    (known.has(scraped.category) ? plan.updates : plan.skipped).push(update);
  }
  return plan;
}

/** The calls `applyCategoryUpdates` makes, as `SzurubooruApi` provides them. */
export interface CategoryApi {
  getTagCategories(): Promise<{ results: TagCategory[] }>;
  getTag(name: string): Promise<Tag>;
  updateTag(tag: Tag): Promise<unknown>;
}

/** Progress of `applyCategoryUpdates`, in the shape the popup displays. */
export type CategoryProgress = NonNullable<PostUploadInfo["updateTagsState"]>;

/** Why a planned tag was left as it is, as a fixed phrase for the log. */
export const unchangedReasons = {
  unaddressable: "the instance cannot look up its name in a request path",
  missing: "the instance no longer has a tag by that name",
  renamed: "its names changed on the instance during the upload",
  recategorized: "its category or the instance's categories changed during the upload",
} as const;

export interface UnchangedTag extends CategoryUpdate {
  reason: keyof typeof unchangedReasons;
}

export interface CategoryResult extends CategoryPlan {
  /** Planned tags left as they are, with the reason. */
  unchanged: UnchangedTag[];
}

/**
 * Give the tags of a newly uploaded post the category they have on the source site.
 *
 * Each planned tag is fetched again by its name (`tag/<name>`, an exact, case-insensitive
 * match that uses no search syntax) and written only if all of these still hold: the tag
 * found has exactly the names the post listed, it is in the instance's current default
 * category, and the target category still exists and is not the default. The categories
 * are read again right before each write, and the write goes to the same path and
 * carries the version of the tag just fetched, so the server rejects it if that tag was
 * edited after the fetch. Every planned tag is counted once and written at most once.
 *
 * Limit: the server's tag API has no stable tag ID and no conditional write on the
 * default category. A tag deleted and recreated with the same names, or a default
 * category changed between the last read and the write, cannot be detected.
 *
 * Rejects if a request fails; `totalChanged` and `unchanged` then count what was done
 * before it.
 */
export async function applyCategoryUpdates(
  api: CategoryApi,
  postTags: readonly MicroTag[],
  scrapedTags: readonly TagDetails[],
  onProgress: (progress: CategoryProgress) => void,
): Promise<CategoryResult> {
  const plan = planCategoryUpdates(postTags, scrapedTags, (await api.getTagCategories()).results);
  const result: CategoryResult = { ...plan, unchanged: [] };
  if (plan.updates.length == 0) {
    return result;
  }

  const listedNames = new Map(postTags.map((x) => [x.names[0], x.names]));
  const progress: CategoryProgress = { total: plan.updates.length, unchanged: 0 };
  onProgress(progress);
  let changed = 0;
  const leave = (update: CategoryUpdate, reason: UnchangedTag["reason"]) => {
    result.unchanged.push({ ...update, reason });
    progress.unchanged = result.unchanged.length;
  };

  try {
    for (const update of plan.updates) {
      progress.current = (progress.current ?? 0) + 1;
      onProgress(progress);

      // A browser resolves "." and ".." in a path, so the request would reach another URL.
      if (update.name == "." || update.name == "..") {
        leave(update, "unaddressable");
        continue;
      }

      const tag = await getTagIfFound(api, update.name);
      const found = isTag(tag);
      if (!found || !sameNames(tag.names, listedNames.get(update.name))) {
        // An instance that decodes the path twice looked up another name (importer T-009).
        leave(update, hasPercentEscape(update.name) ? "unaddressable" : found ? "renamed" : "missing");
        continue;
      }

      const categories = (await api.getTagCategories()).results;
      const defaultCategory = categories.find((x) => x.default)?.name;
      if (
        tag.category != defaultCategory ||
        update.category == defaultCategory ||
        !categories.some((x) => x.name == update.category)
      ) {
        leave(update, "recategorized");
        continue;
      }

      tag.category = update.category;
      await api.updateTag(tag);
      changed++;
    }
  } finally {
    progress.totalChanged = changed;
  }

  onProgress(progress);
  return result;
}

/** The tag with this name, or undefined if the instance reports that it has none. */
async function getTagIfFound(api: CategoryApi, name: string): Promise<Tag | undefined> {
  try {
    return await api.getTag(name);
  } catch (ex: unknown) {
    if (errorName(ex) == "TagNotFoundError") {
      return undefined;
    }
    throw ex;
  }
}

function isTag(value: unknown): value is Tag {
  const tag = value as Tag | undefined;
  return (
    typeof tag == "object" &&
    tag !== null &&
    Array.isArray(tag.names) &&
    tag.names.every((x) => typeof x == "string") &&
    typeof tag.category == "string"
  );
}

function sameNames(current: readonly string[], listed: readonly string[] | undefined): boolean {
  return listed !== undefined && current.length == listed.length && current.every((x, i) => x == listed[i]);
}

/** An error's `name`, read once, if it is a plain identifier. */
function errorName(ex: unknown): string | undefined {
  try {
    const name: unknown = typeof ex == "object" && ex !== null ? (ex as Record<string, unknown>).name : undefined;
    return typeof name == "string" && /^[A-Za-z]{1,64}$/.test(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

/** One line of plain text from a string, or "" if it has none. */
function cleanText(value: unknown): string {
  if (typeof value != "string") {
    return "";
  }
  // Control and format characters, and line breaks, become spaces.
  const line = value
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(line).slice(0, MAX_ERROR_LENGTH).join("").trim();
}

/**
 * What a failed category step reports. Each field of the error is read once and checked
 * before use: the popup gets one line of plain text, or a fixed fallback, and the log line
 * has a fixed form, naming at most the error's type.
 */
export function describeCategoryFailure(ex: unknown): { message: string; log: string } {
  const name = errorName(ex) ?? "unknown error";
  let message = "";
  try {
    if (typeof ex == "object" && ex !== null) {
      const error = ex as Record<string, unknown>;
      const description: unknown = error.description;
      message = cleanText(description);
      if (message == "") {
        const text: unknown = error.message;
        message = cleanText(text);
      }
    }
  } catch {
    message = "";
  }
  return { message: message == "" ? FALLBACK_ERROR : message, log: `Couldn't set tag categories (${name}).` };
}

export interface CategoryStatus {
  /** How many tags were moved, as a success message. */
  updated?: string;
  /** Why the step stopped, as an error message. */
  failed?: string;
  /** What is happening, or what was left alone, as an information message. */
  note?: string;
}

const tags = (count: number) => `${count} tag${count == 1 ? "" : "s"}`;

/** The popup's messages for a category step in the given state. */
export function describeCategoryProgress(progress?: Readonly<CategoryProgress>): CategoryStatus {
  if (!progress) {
    return {};
  }
  const status: CategoryStatus = {};
  const { total, current, totalChanged, unchanged, error } = progress;
  const failed = error !== undefined;

  if (totalChanged) {
    status.updated = `Updated ${tags(totalChanged)}${failed ? " before the error" : ""}`;
  }
  if (failed) {
    status.failed = `Couldn't set tag categories. ${error.trim() || FALLBACK_ERROR}`;
  }
  if (failed || totalChanged !== undefined) {
    if (unchanged) {
      status.note = `Left ${tags(unchanged)} unchanged`;
    }
  } else if (current) {
    status.note = `Updating tag ${current}/${total}`;
  } else if (total) {
    status.note = `${tags(total)} need${total == 1 ? "s" : ""} a different category`;
  }
  return status;
}
