# Project Status — Nekomaru Importer

**Current phase:** Phase 2 — Reliable feedback (IMPORT-001)
**Overall state:** Phase 2: the missing feedback is reproduced (T-005) and its fix designed (T-010); the fix is next
**Last updated:** 2026-12-10
**Last verified against repository:** 2026-12-10 (`main`, local, after T-005)
**Owner:** Planner; task owners update their own entries

## Baseline

- Fork `kottmans/nekomaru-importer` of `neobooru/SzuruChrome`, public; Issues disabled;
  Actions enabled for the CI workflow, with only GitHub-owned actions and
  `pnpm/action-setup` allowed and commit pinning required.
- `main` started at `ba70f248`, upstream tag `v0.14.1` ([DEC-002](DECISIONS.md#dec-002)).

## In progress

- [T-008](TASKS.md#t-008) — sends scraped tags with their types to an instance that imports
  them, following its setting, and never sends a URL it fetched content from as the
  source; an expired staged file is staged again once. Implemented and tested through the
  background handler and verified in Firefox; awaits the combined review, not pushed.
  Accepted limit: a redirected content fetch sends no automatic source.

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
  output, also checked in Firefox (T-005); awaits the combined review, not pushed.
- [T-007](COMPLETED_TASKS.md#t-007) — new tags get their source category whatever the
  default category is named, under an option. Closed under the maintainer's delegation
  after four review rounds ([record](reviews/T-007.md)), with one accepted Medium limit:
  names containing a percent escape are left unchanged ([T-009](COMPLETED_TASKS.md#t-009)).
- [T-010](COMPLETED_TASKS.md#t-010) — the feedback fix designed: operations kept in the
  background page, found again by page and content URL, with deadlines
  ([DEC-007](DECISIONS.md#dec-007)). Awaits the combined review, not pushed.
- [T-005](COMPLETED_TASKS.md#t-005) — every IMPORT-001 hypothesis confirmed in headless
  Firefox against the development instance, plus unreadable staging errors; the
  reproduction harness `e2e/firefox/reproduce.mjs` is the fix's regression check. Awaits the
  combined review, not pushed.
- [T-009](COMPLETED_TASKS.md#t-009) — names holding a percent escape are categorized on a
  Nekomaru instance (nekomaru T-021 decodes the path once) and reported as unaddressable,
  never missing, on one that decodes twice; awaits the combined review, not pushed.

## Next

1. [T-011](TASKS.md#t-011): implement the feedback fix designed in T-010.
2. The maintainer's combined review of T-005, T-006 and T-008 to T-010, then a push.

## Current risks

- **The missing feedback is reproduced but not fixed.** Its causes are confirmed
  (ARCHITECTURE §4); until T-011's fix, closing the popup during an operation loses its
  result, and a hung instance leaves the popup waiting indefinitely.
- **API tokens reached the console** through logged commands and request errors. Fixed in
  T-006, pending the combined review and a push (`SECURITY.md`).
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
