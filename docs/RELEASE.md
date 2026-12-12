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
   Manage API Keys), and set them as the repository secrets `AMO_API_KEY` (the JWT
   issuer) and `AMO_API_SECRET` (the JWT secret). They never go into the repository, a
   file or a shell history.

<a id="each"></a>

## Each release

1. **Ready.** `main` is pushed and its CI passed; every task in the release is closed
   after its review; the release gate in [TESTING §6](project/TESTING.md#release-gate)
   that runs before signing has passed on the release commit.
2. **Version.** Set `version` in `package.json` (semantic, `MAJOR.MINOR.PATCH`), date the
   release's section in `CHANGELOG.md`, and commit and push both.
3. **Tag**, as the maintainer, on that commit; it must be annotated, or the workflow
   refuses it.

   ```sh
   git tag -a v1.0.0 -m "Nekomaru Importer 1.0.0" <commit>
   git push origin v1.0.0
   ```

4. **Sign.** The workflow stops before building if a setting or secret is missing. It
   lints, tests and builds with the ID and the declaration, checks with
   `pnpm release:check` that the build is this release (its version is `package.json`'s
   and the tag's, its ID and declaration are present and valid, and it needs Firefox 140,
   142 on Android), runs `web-ext lint`, and signs. The signed `.xpi` is the run's
   artifact, kept 90 days. Mozilla signs a version once: if signing fails after
   Mozilla accepted the upload, release the next patch version instead.
5. **Install and check** the signed `.xpi` in release Firefox, beside upstream
   SzuruChrome (about:addons, Install Add-on From File): Firefox shows the declared data
   for your consent, and the rest of the release gate in TESTING §6 passes.
6. **Record.** Create the GitHub release for the tag with the `CHANGELOG.md` section and
   the signed `.xpi`, and note the release in STATUS.

<a id="limits"></a>

## Known limits

- The workflow has been checked with actionlint, its settings check run locally, and a
  release build checked and installed as a temporary add-on in Firefox 161; signing
  itself first runs with the first release tag (T-017).
