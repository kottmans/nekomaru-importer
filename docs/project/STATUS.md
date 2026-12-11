# Project Status — Nekomaru Importer

**Current phase:** Phase 4 — Operation history and import improvements: scoped (DEC-008), not started; Phase 2 complete
**Overall state:** Phase 2 complete in the repository: the missing feedback is reproduced (T-005) and fixed (T-010, T-011), verified in Firefox, and the combined review approved every task with no open blocking finding (T-006-F002 verified); pushed up to `51dfe58` on 2026-12-10, CI passing
**Last updated:** 2026-12-11
**Last verified against repository:** 2026-12-10 (`main` and `origin/main` at `51dfe58`)
**Owner:** Planner; task owners update their own entries

## Baseline

- Fork `kottmans/nekomaru-importer` of `neobooru/SzuruChrome`, public; Issues disabled;
  Actions enabled for the CI workflow, with only GitHub-owned actions and
  `pnpm/action-setup` allowed and commit pinning required.
- `main` started at `ba70f248`, upstream tag `v0.14.1` ([DEC-002](DECISIONS.md#dec-002)).

## In progress

- Committed locally, not pushed:
  - [T-012](TASKS.md#t-012)'s design (2026-12-11):
    [ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design), [DEC-009](DECISIONS.md#dec-009),
    amended after review rounds 1 and 2 (2026-12-11);
  - [T-013](TASKS.md#t-013), persistent history and safe retry (2026-12-11), corrected
    after review rounds 1 and 2 (2026-12-11).
  - **Review round 2** (2026-12-11) approved T-014 and kept two Critical findings open on
    T-012 and T-013: the page link and the retry's source search. Their corrections, with
    T-013's other open findings, wait for round 3.
  - **Firefox harness:** it passes all 25 checks with the round 2 corrections (2026-12-11).
- [T-015](TASKS.md#t-015) and [T-016](TASKS.md#t-016), defined 2026-12-11 from T-014's
  review: T-014's two open limits, and addresses kept out of the console and
  notifications. Both Ready, before the signed release.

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
- [T-014](COMPLETED_TASKS.md#t-014) — the user can choose the image to import from the
  page's images; a chosen image gets its own key, and a staged file is reused only for the
  address it was staged from. Approved in round 2, the final pass
  ([record](reviews/T-014.md)); two non-blocking limits are T-015. Committed locally, not
  pushed.

## Next

1. Review round 3 of T-012's design and T-013 ([DEC-008](DECISIONS.md#dec-008)). When it
   passes, Phase 4's exit criteria are checked and the work is pushed with the
   maintainer's approval.
2. [T-015](TASKS.md#t-015) and [T-016](TASKS.md#t-016), before the signed release.
3. Phase 5: the add-on ID (the maintainer's), versioning and a signed unlisted build.

## Current risks

- **Operation results are kept in memory.** Since T-011, a browser restart or add-on reload
  during an import or search loses its result; persistent history is Phase 4.
- **API tokens reached the console** through logged commands and request errors. Fixed in
  T-006, approved and pushed (`SECURITY.md`).
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
