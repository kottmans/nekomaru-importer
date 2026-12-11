# REQUIREMENTS.md — Nekomaru Importer

**Purpose:** What the extension must do, for whom, and within which constraints.
**Owner:** Planner · **Maintainer:** Sean Kottman
**Last updated:** 2026-12-09
**Update when:** Scope, a requirement, an acceptance criterion or a constraint changes.

How the extension meets these requirements is in [ARCHITECTURE](ARCHITECTURE.md); why a
direction was chosen is in [DECISIONS](DECISIONS.md).

<a id="req-provenance"></a>

**Provenance.** Each requirement names its source. **Brief** means the maintainer's
project brief of 2026-12-09. **Planner** means an elaboration proposed while writing this
file that the maintainer has not yet accepted one by one; it is the working definition
until then.

<a id="req-product"></a>

## 1. Product

A Firefox extension that, from the page the user is viewing, finds the media and its tags,
checks a szurubooru instance for an exact duplicate and similar posts, and imports the
media with its metadata. Its user is the maintainer of a szurubooru instance or one of its
invited users, signed in with a user name and API token.

**Problem.** In the installed upstream version (0.14.1), imports succeed but the visible
feedback often fails: no confirmation after an import, no result from Find Similar, missing
duplicate warnings. The user cannot tell success from failure or a duplicate without
reloading the instance. The behavior predates any access-proxy change on the instance and
matches upstream issue #50; its cause has not been reproduced.

<a id="req-baseline"></a>

## 2. Preserved behavior

| ID | Requirement | Source |
|---|---|---|
| REQ-001 | Existing functionality keeps working: site scraping, tag and pool editing, import as URL or as content, merge into an existing post, multiple instances, options. | Brief |
| REQ-002 | Firefox stays fully supported. | Brief |

<a id="req-feedback"></a>

## 3. Reliable feedback — workstream IMPORT-001, phase 1

| ID | Requirement | Source |
|---|---|---|
| REQ-010 | A successful import always produces a confirmation that links to the created post. | Brief |
| REQ-011 | An exact duplicate is clearly identified, with a link to the existing post. | Brief |
| REQ-012 | Find Similar always ends in one of: results, an explicit "no similar posts" message, or an actionable error. | Brief |
| REQ-013 | A failed request never disappears silently; the error says what failed in terms the user can act on. | Brief |
| REQ-014 | An operation in progress shows that it is pending. | Brief |
| REQ-015 | When an outcome cannot be determined (for example a lost response), the extension says the outcome is unknown rather than reporting success or failure. | Brief |
| REQ-016 | Feedback shown inside the popup and desktop notifications are distinct; each behaves as configured, and the popup does not depend on notifications. | Brief |
| REQ-017 | Closing and reopening the popup does not lose the result of a tracked operation. | Brief |
| REQ-018 | Automated regression tests cover the original failure scenarios once they are reproduced. | Brief |

<a id="req-tags"></a>

## 3a. Tag import

| ID | Requirement | Source |
|---|---|---|
| REQ-020 | Every scraped tag is imported, and each tag's type at the source becomes its category on the instance when the instance has a category of that name, whatever the instance's default category is called. A tag that already has a non-default category is never changed. | Maintainer (2026-12-10) |
| REQ-021 | Tag import works as the instance's own import of submitted links does: the same category rule, Danbooru's naming with the instance's aliases, and the same setting to enable or disable it (nekomaru REQ-030 to REQ-032). | Maintainer (2026-12-10) |
| REQ-022 | Against an instance that does not offer this, the extension applies REQ-020 itself, under an option of its own that enables or disables carrying tag types over. | Planner |

<a id="req-history"></a>

## 4. Operation history and import improvements — IMPORT-001, phase 2

Scoped by the maintainer on 2026-12-10 ([DEC-008](DECISIONS.md#dec-008)).

| ID | Requirement | Source |
|---|---|---|
| REQ-023 | The result of each import and search survives a browser restart and an add-on reload: its state (such as imported, exact duplicate, failed or outcome unknown) and its link to the created or existing post. | Brief; maintainer (2026-12-10) |
| REQ-024 | The user can see recent operations with those states and links, and can clear the history. | Brief; maintainer (2026-12-10) |
| REQ-025 | History is kept in extension storage and never contains passwords, tokens, media contents or sensitive diagnostics. | Brief |
| REQ-026 | An upload is never retried automatically when the first attempt may already have created a post. A retry the user starts first checks whether the post exists, and links to it instead of uploading again. | Brief; maintainer (2026-12-10) |
| REQ-027 | The user can choose or correct which image on the page is imported, including when the page reader picked the wrong one or missed one. | Maintainer (2026-12-10; upstream #14) |

**Not committed.** From the brief: progress where feasible, similarity thumbnails in the
history, batch queues, and configurable desktop notifications. From the
[feature candidates](../UPSTREAM.md#feature-candidates): importing several tabs at once
and keyboard shortcuts (both need new permissions, NFR-004), an icon of the fork's own,
importing a whole pool, ugoira animations, and reverse search through SauceNAO.

<a id="req-packaging"></a>

## 5. Packaging and distribution

| ID | Requirement | Source |
|---|---|---|
| REQ-030 | The extension installs permanently in standard release Firefox without disabling signing protections, through Mozilla unlisted signing. | Brief |
| REQ-031 | The fork has its own add-on ID, so it can be installed beside upstream SzuruChrome. | Brief |
| REQ-032 | Development builds can be loaded temporarily for testing. | Brief |
| REQ-033 | Releases are versioned, built automatically and accompanied by release notes. | Brief |
| REQ-034 | The first release prioritizes reliability over rebranding or new features. | Brief |

<a id="req-nfr"></a>

## 6. Non-functional requirements

| ID | Requirement | Source |
|---|---|---|
| NFR-001 | Changes are minimal and maintainable and follow upstream conventions, so that upstream fixes can still be merged. | Brief |
| NFR-002 | No new dependency without a stated reason. | Brief |
| NFR-003 | Every network request has a bounded wait, after which the operation reports failure or unknown outcome. | Planner |
| NFR-004 | No new manifest permission without a stated reason and a security-focused review. | Planner |

<a id="req-environments"></a>

## 7. Supported environments

- **Firefox desktop**, current release, is the target; the manifest's minimum (113) is
  kept unless a change requires raising it. Source: Brief; minimum version Planner.
- **Firefox for Android** is declared by upstream's manifest; it is not a target but is
  not broken deliberately. Source: Planner.
- **Chromium browsers** are possible future scope only; they would need a Manifest V3
  port. Source: Brief.

<a id="req-exclusions"></a>

## 8. Out of scope

- Any change to a szurubooru instance's access controls or access proxy. Source: Brief.
- A Chromium or Manifest V3 port. Source: Brief.
- Rebranding beyond what the unique add-on ID and listing require. Source: Brief.
- Server behavior, which belongs to the instance (for Nekomaru, the `nekomaru`
  repository). Source: Planner.

<a id="req-open"></a>

## 9. Open questions

- The add-on ID format and the Mozilla account used for signing; decided before the first
  signed build.
- Whether scraping defects found during IMPORT-001 belong in this repository or in the
  `neo-scraper` package.
