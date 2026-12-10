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

<a id="t-009"></a>

## T-009 — Categorize tags whose names contain a percent escape

**Status:** Proposed
**Owner:** Implementer
**Phase:** 2
**Depends on:** T-007
**Relevant context:** REQ-020; [T-007-F002](reviews/T-007.md#t-007-f002), round 4
**Risk:** Low — affects only names containing a percent sign followed by two hex digits

### Scope

The category step leaves a tag such as `sample%20tag` unchanged as missing, because the
server decodes the tag path twice: Waitress forms the WSGI path, then the application
unquotes the route parameter (`server/szurubooru/rest/app.py`, upstream behavior). Decide
where to fix this, given that the same decoding probably affects the instance's own web
client (unverified): in the server (decode once), or in the extension, if it can address
such names reliably on every supported stack. Until then, report these names as
unaddressable rather than missing.

### Acceptance criteria

- A tag whose name contains a percent escape is either categorized or reported as one
  the instance cannot address, never as missing.
- A test drives the encoding and the server's path decoding together.

---

## Phase 4 — Operation history and import improvements

<a id="t-008"></a>

## T-008 — Use the instance's tag import when it offers one

**Status:** Implemented; review deferred to the maintainer's combined review
**Owner:** Implementer
**Phase:** 4
**Depends on:** T-007; nekomaru T-017 (the instance's rules, setting and additive API)
**Relevant context:** REQ-021; nekomaru REQ-030 to REQ-032
**Risk:** Medium — changes what the extension sends on upload; must stay compatible with
instances that do not offer the feature (REQ-001)

### Acceptance criteria

From nekomaru's approved design (its ARC-001 with the round 1 amendment and ARCHITECTURE
§6a, 2026-12-09):

- The extension reads `importTags` from the instance's `GET /api/info` configuration and
  acts on four cases:
  - **true:** it sends its scraped tags as `tags` with a `tagTypes` object of tag name to
    scraped type (or `null` for an unknown type), skips its own category step, and shows
    the instance's `tagImport` result: tags created, categorized, left in the default
    category, merged and rejected;
  - **false:** it sends no scraped tags and no types;
  - **absent:** the instance lacks the feature, and the extension behaves as T-007 left
    it, under its own option;
  - **the info request fails:** the extension cannot know, so it uploads without scraped
    tags or types, skips its own category step, and says so on the upload's status.
- The extension holds no type-to-category mapping of its own for an instance with the
  feature: the instance applies its `url_import.type_categories` mapping, its aliases and
  its naming to the types the extension sends.
- The same applies whether the upload sends a URL or a token.
- The extension keeps, for each post, every URL it requested or was redirected to for the
  content: the scraped content and extra content URLs and each final URL a request
  reached. Replacing `contentUrl` after a redirect never drops an earlier URL from that
  set.
- Before sending a post, the extension removes from its automatically composed `source`
  every entry that is the same URL as any in that set (scheme and host lowercased,
  default port removed, path and query equal, fragment ignored), including when the
  scraper gives the same URL as page and media. If no entry remains it sends no `source`.
  This holds for URL and token uploads and for every instance, with or without the tag
  import feature.
- When the instance answers a token with `MissingOrExpiredRequiredFileError`, the
  extension stages the content again once and retries.
- Tests with synthetic markers cover a coincident page and media URL, a multi-entry source
  holding a fetch URL, and a redirect from a marked URL to a clean one with the marked URL
  in the composed source, for both upload paths, asserting no marker in the request sent,
  and the single retry on an expired token.
- Automated tests cover the four cases through the background upload handler, including
  the result shown after creation.

### Implementation record — 2026-12-10

`src/tagImport.ts` reads `importTags` from the instance's `GET /api/info` before the post
is created and acts on the four cases: true, the extension sends its scraped tags as
`tags` with a `tagTypes` object of name to type (or `null`), skips its own category step,
and the popup shows the instance's report ("Imported tags: … created, … categorized, …
left in the default category"); false, it sends no scraped tags; absent, it categorizes
as T-007 left it, under its own option; a failed request, it sends no scraped tags, skips
its category step, and the popup says it could not check the setting. The same applies
to URL and token uploads, through `SzurubooruApi.createPost`.

**Tests:** `src/tests/tagImport.spec.ts` (5) and four cases in `src/tests/uploadPost.spec.ts`
through the background upload handler, including the report shown after creation. All 70
tests, lint, Prettier, `tsc --noEmit`, the build and `web-ext lint` (0 errors, 12 warnings,
1 notice) pass.

### Implementation record, source rules — 2026-12-10

After nekomaru's F002 design was approved, `src/attribution.ts` implements the extension's
half of its SEC-001 source rules. `ScrapedPostDetails` carries `fetchedUrls`, seeded with
the scraped content and extra content URLs, and `fetchChainIncomplete`. Every content
fetch records the URL requested and the response's final URL: the popup's HEAD request
and the download that stages a token (`SzurubooruApi.uploadTempFile`, through a callback).
Replacing `contentUrl` only adds to the set. Before `createPost`, the background handler
drops every source entry whose comparable form (`comparableUrl`: scheme and host
lowercased, the host in IDNA form, default port removed, path and query kept, fragment
dropped) matches a fetched URL; for a URL upload the content URL the server will fetch
counts as fetched. Blank entries are dropped and an empty result sends an empty source.
When the instance answers a token with `MissingOrExpiredRequiredFileError`, the handler
stages the content once more, records that fetch, and retries once.

**Accepted limit:** a browser `fetch` reports only that it was redirected and where it
ended, not the hops between. When any content fetch was redirected, the chain cannot be
established and the extension sends no automatic source for that post. Capturing each hop
with `webRequest` would lift this; it is not proposed as a task yet.

**Tests:** `src/tests/attribution.spec.ts` (9) for the comparison, the record and the
filter, and 11 cases in `src/tests/uploadPost.spec.ts` through the background handler: a
page that is also the media URL, a multi-entry source holding the fetch URL in another
spelling, a page kept when the media came from elsewhere, an incomplete chain, an earlier
URL kept after the content URL changed, the URL and token upload paths, and the expired
token (one restage and retry, a redirected restage, no loop on a second expiry, no restage
on other errors). The fetch URLs carry a synthetic `key=secret` marker. Mutation checks:
sending the source unfiltered fails 7 tests; throwing instead of retrying fails 3. All 90
tests, lint, Prettier, `tsc --noEmit`, the build and `web-ext lint` (0 errors, 12
warnings, 1 notice, the baseline) pass.

**Not verified:** a Firefox import against the development instance; the instance side of
the contract, including its own source filtering, is verified there (nekomaru T-017 and
F002).
