# COMPLETED_TASKS.md — Nekomaru Importer

**Purpose:** Completed and cancelled tasks, with their outcome and evidence.
**Owner:** Planner; Implementer and Researcher for their own tasks
**Last updated:** 2026-12-09
**Update when:** A task closes or reopens, or a closed record needs a dated correction.

Historical record. Unfinished work is in [TASKS](TASKS.md). Each entry keeps its task ID and
heading; dated closure and correction sections follow the original entry.

---

<a id="t-001"></a>

## T-001 — Adopt the documentation convention and record the fork baseline

**Status:** Complete
**Completed:** 2026-12-09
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

### Closure — 2026-12-09

**Outcome:** The documentation set, adoption record (DOC-001) and fork decisions (DEC-001
to DEC-004) are in place. Review surfaced an inherited credential-logging weakness, now
documented in SECURITY.md with a proposed fix ([T-006](TASKS.md#t-006)).

**Reviewed range:** `ba70f248..f28c105`. Independent review by Codex in fresh sessions,
two rounds, recorded in [reviews/T-001.md](reviews/T-001.md):

| Round | Head | Verdict |
|---|---|---|
| 1 | `942019e` | Changes requested (F-001, F-002, F-003 blocking; F-004 to F-006 Low) |
| 2 | `f28c105` | Approved; F-001 to F-004 and F-006 resolved; F-005 open (Low); F-007 opened (Low) |

Human acceptance of the approved head has not been recorded.

**F-005 and F-007 disposition:** non-blocking wording corrections applied in this closure
commit as completion synchronization: ARCHITECTURE §6 now notes that tag pushes bypass the
path filters and that the listed build's manual-dispatch arm does not match as written
(F-005), and ARCHITECTURE §3 excludes the "Upload as URL" fallback from the
"always upload as content" override (F-007). The commit after the approved head contains
only that wording, this record and coordination updates; reviewer verification of F-005 and
F-007 is pending and may ride the next review that covers these files. T-004 replaces the
workflow that F-005 describes.

**Checks:** relative links and anchors resolved in both rounds; whitespace and private-data
checks passed. No runtime checks apply to this documentation-only task.

**Limits carried forward:** whether Firefox retains background-page console entries is
unverified; the hypotheses in ARCHITECTURE §4 are untested until T-005.

---

<a id="t-002"></a>

## T-002 — Record the unmodified baseline and document local development

**Status:** Complete
**Completed:** 2026-12-09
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

### Closure — 2026-12-09

**Outcome:** Dependencies install from the lockfile; lint, build and `web-ext lint` pass;
the build loads in Firefox; the upstream test suite fails on its broken placeholder test.
`docs/DEVELOPMENT.md` documents setup and commands. The formatting question is settled:
`.prettierignore` excludes the project documentation (TESTING §8).

**Environment:** development workstation, Fedora, Node.js 24.22.3, pnpm 12.28.0 (installed
for the user under `~/.local`), Firefox 161. Tree identical to `ba70f248` apart from
documentation.

```text
pnpm install --frozen-lockfile: 751 packages; lockfile passes pnpm's supply-chain checks;
  5 dependencies built (@parcel/watcher, esbuild and others)
pnpm lint (eslint 8.57.1): exit 0
pnpm test (vitest 1.6.1): starts watch mode and does not exit
CI=true pnpm test: exit 1; tests/demo.spec.ts passed (1 test);
  components/__tests__/Logo.test.ts failed: cannot resolve "../Logo.vue"
pnpm build: exit 0; extension/manifest.json version 0.0.0, manifest_version 2, no add-on ID
pnpm extlint (web-ext 8.10.0): exit 0; 0 errors, 12 warnings
  (UNSAFE_VAR_ASSIGNMENT x9, ICON_SIZE_INVALID x2, DANGEROUS_EVAL x1),
  1 notice (MISSING_DATA_COLLECTION_PERMISSIONS)
web-ext run, headless temporary profile: "Installed .../extension as a temporary add-on";
  stopped after 60 s; the leftover temporary profile was deleted
prettier 3.9.6 --check . before .prettierignore: 11 documentation files plus
  pnpm-lock.yaml and pnpm-workspace.yaml; after: only the two pnpm files
```

**Review:** none required. The task changed documentation and added `.prettierignore`,
which affects only the manual formatter, not the build, lint, tests or manifest
(TESTING §7).

**Not fixed, by scope:** the failing placeholder test, the `web-ext lint` warnings and the
missing data-collection declaration are recorded as known gaps.

---

<a id="t-003"></a>

## T-003 — Triage upstream issues and pull requests at the baseline

**Status:** Complete
**Completed:** 2026-12-09
**Owner:** Researcher
**Phase:** 0
**Relevant context:** DEC-004; `docs/UPSTREAM.md`
**Risk:** Low — documentation; proposals only

### Acceptance criteria

- Every open issue (17) and pull request (1) in `neobooru/SzuruChrome` at the baseline has
  a register entry with a disposition and evidence.
- Entries that belong to `neo-scraper` rather than the extension are identified.
- Proposed tasks are listed for the maintainer's decision; none is created without it.

### Closure — 2026-12-09

**Outcome:** All 17 open issues and the 1 open pull request have a register entry in
[UPSTREAM](../UPSTREAM.md#register), with a disposition and the evidence or reason for it:
2 owned by existing fork work (#50 by IMPORT-001, #43 by T-004), 1 fixed at the baseline
(#60), 3 belonging to `neo-scraper` (#52, #61, #71), 3 to watch (#3, #69, PR #57) and 9
feature requests.

**Method:** the open lists were read from GitHub on 2026-12-09; none was opened or closed
after the baseline, so the set equals the set at `ba70f248`. Each claim was checked against
the baseline source and, for scraping behavior, against the pinned `neo-scraper` 0.11.1
package (the latest release). Nothing was run against the live sites, so entries about
site behavior say "unverified" where the code alone cannot settle them.

**Proposed tasks:** none. No item is both a confirmed defect in the extension and outside
existing work. PR #57 (popup links in private windows, #3) is recorded as an input to the
IMPORT-001 fix design, which reworks the same result links.

**Register vocabulary:** the dispositions **Proposed**, **Feature** and **Support** were
added so that a feature request or a question is not recorded as a declined item; a
decline is the maintainer's decision.

**Review:** none required; the task changed documentation only (TESTING §7).

---

<a id="t-004"></a>

## T-004 — Replace the upstream CI workflow and enable Actions

**Status:** Complete
**Completed:** 2026-12-10
**Owner:** Implementer
**Phase:** 0
**Depends on:** T-002
**Relevant context:** ARCHITECTURE §6; DEC-001; REQ-033; upstream issue #43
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

### Closure — 2026-12-10

**Outcome:** upstream's signing workflow, its GitVersion setup and `GitVersion.yml` are
removed, and `.github/workflows/ci.yaml` installs from the lockfile, lints, tests, builds,
runs `web-ext lint` and uploads the unsigned `extension/` directory for 14 days. It has
read-only repository access, uses no secrets, sets no add-on ID and pins actions to commit
hashes. GitVersion's removal is [DEC-005](DECISIONS.md#dec-005). Upstream's failing test
for a nonexistent `Logo.vue` is removed. Actions is enabled on the fork with only
GitHub-owned actions and `pnpm/action-setup` allowed and commit pinning required; the
default workflow token is read-only and cannot approve pull requests.

**Reviewed range:** `136df01..30f13b3`. Independent review by Codex in a fresh session,
one round, approved at `30f13b3` ([reviews/T-004.md](reviews/T-004.md)).

**First run on the fork:**
[run 48443711844](https://github.com/kottmans/nekomaru-importer/actions/runs/48443711844),
manual dispatch on `99cc9fb`, successful: lint, tests, build and `web-ext lint` (0 errors,
12 warnings, the baseline); artifact `nekomaru-importer-unsigned`, 409,688 bytes, expiring
2026-12-24.

**Limits carried forward:** the artifact is unsigned, so Firefox loads it only temporarily
until signed releases in Phase 5; the `web-ext lint` warnings and missing data-collection
declaration remain known gaps.
