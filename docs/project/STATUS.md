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

- [T-001](TASKS.md#t-001) — documentation set and decisions; awaiting independent review.

## Next

1. [T-002](TASKS.md#t-002) baseline lint, tests and build; `docs/DEVELOPMENT.md`.
2. T-003 upstream triage and T-004 CI replacement.
3. Request the independent review of the project definition (T-001).
4. Phase 2 starts with T-005 once the Nekomaru development instance exists.

## Current risks

- **The cause of the missing feedback is unknown.** The hypotheses in ARCHITECTURE §4
  come from reading code and are untested.
- **API tokens are stored unencrypted** in extension local storage (`SECURITY.md`).
- **Upstream CI signs with upstream's add-on IDs** if Actions were enabled before T-004.
- **The add-on ID is permanent** once a build is signed with it; it is undecided.
