import type { MicroTag, TagCategory } from "~/api/models";
import type { TagDetails } from "~/models";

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
