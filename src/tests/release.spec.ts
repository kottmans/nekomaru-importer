import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DATA_TYPES, RELEASE_DATA_FLOWS, parseArguments, releaseProblems } from "../../scripts/checkRelease.mjs";
import { getManifest } from "~/manifest";

const ID = "0f2b5c1e-8a4d-4e6b-9c3a-7d1e2f3a4b5c";
const FLOWS = "browsingActivity,websiteContent,authenticationInfo";
/** The settings the maintainer approved, as the workflow passes them to the check. */
const APPROVED = { id: ID, data: FLOWS };

/** The data collection declaration of a release manifest, which the typings do not name. */
const permissionsOf = (manifest: unknown) =>
  (manifest as { browser_specific_settings: { gecko: { data_collection_permissions: Record<string, unknown> } } })
    .browser_specific_settings.gecko.data_collection_permissions;

/** A release build's manifest, as the settings DEC-010 names give it. */
async function releaseManifest(declaration = FLOWS, version = "1.2.3", id = ID) {
  vi.stubEnv("SZ_GECKO_ID", id);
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
    expect(releaseProblems(manifest, "1.2.3", "v1.2.3", APPROVED)).toEqual([]);
  });

  it("accepts the approved declaration in any order, and an approved ID in braces", async () => {
    const manifest = await releaseManifest("authenticationInfo,websiteContent,browsingActivity");
    expect(releaseProblems(manifest, "1.2.3", "v1.2.3", { id: `{${ID}}`, data: FLOWS })).toEqual([]);
  });

  it("refuses a declaration of none, since a release transmits data", async () => {
    const problems = releaseProblems(await releaseManifest("none"), "1.2.3", undefined, {
      id: ID,
      data: "none",
    }).join("\n");
    for (const type of Object.keys(RELEASE_DATA_FLOWS)) {
      expect(problems).toContain(`the approved declaration leaves out ${type}`);
    }
  });

  it("refuses a build whose ID or declaration is not the approved one", async () => {
    const other = "11111111-2222-4333-8444-555555555555";
    expect(releaseProblems(await releaseManifest(FLOWS, "1.2.3", other), "1.2.3", undefined, APPROVED)).toEqual([
      `the manifest's add-on ID "{${other}}" is not the approved {${ID}}`,
    ]);
    const fewer = releaseProblems(await releaseManifest("websiteContent"), "1.2.3", undefined, APPROVED);
    expect(fewer).toEqual([`the manifest declares ["websiteContent"], not the approved ${FLOWS}`]);
    const more = releaseProblems(await releaseManifest(`${FLOWS},bookmarksInfo`), "1.2.3", undefined, APPROVED);
    expect(more.join()).toContain("not the approved");
    const twice = releaseProblems(await releaseManifest(`${FLOWS},websiteContent`), "1.2.3", undefined, APPROVED);
    expect(twice).toEqual(['"websiteContent" is declared twice']);
  });

  it("refuses optional types and anything else beside the approved required types", async () => {
    const manifest = await releaseManifest();
    const permissions = permissionsOf(manifest);
    expect(releaseProblems(manifest, "1.2.3", undefined, APPROVED)).toEqual([]);
    permissions.optional = ["technicalAndInteraction"];
    expect(releaseProblems(manifest, "1.2.3", undefined, APPROVED)).toEqual([
      "the manifest's declaration also has optional, which was not approved",
    ]);
    delete permissions.optional;
    permissions.has_previous_consent = true;
    expect(releaseProblems(manifest, "1.2.3", undefined, APPROVED).join()).toContain(
      "also has has_previous_consent, which was not approved",
    );
  });

  it("refuses a version or a declared type that is not a string, compared strictly", async () => {
    const manifest = await releaseManifest();
    for (const version of [["1.2.3"], 123, null]) {
      expect(releaseProblems({ ...manifest, version }, "1.2.3", "v1.2.3", APPROVED).join()).toContain(
        "not a release's MAJOR.MINOR.PATCH",
      );
    }
    expect(releaseProblems(manifest, ["1.2.3"] as unknown as string, undefined, APPROVED).join()).toContain(
      "is not package.json's",
    );
    expect(releaseProblems(manifest, ["1.2.3"] as unknown as string, "v1.2.3", APPROVED).join()).toContain(
      'package.json\'s version ["1.2.3"] is not a string',
    );
    const permissions = permissionsOf(manifest);
    permissions.required = [["browsingActivity"], "websiteContent", "authenticationInfo"];
    const problems = releaseProblems(manifest, "1.2.3", undefined, APPROVED).join("\n");
    expect(problems).toContain('["browsingActivity"] is not a data type');
    expect(problems).toContain("not the approved");
  });

  it("refuses approved settings that are missing, not a UUID, or leave out a data flow", async () => {
    const manifest = await releaseManifest();
    expect(releaseProblems(manifest, "1.2.3", undefined, {})).toEqual([
      "no approved add-on ID was given: set SZ_GECKO_ID",
      "no approved data collection declaration was given: set SZ_DATA_COLLECTION",
    ]);
    expect(releaseProblems(manifest, "1.2.3").join()).toContain("no approved add-on ID");
    const problems = releaseProblems(manifest, "1.2.3", undefined, {
      id: "importer@example.org",
      data: "websiteContent",
    });
    expect(problems).toContain("the approved add-on ID importer@example.org is not a UUID");
    expect(problems.join("\n")).toContain("the approved declaration leaves out browsingActivity");
    expect(problems.join("\n")).toContain("the approved declaration leaves out authenticationInfo");
    expect(problems.join("\n")).not.toContain("the approved declaration leaves out websiteContent");
  });

  it("refuses a build without an ID: a development build", async () => {
    vi.stubEnv("SZ_GECKO_ID", "");
    const manifest = await getManifest();
    expect(manifest.browser_specific_settings).toBeUndefined();
    const problems = releaseProblems({ ...manifest, version: "1.2.3" }, "1.2.3", undefined, APPROVED).join("\n");
    expect(problems).toContain("no add-on ID");
    expect(problems).toContain("declares no data collection");
  });

  it("refuses a build without a data collection declaration", async () => {
    const problems = releaseProblems(await releaseManifest(""), "1.2.3", undefined, APPROVED);
    expect(problems).toEqual(["the manifest declares no data collection: set SZ_DATA_COLLECTION"]);
  });

  it("refuses an unknown type, an optional-only type and none beside another", async () => {
    const problems = releaseProblems(
      await releaseManifest(`${FLOWS},cookies,technicalAndInteraction,none`),
      "1.2.3",
      undefined,
      { id: ID, data: `${FLOWS},cookies,technicalAndInteraction,none` },
    ).join("\n");
    expect(problems).toContain('"cookies" is not a data type');
    expect(problems).toContain('"technicalAndInteraction" is not a data type');
    expect(problems).toContain('"none" cannot be declared with another');
  });

  it("refuses a version that is not a release's, package.json's or the tag's", async () => {
    const check = async (version: string, packageVersion = version, tag?: string) =>
      releaseProblems(await releaseManifest(FLOWS, version), packageVersion, tag, APPROVED).join();
    expect(await check("0.0.0")).toContain("not a release's");
    expect(await check("1.2")).toContain("not a release's");
    expect(await check("1.2.3", "1.2.4")).toContain('not package.json\'s "1.2.4"');
    expect(await check("1.2.3", "1.2.3", "v1.2.4")).toContain("the tag v1.2.4 is not v1.2.3");
  });

  it("follows Mozilla's rules for a version: no leading zero, at most nine digits", async () => {
    for (const version of ["01.2.3", "1.02.3", "1.2.03", "1.2.1234567890", "1.2.3.4", "1.2.3-beta"]) {
      const problems = releaseProblems(await releaseManifest(FLOWS, version), version, `v${version}`, APPROVED);
      expect(problems).toEqual([expect.stringContaining("not a release's MAJOR.MINOR.PATCH")]);
    }
    for (const version of ["0.0.1", "1.0.0", "10.20.30", "1.2.123456789"]) {
      expect(releaseProblems(await releaseManifest(FLOWS, version), version, `v${version}`, APPROVED)).toEqual([]);
    }
  });

  it("refuses minimum versions below 140 and 142", () => {
    const problems = releaseProblems(
      {
        version: "1.2.3",
        browser_specific_settings: {
          gecko: {
            id: `{${ID}}`,
            strict_min_version: "113.0",
            data_collection_permissions: { required: FLOWS.split(",") },
          },
          gecko_android: { strict_min_version: "113.0" },
        },
      },
      "1.2.3",
      undefined,
      APPROVED,
    ).join("\n");
    expect(problems).toContain("the minimum must be 140");
    expect(problems).toContain("the minimum must be 142");
  });

  it("knows the eleven types Mozilla accepts as required, and the three a release needs", () => {
    expect(DATA_TYPES).toHaveLength(11);
    expect(DATA_TYPES).not.toContain("technicalAndInteraction");
    expect(Object.keys(RELEASE_DATA_FLOWS).sort()).toEqual([
      "authenticationInfo",
      "browsingActivity",
      "websiteContent",
    ]);
    for (const type of Object.keys(RELEASE_DATA_FLOWS)) expect(DATA_TYPES).toContain(type);
  });
});

describe("the release check as a command (T-017)", () => {
  const SCRIPT = resolve(__dirname, "../../scripts/checkRelease.mjs");
  const EXPECT = ["--expect-id", ID, "--expect-data", FLOWS];
  let work: string;

  afterEach(() => {
    rmSync(work, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  async function files(version: string) {
    work = mkdtempSync(join(tmpdir(), "release-check-"));
    vi.stubEnv("SZ_GECKO_ID", ID);
    vi.stubEnv("SZ_DATA_COLLECTION", FLOWS);
    vi.stubEnv("VITE_SZ_VERSION", version);
    writeFileSync(join(work, "manifest.json"), JSON.stringify(await getManifest()));
    writeFileSync(join(work, "package.json"), JSON.stringify({ version: "1.2.3" }));
    return ["--manifest", join(work, "manifest.json"), "--package", join(work, "package.json")];
  }

  const run = (script: string, args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });

  it("exits 0 for the approved release, 1 for another tag or another approved ID", async () => {
    const args = await files("1.2.3");
    expect(run(SCRIPT, [...args, ...EXPECT, "--tag", "v1.2.3"]).status).toBe(0);
    const other = run(SCRIPT, [...args, ...EXPECT, "--tag", "v1.2.4"]);
    expect(other.status).toBe(1);
    expect(other.stderr).toContain("the tag v1.2.4 is not v1.2.3");
    const otherId = run(SCRIPT, [
      ...args,
      "--expect-id",
      "11111111-2222-4333-8444-555555555555",
      "--expect-data",
      FLOWS,
    ]);
    expect(otherId.status).toBe(1);
    expect(otherId.stderr).toContain("is not the approved");
    const empty = run(SCRIPT, [...args, "--expect-id", "", "--expect-data", FLOWS]);
    expect(empty.status).toBe(1);
    expect(empty.stderr).toContain("set SZ_GECKO_ID");
  });

  it("refuses a missing value, an unknown or repeated argument, and no approved settings", async () => {
    const args = await files("1.2.3");
    expect(run(SCRIPT, [...args, ...EXPECT, "--tag"]).status).toBe(2);
    const joined = run(SCRIPT, [...args, ...EXPECT, "--tag=v1.2.3"]);
    expect(joined.status).toBe(2);
    expect(joined.stderr).toContain("unknown argument");
    expect(parseArguments(["--tag", "--manifest"]).error).toContain("--tag needs a value");
    const unapproved = run(SCRIPT, args);
    expect(unapproved.status).toBe(2);
    expect(unapproved.stderr).toContain("--expect-id is required");
    expect(parseArguments(["--expect-id", ID]).error).toContain("--expect-data is required");
    expect(parseArguments([...EXPECT, "--expect-id", ID]).error).toContain("--expect-id is given twice");
  });

  it("checks when run through a link, not passing in silence", async () => {
    const args = await files("0.0.0");
    const link = join(work, "check-link.mjs");
    symlinkSync(SCRIPT, link);
    const result = run(link, [...args, ...EXPECT]);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("not a release's");
  });
});
