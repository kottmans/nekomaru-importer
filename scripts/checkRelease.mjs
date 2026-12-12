// Refuses to sign a build that is not a release (DEC-010, T-017): the manifest must carry
// the add-on ID, the data collection declaration Mozilla requires of a new add-on, the
// minimum Firefox versions that show that declaration for consent, and the version of
// package.json, equal to the release tag's when one is given:
//   node scripts/checkRelease.mjs [--tag vMAJOR.MINOR.PATCH]
// --manifest and --package name other files than the build's and the repository's.
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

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

/** The command's options, or a usage error. */
export function parseArguments(args) {
  const known = { "--tag": "tag", "--manifest": "manifest", "--package": "package" };
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const name = known[args[i]];
    const value = args[i + 1];
    if (!name) return { error: `unknown argument ${JSON.stringify(args[i])}` };
    if (value === undefined || value.startsWith("--")) return { error: `${args[i]} needs a value` };
    options[name] = value;
  }
  return { options };
}

/** Run the check as a command: 0 for a release, 1 otherwise, 2 for a usage error. */
export function main(args) {
  const { options, error } = parseArguments(args);
  if (error) {
    console.error(`release check: ${error}`);
    return 2;
  }
  const here = fileURLToPath(new URL(".", import.meta.url));
  const read = (path) => JSON.parse(readFileSync(path, "utf8"));
  const problems = releaseProblems(
    read(options.manifest ?? `${here}../extension/manifest.json`),
    read(options.package ?? `${here}../package.json`).version,
    options.tag,
  );
  for (const problem of problems) console.error(`release check: ${problem}`);
  if (problems.length) return 1;
  console.log("The build is a release: it carries its ID, data declaration and version.");
  return 0;
}

// Run as a command, however the script's path was given (a link included).
if (process.argv[1] && realpathSync(process.argv[1]) == realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
