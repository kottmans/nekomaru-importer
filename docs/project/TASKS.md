# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-11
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

**Status:** In Review (built 2026-12-11)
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
