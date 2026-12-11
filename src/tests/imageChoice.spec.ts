import { describe, expect, it } from "vitest";
import {
  MAX_CANDIDATES,
  chooseImage,
  contentTypeOf,
  imageCandidates,
  imageLabel,
  parseImageAddress,
  restoreRecords,
  useScrapedImage,
  type RestorablePost,
} from "~/imageChoice";
import { chosenKeyOf, legacyChosenKeyOf, postKeyOf, type OperationRecord } from "~/operations";
import { sourceToSend } from "~/attribution";

const PAGE = "https://booru.example/posts/7";
const SCRAPED = "https://cdn.example/sample.jpg";
const CHOSEN = "https://cdn.example/original.png";
const INSTANCE = "instance-1";

function post(): RestorablePost {
  const key = postKeyOf(PAGE, SCRAPED, "[engine] Post 1");
  return {
    key,
    scrapedKey: key,
    name: "[engine] Post 1",
    pageUrl: PAGE,
    contentUrl: SCRAPED,
    extraContentUrl: "https://cdn.example/extra.jpg",
    contentType: "image",
    contentSubType: "JPEG",
    contentSize: 1234,
    resolution: [800, 600],
    fetchedUrls: [SCRAPED],
    instanceSpecificData: { [INSTANCE]: { uploadState: { state: "error", error: "earlier" } } },
  } as RestorablePost;
}

function record(postKey: string, revision: number, extra: Partial<OperationRecord> = {}): OperationRecord {
  return { instanceId: INSTANCE, postKey, updatedAt: revision, revision, ...extra };
}

describe("parsing an image address the user enters (T-014)", () => {
  it("accepts an absolute http or https address", () => {
    expect(parseImageAddress(`  ${CHOSEN}  `)).toEqual({ url: CHOSEN });
    expect(parseImageAddress("http://cdn.example/a.gif")).toEqual({ url: "http://cdn.example/a.gif" });
  });

  it("makes an address relative to the page absolute", () => {
    expect(parseImageAddress("/data/original.png", PAGE)).toEqual({ url: "https://booru.example/data/original.png" });
  });

  it.each([
    ["", "Enter the image's address."],
    ["   ", "Enter the image's address."],
    ["not an address", "That is not an address."],
    ["data:image/png;base64,AAAA", "Only http and https addresses can be imported."],
    ["file:///etc/passwd", "Only http and https addresses can be imported."],
    ["https://user:secret@cdn.example/a.png", "Remove the user name and password from the address."],
  ])("refuses %j with a message the user can act on", (text, message) => {
    const result = parseImageAddress(text);
    expect(result).toHaveProperty("error");
    expect((result as { error: string }).error).toContain(message);
  });
});

describe("the images offered (T-014)", () => {
  it("lists other http(s) images once, largest first, keeping the page's order for equal sizes", () => {
    const found = [
      { url: SCRAPED, width: 800, height: 600 },
      { url: "https://cdn.example/small.png", width: 100, height: 100 },
      { url: "https://cdn.example/big.png", width: 2000, height: 1000 },
      { url: "https://cdn.example/big.png", width: 2000, height: 1000 },
      { url: "https://cdn.example/unknown-a.png" },
      { url: "https://cdn.example/unknown-b.png" },
      { url: "data:image/png;base64,AAAA", width: 500, height: 500 },
      { url: "blob:https://booru.example/1234", width: 500, height: 500 },
      { url: "https://cdn.example/icon.png", width: 16, height: 16 },
      { url: "https://user:pw@cdn.example/a.png", width: 500, height: 500 },
      { url: "not a url" },
    ];

    expect(imageCandidates(found, SCRAPED).map((x) => x.url)).toEqual([
      "https://cdn.example/big.png",
      "https://cdn.example/small.png",
      "https://cdn.example/unknown-a.png",
      "https://cdn.example/unknown-b.png",
    ]);
  });

  it(`offers at most ${MAX_CANDIDATES}`, () => {
    const found = Array.from({ length: 80 }, (_, i) => ({ url: `https://cdn.example/${i}.png` }));
    expect(imageCandidates(found, SCRAPED)).toHaveLength(MAX_CANDIDATES);
  });

  it("names an image by its file and size", () => {
    expect(imageLabel({ url: "https://cdn.example/a%20b/My%20Image.png?x=1", width: 10, height: 20 })).toBe(
      "My Image.png (10 × 20)",
    );
    expect(imageLabel({ url: "https://cdn.example/" })).toBe("cdn.example");
    expect(imageLabel({ url: "https://cdn.example/" + "x".repeat(100) + ".png" })).toHaveLength(58);
  });

  it("treats video file extensions as video", () => {
    expect(contentTypeOf("https://cdn.example/clip.WEBM?x=1")).toBe("video");
    expect(contentTypeOf("https://cdn.example/clip.mp4")).toBe("video");
    expect(contentTypeOf(CHOSEN)).toBe("image");
    expect(contentTypeOf("not a url")).toBe("image");
  });
});

describe("choosing another image (T-014)", () => {
  it("uses the image with its own key and forgets the other image's results", () => {
    const p = post();

    chooseImage(p, CHOSEN);

    expect(p.contentUrl).toBe(CHOSEN);
    expect(p.chosenContentUrl).toBe(CHOSEN);
    expect(p.extraContentUrl).toBeUndefined();
    expect(p.contentSize).toBeUndefined();
    expect(p.resolution).toBeUndefined();
    expect(p.contentType).toBe("image");
    expect(p.key).toBe(chosenKeyOf(PAGE, CHOSEN, p.name));
    expect(p.scrapedKey).toBe(postKeyOf(PAGE, SCRAPED, p.name));
    expect(p.instanceSpecificData[INSTANCE]).toEqual({});
  });

  it("keeps every fetched URL, so neither image becomes the source", () => {
    const p = post();
    chooseImage(p, CHOSEN);

    expect(p.fetchedUrls).toEqual([SCRAPED, CHOSEN]);
    expect(sourceToSend(`${PAGE}\n${CHOSEN}\n${SCRAPED}`, p)).toBe(PAGE);
  });

  it("goes back to the page's image", () => {
    const p = post();
    chooseImage(p, CHOSEN);
    chooseImage(p, "https://cdn.example/third.png");

    useScrapedImage(p);

    expect(p).toMatchObject({
      contentUrl: SCRAPED,
      extraContentUrl: "https://cdn.example/extra.jpg",
      contentSize: 1234,
      resolution: [800, 600],
      key: p.scrapedKey,
    });
    expect(p.chosenContentUrl).toBeUndefined();
    expect(p.scraped).toBeUndefined();
  });

  it("gives the page reader's address its own key once the popup replaced it", () => {
    // The key was made from the scraped address; a HEAD redirect or a preferred address
    // then became the content. Choosing the scraped address again is another image, and
    // must not find the key under which the replacement was staged.
    const p = post();
    p.contentUrl = "https://cdn.example/redirected.png";

    chooseImage(p, SCRAPED);

    expect(p.contentUrl).toBe(SCRAPED);
    expect(p.key).toBe(chosenKeyOf(PAGE, SCRAPED, p.name));
    expect(p.key).not.toBe(p.scrapedKey);
  });

  it("never gives a chosen image a scraped post's key", () => {
    expect(chosenKeyOf(PAGE, CHOSEN, "n")).not.toBe(postKeyOf(PAGE, CHOSEN, "n"));
  });

  it("never gives a chosen image a scraped post's key, whatever the title or page (T-015)", () => {
    // A title ending in the earlier marker made a scraped key equal to a chosen one.
    for (const name of ["n\nchosen", '{"mode":"chosen"}', "\u0000", ""]) {
      for (const page of [PAGE, ""]) {
        expect(postKeyOf(page, CHOSEN, name)).not.toBe(chosenKeyOf(PAGE, CHOSEN, "n"));
        expect(postKeyOf(page, CHOSEN, name)).not.toBe(chosenKeyOf(page, CHOSEN, name));
        expect(postKeyOf(page, CHOSEN, name).startsWith("\u0000")).toBe(false);
      }
    }
    // Different images, pages or titles keep different chosen keys.
    expect(chosenKeyOf(PAGE, CHOSEN, "a\nb")).not.toBe(chosenKeyOf(PAGE, `${CHOSEN}\na`, "b"));
  });

  it("finds a chosen image's key from before T-015, and only for a chosen key", () => {
    expect(legacyChosenKeyOf(chosenKeyOf(PAGE, CHOSEN, "n"))).toBe([PAGE, CHOSEN, "n", "chosen"].join("\n"));
    expect(legacyChosenKeyOf(postKeyOf(PAGE, CHOSEN, "n"))).toBeUndefined();
    expect(legacyChosenKeyOf("\u0000not json")).toBeUndefined();
    expect(legacyChosenKeyOf('\u0000{"mode":"other","pageUrl":"a","contentUrl":"b","name":"c"}')).toBeUndefined();
  });

  it("choosing the page's own image is going back to it", () => {
    const p = post();
    chooseImage(p, CHOSEN);
    chooseImage(p, SCRAPED);

    expect(p.key).toBe(p.scrapedKey);
    expect(p.chosenContentUrl).toBeUndefined();
  });
});

describe("showing operations again in a reopened popup (T-014)", () => {
  const chosenKey = chosenKeyOf(PAGE, CHOSEN, "[engine] Post 1");

  it("switches to the chosen image when its operation is the most recent", () => {
    const p = post();
    const records = [
      record(p.scrapedKey, 1, { upload: { state: "error", error: "first try" } }),
      record(chosenKey, 2, {
        scrapedKey: p.scrapedKey,
        chosenContentUrl: CHOSEN,
        upload: { state: "uploaded", instancePostId: 5 },
      }),
    ];

    restoreRecords([p], records);

    expect(p.contentUrl).toBe(CHOSEN);
    expect(p.instanceSpecificData[INSTANCE]).toMatchObject({ uploadState: { state: "uploaded", instancePostId: 5 } });
  });

  it("stays on the page's image when its own operation is the most recent", () => {
    const p = post();
    const records = [
      record(chosenKey, 1, { scrapedKey: p.scrapedKey, chosenContentUrl: CHOSEN, upload: { state: "error" } }),
      record(p.scrapedKey, 2, { upload: { state: "uploaded", instancePostId: 6 } }),
    ];

    restoreRecords([p], records);

    expect(p.contentUrl).toBe(SCRAPED);
    expect(p.instanceSpecificData[INSTANCE]).toMatchObject({ uploadState: { state: "uploaded", instancePostId: 6 } });
  });

  it("does not switch after the user chose an image themselves", () => {
    const p = post();
    const records = [
      record(chosenKey, 3, { scrapedKey: p.scrapedKey, chosenContentUrl: CHOSEN, upload: { state: "uploaded" } }),
    ];

    restoreRecords([p], records, false);

    expect(p.contentUrl).toBe(SCRAPED);
    expect(p.instanceSpecificData[INSTANCE]).not.toHaveProperty("uploadState.state", "uploaded");
  });
});
