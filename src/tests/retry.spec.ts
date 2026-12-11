import { describe, expect, it } from "vitest";
import { escapeQueryValue, retryDecision, sourceQuery, sourcesToCheck } from "~/retry";

describe("the retry decision (T-013, REQ-026)", () => {
  it("links to the post the file is in, whatever the source search found", () => {
    expect(retryDecision({ postId: 7 }, undefined)).toEqual({ action: "link", postId: 7 });
    expect(retryDecision({ postId: 7 }, { postIds: [1] })).toEqual({ action: "link", postId: 7 });
  });

  it("uploads only when the file was checked and nothing was found", () => {
    expect(retryDecision({}, { postIds: [] })).toEqual({ action: "upload", sourceFailed: false });
    expect(retryDecision({ postId: undefined }, { postIds: [], failed: "Bad query." })).toEqual({
      action: "upload",
      sourceFailed: true,
    });
  });

  it("asks when posts with this source exist", () => {
    expect(retryDecision({}, { postIds: [3, 3, 4] })).toEqual({
      action: "confirm",
      reason: "source",
      postIds: [3, 4],
      sourceFailed: false,
    });
  });

  it("asks when the file could not be checked, found by source or not", () => {
    expect(retryDecision({ failed: "Down." }, { postIds: [] })).toEqual({
      action: "confirm",
      reason: "unchecked",
      postIds: [],
      contentError: "Down.",
      sourceFailed: false,
    });
    expect(retryDecision({ failed: "Down." }, { postIds: [], failed: "Also down." })).toMatchObject({
      action: "confirm",
      reason: "unchecked",
      sourceFailed: true,
    });
    expect(retryDecision({ failed: "Down." }, { postIds: [9] })).toMatchObject({ reason: "unchecked", postIds: [9] });
  });
});

describe("the retry decision with a source search that failed part-way (T-013-F003)", () => {
  it("keeps the posts an earlier search found and asks", () => {
    expect(retryDecision({}, { postIds: [5], failed: "The second search failed." })).toEqual({
      action: "confirm",
      reason: "source",
      postIds: [5],
      sourceFailed: true,
    });
  });

  it("takes only valid post IDs from an instance's answers", () => {
    expect(retryDecision({ postId: { id: 1 } as never }, { postIds: [0, -1, 1.5, "2" as never, 3] })).toEqual({
      action: "confirm",
      reason: "source",
      postIds: [3],
      sourceFailed: false,
    });
  });
});

describe("looking for a post by its source", () => {
  it("escapes the query characters szurubooru gives a meaning", () => {
    expect(escapeQueryValue("a*b\\c:d-e.f,g/h?i=j")).toBe("a\\*b\\\\c\\:d\\-e\\.f\\,g/h?i=j");
    expect(sourceQuery("https://booru.example/posts/1")).toBe("source:*https\\://booru\\.example/posts/1*");
  });

  it("checks only the addresses given, http(s) only, each once, at most three", () => {
    expect(
      sourcesToCheck(
        "https://booru.example/posts/1\nhttps://booru.example/posts/1\nnot a url\nftp://x/y\nhttps://a.example/1\r\nhttps://b.example/2\nhttps://c.example/3",
      ),
    ).toEqual(["https://booru.example/posts/1", "https://a.example/1", "https://b.example/2"]);
    expect(sourcesToCheck("")).toEqual([]);
  });
});
