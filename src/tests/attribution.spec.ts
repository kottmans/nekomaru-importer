import { describe, expect, it } from "vitest";
import { comparableUrl, mergedSource, recordFetch, sourceToSend } from "~/attribution";

describe("comparing URLs", () => {
  it("lowercases the scheme and host, drops the default port and the fragment", () => {
    expect(comparableUrl(" HTTPS://CDN.Example:443/A/b.png?K=V#frag ")).toBe("https://cdn.example/A/b.png?K=V");
    expect(comparableUrl("http://cdn.example:80/x")).toBe("http://cdn.example/x");
  });

  it("keeps a port that is not the default", () => {
    expect(comparableUrl("https://cdn.example:8443/x")).toBe("https://cdn.example:8443/x");
  });

  it("puts the host in IDNA form", () => {
    expect(comparableUrl("https://bücher.example/x")).toBe("https://xn--bcher-kva.example/x");
  });

  it("has no form for text that is not an http or https URL", () => {
    expect(comparableUrl("not a url")).toBeUndefined();
    expect(comparableUrl("ftp://cdn.example/x")).toBeUndefined();
  });
});

describe("recording fetches", () => {
  it("keeps the requested and final URLs once each", () => {
    const record = {};
    recordFetch(record, "https://a.example/1", "https://a.example/1");
    recordFetch(record, "https://a.example/1", "https://b.example/2");
    expect(record).toEqual({ fetchedUrls: ["https://a.example/1", "https://b.example/2"] });
  });

  it("marks the chain incomplete after a redirected fetch", () => {
    const record: { fetchChainIncomplete?: boolean } = {};
    recordFetch(record, "https://a.example/1", "https://b.example/2", true);
    expect(record.fetchChainIncomplete).toBe(true);
    expect(sourceToSend("https://page.example/", record)).toBe("");
  });
});

describe("the source to send", () => {
  it("drops blank lines and trims entries", () => {
    expect(sourceToSend(" https://page.example/ \r\n\r\nhttps://artist.example/", {})).toBe(
      "https://page.example/\nhttps://artist.example/",
    );
  });

  it("keeps an entry that is not a URL", () => {
    expect(sourceToSend("Scanned from a magazine", { fetchedUrls: ["https://a.example/1"] })).toBe(
      "Scanned from a magazine",
    );
  });

  it("drops an entry matching a fetched URL or an extra one", () => {
    expect(
      sourceToSend(
        "https://a.example/1\nhttps://b.example/2\nhttps://page.example/",
        { fetchedUrls: ["https://a.example/1"] },
        ["https://B.example/2"],
      ),
    ).toBe("https://page.example/");
  });
});

describe("a merge's source", () => {
  const PAGE = "https://booru.example/posts/7";
  const MEDIA = "https://cdn.example/a.png?key=secret";

  it("drops an automatically added entry that was fetched, in any spelling", () => {
    const edited = `https://old.example/\n${PAGE}\nHTTPS://CDN.EXAMPLE:443/a.png?key=secret`;
    expect(mergedSource(edited, [PAGE, "HTTPS://CDN.EXAMPLE:443/a.png?key=secret"], { fetchedUrls: [MEDIA] })).toBe(
      `https://old.example/\n${PAGE}`,
    );
  });

  it("keeps entries that were not added automatically, fetched or not", () => {
    const edited = `${MEDIA}\nhttps://typed.example/`;
    expect(mergedSource(edited, [], { fetchedUrls: [MEDIA] })).toBe(edited);
  });

  it("drops every automatic entry when the fetch chain is incomplete", () => {
    expect(mergedSource(`https://old.example/\n${PAGE}`, [PAGE], { fetchChainIncomplete: true })).toBe(
      "https://old.example/",
    );
  });
});
