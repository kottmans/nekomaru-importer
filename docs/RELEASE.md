# RELEASE.md — Nekomaru Importer

**Purpose:** How a signed release of the extension is prepared, signed and recorded.
**Owner:** Planner
**Last updated:** 2026-12-13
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
   a new add-on without one. Its types are listed in addons-linter's schema. The
   extension sends, to the instance you configure and to no one else, the pages'
   addresses and sources (`browsingActivity`), the images and tags it reads from them
   (`websiteContent`), and your instance token (`authenticationInfo`): the declaration
   must name at least these three, and `none` is refused. Record the decision in
   DECISIONS, and set the comma-separated types as the repository variable
   `SZ_DATA_COLLECTION`, for example `browsingActivity,websiteContent,authenticationInfo`.
   The workflow signs only a build whose ID and declaration are exactly these two
   variables.
3. **Create the environment `release`** (Settings, Environments, New environment). Add
   yourself as a required reviewer, so that nothing is signed until you approve the run.
   Under deployment branches and tags, choose selected branches and tags, and add only
   the tag rule `v*`.
4. **Create the signing credentials** in your addons.mozilla.org account (Developer Hub,
   Manage API Keys), and set them as the secrets `AMO_API_KEY` (the JWT issuer) and
   `AMO_API_SECRET` (the JWT secret) of the environment `release`, never of the
   repository: any workflow of the repository could read a repository secret, outside
   the environment's approval. They never go into the repository, a file or a shell
   history.
5. **Protect the release tags.** In the repository's settings (Rules, Rulesets, New
   ruleset, New tag ruleset): name `Release tags`, enforcement `Active`, no bypass list,
   target tags by the pattern `v*`, and the rules *Restrict updates* and *Restrict
   deletions*.

The workflow's first job checks steps 3 to 5 at every release. It refuses to build if
the environment does not require a reviewer or admits anything but `v*` tags, if either
credential is a repository secret, or if no active ruleset forbids moving and deleting
release tags.

<a id="each"></a>

## Each release

1. **Ready.** `main` is pushed and its CI passed; every task in the release is closed
   after its review; the release gate in [TESTING §6](project/TESTING.md#release-gate)
   that runs before signing has passed on the release commit.
2. **Version.** Set `version` in `package.json` (semantic, `MAJOR.MINOR.PATCH`), date the
   release's section in `CHANGELOG.md`, and commit and push both.
3. **Tag**, as the maintainer, on that commit; it must be annotated, or the workflow
   refuses it. The ruleset keeps it from being moved or deleted once pushed, and the
   workflow refuses a tag that no longer names the commit it started for. First check,
   with your own credentials as the repository's administrator, that the ruleset lets
   no one bypass it: GitHub shows a ruleset's bypass list only to administrators, so the
   workflow cannot see it, and this check is the evidence it relies on.

   ```sh
   tagrules() (
     set -o pipefail
     ids=$(gh api --paginate repos/kottmans/nekomaru-importer/rulesets --jq '.[] | select(.target == "tag") | .id') \
       || { echo "tagrules: the rulesets could not be read" >&2; exit 1; }
     found=
     for id in $ids; do
       line=$(gh api "repos/kottmans/nekomaru-importer/rulesets/$id" --jq '
         select(.enforcement == "active")
         | select((.conditions.ref_name.include // []) | any(. == "~ALL" or . == "refs/tags/v*"))
         | select((.conditions.ref_name.exclude // []) | length == 0)
         | select((.rules // []) | map(.type) | any(. == "update") and any(. == "deletion"))
         | select((.bypass_actors | type) == "array" and (.bypass_actors | length) == 0)
         | "ruleset \(.id), \(.name): active, covers v* tags, restricts updates and deletions, bypass list empty"') \
         || { echo "tagrules: ruleset $id could not be read" >&2; exit 1; }
       [ -n "$line" ] && { echo "$line"; found=yes; }
     done
     [ -n "$found" ] || { echo "tagrules: no ruleset protects release tags with an empty, visible bypass list" >&2; exit 1; }
   )
   tagrules && git tag -a v1.0.0 -m "Nekomaru Importer 1.0.0" <commit> && git push origin v1.0.0
   ```

   Check: `tagrules` names the ruleset by its ID and ends `bypass list empty`; only then
   are the tag made and pushed. It refuses, and nothing is tagged, if the rulesets cannot
   be read, if no active ruleset covers `v*` tags with both restrictions, or if the
   bypass list is not shown as a list, empty: GitHub shows it only to administrators, so run it with your
   own credentials.

4. **Sign.** The workflow has three jobs. The first checks the protections above. The
   second, with no secret, so that no code run while building can reach the
   credentials, stops if a setting is missing, then lints, tests and builds with the ID
   and the declaration. It checks with `release:check` that the build is the approved
   release: its ID and its whole declaration exactly the two variables (no optional
   types, which none are approved), a declaration naming the three types above, Firefox
   140 (142 on Android), and a version string that is `package.json`'s and the tag's,
   within Mozilla's rules. It then runs `web-ext lint`.
   The third, in the environment `release`, waits for your approval. It then stops if a
   credential is missing, installs the locked dependencies without running their
   scripts, and checks the built release again against the variables. Just before
   signing, it checks that the tag is still the one the build checked. It signs the
   build and uploads the commit's source with it: the build is minified, and Mozilla's
   reviewers rebuild from source ([DEVELOPMENT](DEVELOPMENT.md) gives the steps). The
   signed `.xpi` is the run's artifact, kept 90 days.
   - Mozilla signs a version once. If the run timed out waiting for Mozilla's approval,
     the version stays on addons.mozilla.org and is signed there later: download it from
     the Developer Hub instead of running again. If Mozilla rejected it, release the next
     patch version.
5. **Install and check** the signed `.xpi` in release Firefox, beside upstream
   SzuruChrome (about:addons, Install Add-on From File): Firefox shows the declared data
   for your consent, and the rest of the release gate in TESTING §6 passes.
6. **Record.** Check that the tag still names the signed commit
   (`git ls-remote origin 'refs/tags/v1.0.0^{}'`, against the run's commit), then create
   the GitHub release for the tag with the `CHANGELOG.md` section and the signed `.xpi`,
   and note the release in STATUS.

<a id="limits"></a>

## Known limits

- The workflow has been checked with actionlint; its settings, tag and release checks
  run locally, the protection checks on examples of GitHub's documented answers rather
  than on this repository's settings; and a release build checked and installed as a
  temporary add-on in Firefox 161. Signing itself, the protection checks against the
  real settings, and the fetch of the annotated tag first run with the first release
  tag (T-017).
