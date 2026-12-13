# Project Status — Nekomaru Importer

**Current phase:** Phase 4 — Operation history and import improvements (DEC-008): exit criteria met and pushed on 2026-12-11 (`81c82de`, CI passing); Phase 2 complete; Phase 5 follows
**Overall state:** Phase 2 complete in the repository: the missing feedback is reproduced (T-005) and fixed (T-010, T-011), verified in Firefox, and the combined review approved every task with no open blocking finding (T-006-F002 verified); pushed up to `51dfe58` on 2026-12-10, CI passing
**Last updated:** 2026-12-13
**Last verified against repository:** 2026-12-11 (`origin/main` at `4538b42`; CI failed on a test that restarted before its history was written, fixed locally in `8612a41`, not pushed)
**Owner:** Planner; task owners update their own entries

## Baseline

- Fork `kottmans/nekomaru-importer` of `neobooru/SzuruChrome`, public; Issues disabled;
  Actions enabled for the CI workflow, with only GitHub-owned actions and
  `pnpm/action-setup` allowed and commit pinning required.
- `main` started at `ba70f248`, upstream tag `v0.14.1` ([DEC-002](DECISIONS.md#dec-002)).

## In progress

- [T-017](TASKS.md#t-017), the signed release's preparation, built 2026-12-11, committed
  locally, not pushed. Review round 1 (2026-12-12) requested changes; corrected the same
  day: the credentials live only in the environment `release`, the workflow checks the
  repository's protections first and the tag again at signing, and `release:check`
  compares the build with the approved ID and declaration. Review round 2 (2026-12-13)
  left three findings, corrected the same day: a ruleset anyone may bypass is refused,
  with the maintainer's administrator check before tagging as the evidence; the whole
  declaration is compared, optional types refused; the version must be a string. Waits
  for round 3, the final pass, with nekomaru's T-040 and T-041.

## Completed

- [T-001](COMPLETED_TASKS.md#t-001) — documentation convention adopted and fork baseline
  recorded; independent review approved on round 2 ([record](reviews/T-001.md)).
- [T-002](COMPLETED_TASKS.md#t-002) — baseline recorded: lint, build and `web-ext lint`
  pass, the build loads in Firefox, and upstream's placeholder test suite fails;
  `docs/DEVELOPMENT.md` added.
- [T-003](COMPLETED_TASKS.md#t-003) — all 17 open upstream issues and the 1 open pull request
  triaged into the [register](../UPSTREAM.md#register); no new task proposed.
- [T-004](COMPLETED_TASKS.md#t-004) — CI replaced: lint, tests and an unsigned build, no
  signing; the first run on the fork passed. Phase 0 is complete.
- [T-006](COMPLETED_TASKS.md#t-006) — no API token or `Authorization` header in console
  output, also checked in Firefox (T-005); approved in the combined review after its round 2
  correction was verified ([record](reviews/T-006.md)); pushed.
- [T-007](COMPLETED_TASKS.md#t-007) — new tags get their source category whatever the
  default category is named, under an option. Closed under the maintainer's delegation
  after four review rounds ([record](reviews/T-007.md)), with one accepted Medium limit:
  names containing a percent escape are left unchanged ([T-009](COMPLETED_TASKS.md#t-009)).
- [T-011](COMPLETED_TASKS.md#t-011) — the popup's feedback fixed: operations kept in the
  background page and shown again on reopening, deadlines with an unknown outcome, pool
  failures as warnings, errors as text; all Firefox checks pass (20 since round 1).
  Approved in round 2 of the combined review ([record](reviews/T-011.md)); pushed.
- [T-010](COMPLETED_TASKS.md#t-010) — the feedback fix designed: operations kept in the
  background page, found again by page and content URL, with deadlines
  ([DEC-007](DECISIONS.md#dec-007)). Approved in round 1 of the combined review
  ([record](reviews/T-010.md)); pushed.
- [T-005](COMPLETED_TASKS.md#t-005) — every IMPORT-001 hypothesis confirmed in headless
  Firefox against the development instance, plus unreadable staging errors; the
  reproduction harness `e2e/firefox/reproduce.mjs` is the fix's regression check. Approved
  in round 2 of the combined review ([record](reviews/T-005.md)); pushed.
- [T-009](COMPLETED_TASKS.md#t-009) — names holding a percent escape are categorized on a
  Nekomaru instance (nekomaru T-021 decodes the path once) and reported as unaddressable,
  never missing, on one that decodes twice. Approved in round 1 of the combined review
  ([record](reviews/T-009.md)); pushed.
- [T-008](COMPLETED_TASKS.md#t-008) — sends scraped tags with their types to an instance that
  imports them, following its setting, and never sends a URL it fetched content from as the
  source; an expired staged file is staged again once. Verified in Firefox; approved in
  round 2 of the combined review ([record](reviews/T-008.md)); pushed. Accepted limit: a
  redirected content fetch sends no automatic source.
- [T-013](COMPLETED_TASKS.md#t-013) — results kept in a history that survives a browser
  restart and an add-on reload, which the user can read and clear; Check and retry looks
  for the post by its file, then by its source, before uploading again. Approved in round
  4 ([record](reviews/T-013.md)); its last non-blocking finding was corrected and accepted
  under the maintainer's delegation. Pushed with the maintainer's approval (`81c82de`).
- **Phase 4 exit criteria met** (2026-12-11):
  - REQ-023 to REQ-027 met and verified in Firefox against the development instance:
    the harness's 25 checks, among them `choose-image`, `reload-during-import-then-retry`,
    `restart-keeps-history` and `history-clear`;
  - no new permission requested (the manifest is unchanged);
  - existing functionality still works (the harness's earlier scenarios and 282 unit
    tests);
  - the independent review approved T-012, T-013 and T-014 with no open blocking finding;
    T-014's two non-blocking limits are T-015.
- [T-012](COMPLETED_TASKS.md#t-012) — the design of the persistent history and safe
  retry ([ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design),
  [DEC-009](DECISIONS.md#dec-009) and its two amendments). Approved in round 3
  ([record](reviews/T-012.md)). Pushed with the maintainer's approval (`81c82de`).
- [T-015](COMPLETED_TASKS.md#t-015) — a refused HEAD request keeps the address asked
  for, a chosen image's key can no longer equal a scraped one, and an outcome stored
  under its earlier key comes back as one to check, also next to a later search; a
  search keeps the stored outcome of its own image, after a restart and while the
  history cannot be read. Approved in round 5 ([record](reviews/T-015.md)). Pushed
  with the maintainer's approval (`1540f09`).
- [T-016](COMPLETED_TASKS.md#t-016) — no scraped, content or fetched address in the
  console or the upload notification; the content script is built without any console
  call. Approved in round 2. Pushed with the maintainer's approval (`1540f09`).
- [T-014](COMPLETED_TASKS.md#t-014) — the user can choose the image to import from the
  page's images; a chosen image gets its own key, and a staged file is reused only for the
  address it was staged from. Approved in round 2, the final pass
  ([record](reviews/T-014.md)); two non-blocking limits are T-015. Pushed with the
  maintainer's approval (`81c82de`).

## Next

1. Review round 3, the final pass, of [T-017](TASKS.md#t-017): the signed release prepared, up to the
   maintainer's add-on ID, data collection declaration, credentials and repository
   settings ([RELEASE](../RELEASE.md#first)); then the maintainer's approval to push.
2. Phase 5: the add-on ID (the maintainer's), versioning and a signed unlisted build.

## Current risks

- **Operation results are kept in memory.** Since T-011, a browser restart or add-on reload
  during an import or search loses its result; persistent history is Phase 4.
- **API tokens reached the console** through logged commands and request errors. Fixed in
  T-006, approved and pushed (`SECURITY.md`).
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
