import { describe, expect, it } from "vitest";
import type { MicroTag, TagCategory } from "~/api/models";
import { PostUploadCommandData, TagDetails } from "~/models";
import {
  describeCategoryFailure,
  describeCategoryProgress,
  exactTagSearchTerm,
  planCategoryUpdates,
} from "~/tagCategories";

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

describe("exactTagSearchTerm", () => {
  it("escapes every character the server's search syntax gives a meaning", () => {
    expect(exactTagSearchTerm("re:zero")).toBe("re\\:zero");
    expect(exactTagSearchTerm("...")).toBe("\\.\\.\\.");
    expect(exactTagSearchTerm("-k-on!")).toBe("\\-k\\-on!");
    expect(exactTagSearchTerm("a*b,c")).toBe("a\\*b\\,c");
    expect(exactTagSearchTerm("back\\slash")).toBe("back\\\\slash");
    expect(exactTagSearchTerm("^_^")).toBe("^_^");
  });
});

describe("describeCategoryFailure", () => {
  it("passes on a server description and names the error type in the log", () => {
    expect(describeCategoryFailure({ name: "AuthError", description: "Insufficient privileges." })).toEqual({
      message: "Insufficient privileges.",
      log: "Couldn't set tag categories (AuthError).",
    });
  });

  it("uses a JavaScript error's message", () => {
    expect(describeCategoryFailure(new TypeError("Network Error"))).toEqual({
      message: "Network Error",
      log: "Couldn't set tag categories (TypeError).",
    });
  });

  const unreadable = Object.defineProperty({}, "description", {
    get() {
      throw new Error("unreadable");
    },
  });
  for (const value of [null, undefined, 0, "raw text", { name: "X y" }, { description: "   " }, unreadable]) {
    it(`falls back to fixed text for ${JSON.stringify(value)}`, () => {
      expect(describeCategoryFailure(value)).toEqual({
        message: "The instance returned an unexpected error.",
        log: "Couldn't set tag categories (unknown error).",
      });
    });
  }
});

describe("describeCategoryProgress", () => {
  it("shows nothing before the step starts", () => {
    expect(describeCategoryProgress(undefined)).toEqual({});
  });

  it("shows the planned count, then progress", () => {
    expect(describeCategoryProgress({ total: 1 })).toEqual({ note: "1 tag needs a different category" });
    expect(describeCategoryProgress({ total: 3 })).toEqual({ note: "3 tags need a different category" });
    expect(describeCategoryProgress({ total: 3, current: 2 })).toEqual({ note: "Updating tag 2/3" });
  });

  it("shows what changed and what was left alone when the step finishes", () => {
    expect(describeCategoryProgress({ total: 3, current: 3, totalChanged: 3 })).toEqual({ updated: "Updated 3 tags" });
    expect(describeCategoryProgress({ total: 3, current: 3, totalChanged: 1 })).toEqual({
      updated: "Updated 1 tag",
      note: "Left 2 tags unchanged because they changed on the instance during the upload",
    });
    expect(describeCategoryProgress({ total: 2, current: 2, totalChanged: 0 })).toEqual({
      note: "Left 2 tags unchanged because they changed on the instance during the upload",
    });
  });

  it("shows a failure, with any writes made before it", () => {
    expect(describeCategoryProgress({ total: 0, error: "Insufficient privileges." })).toEqual({
      failed: "Couldn't set tag categories. Insufficient privileges.",
    });
    expect(describeCategoryProgress({ total: 3, current: 2, totalChanged: 0, error: "Conflict." })).toEqual({
      failed: "Couldn't set tag categories. Conflict.",
    });
    expect(describeCategoryProgress({ total: 3, current: 3, totalChanged: 2, error: "Conflict." })).toEqual({
      updated: "Updated 2 tags before the error",
      failed: "Couldn't set tag categories. Conflict.",
    });
  });
});
