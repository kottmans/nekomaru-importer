# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-13
**Update when:** A task is added, starts, is blocked, changes scope, or closes.

Closed tasks move to [COMPLETED_TASKS](COMPLETED_TASKS.md) in the same update that closes
them. Statuses: Proposed · Ready · In Progress · Blocked · In
Review · Complete · Cancelled. Review policy: [TESTING §7](TESTING.md#review-policy).

---

## Phase 2 — Reliable feedback (IMPORT-001)

No open task: T-005, T-010 and T-011 are complete and approved in the combined review.

---

## Phase 4 — Operation history and import improvements

Scoped by the maintainer on 2026-12-10 ([DEC-008](DECISIONS.md#dec-008)).

<a id="t-012"></a>

T-012 is complete: [its record](COMPLETED_TASKS.md#t-012).

<a id="t-013"></a>

T-013 is complete: [its record](COMPLETED_TASKS.md#t-013).

<a id="t-014"></a>

T-014 is complete: [its record](COMPLETED_TASKS.md#t-014).

<a id="t-015"></a>

T-015 is complete: [its record](COMPLETED_TASKS.md#t-015).

<a id="t-016"></a>

T-016 is complete: [its record](COMPLETED_TASKS.md#t-016).

<a id="t-008"></a>

T-008, carried into this phase, is complete: [its record](COMPLETED_TASKS.md#t-008).

---

## Phase 5 — Signed release

<a id="t-017"></a>

## T-017 — Prepare the signed release

**Status:** In Review (built 2026-12-11; review rounds 1 and 2 corrected 2026-12-12 and 13)
**Owner:** Implementer; the maintainer chooses the add-on ID and the data collection
declaration, provides the signing credentials and pushes the release tag
**Phase:** 5
**Depends on:** none
**Relevant context:** REQ-030 to REQ-034; [DEC-010](DECISIONS.md#dec-010)
**Risk:** Medium — the add-on ID and the data declaration are permanent once signed

### Scope

- The manifest of a release build carries the add-on ID, the data collection declaration
  and Firefox 140 (142 on Android) as the minimum, from the repository's settings.
- `scripts/checkRelease.mjs`, which refuses a release build that lacks either setting,
  declares an unknown data type, or whose version is `0.0.0` or not the tag's.
- `.github/workflows/release.yaml`: for a release tag, lint, test, build, check and sign
  unlisted with the maintainer's credentials, keeping the signed `.xpi` as an artifact.
- `docs/RELEASE.md` and `CHANGELOG.md` (from upstream v0.14.1 to 1.0.0).

### Acceptance criteria

- A release build with an ID and a declaration passes the check and web-ext lint; one
  without either, with an unknown type, or with a version that is not the tag's, fails;
  tests show it.
- The workflow passes actionlint; nothing is signed until the maintainer sets the
  credentials and pushes a release tag.

### Implementation record — 2026-12-11

- **Release manifest** (`src/manifest.ts`): with `SZ_GECKO_ID`, the manifest also
  declares `SZ_DATA_COLLECTION`'s comma-separated types as
  `gecko.data_collection_permissions.required`, and requires Firefox 140 and 142 on
  Android, which show that declaration for consent (it was 113). A build without an ID is
  unchanged.
- **`scripts/checkRelease.mjs`** (`pnpm release:check [--tag vX.Y.Z]`): refuses a version
  that is not `MAJOR.MINOR.PATCH`, is `0.0.0`, differs from `package.json`'s or from the
  tag's; a missing ID or one that is not a UUID; a missing declaration, a type
  addons-linter's schema does not accept as required (`technicalAndInteraction` is only
  optional), or `none` beside another type; and minimums below 140 and 142. A type
  declaration file lets the tests import it.
- **`package.json`:** `release:check`, and `sign:firefox` on the unlisted channel into
  `signed/`, which `.gitignore` excludes.
- **`.github/workflows/release.yaml`:** for an annotated `vMAJOR.MINOR.PATCH` tag on
  `main` only; stops before building, naming each one, when the variables `SZ_GECKO_ID`
  or `SZ_DATA_COLLECTION` or the secrets `AMO_API_KEY` or `AMO_API_SECRET` are missing;
  then installs from the lockfile, lints, tests, builds with the variables, runs
  `release:check` with the tag and `web-ext lint`, signs, and keeps the signed `.xpi` for
  90 days. Read-only repository access; the CI workflow's comment points to it.
- **`docs/RELEASE.md`** (once: the ID, the declaration, the credentials; each release:
  version, tag, signing, install, record), **`CHANGELOG.md`** (1.0.0, from upstream
  v0.14.1), TESTING §6's release gate made concrete; ARCHITECTURE §6, DEVELOPMENT and
  AGENTS updated.
- **Tests** (`src/tests/release.spec.ts`, 8): a release manifest carries the ID, the
  declaration and both minimums, and passes the check with its tag; `none` alone passes;
  a development build, a build without a declaration, an unknown type, an optional-only
  type, `none` beside another, a version `0.0.0`, `1.2`, not `package.json`'s or not the
  tag's, an ID that is not a UUID and minimums of 113 are each refused; the eleven types.
- **A release build,** with a test ID, the declaration `browsingActivity,websiteContent,
  authenticationInfo` and `package.json` at 1.0.0 for the run: `release:check --tag
  v1.0.0` passed and `--tag v1.0.1` was refused; `web-ext lint` gave 0 errors, the
  baseline's 12 warnings and no notice (the development build's
  `MISSING_DATA_COLLECTION_PERMISSIONS` notice is gone); `web-ext run` installed it in
  headless Firefox 161 as a temporary add-on under its ID. The workflow passes actionlint
  1.7.12, and its settings check, run locally, named all four missing settings and passed
  with them set. Signing itself first runs with the first release tag.
- **Results:** 303 unit tests passed; eslint, prettier on the changed files and
  `tsc --noEmit` pass; the build with `build:check` passes; `web-ext lint` 0 errors, 12
  warnings, 1 notice, as at the baseline; Firefox harness against the development
  instance, 26 of 26.
- **For the maintainer, before the first release:** the add-on ID, and the data
  collection declaration, a privacy decision; RELEASE gives the options.

### Pre-review corrections — 2026-12-11

An independent pre-review, run before handing the task to its review, found:
- **The tag check would refuse every release** (High): `actions/checkout` can leave an
  annotated tag as a plain one, so the check failed closed. The tag is now fetched as
  pushed before it is checked. nekomaru's release workflow had the same check (T-040).
- **The credentials shared a job with the build** (Medium): code run while installing,
  testing or building could have reached them. Signing is now a job of its own in the
  environment `release`, where the maintainer can require approval; it installs the
  locked dependencies without running their scripts, checks the downloaded build again,
  and checks that the credentials are set, so they can live in the environment.
- **No source went with the minified build** (Medium): Mozilla's reviewers need it. The
  signing uploads the commit's source (`git archive`), and DEVELOPMENT says how to
  rebuild a release from it.
- **The check could pass in silence** (Low): run through a link, the script exited 0
  without checking, and `--tag=…` or `--tag` without a value skipped the tag. It now
  runs however its path is given, and refuses unknown arguments and a missing value
  (exit 2); `--manifest` and `--package` name other files, for tests.
- **Test gaps** (Low): a declaration exported in the tester's shell could leak into one
  test; it is now set either way. 3 tests run the command: a release and another tag, the
  usage errors, and a run through a link. The committed script fails all 3.
- **RELEASE's advice for a timeout** (Low): a version that timed out waiting for Mozilla
  stays on addons.mozilla.org; download it later instead of releasing the next version.
- **A moved tag** (Low, found by the second reading of nekomaru's T-040): nothing
  checked that the tag still named the commit being built, so a tag moved while the run
  waited would have been checked and its old commit built. The tag step now compares the
  two; in a scratch repository it refused a tag moved after the run started and accepted
  one left in place. RELEASE says not to move a pushed tag.
- **Results:** 306 unit tests passed; eslint, prettier on the changed files and
  `tsc --noEmit` pass; actionlint passes both workflows; the build with `build:check`
  passes; `web-ext lint` 0 errors, 12 warnings, 1 notice; Firefox harness 26 of 26.

### Review round 1 corrections — 2026-12-12

[Round 1](reviews/T-017.md#round-1) requested changes; all four findings are corrected
([DEC-010's amendment](DECISIONS.md#dec-010-amendment-1)).
- **[T-017-F001](reviews/T-017.md#t-017-f001), the signing boundary depended on where
  the credentials were stored.** The workflow header, DEC-010 and RELEASE now agree:
  the credentials are secrets of the environment `release` only. A new first job,
  `settings`, runs in no environment, so it sees only repository secrets, and refuses
  to go on if either credential is one. It also reads the environment and the
  repository's rulesets through GitHub's API. It requires a required reviewer, only the
  tag rule `v*` as the environment's deployment policy, and an active tag ruleset
  covering `v*` that restricts updates and deletions. The signing job needs it.
  RELEASE's first-release steps say how to create each.
- **[T-017-F002](reviews/T-017.md#t-017-f002), signing could outlive the tag check.**
  The build job records the tag object it checked. Just before signing, after any wait
  for approval, the signing job fetches the tag again and requires the same object,
  naming the commit being signed. The ruleset keeps the tag from moving at all.
- **[T-017-F003](reviews/T-017.md#t-017-f003), the check validated shape, not the
  approved settings.** `release:check` now requires `--expect-id` and `--expect-data`;
  the workflow passes the repository variables, separately from the build. It refuses
  a manifest whose ID or declaration differs from them, a declaration naming a type
  twice, and approved settings that are missing or whose ID is not a UUID. It also
  refuses a declaration that leaves out a type for what a release transmits, read from
  the code: the page's address (`browsingActivity`), the media and tags
  (`websiteContent`) and the instance token (`authenticationInfo`). So `none` is
  refused.
- **[T-017-F004](reviews/T-017.md#t-017-f004), versions outside Mozilla's format.** Each
  of the three numbers must now be `0` or start with a non-zero digit, and have at most
  nine digits.
- **Tests:** `src/tests/release.spec.ts` grows from 11 tests to 15. They cover:
  - the approved settings in any order and an approved ID in braces;
  - `none` refused;
  - another ID, fewer or more types, and a type declared twice, each refused;
  - approved settings missing, not a UUID, or leaving out a flow;
  - versions `01.2.3`, `1.02.3`, `1.2.03`, `1.2.1234567890`, `1.2.3.4` and `1.2.3-beta`
    refused, and `0.0.1`, `1.0.0`, `10.20.30` and `1.2.123456789` accepted;
  - the command run without the approved values, with one given twice, or with another
    ID.
- **The workflow's steps,** taken from the file and run locally:
  - The `settings` job accepted a protected setup. It refused a missing environment, no
    reviewer or an empty reviewer list, any branch or protected branches as the
    deployment policy, `main` beside `v*`, a branch pattern `v*`, a tag pattern `*`, no
    policy, no ruleset, and a ruleset without the deletion rule. It refused either
    credential as a repository secret. GitHub's API was a stand-in answering with
    examples of its documented responses.
  - In scratch repositories, the signing job's tag check accepted the tag the build
    recorded. It refused a tag moved to another commit, re-made on the same commit,
    re-made plain, or deleted, and a missing record from the build.
- **Results:** 310 unit tests pass. eslint, prettier and `tsc --noEmit` pass, and
  actionlint passes both workflows. A release build with a test ID passed `release:check`
  against those values (exit 0). The check refused another approved ID and an approved
  `none` (exit 1), and a run without approved values (exit 2). `web-ext lint` gave 0
  errors and the baseline's 12 warnings. The Firefox harness was not run again: the
  extension's code is unchanged.
- **Not verified:** GitHub's real answers for this repository's environment and
  rulesets, and signing itself; the first release tag runs them.

### Review round 2 corrections — 2026-12-13

[Round 2](reviews/T-017.md#round-2) resolved T-017-F001 and left three findings open;
each is corrected.
- **[T-017-F002](reviews/T-017.md#t-017-f002), a bypassable ruleset was accepted.** The
  settings job now also refuses a ruleset whose bypass list it can see that is not empty,
  and one its own token may bypass (`current_user_can_bypass` other than `never`). It
  says in its log when the list is hidden from it. The evidence that the list is empty
  is the maintainer's check with their own administrator credentials before tagging:
  RELEASE's step 3 gives the command, which prints `bypass list 0`, or `not shown`
  without administrator access (no evidence). RELEASE step 6 checks, before the GitHub
  release, that the tag still names the signed commit. The signing job's tag recheck
  stays.
- **[T-017-F003](reviews/T-017.md#t-017-f003), optional types passed.**
  `release:check` now compares the whole declaration: any key beside `required`
  (`optional` included) is refused as not approved, since none is. Declared types must be
  strings and are compared strictly.
- **[T-017-F004](reviews/T-017.md#t-017-f004), a non-string version passed.** The
  version must be a string; it is compared with `package.json`'s strictly, and a
  `package.json` version that is not a string is refused.
- **Tests:** 2 new in `src/tests/release.spec.ts` (17). One covers an optional type and
  another key beside the required types. The other covers a version as an array, a
  number and null, a `package.json` version that is not a string, and a declared type
  that is an array.
- **Checks:** 312 unit tests pass. eslint, prettier and `tsc --noEmit` pass, and
  actionlint passes both workflows. A release build with a test ID passed
  `release:check` (exit 0). Codex's two scratch cases, the same manifest with
  `optional: ["technicalAndInteraction"]` and the version as `["1.0.0"]`, were refused
  (exit 1). `web-ext lint` gave 0 errors and 12 warnings. The settings step, on
  fixtures, accepted a hidden or empty bypass list and refused an always-bypass actor and
  a token that may bypass.
- **Not verified:** this repository's real ruleset answer, which needs administrator
  credentials; signing.
