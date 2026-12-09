# AGENTS.md — Nekomaru Importer

**Purpose:** Repository instructions, roles and write boundaries.
**Owner:** Planner · **Maintainer:** Sean Kottman
**Last updated:** 2026-12-09
**Update when:** Permissions, ownership or repository-wide workflow changes.

This file is self-contained with the canonical documents it links. The
[adoption record](docs/project/DECISIONS.md#doc-001) pins the shared standard this layout
follows; routine work needs only this repository.

<a id="ni-project"></a>

## 1. What this project is

Nekomaru Importer is a fork of [SzuruChrome](https://github.com/neobooru/SzuruChrome), a
Firefox extension that imports media from websites into a szurubooru instance, checks for
exact duplicates and finds similar posts. The fork exists to make its feedback reliable
(workstream IMPORT-001): imports currently succeed while the confirmation, duplicate
warning or similarity results often fail to appear. It works with any szurubooru instance,
including [Nekomaru](https://github.com/kottmans/nekomaru).

Maturity is recorded in [STATUS](docs/project/STATUS.md). The code is currently upstream's
at the recorded baseline. Never describe planned behavior as implemented.

<a id="ni-context"></a>

## 2. Read before working

Read this file, the exact task in `docs/project/TASKS.md`, the current
`docs/project/STATUS.md`, and the sections that task links. Retrieve long records by ID or
heading instead of reading every document. Expand when the task or the evidence requires it.

| Subject | Canonical source |
|---|---|
| What the product must do | `docs/project/REQUIREMENTS.md` |
| Technical design, boundaries, message flow | `docs/project/ARCHITECTURE.md` |
| Why a direction was chosen | `docs/project/DECISIONS.md` |
| Phases and exit criteria | `docs/project/IMPLEMENTATION_PLAN.md` |
| Unfinished work | `docs/project/TASKS.md` |
| Closed work | `docs/project/COMPLETED_TASKS.md` (created when the first task closes) |
| Current state, blockers, unverified items | `docs/project/STATUS.md` |
| Required checks and review policy | `docs/project/TESTING.md` |
| Review records | `docs/project/REVIEWS.md` and `docs/project/reviews/` (created with the first formal review) |
| Upstream baseline, sync procedure, upstream issue register | `docs/UPSTREAM.md` |
| Security policy and known weaknesses | `SECURITY.md` |
| Setup and commands | `docs/DEVELOPMENT.md` (created by `T-002`) |
| Manifest, permissions and add-on ID | `src/manifest.ts` (generated into `extension/manifest.json` at build) |
| Dependencies | `package.json` and `pnpm-lock.yaml` |

<a id="ni-roles"></a>

## 3. Roles

Capability roles are authoritative; the tool assignment below is the current convention
and may change without changing the roles.

| Holder | Capability roles |
|---|---|
| Sean Kottman | **Maintainer:** product direction, durable decisions, risk acceptance, approval of merges and pushes, add-on signing and the Mozilla account |
| Claude Code | Planner, Researcher, Implementer, Documentation Maintainer |
| Codex | Reviewer |

Review is a **distinct pass by a different agent or by the maintainer**. Whoever
implemented a change never records its approval. Release Manager and Coordinator /
Integrator are not defined until there is a release process or parallel work.

<a id="ni-ownership"></a>

## 4. File ownership

| Role | May update | Must not update without explicit instruction |
|---|---|---|
| Planner | `AGENTS.md`, `SECURITY.md`, `docs/UPSTREAM.md`, and in `docs/project/`: REQUIREMENTS, ARCHITECTURE, DECISIONS, IMPLEMENTATION_PLAN, TASKS, COMPLETED_TASKS, STATUS | Source, tests, manifest, dependency files, build and CI configuration |
| Researcher | `docs/UPSTREAM.md` (the issue register); its own task's entry in TASKS, COMPLETED_TASKS and STATUS | Source; REQUIREMENTS, ARCHITECTURE, DECISIONS |
| Implementer | Source, tests, scripts, manifest, dependency files, build and CI configuration, TASKS, COMPLETED_TASKS, STATUS; TESTING and DEVELOPMENT for the checks, commands and prerequisites the change introduces | REQUIREMENTS, ARCHITECTURE, DECISIONS, IMPLEMENTATION_PLAN |
| Reviewer | The assigned review record and its index link, `docs/project/TESTING.md`, test files, TASKS (approved follow-ups only) | Reviewed source, unless asked to fix findings |
| Documentation Maintainer | `README.md`, `docs/DEVELOPMENT.md`, navigation, metadata, cross-links | Product or architecture meaning; dated findings |

**A task's acceptance criteria are explicit instruction.** When they name a specific edit
outside the owner's column, the owner makes exactly that edit and nothing wider. Recording
the maintainer's acceptance of a decision and maintaining the effective-decision index stay
with the Planner. Otherwise, an Implementer or Researcher who finds that a requirement or
the architecture must change stops that part of the work and reports it.

<a id="ni-authority"></a>

## 5. Authority order

Resolve conflicts about the product in this order: direct current maintainer instruction;
requirements; accepted decisions including their amendments; architecture; implementation
plan; tasks; status; existing code; generated documents. Code records actual behavior, not
approval of that behavior. Report a conflict instead of resolving it silently.

This file governs how work is done. `TESTING.md` governs checks and review. They do not
compete with the product order above.

**Safety exception.** An instruction does not silently override §7. If a request would
expose credentials or private data, weaken an access control, act on a production
instance, or bypass Firefox's signing protections, report the conflict and ask before
acting.

<a id="ni-history"></a>

## 6. Current truth and history

- Update current documents in place. Preserve dated decisions, review findings, quoted
  commands and captured output as written; amend them with a dated entry.
- Handoffs, review requests, session notes and tool experiments are not committed. They
  live outside the repository. A durable record states the fact it needs and cites a
  commit, never a handoff.
- A task moves to `COMPLETED_TASKS.md` in the same update that closes it. Whoever closes
  the first task creates that file, with a header in the form of `TASKS.md`'s. `TASKS.md`
  holds unfinished work only. Task IDs are never reused.
- Upstream history before the baseline commit keeps its own format and is not rewritten.

<a id="ni-rules"></a>

## 7. Rules

**Scope.** Work only the assigned task. Report adjacent findings; do not fix them in
passing. A finding becomes a task only under the threshold in
[TESTING §7](docs/project/TESTING.md#review-policy).

**Upstream boundary.** This is a fork; keeping upstream merges cheap is a requirement.

- Leave upstream-owned files in place: `LICENSE`, `docs/design/`, `docs/screenshots/`, the
  source layout, and the eslint, prettier and TypeScript configuration. Nekomaru Importer
  documentation lives in `docs/` beside them.
- Follow upstream conventions in code (Vue 3 single-file components, TypeScript,
  prettier). Prefer small, local diffs to upstream files over rewrites.
- `pnpm-lock.yaml` changes only through pnpm, in the task that changes dependencies.
- Merging upstream is its own task, by merge commit, following
  [UPSTREAM](docs/UPSTREAM.md#sync-procedure). Never rebase `main`.
- The `upstream` remote is fetch-only. A fix offered upstream is prepared on a branch from
  `upstream/master`, only with the maintainer's agreement.

**Test against development only.** The extension is exercised against the isolated
development instance of Nekomaru, in a temporary Firefox profile started by `web-ext`.
An agent never points it at a production instance and never changes the maintainer's own
Firefox profile or installed extensions.

**Access controls are invariants.** The extension uses authenticated API calls. Never
require an anonymous API bypass, a public media endpoint, a privilege downgrade or an
exclusion from an instance's access proxy for the extension to work.

**Credentials and stored data.** Operation history, logs and diagnostics never store
passwords, tokens, media contents or request headers. New permissions in the manifest need
a stated reason and a review with security focus.

**Add-on identity and signing.** Never reuse upstream's add-on IDs. Never require users to
disable Firefox's extension-signing protections. Signing keys and Mozilla credentials are
the maintainer's and never enter the repository.

**Private data and secrets.** The repository is public. Never commit, log or quote
instance host names, domain names, account names, e-mails, tokens or API keys.
Documentation uses placeholders; test fixtures are synthetic.

**Dependencies.** Adding or upgrading a dependency needs a stated reason in the task
report. Prefer the platform and existing dependencies. Versions are pinned by the lockfile.

**Git.**

- Work serially on `main`. Create no branch without a concrete need and the maintainer's
  agreement; upstream contributions are the standing case.
- One commit per task. A coordination-file hunk that cannot be separated is noted in the
  commit message rather than used to justify a batched commit.
- Use an imperative subject and a body that explains the behavior, defect or constraint.
  End with `Task: T-###`.
- Commit under the repository's configured identity, which is the maintainer's. No AI
  authors, co-author trailers or generated-with footers. A tool's default trailer is a
  misconfiguration to switch off, not a deviation to record.
- Commit only after the required checks have passed and coordination documents are
  updated. Do not push without the maintainer's instruction. Never force-push or rewrite
  published history.

**Uncertainty.** Label unverified claims, including suspected causes of IMPORT-001 that
have not been reproduced. Never invent results, versions, dates or measurements.

<a id="ni-validation"></a>

## 8. Validation and review

Required checks by change type and the review policy live in
[TESTING](docs/project/TESTING.md). Report what actually ran, with its result and limits.
Every task that changes behavior, build, CI, the manifest or dependencies receives an
independent review of its exact base and head before it closes; nothing is pushed until
that review and the maintainer's approval.

<a id="ni-mode"></a>

## 9. Work mode

Serial. The integration branch is `main`. Parallel work is not open; opening it requires a
maintainer decision recorded in `DECISIONS.md` that covers branches, write sets and runtime
resource isolation.

<a id="ni-report"></a>

## 10. End-of-task report

State the task ID, what changed and why, the files touched, the checks run with their
actual results, what remains unverified, which documents were updated, and any follow-up,
assumption or risk the maintainer should know. A task handed to review also names its
exact base and head commits, the root cause when one was established, security and
compatibility implications, packaging impact, and the areas the reviewer should examine
most closely.
