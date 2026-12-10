import type { MicroTag, Tag, TagCategory } from "~/api/models";
import type { PostUploadInfo, TagDetails } from "~/models";

/**
 * Names per tag lookup. Each escaped name matches at most one tag, so a lookup returns at
 * most this many tags, well within one page of results.
 */
const LOOKUP_BATCH_SIZE = 50;
/** The most results the server returns for one request. */
const PAGE_SIZE = 100;
/** The longest error text passed on to the popup. */
const MAX_ERROR_LENGTH = 200;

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
  getTags(query: string, offset?: number, limit?: number): Promise<{ total: number; results: Tag[] }>;
  updateTag(tag: Tag): Promise<unknown>;
}

/** Progress of `applyCategoryUpdates`, in the shape the popup displays. */
export type CategoryProgress = NonNullable<PostUploadInfo["updateTagsState"]>;

export interface CategoryResult extends CategoryPlan {
  /** Planned tags left alone because they changed on the instance during the upload. */
  unchanged: CategoryUpdate[];
}

/**
 * Give the tags of a newly uploaded post the category they have on the source site.
 *
 * Each planned tag is looked up again by its exact name and written only if all of these
 * still hold: the tag found has exactly the names the post listed, it is in the
 * instance's current default category, and the target category still exists and is not
 * the default. The categories are read again right before each write, and the write
 * carries the version of the tag just fetched, so the server rejects it if the tag was
 * edited after the lookup. Every planned tag is counted once, and written at most once.
 *
 * Limit: the server's tag API has no stable tag ID and no conditional write on the
 * default category. A tag deleted and recreated with the same names, or a default
 * category changed between the last read and the write, cannot be detected.
 *
 * Rejects if a request fails; `totalChanged` then counts the writes made before it.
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
  const progress: CategoryProgress = { total: plan.updates.length };
  onProgress(progress);
  let changed = 0;

  try {
    for (let start = 0; start < plan.updates.length; start += LOOKUP_BATCH_SIZE) {
      const batch = plan.updates.slice(start, start + LOOKUP_BATCH_SIZE);
      const found = await lookUpTags(
        api,
        batch.map((x) => x.name),
      );

      for (const update of batch) {
        progress.current = (progress.current ?? 0) + 1;
        onProgress(progress);

        const tag = found.get(update.name);
        if (!tag || !sameNames(tag.names, listedNames.get(update.name))) {
          result.unchanged.push(update);
          continue;
        }

        const categories = (await api.getTagCategories()).results;
        const defaultCategory = categories.find((x) => x.default)?.name;
        if (
          tag.category != defaultCategory ||
          update.category == defaultCategory ||
          !categories.some((x) => x.name == update.category)
        ) {
          result.unchanged.push(update);
          continue;
        }

        tag.category = update.category;
        await api.updateTag(tag);
        changed++;
      }
    }
  } finally {
    progress.totalChanged = changed;
  }

  onProgress(progress);
  return result;
}

/**
 * Escape a tag name for a tag search so that it matches only that exact name. The server
 * treats these characters as syntax unless escaped: `*` wildcards, `,` alternatives, `..`
 * ranges, `:` named tokens, a leading `-` negation, and `\` itself.
 */
export function exactTagSearchTerm(name: string): string {
  return name.replace(/[\\*:.,-]/g, "\\$&");
}

/** Look the names up in one request, keyed by each tag's first name. */
async function lookUpTags(api: CategoryApi, names: readonly string[]): Promise<Map<string, Tag>> {
  const page = await api.getTags(names.map(exactTagSearchTerm).join(), 0, PAGE_SIZE);
  const found = new Map<string, Tag>();
  for (const tag of page.results) {
    if (!found.has(tag.names[0])) {
      found.set(tag.names[0], tag);
    }
  }
  return found;
}

function sameNames(current: readonly string[], listed: readonly string[] | undefined): boolean {
  return listed !== undefined && current.length == listed.length && current.every((x, i) => x == listed[i]);
}

/**
 * What a failed category step reports. The popup gets plain text only, and the log line
 * has a fixed form, naming at most the error's type.
 */
export function describeCategoryFailure(ex: unknown): { message: string; log: string } {
  let name = "unknown error";
  let message = "The instance returned an unexpected error.";
  try {
    const error = typeof ex == "object" && ex !== null ? (ex as Record<string, unknown>) : {};
    const text = [error.description, error.message].find((x): x is string => typeof x == "string" && x.trim() != "");
    if (typeof error.name == "string" && /^[A-Za-z]{1,64}$/.test(error.name)) {
      name = error.name;
    }
    if (text) {
      // Control characters become spaces, and the text is kept to one bounded line.
      message = Array.from(text, (x) => (x < " " || x == "\x7f" ? " " : x))
        .join("")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, MAX_ERROR_LENGTH);
    }
  } catch {
    // A value whose properties cannot be read keeps the fixed text.
  }
  return { message, log: `Couldn't set tag categories (${name}).` };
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
  const { total, current, totalChanged, error } = progress;

  if (totalChanged) {
    status.updated = error ? `Updated ${tags(totalChanged)} before the error` : `Updated ${tags(totalChanged)}`;
  }
  if (error) {
    status.failed = `Couldn't set tag categories. ${error}`;
  } else if (totalChanged !== undefined) {
    const unchanged = total - totalChanged;
    if (unchanged > 0) {
      status.note = `Left ${tags(unchanged)} unchanged because ${unchanged == 1 ? "it" : "they"} changed on the instance during the upload`;
    }
  } else if (current) {
    status.note = `Updating tag ${current}/${total}`;
  } else if (total) {
    status.note = `${tags(total)} need${total == 1 ? "s" : ""} a different category`;
  }
  return status;
}
