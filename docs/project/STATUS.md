# Project Status — Nekomaru Importer

**Current phase:** Phase 2 — Reliable feedback (IMPORT-001), exit criteria met; Phase 4 awaits its scope
**Overall state:** Phase 2 complete in the repository: the missing feedback is reproduced (T-005) and fixed (T-010, T-011), verified in Firefox, and the combined review approved every task with no open blocking finding (T-006-F002 verified); nothing pushed since T-005
**Last updated:** 2026-12-10
**Last verified against repository:** 2026-12-10 (`main` at `74d1b5f`, local)
**Owner:** Planner; task owners update their own entries

## Baseline

- Fork `kottmans/nekomaru-importer` of `neobooru/SzuruChrome`, public; Issues disabled;
  Actions enabled for the CI workflow, with only GitHub-owned actions and
  `pnpm/action-setup` allowed and commit pinning required.
- `main` started at `ba70f248`, upstream tag `v0.14.1` ([DEC-002](DECISIONS.md#dec-002)).

## In progress

Nothing.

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
  correction was verified ([record](reviews/T-006.md)); not pushed.
- [T-007](COMPLETED_TASKS.md#t-007) — new tags get their source category whatever the
  default category is named, under an option. Closed under the maintainer's delegation
  after four review rounds ([record](reviews/T-007.md)), with one accepted Medium limit:
  names containing a percent escape are left unchanged ([T-009](COMPLETED_TASKS.md#t-009)).
- [T-011](COMPLETED_TASKS.md#t-011) — the popup's feedback fixed: operations kept in the
  background page and shown again on reopening, deadlines with an unknown outcome, pool
  failures as warnings, errors as text; all Firefox checks pass (20 since round 1).
  Approved in round 2 of the combined review ([record](reviews/T-011.md)); not pushed.
- [T-010](COMPLETED_TASKS.md#t-010) — the feedback fix designed: operations kept in the
  background page, found again by page and content URL, with deadlines
  ([DEC-007](DECISIONS.md#dec-007)). Approved in round 1 of the combined review
  ([record](reviews/T-010.md)); not pushed.
- [T-005](COMPLETED_TASKS.md#t-005) — every IMPORT-001 hypothesis confirmed in headless
  Firefox against the development instance, plus unreadable staging errors; the
  reproduction harness `e2e/firefox/reproduce.mjs` is the fix's regression check. Approved
  in round 2 of the combined review ([record](reviews/T-005.md)); not pushed.
- [T-009](COMPLETED_TASKS.md#t-009) — names holding a percent escape are categorized on a
  Nekomaru instance (nekomaru T-021 decodes the path once) and reported as unaddressable,
  never missing, on one that decodes twice. Approved in round 1 of the combined review
  ([record](reviews/T-009.md)); not pushed.
- [T-008](COMPLETED_TASKS.md#t-008) — sends scraped tags with their types to an instance that
  imports them, following its setting, and never sends a URL it fetched content from as the
  source; an expired staged file is staged again once. Verified in Firefox; approved in
  round 2 of the combined review ([record](reviews/T-008.md)); not pushed. Accepted limit: a
  redirected content fetch sends no automatic source.

## Next

1. A push of T-005 to T-011, after the maintainer's approval. The combined review
   ([index](REVIEWS.md)) approved every task, and the verification of T-006-F002 closed
   its last blocking finding, so Phase 2's exit criteria are met.
2. Phase 4 scoping: the maintainer chooses its scope from the
   [feature candidates](../UPSTREAM.md#feature-candidates).

## Current risks

- **Operation results are kept in memory.** Since T-011, a browser restart or add-on reload
  during an import or search loses its result; persistent history is Phase 4.
- **API tokens reached the console** through logged commands and request errors. Fixed in
  T-006 and approved; pending a push (`SECURITY.md`).
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
