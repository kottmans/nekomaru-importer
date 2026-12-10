# Project Status — Nekomaru Importer

**Current phase:** Phase 2 — Reliable feedback (IMPORT-001)
**Overall state:** Phase 0 complete; no functional change from upstream v0.14.1
**Last updated:** 2026-12-09
**Last verified against repository:** 2026-12-09 (baseline `ba70f248`)
**Owner:** Planner; task owners update their own entries

## Baseline

- Fork `kottmans/nekomaru-importer` of `neobooru/SzuruChrome`, public; Issues disabled;
  Actions enabled for the CI workflow, with only GitHub-owned actions and
  `pnpm/action-setup` allowed and commit pinning required.
- `main` started at `ba70f248`, upstream tag `v0.14.1` ([DEC-002](DECISIONS.md#dec-002)).

## In progress

- [T-007](TASKS.md#t-007) — new tags get their source category whatever the default
  category is named, under an option. Rounds 1 to 3 of review found defects in the
  post-upload step ([record](reviews/T-007.md)); round 3 resolved F001, and its F002 and
  F003 findings are corrected. Further passes ([TESTING §7](TESTING.md#review-policy))
  were authorized on 2026-12-09 under the maintainer's delegation: the third, and a
  fourth, which is pending. Offered upstream once reviewed.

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

## Next

1. Phase 2 starts with [T-006](TASKS.md#t-006) (no credentials in console output), which
   the maintainer scheduled, then T-005 against the Nekomaru development instance
   (nekomaru T-003, complete).
2. [T-007](TASKS.md#t-007) carries tag types into instances whose default category is
   not named `default`, under an option (REQ-020, REQ-022; required by the maintainer on
   2026-12-10). T-008 later hands the rules to an instance that offers them (REQ-021).

## Current risks

- **The cause of the missing feedback is unknown.** The hypotheses in ARCHITECTURE §4
  come from reading code and are untested.
- **API tokens reach the console**: the background page logs token-bearing commands and
  request errors (`SECURITY.md`; fix scheduled as T-006).
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
