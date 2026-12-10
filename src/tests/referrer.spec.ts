import { describe, expect, it } from "vitest";
import { REFERRER_MARKER, isMarked, markedHeaders } from "~/referrer";

describe("the Referer of the background page's own fetches", () => {
  const referrers = new Map([["id-1", "https://source.example/post/1"]]);

  it("finds the marker whatever its case", () => {
    expect(isMarked({ requestHeaders: [{ name: REFERRER_MARKER.toLowerCase(), value: "id-1" }] })).toBe(true);
    expect(isMarked({ requestHeaders: [{ name: "Accept", value: "*/*" }] })).toBe(false);
    expect(isMarked({})).toBe(false);
  });

  it("swaps the marker for the registered Referer, replacing one already there", () => {
    const result = markedHeaders(
      {
        requestHeaders: [
          { name: "Referer", value: "https://other.example/" },
          { name: REFERRER_MARKER, value: "id-1" },
        ],
      },
      referrers,
    );
    expect(result).toEqual({ requestHeaders: [{ name: "Referer", value: "https://source.example/post/1" }] });
  });

  it("only removes a marker with no registered Referer, and leaves unmarked requests alone", () => {
    const headers = [
      { name: "Referer", value: "https://page.example/" },
      { name: REFERRER_MARKER, value: "unknown" },
    ];
    expect(markedHeaders({ requestHeaders: headers }, referrers)).toEqual({ requestHeaders: [headers[0]] });
    expect(markedHeaders({ requestHeaders: [headers[0]] }, referrers)).toEqual({});
  });
});
