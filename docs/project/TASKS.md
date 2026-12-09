# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-09
**Update when:** A task is added, starts, is blocked, changes scope, or closes.

Closed tasks move to `COMPLETED_TASKS.md` in the same update that closes them (created
when the first task closes). Statuses: Proposed · Ready · In Progress · Blocked · In
Review · Complete · Cancelled. Review policy: [TESTING §7](TESTING.md#review-policy).

---

## Phase 0 — Repository and environment setup

<a id="t-001"></a>

## T-001 — Adopt the documentation convention and record the fork baseline

**Status:** In Review
**Owner:** Planner
**Phase:** 0
**Relevant context:** DOC-001, DEC-001 to DEC-004
**Review base:** `main@ba70f248`
**Review record:** [reviews/T-001.md](reviews/T-001.md) — round 1 (head `942019e`):
Changes requested
**Risk:** Low — documentation only; no code, build or behavior change
**Required checks:** relative links and anchors resolve; no instance details or secrets in
the diff

### Scope

Create AGENTS, README, SECURITY, `docs/UPSTREAM.md` and the `docs/project/` set; record
the adoption, fork and baseline decisions; ignore handoff files.

### Acceptance criteria

- A fresh session can find the purpose, current phase, next task, canonical sources,
  role boundaries, required checks and Git rules from the repository alone.
- No upstream-owned file other than `README.md` and `.gitignore` changes.
- The diff contains no instance host name, domain, account, e-mail or credential.
- An independent review of the project definition records no open blocking finding.

### Out of scope

Code, manifest, build or CI changes.

---

<a id="t-002"></a>

## T-002 — Record the unmodified baseline and document local development

**Status:** Ready
**Owner:** Implementer
**Phase:** 0
**Depends on:** T-001 committed
**Relevant context:** ARCHITECTURE §6–§7; TESTING §2
**Risk:** Low — no source change
**Required checks:** the commands below, on the baseline tree

### Scope

On `ba70f248`, without modification: install dependencies from the lockfile with the
pnpm major version upstream CI uses; run lint, tests, the production build and
`web-ext lint`; load the build in a temporary Firefox profile with `web-ext run`. Record
tool versions, commands, results and failures. Create `docs/DEVELOPMENT.md`.

### Acceptance criteria

- TESTING records the verified commands and baseline results; every failure is a known
  gap, not fixed in passing (the test importing a missing `Logo.vue` is expected to fail).
- `docs/DEVELOPMENT.md` lets a new contributor build and load the extension.
- The temporary profile is discarded; the maintainer's Firefox profile is untouched.

---

<a id="t-003"></a>

## T-003 — Triage upstream issues and pull requests at the baseline

**Status:** Ready
**Owner:** Researcher
**Phase:** 0
**Relevant context:** DEC-004; `docs/UPSTREAM.md`
**Risk:** Low — documentation; proposals only

### Acceptance criteria

- Every open issue (17) and pull request (1) in `neobooru/SzuruChrome` at the baseline has
  a register entry with a disposition and evidence.
- Entries that belong to `neo-scraper` rather than the extension are identified.
- Proposed tasks are listed for the maintainer's decision; none is created without it.

---

<a id="t-004"></a>

## T-004 — Replace the upstream CI workflow and enable Actions

**Status:** Ready
**Owner:** Implementer
**Phase:** 0
**Depends on:** T-002
**Relevant context:** ARCHITECTURE §6; DEC-001
**Risk:** Medium — the upstream workflow signs with upstream's add-on IDs and credentials
**Required checks:** workflow syntax check; one successful run on the fork after enabling

### Scope

Replace `.github/workflows/build.yaml` with a workflow that installs, lints, tests and
builds an unsigned artifact, with no signing step and no upstream add-on ID. Decide
whether GitVersion (which needs .NET) stays for version numbers. Enable Actions only after
the change is pushed with the maintainer's approval.

### Acceptance criteria

- No workflow references upstream's add-on IDs or signing secrets.
- The workflow passes on the fork.

---

## Phase 2 — Reliable feedback (IMPORT-001)

<a id="t-005"></a>

## T-005 — Reproduce the missing feedback and trace the lifecycle

**Status:** Proposed
**Owner:** Researcher, then Implementer for instrumentation
**Phase:** 2
**Depends on:** T-002; the Nekomaru development instance (nekomaru `T-003`)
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

**Status:** Proposed — awaiting the maintainer's decision to schedule it
**Owner:** Implementer
**Phase:** 2 (independent of T-005)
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
