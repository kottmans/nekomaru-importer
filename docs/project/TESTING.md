# TESTING.md — Nekomaru Importer

**Purpose:** Required checks, test conventions and the review policy.
**Owner:** Reviewer (policy); Implementer (adds checks a change introduces)
**Last updated:** 2026-12-09
**Update when:** A check, command, gate or review rule changes, or a known gap is found
or closed.

<a id="required-checks"></a>

## 1. Required checks by change type

| Change | Required |
|---|---|
| Documentation only (Markdown, comments) that no build reads | Relative links and anchors resolve; no private data in the diff. No test run. |
| Source code | Lint, tests and production build (§2); the affected flows checked in Firefox (§5). New behavior has new tests. |
| Manifest or permissions | All of the above, `web-ext lint`, and a security-focused review. |
| Dependencies or build configuration | Clean install from the lockfile, lint, tests, build, `web-ext lint`. |
| CI | A workflow run on the fork. |
| Anything heading for a signed build | Everything above and the release gate (§6). |

Report what actually ran, its result and its limits. A check that could not run is
reported as not run, never as passed.

<a id="commands"></a>

## 2. Commands

From the repository root, using the scripts in `package.json`. Verified results at the
baseline are recorded with [T-002](COMPLETED_TASKS.md#t-002); setup is in
[DEVELOPMENT](../DEVELOPMENT.md).

```bash
pnpm install --frozen-lockfile
pnpm lint          # eslint
CI=true pnpm test  # vitest, one run (plain `pnpm test` starts watch mode)
pnpm build         # production build into extension/
pnpm extlint       # web-ext lint on extension/
pnpm start:firefox # web-ext run: temporary profile, discarded on exit
pnpm e2e:firefox --credentials <dev credentials>  # headless Firefox against the dev instance
pnpm exec prettier --check .   # formatting of code; documentation is excluded
```

Unattended load check (headless, no window): see DEVELOPMENT, Loading the extension.

<a id="test-conventions"></a>

## 3. Test conventions

- Unit and component tests use vitest with jsdom and `@vue/test-utils`.
- Tests never contact a real szurubooru instance or third-party site. The instance API and
  the `browser.*` extension APIs are replaced by test doubles.
- Fixtures are synthetic; no real instance URL, account or token.

<a id="mocking"></a>

## 4. Mocking policy

Mock at boundaries: HTTP (axios and `fetch`), `browser.runtime` messaging,
`browser.storage`, `browser.notifications`, timers. Message-passing tests must cover a
receiver that is absent or destroyed, because that is a suspected cause of IMPORT-001.

<a id="manual"></a>

## 5. Manual checks in Firefox

Run the build with `pnpm start:firefox` (temporary profile) against the Nekomaru
development instance, never a production instance. For changes to import or Find Similar,
check: successful import, exact duplicate, similar posts found, no similar posts, instance
error, instance unreachable, slow response, and closing and reopening the popup while an
operation runs. Record the cases and results in the task. `pnpm e2e:firefox`
([DEVELOPMENT](../DEVELOPMENT.md#reproducing-in-firefox)) runs these cases unattended,
except "similar posts found", "no similar posts" and an unreachable instance; run it
instead of checking them by hand, and record its output.

<a id="release-gate"></a>

## 6. Release gate

Before a release is signed ([RELEASE](../RELEASE.md)), on the release commit:
- the required checks in §1, with a clean install from the lockfile;
- `pnpm e2e:firefox` against the development instance, and the cases of §5 it does not
  run, by hand;
- the maintainer's approval to release.

The release workflow then repeats the install, lint, tests, build and `web-ext lint` with
the release's settings, and `pnpm release:check` refuses a build that is not that release.
After signing: the signed `.xpi` installs in release Firefox beside upstream
SzuruChrome, Firefox shows the declared data for consent, and an import and a Find
Similar against the maintainer's instance succeed.

<a id="review-policy"></a>

## 7. Review policy

**When.** An independent formal review is required for: every task that changes behavior,
build, CI, the manifest or dependencies, before it closes and before it is pushed; the
project definition (T-001); and any change the maintainer asks to have reviewed. Changes
to permissions, credential handling, storage or messaging name security as an explicit
review focus.

**Independence.** The Reviewer is a different agent from the one that did the work, in a
fresh session, or the maintainer. The Reviewer inspects the exact base and head commits
against requirements, decisions, architecture, the task's acceptance criteria and this
file, and does not accept the implementer's explanation as evidence.

**Review request.** The implementer's request states: task ID and acceptance criteria;
exact base and head commits; the original problem and root cause if established; summary
of changes and files; decisions made; tests added; checks run with actual results; known
limitations; security, compatibility and packaging implications; and areas to examine
closely. The request itself is transient and is not committed.

**Severity**, by consequence if shipped:

- **Critical** — irreversible harm: data loss, a breached security or privacy boundary,
  exposed credentials, a licence violation, or silently wrong results (for example
  reporting an import that did not happen).
- **High** — functionality the task exists to deliver is broken; a requirement or
  acceptance criterion is not met; an architecture invariant is violated.
- **Medium** — a correctness or robustness gap with a narrow trigger or a workaround,
  including a check that does not check what it claims to.
- **Low** — quality, clarity, maintainability, or test strength where behavior is correct.
- **Note** — context requesting no change.

**Blocking.** Critical always blocks and cannot be accepted as risk by an agent. High
blocks; downgrading needs a stated reason and the maintainer's approval. Medium blocks when
it violates an acceptance criterion, required check, architecture invariant, security
boundary, data-integrity rule or observable correctness. Low and Note do not block.

**Verdicts:** Approved · Approved with follow-ups (only when scheduled work survives the
task-creation threshold) · Changes requested · Blocked (needs a maintainer decision).

**Finding status:** Open · Resolved · Accepted Risk (maintainer only; never Critical) ·
Won't Fix (maintainer only for a valid finding; never Critical) · Superseded.

**Convergence.** One initial comprehensive review and one focused re-review of the
corrections. If only Medium-or-lower blocking findings remain after that, stop and ask the
maintainer to authorize another pass, accept the risk, change scope or schedule a
follow-up. Critical and High findings continue through focused correction and
re-verification until resolved or decided by the maintainer.

**Task-creation threshold.** A finding becomes a new task only when it is independently
actionable, worth scheduling, and has clear acceptance criteria and priority. Otherwise it
is fixed within the task, folded into existing work, recorded as a Note, or given an
explicit maintainer disposition.

**Records.** One file per reviewed task at `docs/project/reviews/T-###.md`, created at the
first review and holding every round, with stable finding IDs. `docs/project/REVIEWS.md`
indexes them and is created with the first record. Each round names the actual reviewer
and mode, the exact base and head, the verdict, findings, checks run and limits. Human
acceptance is recorded separately and only when it occurred.

<a id="evidence-formatting"></a>

## 8. Captured evidence

Captured command output and transcripts use plain `text` fences and are never reformatted.
`.prettierignore` excludes the project documentation (AGENTS, README, SECURITY,
`docs/UPSTREAM.md`, `docs/DEVELOPMENT.md` and `docs/project/`, including reviewer-owned
review records) from prettier; source code and every other file stay under it. New
documentation files are added to `.prettierignore` in the change that creates them.

Verified 2026-12-09 with prettier 3.9.6 (T-002): with the exclusion, `prettier --check .`
flags only upstream's `pnpm-lock.yaml` and `pnpm-workspace.yaml`; a deliberately
misformatted TypeScript file is still flagged; an excluded document is skipped even when
named explicitly.

<a id="known-gaps"></a>

## 9. Known gaps

- Unit tests cover the tag-category step, tag import, attribution, logging, the
  background upload and search handlers and the operation registry (T-006 to T-011); the
  popup and options components have no tests. At the baseline a component test imported a missing `Logo.vue` and failed; T-004
  removed it, because it tested nothing that exists.
- `web-ext lint` at the baseline: 0 errors, 12 warnings (9 unsafe `innerHTML`
  assignments, 2 icon sizes, 1 use of eval) and 1 notice: the manifest lacks the
  `data_collection_permissions` declaration Mozilla expects for new extensions, needed
  before signing (Phase 5).
- prettier flags upstream's `pnpm-lock.yaml` and `pnpm-workspace.yaml`; they are left as
  upstream has them.
- The popup and options components and the API client's HTTP layer have no unit tests;
  the background page's operations, the registry and the error classification do
  (T-011), and the Firefox harness covers the popup end to end, but not in CI.
- CI (`.github/workflows/ci.yaml`) runs lint, tests, the build and `web-ext lint`. The
  Firefox harness needs Firefox and a running development instance, so it runs locally.
