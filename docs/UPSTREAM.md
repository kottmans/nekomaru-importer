# UPSTREAM.md — Nekomaru Importer and upstream SzuruChrome

**Purpose:** The upstream relationship: baseline, fork boundary, sync procedure and the
register of evaluated upstream issues and pull requests.
**Owner:** Planner; Researcher maintains the register
**Last updated:** 2026-12-09
**Update when:** An upstream sync, a triage pass, or a change to an entry's disposition.

<a id="upstream"></a>

## Upstream

| | |
|---|---|
| Repository | [neobooru/SzuruChrome](https://github.com/neobooru/SzuruChrome), default branch `master` |
| Licence | MIT (`LICENSE`), © 2019 neobooru |
| Baseline | `ba70f24805ad779fa6c01dc92e27da3539d2e66b`, tag `v0.14.1` (2026-11-24) ([DEC-002](project/DECISIONS.md#dec-002)) |
| Scraping library | `neo-scraper`, a separate neobooru npm package |
| Remotes | `origin` = `kottmans/nekomaru-importer`; `upstream` = `neobooru/SzuruChrome`, fetch-only |

<a id="boundary"></a>

## Fork boundary

Upstream owns `LICENSE`, `docs/design/`, `docs/screenshots/`, the source layout, the
manifest generator, and the lint, format and TypeScript configuration. The fork changes
them only where a task requires it, with small diffs. The fork owns `AGENTS.md`,
`SECURITY.md`, `README.md`, `docs/UPSTREAM.md` and `docs/project/`.
`git diff upstream/master...main` shows every change.

<a id="sync-procedure"></a>

## Sync procedure

Each sync is its own task.

1. `git fetch upstream` and review `git log main..upstream/master`.
2. Note dependency and manifest changes: `git diff main upstream/master -- package.json pnpm-lock.yaml src/manifest.ts`.
3. Merge on `main` with a merge commit (`git merge --no-ff upstream/master`); never rebase.
4. Resolve conflicts. A resolution that changes behavior is a reviewed change of its own.
5. Run the dependency checks in TESTING §1 and the manual checks in §5.
6. Record the new baseline commit here and update the register.

<a id="contributing-upstream"></a>

## Contributing upstream

Fixes useful to other SzuruChrome users, starting with the feedback problem in issue #50,
are offered upstream on a branch from `upstream/master`, with the maintainer's agreement,
containing no fork-specific change such as the add-on ID.

<a id="register"></a>

## Issue and pull-request register

Dispositions: **Fix in fork** (a task owns it) · **Adopt PR** · **Fixed at baseline** ·
**Not applicable** · **Watch** · **Declined** · **neo-scraper** (belongs to the scraping
library).

A full triage of the 17 open issues and 1 open pull request at the baseline is
[T-003](project/TASKS.md#t-003). Entries already evaluated:

| Upstream | Title | Disposition | Evidence and reason |
|---|---|---|---|
| [#50](https://github.com/neobooru/SzuruChrome/issues/50) | Upload feedback stops working randomly on Firefox | Fix in fork — IMPORT-001 (T-005 onward) | Matches the observed symptoms. The upstream maintainer suspected a slow server and had seen "Uploading…" never change; no cause was established. |
