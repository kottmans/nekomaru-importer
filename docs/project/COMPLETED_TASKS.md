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
