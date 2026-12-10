import { describe, expect, it } from "vitest";
import type { MicroTag, TagCategory } from "~/api/models";
import { PostUploadCommandData, TagDetails } from "~/models";
import { planCategoryUpdates } from "~/tagCategories";

const category = (name: string, isDefault = false): TagCategory => ({
  name,
  version: 1,
  color: "#000000",
  usages: 0,
  default: isDefault,
});

const tag = (name: string, categoryName: string): MicroTag => ({
  names: [name],
  category: categoryName,
  usages: 1,
});

const scraped = [
  new TagDetails(["some_artist"], "artist"),
  new TagDetails(["some_character"], "character"),
  new TagDetails(["some_series"], "copyright"),
  new TagDetails(["comic"], "meta"),
  new TagDetails(["1girl"]),
];

function instanceWithDefault(defaultName: string): TagCategory[] {
  return [category(defaultName, true), category("artist"), category("character"), category("copyright")];
}

function newPostTags(defaultName: string): MicroTag[] {
  return ["some_artist", "some_character", "some_series", "comic", "1girl"].map((x) => tag(x, defaultName));
}

describe("planCategoryUpdates", () => {
  for (const defaultName of ["default", "general"]) {
    it(`categorizes new tags when the default category is named "${defaultName}"`, () => {
      const plan = planCategoryUpdates(newPostTags(defaultName), scraped, instanceWithDefault(defaultName));

      expect(plan.updates).toEqual([
        { name: "some_artist", category: "artist" },
        { name: "some_character", category: "character" },
        { name: "some_series", category: "copyright" },
      ]);
      expect(plan.skipped).toEqual([{ name: "comic", category: "meta" }]);
    });
  }

  it("never changes a tag that already has another category", () => {
    const postTags = [tag("some_artist", "circle"), tag("some_character", "character"), tag("some_series", "general")];
    const categories = [...instanceWithDefault("general"), category("circle")];

    const plan = planCategoryUpdates(postTags, scraped, categories);

    expect(plan.updates).toEqual([{ name: "some_series", category: "copyright" }]);
  });

  it("changes nothing when the option is off", () => {
    const plan = planCategoryUpdates(newPostTags("general"), scraped, instanceWithDefault("general"), false);

    expect(plan).toEqual({ updates: [], skipped: [] });
  });

  it("changes nothing when the instance reports no default category", () => {
    const categories = [category("general"), category("artist"), category("character"), category("copyright")];

    const plan = planCategoryUpdates(newPostTags("general"), scraped, categories);

    expect(plan).toEqual({ updates: [], skipped: [] });
  });

  it("matches a tag by any of its names", () => {
    const postTags: MicroTag[] = [{ names: ["artist_alias", "some_artist"], category: "general", usages: 1 }];

    const plan = planCategoryUpdates(postTags, scraped, instanceWithDefault("general"));

    expect(plan.updates).toEqual([{ name: "artist_alias", category: "artist" }]);
  });
});

describe("PostUploadCommandData", () => {
  it("sets tag categories unless told not to", () => {
    const post = {} as never;
    const site = {} as never;

    expect(new PostUploadCommandData(post, site, false).setTagCategories).toBe(true);
    expect(new PostUploadCommandData(post, site, false, false).setTagCategories).toBe(false);
  });
});
