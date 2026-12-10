import { afterEach, describe, expect, it, vi } from "vitest";
import { headWithDeadline } from "~/api/source";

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
