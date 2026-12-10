import type { MicroTag, Tag, TagCategory } from "~/api/models";
import type { PostUploadInfo, TagDetails } from "~/models";
import { encodeTagName } from "~/utils";

/** Names per tag lookup. Each name matches one tag, which keeps a batch within one page. */
const LOOKUP_BATCH_SIZE = 50;
/** The most results the server returns per page. */
const PAGE_SIZE = 100;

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

/**
 * Give the tags of a newly uploaded post the category they have on the source site.
 * Each full tag is fetched and checked again before it is written: a tag that someone
 * has moved out of the default category since the post was created keeps its category,
 * and the write carries that fresh resource's version. Rejects if a request fails.
 */
export async function applyCategoryUpdates(
  api: CategoryApi,
  postTags: readonly MicroTag[],
  scrapedTags: readonly TagDetails[],
  onProgress: (progress: CategoryProgress) => void,
): Promise<CategoryPlan> {
  const categories = (await api.getTagCategories()).results;
  const defaultCategory = categories.find((x) => x.default)?.name;
  const plan = planCategoryUpdates(postTags, scrapedTags, categories);
  if (plan.updates.length == 0) {
    return plan;
  }

  const progress: CategoryProgress = { total: plan.updates.length };
  onProgress(progress);
  let changed = 0;

  for (let start = 0; start < plan.updates.length; start += LOOKUP_BATCH_SIZE) {
    const batch = plan.updates.slice(start, start + LOOKUP_BATCH_SIZE);
    const tags = await getAllTags(
      api,
      batch.map((x) => x.name),
    );
    for (const tag of tags) {
      const update = batch.find((x) => tag.names.includes(x.name));
      if (!update) {
        continue;
      }
      progress.current = (progress.current ?? 0) + 1;
      onProgress(progress);
      if (tag.category != defaultCategory) {
        continue;
      }
      tag.category = update.category;
      await api.updateTag(tag);
      changed++;
    }
  }

  progress.totalChanged = changed;
  onProgress(progress);
  return plan;
}

/** Every tag matching any of the names, across as many pages as the server needs. */
async function getAllTags(api: CategoryApi, names: readonly string[]): Promise<Tag[]> {
  const query = names.map(encodeTagName).join();
  const tags: Tag[] = [];
  for (;;) {
    const page = await api.getTags(query, tags.length, PAGE_SIZE);
    tags.push(...page.results);
    if (page.results.length == 0 || tags.length >= page.total) {
      return tags;
    }
  }
}
