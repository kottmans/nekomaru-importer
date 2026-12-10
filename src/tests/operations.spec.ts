import { describe, expect, it } from "vitest";
import { applyRecord, OperationRegistry, postKeyOf, type OperationRecord } from "~/operations";
import { isUnanswered, requestError } from "~/api/errors";
import { snapshot } from "~/operations";
import type { InstanceSpecificData } from "~/models";

describe("the operation registry", () => {
  it("creates a record on its first change and finds it by instance and key", () => {
    const registry = new OperationRegistry();
    registry.update("site", "key", (r) => (r.contentToken = "token"));
    registry.update("site", "key", (r) => (r.exactPostId = 4));

    expect(registry.get("site", "key")).toMatchObject({ contentToken: "token", exactPostId: 4 });
    expect(registry.get("other", "key")).toBeUndefined();
    expect(registry.find(["site", "other"], ["key", "missing"]).map((r) => r.postKey)).toEqual(["key"]);
  });

  it("keeps only the most recently changed records", () => {
    const registry = new OperationRegistry(2);
    for (const key of ["a", "b", "c"]) registry.update("site", key, () => undefined);
    registry.update("site", "b", () => undefined);
    registry.update("site", "d", () => undefined);

    expect(registry.find(["site"], ["a", "b", "c", "d"]).map((r) => r.postKey)).toEqual(["b", "d"]);
  });

  it("forgets records older than its age limit", () => {
    let now = 0;
    const registry = new OperationRegistry(10, 1000, () => now);
    registry.update("site", "old", () => undefined);
    now = 600;
    registry.update("site", "new", () => undefined);
    now = 1200;

    expect(registry.get("site", "old")).toBeUndefined();
    expect(registry.get("site", "new")).toBeDefined();
  });

  it("gives every change a higher revision, also within one millisecond", () => {
    const registry = new OperationRegistry(10, 1000, () => 5);
    const revisions = [
      registry.update("site", "a", () => undefined).revision,
      registry.update("site", "b", () => undefined).revision,
      registry.update("site", "a", () => undefined).revision,
    ];

    expect(revisions[1]).toBeGreaterThan(revisions[0]);
    expect(revisions[2]).toBeGreaterThan(revisions[1]);
  });

  it("gives the same key on every scrape of a post, and different keys to its entries", () => {
    expect(postKeyOf("https://page/1", "https://cdn/1.png", "[fallback] Upload as URL")).toBe(
      postKeyOf("https://page/1", "https://cdn/1.png", "[fallback] Upload as URL"),
    );
    expect(postKeyOf("https://page/1", "https://cdn/1.png", "[fallback] Upload as URL")).not.toBe(
      postKeyOf("https://page/1", "https://cdn/1.png", "[fallback] Upload as content"),
    );
  });
});

describe("showing a record in the popup", () => {
  const post = (key: string) => ({ key, instanceSpecificData: {} as { [id: string]: InstanceSpecificData } });
  let revision = 0;
  /** A record newer than every earlier one, as the registry gives them out. */
  const record = (fields: Partial<OperationRecord>): OperationRecord => ({
    instanceId: "site",
    postKey: "k",
    updatedAt: 1,
    revision: ++revision,
    ...fields,
  });

  it("applies it only to posts with its key, creating their entry for the instance", () => {
    const [mine, other] = [post("k"), post("x")];
    applyRecord([mine, other], record({ upload: { state: "uploaded", instancePostId: 5 }, contentToken: "t" }));

    expect(mine.instanceSpecificData.site).toMatchObject({ uploadState: { instancePostId: 5 }, contentToken: "t" });
    expect(other.instanceSpecificData).toEqual({});
  });

  it("never applies it to a post without a key", () => {
    const keyless = post("");
    applyRecord([keyless], record({ postKey: "", upload: { state: "uploading" } }));
    expect(keyless.instanceSpecificData).toEqual({});
  });

  it("shows Find Similar's progress, result and failure", () => {
    const p = post("k");
    applyRecord([p], record({ similar: { state: "searching" } }));
    expect(p.instanceSpecificData.site.similarState).toBe("searching");

    applyRecord([p], record({ similar: { state: "error", error: "No connection." } }));
    expect(p.instanceSpecificData.site.genericError).toBe("Couldn't reverse search. No connection.");

    const result = { similarPosts: [{ postId: 3, distance: 0.1 }] };
    applyRecord([p], record({ similar: { state: "done", result } }));
    expect(p.instanceSpecificData.site).toMatchObject({ similarState: "done", reverseSearchResult: result });
    expect(p.instanceSpecificData.site.genericError).toBeUndefined();
  });

  it("gives the post every URL fetched for a staged token along with the token", () => {
    const p = Object.assign(post("k"), { fetchedUrls: ["https://cdn/scraped.png"] });
    applyRecord([p], record({ contentToken: "t", fetchedUrls: ["https://cdn/scraped.png", "https://cdn/final.png"] }));
    expect(p.fetchedUrls).toEqual(["https://cdn/scraped.png", "https://cdn/final.png"]);

    applyRecord([p], record({ fetchChainIncomplete: true }));
    expect(p).toMatchObject({ fetchChainIncomplete: true });
  });

  it("never lets an earlier reply replace a later broadcast", () => {
    const registry = new OperationRegistry(10, 1000, () => 5);
    const searching = snapshot(registry.update("site", "k", (r) => (r.similar = { state: "searching" })));
    const uploading = snapshot(registry.update("site", "k", (r) => (r.upload = { state: "uploading" })));
    const result = { similarPosts: [] };
    const done = snapshot(
      registry.update("site", "k", (r) => {
        r.similar = { state: "done", result };
        r.upload = { state: "uploaded", instancePostId: 6 };
      }),
    );
    const p = post("k");

    // The broadcast of the last change arrives before replies holding earlier states.
    applyRecord([p], done);
    applyRecord([p], uploading);
    applyRecord([p], searching);

    expect(p.instanceSpecificData.site).toMatchObject({
      similarState: "done",
      reverseSearchResult: result,
      uploadState: { state: "uploaded", instancePostId: 6 },
    });
    // The same record again still applies.
    applyRecord([p], done);
    expect(p.instanceSpecificData.site.similarState).toBe("done");
  });

  it("drops the previous search result when a new search starts", () => {
    const p = post("k");
    applyRecord([p], record({ similar: { state: "done", result: { similarPosts: [] } } }));
    applyRecord([p], record({ similar: { state: "searching" } }));

    expect(p.instanceSpecificData.site.reverseSearchResult).toBeUndefined();
  });

  it("shows an exact duplicate found by an upload", () => {
    const p = post("k");
    applyRecord([p], record({ exactPostId: 9 }));
    expect(p.instanceSpecificData.site.reverseSearchResult).toEqual({ exactPostId: 9, similarPosts: [] });
  });
});

describe("requests without an answer", () => {
  it("passes on the instance's own error", () => {
    const answer = { name: "PostAlreadyUploadedError", title: "", description: "Already." };
    expect(requestError({ response: { data: answer }, request: {} }, 30)).toBe(answer);
  });

  it("names a timeout with its deadline", () => {
    const error = requestError({ code: "ECONNABORTED", request: {} }, 300);
    expect(error).toEqual({
      name: "TimeoutError",
      title: "Timed out",
      description: "The instance didn't answer within 300 seconds.",
    });
    expect(isUnanswered(error)).toBe(true);
  });

  it("names an aborted source fetch after the source site", () => {
    const abort = Object.assign(new Error("signal timed out"), { name: "TimeoutError" });
    expect(requestError(abort, 120, "The source site")).toMatchObject({
      description: "The source site didn't answer within 120 seconds.",
    });
  });

  it("reports a request with no response as no connection", () => {
    expect(requestError({ code: "ERR_NETWORK", request: {} }, 30)).toMatchObject({ name: "NetworkError" });
    expect(requestError(new TypeError("NetworkError when attempting to fetch resource."), 30)).toMatchObject({
      description: "The instance could not be reached.",
    });
  });

  for (const status of [502, 503, 504]) {
    it(`reports a gateway's HTTP ${status} as no answer, whatever its body`, () => {
      const answer = { name: "InjectedError", title: "", description: "From the gateway." };
      for (const data of ["<html>Bad gateway</html>", answer]) {
        const error = requestError({ response: { status, data }, request: {} }, 300);
        expect(error).toEqual({
          name: "GatewayError",
          title: "No answer",
          description: `The instance didn't answer: a gateway in front of it returned HTTP ${status}.`,
        });
        expect(isUnanswered(error)).toBe(true);
      }
    });
  }

  it("still passes on the instance's own HTTP 500", () => {
    const answer = { name: "ServerError", title: "", description: "Broken." };
    const error = requestError({ response: { status: 500, data: answer }, request: {} }, 300);
    expect(error).toBe(answer);
    expect(isUnanswered(error)).toBe(false);
  });

  it("leaves any other failure as it is", () => {
    const other = new Error("Something else");
    expect(requestError(other, 30)).toBe(other);
    expect(isUnanswered(other)).toBe(false);
    expect(isUnanswered({ name: "ServerError" })).toBe(false);
  });
});
