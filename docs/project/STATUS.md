# Project Status — Nekomaru Importer

**Current phase:** Phase 0 — Repository and environment setup
**Overall state:** Setup in progress; no functional change from upstream v0.14.1
**Last updated:** 2026-12-09
**Last verified against repository:** 2026-12-09 (baseline `ba70f248`)
**Owner:** Planner; task owners update their own entries

## Baseline

- Fork `kottmans/nekomaru-importer` of `neobooru/SzuruChrome`, public, Actions and Issues
  disabled.
- `main` started at `ba70f248`, upstream tag `v0.14.1` ([DEC-002](DECISIONS.md#dec-002)).

## In progress

- [T-004](TASKS.md#t-004) — CI replaced: lint, tests and an unsigned build, no signing; in
  review. Actions stay disabled until the change is pushed.

## Completed

- [T-001](COMPLETED_TASKS.md#t-001) — documentation convention adopted and fork baseline
  recorded; independent review approved on round 2 ([record](reviews/T-001.md)).
- [T-002](COMPLETED_TASKS.md#t-002) — baseline recorded: lint, build and `web-ext lint`
  pass, the build loads in Firefox, and upstream's placeholder test suite fails;
  `docs/DEVELOPMENT.md` added.
- [T-003](COMPLETED_TASKS.md#t-003) — all 17 open upstream issues and the 1 open pull request
  triaged into the [register](../UPSTREAM.md#register); no new task proposed.

## Next

1. T-004 CI replacement.
2. Phase 2 starts with [T-006](TASKS.md#t-006) (no credentials in console output), which
   the maintainer scheduled, then T-005 against the Nekomaru development instance
   (nekomaru T-003, complete).

## Current risks

- **The cause of the missing feedback is unknown.** The hypotheses in ARCHITECTURE §4
  come from reading code and are untested.
- **API tokens reach the console**: the background page logs token-bearing commands and
  request errors (`SECURITY.md`; fix scheduled as T-006).
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **Upstream CI references upstream's add-on IDs and signing secrets.** Signing is gated
  to `v*` tags and `master`, but the workflow is replaced (T-004) before Actions are
  enabled.
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
