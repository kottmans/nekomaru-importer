# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-09
**Update when:** A task is added, starts, is blocked, changes scope, or closes.

Closed tasks move to [COMPLETED_TASKS](COMPLETED_TASKS.md) in the same update that closes
them. Statuses: Proposed · Ready · In Progress · Blocked · In
Review · Complete · Cancelled. Review policy: [TESTING §7](TESTING.md#review-policy).

---

## Phase 2 — Reliable feedback (IMPORT-001)

<a id="t-005"></a>

## T-005 — Reproduce the missing feedback and trace the lifecycle

**Status:** Proposed
**Owner:** Researcher, then Implementer for instrumentation
**Phase:** 2
**Depends on:** T-002; T-006 (so that tracing the console exposes no token); the Nekomaru
development instance (nekomaru `T-003`)
**Relevant context:** REQ-010 to REQ-018; ARCHITECTURE §3–§4; upstream issue #50
**Risk:** Medium — no fix until the cause is reproduced

### Scope

In a temporary Firefox profile against the development instance, trace import and Find
Similar from the click to the rendered result: popup request, background receipt, media
retrieval, instance request, response, parsing, message to the popup, rendering. Test each
hypothesis in ARCHITECTURE §4, plus closing and reopening the popup mid-operation, slow and
failing instance responses, duplicates, and the notification setting (off by default,
independent of Firefox's notification permission).

### Acceptance criteria

- Each hypothesis is recorded as confirmed, refuted or untested, with evidence.
- At least one reliable reproduction of each observed symptom exists, or the record states
  that a symptom could not be reproduced and what was tried.
- Reproductions are expressed as automated tests where feasible, failing on the baseline.

### Out of scope

The fix itself, which is designed after this task.

---

<a id="t-006"></a>

## T-006 — Stop writing credentials to the console

**Status:** Ready — scheduled by the maintainer on 2026-12-09, to be done before T-005
**Owner:** Implementer
**Phase:** 2 (first task of the phase)
**Depends on:** T-002
**Relevant context:** `SECURITY.md` (first known weakness); review finding F-001 in
[reviews/T-001.md](reviews/T-001.md); AGENTS §7 (Credentials and stored data)
**Risk:** Medium — security fix in shared message and error paths
**Required checks:** lint, tests, build; security-focused review

### Scope

Remove the API token and authorization headers from everything the extension logs: the
background page's logging of received commands, logged request errors, and any other
console output that can contain the instance configuration.

### Acceptance criteria

- No console output from the popup, options or background page contains an API token or
  an `Authorization` header value, in success and failure paths.
- Automated tests feed synthetic token-bearing commands and failing requests through the
  logging paths and fail if the token appears in console output.
- Errors still identify the failing operation, endpoint and status, so diagnosis remains
  possible.

---

<a id="t-007"></a>

## T-007 — Carry tag types into instances whose default category has another name

**Status:** In Review
**Owner:** Implementer
**Phase:** 2 (carried in; not a Phase 2 deliverable)
**Depends on:** T-002
**Relevant context:** REQ-020, REQ-022; upstream issue #65; T-008, which later hands the
rules to an instance that offers them
**Risk:** Low — the post-upload tag update and one option
**Required checks:** lint, tests, build

### Scope

After an upload, the extension sets the scraped category only on tags whose category is
literally named `default` (`src/background/main.ts`), so on an instance whose default
category has another name no tag is ever categorized. Use the default category the
instance reports (`default: true` in its tag-category list) there. The two display checks
that compare against the same name (`src/utils.ts`, `src/options/App.vue`) only choose
tag colours: a default category with another name is shown in its own colour, as the
instance shows it. They stay unchanged, to keep the fix small enough to offer upstream,
which the maintainer agreed to on 2026-12-10 once it has been reviewed.

### Acceptance criteria

- With a default category of any name and categories named after the scraped types, an
  imported post's new tags get those categories; tags already in a non-default category
  are unchanged; types with no matching category stay in the default category.
- Automated tests cover a default category named `default` and one with another name.
- An option, on by default, enables or disables carrying tag types over; with it off, no
  tag's category is changed.
- A planned tag is written only if the tag found still has exactly the names the post
  listed and is in the instance's default category as read just before the write, and
  the target category still exists. Each write carries the freshly fetched tag's
  version. The concurrency limit of the server's tag API is stated in the code
  ([T-007-F001](reviews/T-007.md#t-007-f001), rounds 1 and 2).
- Every planned tag is fetched by its literal name (`tag/<name>`, no search syntax),
  however many there are and whatever characters the name contains; a name that is only
  `.` or `..` cannot be used in a request path and is left alone. Each planned tag is
  counted once and written at most once. The finished state says how many tags changed
  and how many were left alone, including after an error
  ([T-007-F002](reviews/T-007.md#t-007-f002), rounds 1 to 3).
- A failure while setting categories, whatever value it rejects with, is reported as
  that step's failure: the post stays reported as uploaded and pool updates still run.
  Each field of the error is read once and checked. The popup always shows a failure
  message, as plain, bounded text or a fixed fallback, and the log line has a fixed form
  ([T-007-F003](reviews/T-007.md#t-007-f003), rounds 1 to 3).
- Tests through the background message handler cover these cases and a failed post
  creation.

---

## Phase 4 — Operation history and import improvements

<a id="t-008"></a>

## T-008 — Use the instance's tag import when it offers one

**Status:** Proposed
**Owner:** Implementer
**Phase:** 4
**Depends on:** T-007; nekomaru T-017 (the instance's rules, setting and additive API)
**Relevant context:** REQ-021; nekomaru REQ-030 to REQ-032
**Risk:** Medium — changes what the extension sends on upload; must stay compatible with
instances that do not offer the feature (REQ-001)

### Acceptance criteria

To be finalized from nekomaru's approved design. At minimum: against an instance that
offers it, the extension submits its scraped tags with their types and leaves categories,
naming and aliases to the instance, and follows the instance's setting; against any other
instance it behaves as T-007 left it; automated tests cover both.
