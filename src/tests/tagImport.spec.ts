import { describe, expect, it } from "vitest";
import { TagDetails } from "~/models";
import { describeTagImport, importCapability, readReport, tagTypesOf } from "~/tagImport";

describe("importCapability", () => {
  const api = (value: unknown) => ({ getInfo: async () => value });

  it("reads importTags from the instance's configuration", async () => {
    expect(await importCapability(api({ config: { importTags: true } }))).toBe("on");
    expect(await importCapability(api({ config: { importTags: false } }))).toBe("off");
    expect(await importCapability(api({ config: {} }))).toBe("absent");
    expect(await importCapability(api({ config: { importTags: "yes" } }))).toBe("absent");
    expect(await importCapability(api(null))).toBe("absent");
  });

  it("treats a failed request as unknown, not as absent", async () => {
    const failing = { getInfo: async () => Promise.reject(new Error("Network Error")) };
    expect(await importCapability(failing)).toBe("unknown");
  });
});

describe("tagTypesOf", () => {
  it("gives each tag's type by its first name, or null", () => {
    const tags = [new TagDetails(["some_artist", "alias"], "artist"), new TagDetails(["solo"])];
    expect(tagTypesOf(tags)).toEqual({ some_artist: "artist", solo: null });
  });
});

describe("readReport and describeTagImport", () => {
  it("reads only an enabled report with string lists", () => {
    expect(readReport({ tagImport: { enabled: false } })).toBeUndefined();
    expect(readReport({})).toBeUndefined();
    expect(readReport({ tagImport: { enabled: true, created: ["a", 3], categorized: "x" } })).toEqual({
      created: ["a"],
      categorized: [],
      leftInDefault: [],
      merged: [],
      rejected: [],
    });
  });

  it("reads merged names and the names of rejected entries", () => {
    const report = readReport({
      tagImport: {
        enabled: true,
        merged: ["Blue Hair"],
        rejected: [{ name: "bad name", reason: "not a valid tag name here" }, { reason: "no name" }, "loose"],
      },
    });
    expect(report?.merged).toEqual(["Blue Hair"]);
    expect(report?.rejected).toEqual(["bad name"]);
  });

  const report = (
    fields: Partial<Record<"created" | "categorized" | "leftInDefault" | "merged" | "rejected", string[]>>,
  ) => ({
    created: [],
    categorized: [],
    leftInDefault: [],
    merged: [],
    rejected: [],
    ...fields,
  });

  it("describes only what happened", () => {
    expect(describeTagImport(report({ created: ["a", "b"], leftInDefault: ["b"] }))).toBe(
      "Imported tags: 2 tags created, 1 tag left in the default category",
    );
    expect(describeTagImport(report({ categorized: ["a"] }))).toBe("Imported tags: 1 tag categorized");
    expect(describeTagImport(report({ created: ["a"], merged: ["A"], rejected: ["x y"] }))).toBe(
      "Imported tags: 1 tag created, 1 tag merged with another name, 1 tag rejected as invalid names",
    );
  });

  it("shows no line when the report holds nothing", () => {
    expect(describeTagImport(report({}))).toBeUndefined();
  });

  it("describes the unknown case", () => {
    expect(describeTagImport(undefined, true)).toContain("without its scraped tags");
    expect(describeTagImport(undefined)).toBeUndefined();
  });
});
