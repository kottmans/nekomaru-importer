import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DATA_TYPES, parseArguments, releaseProblems } from "../../scripts/checkRelease.mjs";
import { getManifest } from "~/manifest";

const ID = "0f2b5c1e-8a4d-4e6b-9c3a-7d1e2f3a4b5c";

/** A release build's manifest, as the settings DEC-010 names give it. */
async function releaseManifest(declaration = "", version = "1.2.3") {
  vi.stubEnv("SZ_GECKO_ID", ID);
  // Set either way, so that a value in the shell running the tests cannot leak in.
  vi.stubEnv("SZ_DATA_COLLECTION", declaration);
  vi.stubEnv("VITE_SZ_VERSION", version);
  return await getManifest();
}

describe("release builds (T-017)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("declares the ID, the data collection and the minimum versions", async () => {
    const manifest = await releaseManifest("browsingActivity, websiteContent,authenticationInfo");
    expect(manifest.browser_specific_settings).toEqual({
      gecko: {
        id: `{${ID}}`,
        strict_min_version: "140.0",
        data_collection_permissions: {
          required: ["browsingActivity", "websiteContent", "authenticationInfo"],
        },
      },
      gecko_android: { strict_min_version: "142.0" },
    });
    expect(releaseProblems(manifest, "1.2.3", "v1.2.3")).toEqual([]);
  });

  it("accepts a declaration of none", async () => {
    expect(releaseProblems(await releaseManifest("none"), "1.2.3")).toEqual([]);
  });

  it("refuses a build without an ID: a development build", async () => {
    vi.stubEnv("SZ_GECKO_ID", "");
    const manifest = await getManifest();
    expect(manifest.browser_specific_settings).toBeUndefined();
    const problems = releaseProblems({ ...manifest, version: "1.2.3" }, "1.2.3").join("\n");
    expect(problems).toContain("no add-on ID");
    expect(problems).toContain("declares no data collection");
  });

  it("refuses a build without a data collection declaration", async () => {
    const problems = releaseProblems(await releaseManifest(), "1.2.3");
    expect(problems).toEqual(["the manifest declares no data collection: set SZ_DATA_COLLECTION"]);
  });

  it("refuses an unknown type, an optional-only type and none beside another", async () => {
    const problems = releaseProblems(
      await releaseManifest("websiteContent,cookies,technicalAndInteraction,none"),
      "1.2.3",
    ).join("\n");
    expect(problems).toContain('"cookies" is not a data type');
    expect(problems).toContain('"technicalAndInteraction" is not a data type');
    expect(problems).toContain('"none" cannot be declared with another');
  });

  it("refuses a version that is not a release's, package.json's or the tag's", async () => {
    expect(releaseProblems(await releaseManifest("none", "0.0.0"), "0.0.0").join()).toContain("not a release's");
    expect(releaseProblems(await releaseManifest("none", "1.2"), "1.2").join()).toContain("not a release's");
    expect(releaseProblems(await releaseManifest("none", "1.2.3"), "1.2.4").join()).toContain(
      "not package.json's 1.2.4",
    );
    expect(releaseProblems(await releaseManifest("none"), "1.2.3", "v1.2.4").join()).toContain(
      "the tag v1.2.4 is not v1.2.3",
    );
  });

  it("refuses an ID that is not a UUID, and minimum versions below 140 and 142", () => {
    const problems = releaseProblems(
      {
        version: "1.2.3",
        browser_specific_settings: {
          gecko: {
            id: "importer@example.org",
            strict_min_version: "113.0",
            data_collection_permissions: { required: ["none"] },
          },
          gecko_android: { strict_min_version: "113.0" },
        },
      },
      "1.2.3",
    ).join("\n");
    expect(problems).toContain("is not {a UUID}");
    expect(problems).toContain("the minimum must be 140");
    expect(problems).toContain("the minimum must be 142");
  });

  it("knows the eleven types Mozilla accepts as required", () => {
    expect(DATA_TYPES).toHaveLength(11);
    expect(DATA_TYPES).not.toContain("technicalAndInteraction");
  });
});

describe("the release check as a command (T-017)", () => {
  const SCRIPT = resolve(__dirname, "../../scripts/checkRelease.mjs");
  let work: string;

  afterEach(() => {
    rmSync(work, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  async function files(version: string) {
    work = mkdtempSync(join(tmpdir(), "release-check-"));
    vi.stubEnv("SZ_GECKO_ID", ID);
    vi.stubEnv("SZ_DATA_COLLECTION", "none");
    vi.stubEnv("VITE_SZ_VERSION", version);
    writeFileSync(join(work, "manifest.json"), JSON.stringify(await getManifest()));
    writeFileSync(join(work, "package.json"), JSON.stringify({ version: "1.2.3" }));
    return ["--manifest", join(work, "manifest.json"), "--package", join(work, "package.json")];
  }

  const run = (script: string, args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

  it("exits 0 for the release, 1 for another tag", async () => {
    const args = await files("1.2.3");
    expect(run(SCRIPT, [...args, "--tag", "v1.2.3"]).status).toBe(0);
    const other = run(SCRIPT, [...args, "--tag", "v1.2.4"]);
    expect(other.status).toBe(1);
    expect(other.stderr).toContain("the tag v1.2.4 is not v1.2.3");
  });

  it("refuses a tag without a value and an unknown argument", async () => {
    const args = await files("1.2.3");
    expect(run(SCRIPT, [...args, "--tag"]).status).toBe(2);
    const joined = run(SCRIPT, [...args, "--tag=v1.2.3"]);
    expect(joined.status).toBe(2);
    expect(joined.stderr).toContain("unknown argument");
    expect(parseArguments(["--tag", "--manifest"]).error).toContain("--tag needs a value");
  });

  it("checks when run through a link, not passing in silence", async () => {
    const args = await files("0.0.0");
    const link = join(work, "check-link.mjs");
    symlinkSync(SCRIPT, link);
    const result = run(link, args);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not a release's");
  });
});
