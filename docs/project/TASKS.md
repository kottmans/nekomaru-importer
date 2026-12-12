# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-11
**Update when:** A task is added, starts, is blocked, changes scope, or closes.

Closed tasks move to [COMPLETED_TASKS](COMPLETED_TASKS.md) in the same update that closes
them. Statuses: Proposed · Ready · In Progress · Blocked · In
Review · Complete · Cancelled. Review policy: [TESTING §7](TESTING.md#review-policy).

---

## Phase 2 — Reliable feedback (IMPORT-001)

No open task: T-005, T-010 and T-011 are complete and approved in the combined review.

---

## Phase 4 — Operation history and import improvements

Scoped by the maintainer on 2026-12-10 ([DEC-008](DECISIONS.md#dec-008)).

<a id="t-012"></a>

T-012 is complete: [its record](COMPLETED_TASKS.md#t-012).

<a id="t-013"></a>

T-013 is complete: [its record](COMPLETED_TASKS.md#t-013).

<a id="t-014"></a>

T-014 is complete: [its record](COMPLETED_TASKS.md#t-014).

<a id="t-015"></a>

T-015 is complete: [its record](COMPLETED_TASKS.md#t-015).

<a id="t-016"></a>

T-016 is complete: [its record](COMPLETED_TASKS.md#t-016).

<a id="t-008"></a>

T-008, carried into this phase, is complete: [its record](COMPLETED_TASKS.md#t-008).

---

## Phase 5 — Signed release

<a id="t-017"></a>

## T-017 — Prepare the signed release

**Status:** Ready (defined 2026-12-11)
**Owner:** Implementer; the maintainer chooses the add-on ID and the data collection
declaration, provides the signing credentials and pushes the release tag
**Phase:** 5
**Depends on:** none
**Relevant context:** REQ-030 to REQ-034; [DEC-010](DECISIONS.md#dec-010)
**Risk:** Medium — the add-on ID and the data declaration are permanent once signed

### Scope

- The manifest of a release build carries the add-on ID, the data collection declaration
  and Firefox 140 (142 on Android) as the minimum, from the repository's settings.
- `scripts/checkRelease.mjs`, which refuses a release build that lacks either setting,
  declares an unknown data type, or whose version is `0.0.0` or not the tag's.
- `.github/workflows/release.yaml`: for a release tag, lint, test, build, check and sign
  unlisted with the maintainer's credentials, keeping the signed `.xpi` as an artifact.
- `docs/RELEASE.md` and `CHANGELOG.md` (from upstream v0.14.1 to 1.0.0).

### Acceptance criteria

- A release build with an ID and a declaration passes the check and web-ext lint; one
  without either, with an unknown type, or with a version that is not the tag's, fails;
  tests show it.
- The workflow passes actionlint; nothing is signed until the maintainer sets the
  credentials and pushes a release tag.
