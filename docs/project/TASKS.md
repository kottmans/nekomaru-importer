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

## T-015 — Close T-014's review limits

**Status:** In Review (built 2026-12-11)
**Owner:** Implementer
**Phase:** 4 (follow-up of T-014)
**Depends on:** T-014
**Relevant context:** [T-014 review round 2](reviews/T-014.md#round-2); REQ-027
**Risk:** Low to medium — which address an import sends

### Scope

- After a HEAD answer that says nothing (405 or 501), keep the address the user chose,
  not the address the request ended at ([T-014-F003](reviews/T-014.md#t-014-f003)).
- Make chosen and scraped operation keys disjoint by structure, with an explicit mode,
  so that no title can make a scraped key equal to a chosen one.

### Acceptance criteria

- A redirected 405 or 501 leaves the chosen address as the upload address; a fixture
  shows it, and fails against the current popup.
- No scraped key equals a chosen key for any title, page or content address; a test
  with a title ending in the current marker shows it.

### Implementation record — 2026-12-11

- **The address after a refused HEAD request.** The popup's decision moves into
  `contentAddressAfter(requested, answer)` (`src/api/source.ts`): the address the
  request ended at, unless the answer is a 405 or 501, which says nothing about the file,
  or names no address. Then the address asked for stays. `updatePostWithRemoteInfo` uses
  it. The redirect's address is still recorded as fetched, so it is never sent as the
  source.
- **Disjoint keys.** `chosenKeyOf` returns a NUL character followed by a JSON structure
  with `mode: "chosen"`, the page, the content address and the name. A scraped key
  (`postKeyOf`, unchanged, so stored history keeps matching) starts with its page's
  address, which holds no NUL, or with the line break after an empty one.
- **Tests:** `src/tests/source.spec.ts`: a successful answer is followed; a redirected 405
  and 501 keep the requested address; an answer without one keeps it. 
  `src/tests/imageChoice.spec.ts`: no scraped key equals a chosen key for titles ending in
  the old marker, JSON, a NUL or nothing, with or without a page; distinct chosen images
  keep distinct keys.
- **Mutation check:** the earlier chosen key fails the key test; following the redirect
  of a 405 or 501 fails both HEAD tests.
- **Results:** 288 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass;
  web-ext lint 0 errors, 12 warnings, 1 notice, as at the baseline. Firefox harness: 26
  checks passed, `choose-image` included.

<a id="t-016"></a>

## T-016 — Keep scraped and content addresses out of the console and notifications

**Status:** Ready (defined 2026-12-11); to be done before the signed release
**Owner:** Implementer
**Phase:** 4 (adjacent findings of T-014)
**Depends on:** none
**Relevant context:** T-014's adjacent findings; REQ-025; T-006 (credentials kept out of
the console)
**Risk:** Low

### Scope

- The popup's `console.dir` of the scrape results prints every scraped address, signed
  media addresses included. Log only what the step needs, without addresses.
- The background page's upload notification shows the content address. Show the post
  and the site instead.

### Acceptance criteria

- No scraped, content or fetched address reaches the console or a notification in the
  import and Find Similar paths; a test checks the console output and the notification.

<a id="t-008"></a>

T-008, carried into this phase, is complete: [its record](COMPLETED_TASKS.md#t-008).
