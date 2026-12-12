// Refuses to sign a build that is not a release (DEC-010, T-017): the manifest must carry
// the add-on ID, the data collection declaration Mozilla requires of a new add-on, the
// minimum Firefox versions that show that declaration for consent, and the version of
// package.json, equal to the release tag's when one is given:
//   node scripts/checkRelease.mjs [--tag vMAJOR.MINOR.PATCH]
import { readFileSync } from "node:fs";

// The types Mozilla accepts as required (addons-linter's schema); technicalAndInteraction
// may only be optional, and "none" stands alone.
export const DATA_TYPES = [
  "authenticationInfo",
  "bookmarksInfo",
  "browsingActivity",
  "financialAndPaymentInfo",
  "healthInfo",
  "locationInfo",
  "personalCommunications",
  "personallyIdentifyingInfo",
  "searchTerms",
  "websiteActivity",
  "websiteContent",
];

const major = (version) => parseInt(String(version ?? "").split(".")[0], 10) || 0;

/** What keeps `manifest` from being signed as the release of `packageVersion` (and `tag`). */
export function releaseProblems(manifest, packageVersion, tag) {
  const problems = [];
  const version = manifest?.version;
  if (!/^\d+\.\d+\.\d+$/.test(version ?? "") || version == "0.0.0") {
    problems.push(`the version is ${JSON.stringify(version)}, not a release's MAJOR.MINOR.PATCH`);
  } else if (version != packageVersion) {
    problems.push(`the manifest's version ${version} is not package.json's ${packageVersion}`);
  }
  if (tag !== undefined && tag != `v${packageVersion}`) {
    problems.push(`the tag ${tag} is not v${packageVersion}, package.json's version`);
  }
  const gecko = manifest?.browser_specific_settings?.gecko;
  if (!gecko?.id) {
    problems.push("the manifest has no add-on ID: set SZ_GECKO_ID");
  } else if (!/^\{[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\}$/.test(gecko.id)) {
    problems.push(`the add-on ID ${gecko.id} is not {a UUID}`);
  }
  const required = gecko?.data_collection_permissions?.required;
  if (!Array.isArray(required) || !required.length) {
    problems.push("the manifest declares no data collection: set SZ_DATA_COLLECTION");
  } else {
    for (const type of required) {
      if (type != "none" && !DATA_TYPES.includes(type)) {
        problems.push(`${JSON.stringify(type)} is not a data type Mozilla accepts as required`);
      }
    }
    if (required.includes("none") && required.length > 1) {
      problems.push('"none" cannot be declared with another data type');
    }
  }
  if (major(gecko?.strict_min_version) < 140) {
    problems.push("Firefox before 140 would not ask for consent: the minimum must be 140");
  }
  if (major(manifest?.browser_specific_settings?.gecko_android?.strict_min_version) < 142) {
    problems.push("Firefox for Android before 142 would not ask for consent: the minimum must be 142");
  }
  return problems;
}

if (import.meta.url == `file://${process.argv[1]}`) {
  const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const tagIndex = process.argv.indexOf("--tag");
  const tag = tagIndex > 0 ? process.argv[tagIndex + 1] : undefined;
  const problems = releaseProblems(read("../extension/manifest.json"), read("../package.json").version, tag);
  for (const problem of problems) console.error(`release check: ${problem}`);
  if (problems.length) process.exit(1);
  console.log("The build is a release: it carries its ID, data declaration and version.");
}
