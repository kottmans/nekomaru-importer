// Refuses to sign a build that is not the approved release (DEC-010, T-017): the manifest
// must carry exactly the add-on ID and the data collection declaration the maintainer
// approved, given here separately from the build; a declaration covering what a release
// transmits; the minimum Firefox versions that show that declaration for consent; and the
// version of package.json, by Mozilla's rules, equal to the release tag's when one is given:
//   node scripts/checkRelease.mjs --expect-id UUID --expect-data TYPES [--tag vMAJOR.MINOR.PATCH]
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

// What a release transmits to the instance the user configures, and the type that
// declares it (src/api/index.ts): the declaration must name every one.
export const RELEASE_DATA_FLOWS = {
  browsingActivity: "the page's address, sent as the post's source",
  websiteContent: "the media and tags read from the page",
  authenticationInfo: "the user's instance token, sent with every request",
};

// Three numbers, each without a leading zero and at most nine digits: the repository's
// MAJOR.MINOR.PATCH within Mozilla's rules for an add-on's version.
const RELEASE_VERSION = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const UUID = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

const major = (version) => (typeof version === "string" ? parseInt(version.split(".")[0], 10) || 0 : 0);
const types = (list) =>
  String(list ?? "")
    .split(",")
    .map((type) => type.trim())
    .filter((type) => type);
const repeated = (list) => list.filter((type, index) => list.indexOf(type) != index);

/** The problems of the approved settings themselves: the ID and the declaration. */
function approvedProblems(expected) {
  const problems = [];
  const id = String(expected?.id ?? "")
    .trim()
    .replace(/^\{(.*)\}$/, "$1");
  if (!id) {
    problems.push("no approved add-on ID was given: set SZ_GECKO_ID");
  } else if (!UUID.test(id)) {
    problems.push(`the approved add-on ID ${id} is not a UUID`);
  }
  const data = types(expected?.data);
  if (!data.length) {
    problems.push("no approved data collection declaration was given: set SZ_DATA_COLLECTION");
  }
  for (const [type, flow] of Object.entries(RELEASE_DATA_FLOWS)) {
    if (data.length && !data.includes(type)) {
      problems.push(`the approved declaration leaves out ${type}: a release transmits ${flow}`);
    }
  }
  return { id, data, problems };
}

/**
 * What keeps `manifest` from being signed as the release of `packageVersion` (and `tag`),
 * with the add-on ID and the declaration the maintainer approved (`expected`).
 */
export function releaseProblems(manifest, packageVersion, tag, expected) {
  const { id, data, problems } = approvedProblems(expected);
  // Strings only, compared strictly: a value of another type is not a release's.
  const version = manifest?.version;
  if (typeof version !== "string" || !RELEASE_VERSION.test(version) || version === "0.0.0") {
    problems.push(
      `the version is ${JSON.stringify(version)}, not a release's MAJOR.MINOR.PATCH ` +
        "(a string of numbers of at most nine digits, without leading zeros)",
    );
  } else if (version !== packageVersion) {
    problems.push(`the manifest's version ${version} is not package.json's ${JSON.stringify(packageVersion)}`);
  }
  if (typeof packageVersion !== "string") {
    problems.push(`package.json's version ${JSON.stringify(packageVersion)} is not a string`);
  } else if (tag !== undefined && tag !== `v${packageVersion}`) {
    problems.push(`the tag ${tag} is not v${packageVersion}, package.json's version`);
  }
  const gecko = manifest?.browser_specific_settings?.gecko;
  if (!gecko?.id) {
    problems.push("the manifest has no add-on ID: set SZ_GECKO_ID");
  } else if (UUID.test(id) && gecko.id !== `{${id}}`) {
    problems.push(`the manifest's add-on ID ${JSON.stringify(gecko.id)} is not the approved {${id}}`);
  }
  // The whole declaration is what Firefox shows for consent: the approved required types,
  // and nothing else, optional types included, unless approved (none are).
  const permissions = gecko?.data_collection_permissions;
  const required = permissions?.required;
  if (!Array.isArray(required) || !required.length) {
    problems.push("the manifest declares no data collection: set SZ_DATA_COLLECTION");
  } else {
    const others = Object.keys(permissions).filter((key) => key !== "required");
    if (others.length) {
      problems.push(`the manifest's declaration also has ${others.join(", ")}, which was not approved`);
    }
    for (const type of new Set([...required, ...data])) {
      if (type !== "none" && !DATA_TYPES.includes(type)) {
        problems.push(`${JSON.stringify(type)} is not a data type Mozilla accepts as required`);
      }
    }
    if (required.includes("none") && required.length > 1) {
      problems.push('"none" cannot be declared with another data type');
    }
    for (const type of new Set([...repeated(required), ...repeated(data)])) {
      problems.push(`${JSON.stringify(type)} is declared twice`);
    }
    const declared = [...new Set(required.map((type) => JSON.stringify(type)))].sort().join(",");
    const approved = [...new Set(data.map((type) => JSON.stringify(type)))].sort().join(",");
    if (data.length && declared !== approved) {
      problems.push(`the manifest declares ${JSON.stringify(required)}, not the approved ${data.join(",")}`);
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
  const known = {
    "--tag": "tag",
    "--manifest": "manifest",
    "--package": "package",
    "--expect-id": "expectId",
    "--expect-data": "expectData",
  };
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const name = known[args[i]];
    const value = args[i + 1];
    if (!name) return { error: `unknown argument ${JSON.stringify(args[i])}` };
    if (value === undefined || value.startsWith("--")) return { error: `${args[i]} needs a value` };
    if (name in options) return { error: `${args[i]} is given twice` };
    options[name] = value;
  }
  for (const name of ["--expect-id", "--expect-data"]) {
    if (!(known[name] in options)) return { error: `${name} is required` };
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
    { id: options.expectId, data: options.expectData },
  );
  for (const problem of problems) console.error(`release check: ${problem}`);
  if (problems.length) return 1;
  console.log("The build is the approved release: its ID, data declaration and version.");
  return 0;
}

// Run as a command, however the script's path was given (a link included).
if (process.argv[1] && realpathSync(process.argv[1]) == realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
