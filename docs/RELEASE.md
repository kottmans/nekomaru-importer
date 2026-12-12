# RELEASE.md — Nekomaru Importer

**Purpose:** How a signed release of the extension is prepared, signed and recorded.
**Owner:** Planner
**Last updated:** 2026-12-11
**Update when:** The version scheme, the signing workflow or Mozilla's requirements change.

Releases are signed on Mozilla's unlisted channel by `.github/workflows/release.yaml`,
for a release tag only ([DEC-010](project/DECISIONS.md#dec-010)). The maintainer chooses
the add-on ID and the data collection declaration, holds the signing credentials and
pushes the tag. Unsigned builds for testing come from CI.

<a id="first"></a>

## Once, before the first release

These choices are permanent once a build is signed: Mozilla keeps the add-on ID, and an
add-on that has declared its data collection must declare it in every later version.

1. **Choose the add-on ID** (REQ-031): a new UUID, never upstream's. Record it in
   DECISIONS, and set it, without braces, as the repository variable `SZ_GECKO_ID`
   (Settings, Secrets and variables, Actions, Variables).

   ```sh
   uuidgen
   ```

2. **Decide the data collection declaration**, a privacy decision. Mozilla refuses to sign
   a new add-on without one. Its types are listed in addons-linter's schema; the
   extension sends to the instance you configure the pages' addresses and sources
   (`browsingActivity`), the images and tags it reads from them (`websiteContent`), and
   your instance credentials (`authenticationInfo`), and nothing to anyone else.
   Record the decision in DECISIONS, and set the comma-separated types as the
   repository variable `SZ_DATA_COLLECTION`, for example
   `browsingActivity,websiteContent,authenticationInfo`. Declaring `none` is accepted by
   the check too, but says that nothing personal leaves the browser.
3. **Create the signing credentials** in your addons.mozilla.org account (Developer Hub,
   Manage API Keys), and set them as the secrets `AMO_API_KEY` (the JWT issuer) and
   `AMO_API_SECRET` (the JWT secret) of the repository's environment `release`
   (Settings, Environments; the first release creates it if it is missing). Add yourself
   there as a required reviewer, so that nothing is signed until you approve the run.
   They never go into the repository, a file or a shell history.

<a id="each"></a>

## Each release

1. **Ready.** `main` is pushed and its CI passed; every task in the release is closed
   after its review; the release gate in [TESTING §6](project/TESTING.md#release-gate)
   that runs before signing has passed on the release commit.
2. **Version.** Set `version` in `package.json` (semantic, `MAJOR.MINOR.PATCH`), date the
   release's section in `CHANGELOG.md`, and commit and push both.
3. **Tag**, as the maintainer, on that commit; it must be annotated, or the workflow
   refuses it, and it must not be moved once pushed: the workflow refuses a tag that no
   longer names the commit it started for.

   ```sh
   git tag -a v1.0.0 -m "Nekomaru Importer 1.0.0" <commit>
   git push origin v1.0.0
   ```

4. **Sign.** The workflow has two jobs, so that no code run while building can reach the
   credentials. The first stops if a setting is missing; then it lints, tests and builds
   with the ID and the declaration, checks with `release:check` that the build is this
   release (its version is `package.json`'s and the tag's, its ID and declaration are
   present and valid, and it needs Firefox 140, 142 on Android), and runs `web-ext lint`.
   The second, in the environment `release`, waits for your approval if you set one,
   stops if a credential is missing, installs the locked dependencies without running
   their scripts, checks the built release again, and signs it, uploading the commit's
   source with it: the build is minified, and Mozilla's reviewers rebuild from source
   ([DEVELOPMENT](DEVELOPMENT.md) gives the steps). The signed `.xpi` is the run's
   artifact, kept 90 days.
   - Mozilla signs a version once. If the run timed out waiting for Mozilla's approval,
     the version stays on addons.mozilla.org and is signed there later: download it from
     the Developer Hub instead of running again. If Mozilla rejected it, release the next
     patch version.
5. **Install and check** the signed `.xpi` in release Firefox, beside upstream
   SzuruChrome (about:addons, Install Add-on From File): Firefox shows the declared data
   for your consent, and the rest of the release gate in TESTING §6 passes.
6. **Record.** Create the GitHub release for the tag with the `CHANGELOG.md` section and
   the signed `.xpi`, and note the release in STATUS.

<a id="limits"></a>

## Known limits

- The workflow has been checked with actionlint, its settings check run locally, and a
  release build checked and installed as a temporary add-on in Firefox 161; signing
  itself, and the fetch of the annotated tag, first run with the first release tag
  (T-017).
