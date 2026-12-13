# DECISIONS.md — Nekomaru Importer

**Purpose:** Durable product and technical decisions, with their reasons.
**Owner:** Planner · **Maintainer:** Sean Kottman
**Last updated:** 2026-12-13
**Update when:** A qualifying decision is accepted, amended, rejected or superseded.

Entries are dated records. Amend one with a new dated subsection; do not rewrite it. Look
up current behavior in [REQUIREMENTS](REQUIREMENTS.md) and [ARCHITECTURE](ARCHITECTURE.md);
this file explains why. Under [AGENTS §5](../../AGENTS.md#ni-authority), requirements govern
over a decision, and a decision governs over the architecture.

Statuses: Proposed · Accepted · Rejected · Deprecated · Superseded.
Prefixes: `DOC-` documentation system · `DEC-` repository and workflow · `PRD-` product ·
`ARC-` architecture · `SEC-` security · `REL-` release.

<a id="index"></a>

## Effective-decision index

Current navigation, maintained by the Planner.

| ID | Subject | Status | Amendments |
|---|---|---|---|
| [DOC-001](#doc-001) | Documentation convention: Standard profile, installed application | Accepted | — |
| [DEC-001](#dec-001) | Public GitHub fork named `nekomaru-importer` | Accepted | [DEC-006](#dec-006) |
| [DEC-002](#dec-002) | Baseline is upstream v0.14.1, `ba70f248` | Accepted | — |
| [DEC-003](#dec-003) | Serial work on `main`; review by exact commit range | Accepted | [DEC-006](#dec-006) |
| [DEC-004](#dec-004) | Track upstream in `docs/UPSTREAM.md`; merge, never rebase | Accepted | [DEC-006](#dec-006) |
| [DEC-005](#dec-005) | No GitVersion; versioning is chosen with the Phase 5 release | Accepted | — |
| [DEC-006](#dec-006) | The fork is self-contained; nothing is offered upstream | Accepted | — |
| [DEC-007](#dec-007) | Operation state in the background page, with deadlines | Accepted | — |
| [DEC-008](#dec-008) | Phase 4 scope: persistent history, safe retry, choosing the image | Accepted | — |
| [DEC-009](#dec-009) | History in `storage.local`, reduced to safe fields; retry checks content, then source | Accepted | [2026-12-11](#dec-009-amendment-1), [2026-12-11](#dec-009-amendment-2) |
| [DEC-010](#dec-010) | Releases: semantic versions from `package.json`, signed unlisted by a tag's workflow | Accepted | [2026-12-12](#dec-010-amendment-1) |

<a id="provenance-2026-12-09"></a>

## Provenance record — 2026-12-09

**Chosen by the maintainer:** forking the extension rather than waiting for upstream;
public GitHub forks under the maintainer's personal account, chosen over private
standalone repositories after the alternatives were explained (`DEC-001`); the name
`nekomaru-importer`; following the shared project standard with accommodations for forks
(`DOC-001`); deferring the add-on ID until the first signed build.

**Accepted by the maintainer as part of the Phase 0 plan**, which the Planner presented
in full: `main` as integration branch and serial work with commit-range review
(`DEC-003`), superseding the per-workstream branches in the project brief; tracking
upstream issues in `docs/UPSTREAM.md` (`DEC-004`); keeping GitHub Issues off in the fork.

**From the project brief:** the installed version is 0.14.1, which fixes the baseline in
`DEC-002`.

**Still the Planner's elaboration, not put to the maintainer one by one:** the choice of
the Standard profile without the web companion; the role table in AGENTS §3; the document
deferrals; requirements marked "Planner" in [REQUIREMENTS](REQUIREMENTS.md#req-provenance);
the phase and task breakdown. These are the working definition.

---

<a id="doc-001"></a>

## DOC-001 — Adopt the shared documentation convention, Standard profile

**Status:** Accepted · **Date:** 2026-12-09

```text
Source: https://github.com/kottmans/project-standards (private repository)
Revision: 2026-09-08.5
Source commit: fbc46867bcb80a047e02fd3b5d8dea7bfec86131
Convention: https://github.com/kottmans/project-standards/blob/fbc46867bcb80a047e02fd3b5d8dea7bfec86131/CONVENTION.md
Profile: Standard. Delivery target: installed application (browser extension). SECURITY.md added.
Companion: None
```

The source is private, so the commit ID is what identifies the adopted revision to a
reader who cannot open it. This repository's own documents carry every rule needed for
routine work.

**Why no web companion.** The web profile is written for websites and web applications:
routes, URLs, discoverability, hosting and deployment. A browser extension has none of
those; its concerns are packaging, signing, permissions, updates and local persistence,
which the base convention's installed-application target covers. The base rule of one
commit per task therefore applies.

**Risk modifiers:** holds a user's API token; host permission for every site and a
content script on every page; depends on third-party sites and the `neo-scraper` package;
distribution requires signing.

**Deviations, all caused by this being a fork:**

- Upstream-owned files stay where upstream keeps them: `LICENSE`, `docs/design/`,
  `docs/screenshots/`, the source layout and the lint, format and TypeScript configuration.
  Nekomaru Importer documentation is added under `docs/` beside them.
- The README is replaced with a Nekomaru Importer README that credits upstream.
- Upstream history before the baseline commit keeps its own commit format.
- `docs/UPSTREAM.md` is added beyond the starter set. Subject: the upstream relationship,
  sync procedure and the register of evaluated upstream issues and pull requests. Owner:
  Planner, with the Researcher maintaining the register. Update trigger: every upstream
  sync or triage.
- The workstream ID from the project brief (`IMPORT-001`) is kept as a workstream label;
  individual tasks use `T-###`.
- GitHub Issues are disabled in the fork; `TASKS.md` is the only work queue.
- No published roadmap is kept yet; the implementation plan and tasks are short enough to
  read directly. One will be published when a phase has enough tasks to need it.

**Deferrals.** These documents are created by the work that gives them a subject:
`docs/DEVELOPMENT.md` (`T-002`); `REVIEWS.md` and `reviews/` (first formal review);
`COMPLETED_TASKS.md` (first closed task); `CHANGELOG.md` (first user-visible change);
`docs/UX_SPEC.md` (when operation-history design starts); `docs/RELEASE.md` (first signed
release); `CONTRIBUTING.md` (public release); `PROMPTS.md` (only if a repeated workflow
needs it). Release Manager and Coordinator / Integrator roles are not defined, and
parallel work is not open.

---

<a id="dec-001"></a>

## DEC-001 — Public GitHub fork named `nekomaru-importer`

**Status:** Accepted · **Date:** 2026-12-09

### Context

The maintainer wants a reliable version of SzuruChrome for their instance, may release it
publicly later, and wants to be able to contribute fixes upstream.

### Decision

Fork `neobooru/SzuruChrome` on GitHub as `kottmans/nekomaru-importer`, public, keeping the
upstream repository as the `upstream` remote.

### Rationale

A GitHub fork keeps attribution visible and makes upstream contributions direct; the MIT
licence permits redistribution with the notice preserved. A distinct name avoids confusion
with upstream's own published extension once this one is signed and installed beside it.

### Alternatives considered

- A private standalone repository: GitHub does not allow private forks of public
  repositories, and contributing upstream would need a second repository.
- Keeping the name SzuruChrome: confusing next to upstream's signed releases.

### Consequences

- Everything committed is public permanently; no instance details are committed.
- Fork defaults to change: Actions disabled until `T-004`; Issues disabled (`DOC-001`).
- A unique add-on ID is required before the first signed build (REQ-031).

---

<a id="dec-002"></a>

## DEC-002 — Baseline is upstream v0.14.1, `ba70f248`

**Status:** Accepted · **Date:** 2026-12-09

### Decision

The baseline is `ba70f24805ad779fa6c01dc92e27da3539d2e66b`, tagged `v0.14.1` upstream and
equal to upstream `master` at fork time. The installed version the problem was observed in
is 0.14.1. `main` started at this commit.

### Consequences

Upstream changes after this commit enter only through a sync task (`DEC-004`).

---

<a id="dec-003"></a>

## DEC-003 — Serial work on `main`; review by exact commit range

**Status:** Accepted · **Date:** 2026-12-09

### Context

The project brief proposed one branch per workstream with review before merge. The shared
standard makes serial work on the integration branch the default for a personal project,
with reproducible review boundaries given by exact commits.

### Decision

Work happens serially on `main`, one commit per task. Each task records a review base; the
Reviewer inspects the exact base and head commits in a fresh session. Commits stay local
until the review and the maintainer's approval, then are pushed. Branches are used only with
a concrete need and the maintainer's agreement; fixes offered upstream, branched from
`upstream/master`, are the standing case.

### Rationale

Review needs a fixed change boundary, not a branch, and the reviewer runs on the same
workstation. A branch for an upstream contribution is required because an upstream pull
request must not carry fork-specific changes.

---

<a id="dec-004"></a>

## DEC-004 — Track upstream in `docs/UPSTREAM.md`; merge, never rebase

**Status:** Accepted · **Date:** 2026-12-09

### Decision

`docs/UPSTREAM.md` records the baseline, the sync procedure and a register of every
evaluated upstream issue and pull request (17 and 1 at the baseline) with a disposition.
Actionable entries become `T-###` tasks only under the task-creation threshold, and the
maintainer decides scope. Upstream changes are merged into `main` by merge commit in a
dedicated task; `main` is never rebased.

<a id="dec-005"></a>

## DEC-005 — No GitVersion; versioning is chosen with the Phase 5 release

**Status:** Accepted · **Date:** 2026-12-09 · **Source:** Planner, under the maintainer's
delegation of pending decisions

### Context

Upstream's workflow computed `VITE_SZ_VERSION` with GitVersion, which needs a .NET SDK and
an action pinned to an unmaintained major version, configured by `GitVersion.yml`. T-004
asked whether it stays.

### Decision

Remove GitVersion and its configuration. Builds take their version from `package.json`
(`0.0.0`) until the release versioning scheme is chosen with the signed release in Phase 5
(REQ-033), which may set `VITE_SZ_VERSION` from a tag or another source.

### Rationale

Unsigned CI builds are for testing and need no meaningful version. Keeping GitVersion would
add a .NET toolchain and a third-party action to every run for a value nothing uses yet,
and the scheme is better chosen together with the add-on ID and signing.

---

<a id="dec-006"></a>

## DEC-006 — The fork is self-contained; nothing is offered upstream

**Status:** Accepted · **Date:** 2026-12-09 · **Source:** Maintainer instruction,
2026-12-09

### Context

[DEC-001](#dec-001), [DEC-003](#dec-003) and [DEC-004](#dec-004) assumed that fixes useful
to other users might be offered to the upstream project, and the first such offer was
prepared for [T-007](COMPLETED_TASKS.md#t-007). The maintainer declined it: Nekomaru Importer is a fork maintained for its
own use, not a continuation of the upstream project.

### Decision

Nothing is offered upstream: no pull requests, patches or issues. The repository stays a
public GitHub fork, and the `upstream` remote stays fetch-only, used only to take upstream
changes in under [DEC-004](#dec-004)'s sync procedure.

### Consequences

- Amends DEC-001: contributing upstream is no longer part of its rationale.
- Amends DEC-003: there are no upstream contribution branches, so branches need a
  concrete need and the maintainer's agreement, with no standing case.
- Amends DEC-004: fixes are not offered upstream.
- Small, local diffs to upstream files still matter, because they keep upstream merges
  cheap.

---

<a id="dec-007"></a>

## DEC-007 — Operation state in the background page, with deadlines

**Status:** Accepted · **Date:** 2026-12-10 · **Source:** Implementer, under the
maintainer's delegation of pending decisions ([T-010](COMPLETED_TASKS.md#t-010))

### Context

T-005 confirmed why the popup loses or never shows results: the outcome exists only as a
broadcast to whatever popup is open and is matched by an ID that changes on every scrape;
Find Similar runs inside the popup; requests have no deadline; a pool failure after
creation fails the whole upload; and error objects are shown as `[object Object]`.

### Decision

Adopt the design in ARCHITECTURE [§3a](ARCHITECTURE.md#arch-feedback-design): an in-memory,
bounded operation registry in the background page keyed by page and content URL; the popup
reads it on opening and applies updates by key; Find Similar and content staging run in the
background; every request has a deadline, and a post creation without an answer is an
unknown outcome; steps after creation never fail the upload; errors are shown as text.

### Rationale

The background page outlives the popup, so it is the only place where an operation can
finish and be found again without new storage. A key from the page and content URLs is the
same on every scrape of a page, unlike the random ID. Keeping the registry in memory meets
REQ-017 for the popup's lifetime without deciding Phase 4's persistent history now, and
`storage.session` is not available in every supported Firefox (113 and later). Reporting
an unanswered post creation as unknown, not failed, follows REQ-015: the post may exist.

### Alternatives considered

- **Keep results in the popup and persist them in `storage.local`.** Survives a restart,
  but leaves Find Similar cancelled by closing the popup and needs cleanup rules that
  belong to Phase 4's history.
- **Only add timeouts.** Ends the endless spinners but loses every result when the popup
  closes, the most common symptom.

---

<a id="dec-008"></a>

## DEC-008 — Phase 4 scope: persistent history, safe retry, choosing the image

**Status:** Accepted · **Date:** 2026-12-10 · **Source:** Maintainer, choosing from the
Planner's options in conversation on 2026-12-10

### Context

Phase 2 keeps operation results in the background page's memory
([DEC-007](#dec-007)), so a browser restart or an add-on reload during an import loses
its result. REQUIREMENTS §4 listed history features as considered, not committed, and the
[register](../UPSTREAM.md#feature-candidates) holds eight feature candidates.

### Decision

**In scope:**
- History that survives a browser restart and an add-on reload, which the user can read
  and clear (REQ-023 to REQ-025).
- A retry that first checks for an existing post, and no automatic retry after an
  attempt that may have created one (REQ-026).
- Choosing or correcting the image to import (REQ-027; upstream #14).

**Left out:** importing several tabs at once and keyboard shortcuts, an icon of the
fork's own, and the brief's batch queues, progress display, similarity thumbnails and
notification settings. They stay candidates.

### Consequences

- History moves from memory to extension storage, so what is stored has to be designed
  against REQ-025 first (T-012): no tokens, passwords, media contents or sensitive
  diagnostics.
- No new permission is requested. Multi-tab import and shortcuts would need a permission
  review (NFR-004), which is one reason they are left out.
- Choosing the image also works around page reader misses, such as upstream #52 and #61,
  without changing the `neo-scraper` package.
- The server side of Phase 4 is scoped separately in the `nekomaru` repository.

---

<a id="dec-009"></a>

## DEC-009 — History in `storage.local`, reduced to safe fields; retry checks content, then source

**Status:** Accepted · **Date:** 2026-12-11 · **Source:** Planner, under the maintainer's
delegation of pending decisions (T-012)

### Context

REQ-023 to REQ-026 need results that outlive a restart and a retry that cannot create a
second post. The registry of [DEC-007](#dec-007) is in memory. It holds the staged token
and every URL fetched for it, which REQ-025 keeps out of storage.

### Decision

The design is [ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design).
- **Where:** a separate history in `browser.storage.local`, written only by the
  background page.
- **What:** a reduced entry per instance and post. The post is matched by a hash of its
  key, and the page URL is stored without sensitive-looking parameters. Errors are
  stored only as a safe description.
- **Never stored:** the content URL, tokens, fetched URLs, media, tags and error objects.
- **Limits:** 100 entries and 30 days, cleared from the History page or with the
  instance.
- **After a restart:** an unfinished import becomes "outcome unknown", and an unfinished
  search "interrupted".
- **Retry:** only when the user asks. The background page checks for the post by
  content (reverse search), then by source. It uploads directly only when neither check
  finds a post and the content check worked; otherwise the user confirms first.

### Alternatives considered

- **Persist the whole registry.** Rejected: it would store the staged token and the
  fetched URLs.
- **`storage.sync`.** Rejected: it would send browsing history to the Firefox account's
  servers.
- **`storage.session`.** Rejected: it does not survive a restart, and needs Firefox 115.
- **Checking only by content.** Rejected: the instance may store a converted file whose
  checksum differs, and the content may no longer be reachable.
- **Retrying automatically when a check finds nothing.** Rejected by REQ-026: an
  "unknown" outcome is resolved only by the user's action.

### Consequences

- A popup reopened on a page after a restart shows its last result, but stages the file
  again for a new import, because no token is stored.
- The history view cannot upload by itself; it links to the page, where the popup has
  what an upload needs.
- No new permission (NFR-004).

<a id="dec-009-amendment-1"></a>

### Amendment — 2026-12-11, after review round 1

[Review round 1](reviews/T-012.md#round-1) found that the first design let unchecked
text into storage ([T-012-F001](reviews/T-012.md#t-012-f001)): a free-form title, a page
address whose path and ordinary-looking parameters were kept, and error text reduced by
patterns. A page address could also be the address the content was fetched from. It also
found no rule that the start of an import be stored before the post can be created
([T-012-F002](reviews/T-012.md#t-012-f002)).

**Decision, amended** (details in [ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design)):
- **Only checked values cross into storage.** Hashes, states, post IDs and distances are
  checked as values of their kind. The site is a name from the page readers' fixed list.
  Notes come from a fixed list with the extension's own text. No title or error text is
  stored.
- **The page link has a known provenance.** It is kept only for a page a named engine
  read, never when it is an address the content was fetched from, and only rebuilt from
  parts that pass a narrow grammar. Otherwise the entry keeps no link.
- **Older entries are rewritten** with their outcome only, as soon as the history is read.
- **The start comes first.** An import's `uploading` entry is in storage before the file is
  staged or the post can be created. If it cannot be written, the import does not start,
  and the popup says why.
- **One queue** orders every change to the history, including clearing and the removal of
  an instance's entries. A failed clear is reported and keeps the entries.
- **The retry's source search** uses only addresses that may be sent as a source
  (T-008), and keeps posts found before a failed search.

**Alternatives considered.**
- **Stronger patterns for secrets.** Rejected: a pattern cannot tell a secret in free text
  from ordinary words, which is the finding itself.
- **Starting the import anyway when the start cannot be stored,** with a warning.
  Rejected: a restart could then lose the unknown outcome, and REQ-026 depends on it.

**Consequences.**
- After a restart, a failure shows only "The import failed." Its reason was shown in the
  popup at the time, but is not kept.
- An entry made on a page the generic reader handled has no link, only "A page the history
  does not keep".

<a id="dec-009-amendment-2"></a>

### Amendment — 2026-12-11, after review round 2

[Review round 2](reviews/T-012.md#round-2) found that the page link could still keep
values an outside party chose ([T-012-F001](reviews/T-012.md#t-012-f001)). A named reader
takes the page address from the browser, so the reader's name does not make its parts
safe, and the narrow grammar kept short opaque values in the path and in allowed query
parameters. The comparison with fetched addresses could not help when the fetch chain was
incomplete. [T-013 round 2](reviews/T-013.md#round-2) found the same about the retry's
source search ([T-013-F004](reviews/T-013.md#t-013-f004)).

**Decision, amended** (details in [ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design)):
- **The page link is rebuilt from a site's host and a post number only,** for the sites
  in a fixed table, each with its exact hosts and its post page's form. Any other page
  has no link. Entries already stored are read under the same rule and rewritten.
- **The retry's source search** carries that link, and other addresses only when every
  address the content was fetched from is known: content mode, staged in this retry,
  every redirect seen. Not in URL mode, and not after a failed staging.
- **Storage acknowledges each import's own start,** and an unreadable history is never
  written over.

**Alternatives considered.**
- **A narrower grammar.** Rejected: any grammar that keeps a part of the address chosen by
  the link's author keeps whatever that author fits into it.
- **Omitting the link for every site.** Rejected: the link to the post's page is most of
  what makes an entry recognizable, and for the listed sites it holds only public values.

**Consequences.**
- Pages of other sites, and of the listed sites in another form than their post page,
  have no link.
- A Twitter/X link names no account.
- In URL mode a retry's source search can find a post only by its page's link.

<a id="dec-010"></a>

## DEC-010 — Releases: semantic versions from `package.json`, signed unlisted by a tag's workflow

**Status:** Accepted · **Date:** 2026-12-11 · **Source:** Planner, under the maintainer's
delegation of pending decisions (defining T-017, the maintainer having asked for the
Phase 5 preparation to be done overnight). The add-on ID and the data collection
declaration below stay the maintainer's.

### Context

DEC-005 left the version scheme to the signed release. REQ-030 to REQ-033 require
unlisted signing, an add-on ID of the fork's own, and versioned, automatically built
releases with notes. Since 3 November 2025 Mozilla also requires every new add-on to
declare in its manifest what personal data it collects or transmits
(`browser_specific_settings.gecko.data_collection_permissions`), or it refuses to sign
it; Firefox shows that declaration for consent from version 140 (142 on Android).

### Decision

- **Version:** semantic versions, `MAJOR.MINOR.PATCH`, as dot-separated integers, which
  Firefox requires. `package.json`'s `version` is the only source; builds before a
  release keep `0.0.0`. The first signed release is `1.0.0`. A release is the annotated
  tag `vMAJOR.MINOR.PATCH` on `main`, equal to `package.json`'s version.
- **Signing:** Mozilla's unlisted channel, by `.github/workflows/release.yaml` for a
  release tag only, with the maintainer's addons.mozilla.org API key and secret as
  repository secrets, never in the repository. The signed `.xpi` is kept as the run's
  artifact; the maintainer attaches it to the GitHub release.
- **Release settings:** the add-on ID (`SZ_GECKO_ID`) and the data collection
  declaration (`SZ_DATA_COLLECTION`) are repository variables. A build with an ID
  declares the data collection and requires Firefox 140, or 142 on Android, so that
  Firefox asks for consent. `scripts/checkRelease.mjs` refuses to sign without either
  setting, with a version that is not the tag's, or with an unknown data type.
- **The maintainer's decisions, before the first signing:** the add-on ID, which is
  permanent once used (REQ-031), and the data collection declaration, which is a privacy
  decision and, once made, must stay in every later version.

### Rationale

A version kept in `package.json` needs no tool to compute it. Signing in the tag's
workflow keeps the credentials outside the repository and every release built the same
way. Reading the ID and the declaration from repository settings lets everything else be
built and checked before the maintainer decides them.

<a id="dec-010-amendment-1"></a>

### Amendment — 2026-12-12: where the credentials live, and what is checked before signing

From T-017's first review (T-017-F001 to F004). It replaces the decision's "as repository
secrets", and adds:
- **Credentials:** the addons.mozilla.org API key and secret are secrets of the
  environment `release` only. A repository secret could be read by any workflow of the
  repository, outside the environment's approval. The release workflow refuses to run
  when either is a repository secret.
- **Protections the workflow requires:** the environment `release` needs a reviewer's
  approval and admits only the tags `v*`. An active tag ruleset forbids moving and
  deleting release tags. A first job checks all three, and that the credentials are not
  repository secrets, before anything is built.
- **The tag at signing:** the signing job, after any wait for approval, checks that the
  tag is still the annotated tag the build checked, naming the commit being signed.
- **The approved settings:** `release:check` compares the built manifest's add-on ID and
  declaration with the repository variables, given to it separately from the build, and
  refuses any difference. A declaration must name every type for what a release
  transmits: the page's address (`browsingActivity`), the media and tags read from it
  (`websiteContent`) and the instance token (`authenticationInfo`). `none` is refused.
  Which types to declare stays the maintainer's privacy decision; this sets its minimum
  from the code.
- **Version:** each of the three numbers follows Mozilla's rules as well: no leading
  zero, at most nine digits.

**Added 2026-12-13** (T-017 round 2): the release-tag ruleset has no bypass list. GitHub
shows that list only to administrators, so the evidence is the maintainer's check with
their own credentials before each tag (RELEASE). The workflow refuses a bypass list it can
see that is not empty, and a ruleset its own token may bypass. `release:check` compares
the whole data collection declaration: a manifest with optional types, or any other key
beside the required types, is refused, since none is approved. The version must be a
string, compared strictly.
