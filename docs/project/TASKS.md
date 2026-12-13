# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-13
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

T-017 is complete: [its record](COMPLETED_TASKS.md#t-017).

<a id="t-018"></a>

## T-018 — Make the administrator's ruleset check before tagging strict and blocking

**Status:** In Review (built 2026-12-13; review round 1 corrected the same day)
**Owner:** Implementer; the maintainer runs the check before each release tag
**Phase:** 5
**Depends on:** T-017
**Relevant context:** [T-017-F002](reviews/T-017.md#round-3); RELEASE step 3
**Risk:** Low — the maintainer's release checklist

### Problem

T-017's final review left a Medium finding open, accepted under the review cap. GitHub
shows a ruleset's bypass list only to administrators, so the maintainer's check with
their own credentials is the evidence that no one can move a release tag. That check
printed a ruleset's name, enforcement and bypass count. It did not show that the same
ruleset covers release tags and restricts both updates and deletions; a ruleset for
another pattern printed the same line. The tag was then made and pushed whatever it
printed.

### Scope

RELEASE step 3 only: the check, and running the tag commands only after it passes.

### Acceptance criteria

- The check names, by ID, an active ruleset covering `refs/tags/v*` (or all tags) with
  no exclusion, the update and deletion rules, and a bypass list that is shown and
  empty.
- It refuses, and nothing is tagged, when the rulesets cannot be read, the list is
  hidden or not empty, or no ruleset matches.

### Implementation record — 2026-12-13

- **RELEASE step 3** defines `tagrules`, which reads every tag ruleset with the
  maintainer's credentials and prints `ruleset <ID>, <name>: active, covers v* tags,
  restricts updates and deletions, bypass list empty` for one that qualifies. Any
  failed read, or no such ruleset, ends it non-zero. The tag commands follow
  `tagrules &&`, so they run only after it passes.
- **Checks:** the block was taken from RELEASE and run with a stand-in for `gh`
  answering with examples of GitHub's ruleset responses, and `git` stubbed. It tagged
  for a qualifying ruleset, and for the second of two when only that one qualified. It
  refused, with no tag, a hidden list, an always-bypass actor, another tag pattern, a
  missing deletion rule, an exclusion, `evaluate` enforcement, a failed listing and a
  failed ruleset read. This repository's block differs from the other's only in names.
- **Not verified:** the answer for the real ruleset, which needs the maintainer's
  administrator credentials.

### Review round 1 corrections — 2026-12-13

[Round 1](reviews/T-018.md) requested one change and noted one non-blocking point; both
are done.
- **T-018-F001:** `has("bypass_actors")` with `length == 0` also accepted `null`, an
  empty object and an empty string. The filter now requires `(.bypass_actors | type) ==
  "array"` with length 0.
- **T-018-F002:** the listing now reads every page (`gh api --paginate`).
- **Checks:** the block was run again with the `gh` stand-in, now also accepting flags
  before the endpoint, and `git` stubbed. An empty array tagged. `null`, `{}`, `""`, an
  absent list, one actor and a failed listing each refused without tagging. Both
  repositories' blocks behaved the same.
