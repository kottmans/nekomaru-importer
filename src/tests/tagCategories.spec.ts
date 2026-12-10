import { describe, expect, it } from "vitest";
import type { MicroTag, TagCategory } from "~/api/models";
import { PostUploadCommandData, TagDetails } from "~/models";
import { describeCategoryFailure, describeCategoryProgress, planCategoryUpdates } from "~/tagCategories";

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

describe("describeCategoryFailure", () => {
  const FALLBACK = "The instance returned an unexpected error.";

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

  it("keeps text to one line of at most 200 characters", () => {
    const description = `First\r\nsecond\u2028third\u202efourth\u0000 ${"\u{1F600}".repeat(300)}`;
    const { message } = describeCategoryFailure({ name: "ServerError", description });

    expect(message.startsWith("First second third fourth \u{1F600}")).toBe(true);
    expect(Array.from(message)).toHaveLength(200);
    expect(message).not.toMatch(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u);
  });

  it("uses the message when the description has no text", () => {
    expect(describeCategoryFailure({ description: "\u0000\u0007\n\u200b", message: "Timed out" }).message).toBe(
      "Timed out",
    );
  });

  it("reads each field once, so a changing value cannot slip past the checks", () => {
    let reads = 0;
    const changing = {
      get name() {
        reads++;
        return reads == 1 ? "AuthError" : "Auth\nError";
      },
      description: "Denied.",
    };

    expect(describeCategoryFailure(changing)).toEqual({
      message: "Denied.",
      log: "Couldn't set tag categories (AuthError).",
    });
    expect(reads).toBe(1);
  });

  const unreadable = Object.defineProperty({}, "description", {
    get() {
      throw new Error("unreadable");
    },
  });
  const unconvertible = {
    name: {
      toString() {
        throw new Error("no string");
      },
    },
    description: {
      toString() {
        throw new Error("no string");
      },
    },
  };
  const fallbacks: [string, unknown][] = [
    ["null", null],
    ["undefined", undefined],
    ["a number", 0],
    ["a string", "raw text"],
    ["a name that is not an identifier", { name: "X y" }],
    ["a blank description", { description: "   " }],
    ["a description of control characters only", { description: "\u0000\u0001\u001f\u007f" }],
    ["an unreadable description", unreadable],
    ["fields that cannot become strings", unconvertible],
  ];
  for (const [label, value] of fallbacks) {
    it(`falls back to fixed text for ${label}`, () => {
      expect(describeCategoryFailure(value)).toEqual({
        message: FALLBACK,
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
    expect(describeCategoryProgress({ total: 1, unchanged: 0 })).toEqual({ note: "1 tag needs a different category" });
    expect(describeCategoryProgress({ total: 3, unchanged: 0 })).toEqual({ note: "3 tags need a different category" });
    expect(describeCategoryProgress({ total: 3, current: 2, unchanged: 1 })).toEqual({ note: "Updating tag 2/3" });
  });

  it("shows what changed and what was left alone when the step finishes", () => {
    expect(describeCategoryProgress({ total: 3, current: 3, unchanged: 0, totalChanged: 3 })).toEqual({
      updated: "Updated 3 tags",
    });
    expect(describeCategoryProgress({ total: 3, current: 3, unchanged: 2, totalChanged: 1 })).toEqual({
      updated: "Updated 1 tag",
      note: "Left 2 tags unchanged",
    });
    expect(describeCategoryProgress({ total: 1, current: 1, unchanged: 1, totalChanged: 0 })).toEqual({
      note: "Left 1 tag unchanged",
    });
  });

  it("shows a failure, with what was done before it", () => {
    expect(describeCategoryProgress({ total: 0, error: "Insufficient privileges." })).toEqual({
      failed: "Couldn't set tag categories. Insufficient privileges.",
    });
    expect(
      describeCategoryProgress({ total: 3, current: 1, unchanged: 0, totalChanged: 0, error: "Conflict." }),
    ).toEqual({ failed: "Couldn't set tag categories. Conflict." });
    expect(
      describeCategoryProgress({ total: 4, current: 4, unchanged: 1, totalChanged: 2, error: "Conflict." }),
    ).toEqual({
      updated: "Updated 2 tags before the error",
      failed: "Couldn't set tag categories. Conflict.",
      note: "Left 1 tag unchanged",
    });
  });

  it("still shows a failure whose text is empty", () => {
    expect(describeCategoryProgress({ total: 0, error: "" })).toEqual({
      failed: "Couldn't set tag categories. The instance returned an unexpected error.",
    });
  });
});
