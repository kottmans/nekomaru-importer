import { describe, expect, it } from "vitest";
import { REFERRER_MARKER, fromExtensionPage, isMarked, markedHeaders } from "~/referrer";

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

describe("the popup's Referer applies only to the extension's own requests", () => {
  const firefox = "moz-extension://0d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6/";
  const chrome = "chrome-extension://abcdefghijklmnopabcdefghijklmnop/";

  it("accepts a request from the popup", () => {
    expect(fromExtensionPage({ documentUrl: firefox + "dist/popup/index.html" }, firefox)).toBe(true);
    expect(fromExtensionPage({ originUrl: firefox + "dist/popup/index.html" }, firefox)).toBe(true);
    expect(fromExtensionPage({ initiator: chrome.slice(0, -1) }, chrome)).toBe(true);
  });

  it("refuses a tab's request, another extension's and one without an origin", () => {
    expect(fromExtensionPage({ documentUrl: "https://booru.example/post/1" }, firefox)).toBe(false);
    expect(fromExtensionPage({ initiator: "https://booru.example" }, chrome)).toBe(false);
    expect(
      fromExtensionPage({ documentUrl: "moz-extension://0d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d7/x.html" }, firefox),
    ).toBe(false);
    expect(fromExtensionPage({ documentUrl: firefox.slice(0, -1) + "x/popup.html" }, firefox)).toBe(false);
    expect(fromExtensionPage({}, firefox)).toBe(false);
  });
});
