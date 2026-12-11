import { afterEach, describe, expect, it, vi } from "vitest";
import { contentAddressAfter, contentDetails, headWithDeadline } from "~/api/source";

describe("the popup's HEAD request to the source site", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ends at its deadline with an error naming the source site", async () => {
    // A source that never answers: the request ends only when aborted.
    vi.stubGlobal(
      "fetch",
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason))),
    );

    await expect(headWithDeadline("https://slow.example/a.png", 0.05)).rejects.toEqual({
      name: "TimeoutError",
      title: "Timed out",
      description: "The source site didn't answer within 0.05 seconds.",
    });
  });

  it("sends a HEAD request and gives back its response", async () => {
    const response = new Response(null, { status: 200 });
    const fetch = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetch);

    expect(await headWithDeadline("https://cdn.example/a.png", 120)).toBe(response);
    expect(fetch).toHaveBeenCalledWith("https://cdn.example/a.png", expect.objectContaining({ method: "HEAD" }));
  });
});

describe("reading a HEAD answer for the content's details (T-014)", () => {
  const answer = (status: number, headers: Record<string, string> = {}) =>
    new Response(null, { status, headers: new Headers(headers) });

  it("reads the type and size of a successful answer", () => {
    expect(contentDetails(answer(200, { "Content-Type": "image/png", "Content-Length": "1234" }))).toEqual({
      subType: "PNG",
      size: 1234,
    });
  });

  it("refuses a missing file and a web page", () => {
    expect(() => contentDetails(answer(404, { "Content-Type": "image/png" }))).toThrow("HTTP 404");
    expect(() => contentDetails(answer(200, { "Content-Type": "text/html" }))).toThrow("text/html");
  });

  it.each([405, 501])("reads nothing from a refusal of HEAD (%i), whatever its headers say", (status) => {
    expect(contentDetails(answer(status, { "Content-Type": "text/html", "Content-Length": "99" }))).toEqual({});
    expect(contentDetails(answer(status, { "Content-Type": "application/json", "Content-Length": "5" }))).toEqual({});
  });
});

describe("the content's address after a HEAD request (T-015)", () => {
  const REQUESTED = "https://site.example/image.png";
  const ENDED = "https://cdn.example/image.png?sig=SignedValue";
  const answer = (status: number, url: string) => ({ status, url });

  it("follows the address an answer ended at", () => {
    expect(contentAddressAfter(REQUESTED, answer(200, ENDED))).toBe(ENDED);
  });

  it.each([405, 501])("keeps the requested address after a redirected refusal of HEAD (%i)", (status) => {
    expect(contentAddressAfter(REQUESTED, answer(status, ENDED))).toBe(REQUESTED);
  });

  it("keeps the requested address when the answer names none", () => {
    expect(contentAddressAfter(REQUESTED, answer(200, ""))).toBe(REQUESTED);
  });
});
