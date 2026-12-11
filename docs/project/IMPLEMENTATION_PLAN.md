# IMPLEMENTATION_PLAN.md — Nekomaru Importer

**Purpose:** Delivery sequence, phase goals and exit criteria.
**Owner:** Planner · **Maintainer:** Sean Kottman
**Last updated:** 2026-12-09
**Update when:** Phase scope, order, dependencies or exit criteria change.

Phase numbers follow the project brief, which covers both this repository and
[nekomaru](https://github.com/kottmans/nekomaru). Phases owned only by the companion
repository (1, URL import; 3, homepage) are omitted. Tasks are in [TASKS](TASKS.md).

<a id="phase-0"></a>

## Phase 0 — Repository and environment setup

**Goal:** A documented fork with a recorded baseline, a local build and test workflow,
known upstream problems triaged and CI that cannot sign or publish under upstream's IDs.

**Deliverables:** adoption of the documentation convention; baseline lint, test and build
results with `docs/DEVELOPMENT.md`; upstream issue register; replacement CI workflow.

**Exit criteria:**

- The unmodified lint, tests, build and `web-ext lint` have run and their results are
  recorded, and a development build loads in a temporary Firefox profile.
- The upstream register lists every open upstream issue and pull request with a
  disposition.
- Actions are enabled with a workflow that builds and tests without signing.
- The project definition has an independent review with no open blocking finding.

<a id="phase-2"></a>

## Phase 2 — Reliable feedback (IMPORT-001, phase 1)

**Goal:** Every import and similarity search ends in visible, correct feedback.

**Prerequisites:** Phase 0 complete; the Nekomaru development instance is available
(nekomaru `T-003`).

**Deliverables:** a reproduction of the missing-feedback behavior with a traced message
and request lifecycle; an approved design; the fix; automated regression tests for the
reproduced scenarios; a locally testable Firefox build.

**Exit criteria:** REQ-010 to REQ-018 are met and verified in Firefox against the
development instance, existing functionality still works, and the work has an independent
review with no open blocking finding.

<a id="phase-4"></a>

## Phase 4 — Operation history and import improvements

**Goal:** Results that survive a restart, a retry that cannot duplicate a post, and control
over which image is imported.

**Deliverables (scoped by the maintainer, 2026-12-10;
[DEC-008](DECISIONS.md#dec-008)):** a design for persistent history and safe retry
(T-012); their implementation (REQ-023 to REQ-026; T-013); choosing the image to import
(REQ-027; T-014).

**Exit criteria:** REQ-023 to REQ-027 are met and verified in Firefox against the
development instance, with no new permission requested; existing functionality still
works; and the work has an independent review with no open blocking finding.

<a id="phase-5"></a>

## Phase 5 — Signed release

**Goal:** A permanently installable, signed build in standard Firefox.

**Deliverables:** the add-on ID decision; versioning scheme; automated build and unlisted
signing with the maintainer's Mozilla credentials kept outside the repository;
`docs/RELEASE.md`; release notes and `CHANGELOG.md`.

**Exit criteria:** a signed build installs in release Firefox beside upstream SzuruChrome
and passes the release checks in TESTING.

**Phase-level risks:** signing credentials and add-on ID are permanent once used; upstream
dependencies (`primevue` is pinned to 3.45.0, `neo-scraper`) may constrain fixes.
