# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-10
**Update when:** A task is added, starts, is blocked, changes scope, or closes.

Closed tasks move to [COMPLETED_TASKS](COMPLETED_TASKS.md) in the same update that closes
them. Statuses: Proposed · Ready · In Progress · Blocked · In
Review · Complete · Cancelled. Review policy: [TESTING §7](TESTING.md#review-policy).

---

## Phase 2 — Reliable feedback (IMPORT-001)

No open task: T-005, T-010 and T-011 are complete and await the combined review.

---

## Phase 4 — Operation history and import improvements

<a id="t-008"></a>

## T-008 — Use the instance's tag import when it offers one

**Status:** Review round 1 corrections made; awaiting re-review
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

### Correction and Firefox verification — 2026-12-10

The acceptance criteria ask the popup to show tags merged and rejected as well; the first
implementation read only created, categorized and left in the default category, and an
empty report still printed "0 tags created, 0 tags left in the default category". The
report now carries `merged` (names) and `rejected` (the names of the instance's
`{name, reason}` entries), and the popup line lists only non-zero counts, or nothing.
Tests: `src/tests/tagImport.spec.ts` (8).

**Verified in Firefox** (161, headless, through `e2e/firefox/reproduce.mjs` from T-005)
against the development instance with tag import on: an artist-typed tag landed in the
`artist` category and an untyped one in the default; a page's own URL was kept as the
source when the image came from elsewhere, and a page whose URL is the image saved no
source. The instance side of the contract, including its own source filtering, is verified
there too (nekomaru T-017 and F002).

### Review round 1 corrections — 2026-12-10

[T-008-F001](reviews/T-008.md#round-1) found two paths that could still save a fetched
URL as a source:

- **Merge.** Its Append source option, on by default, appended the scraped sources
  unfiltered, also when keeping the post's current content. `MergePost.vue` now appends
  only what `sourceToSend` keeps. At merge time, once staging has fetched what it needs,
  `mergedSource` filters those appended entries again by every fetched URL. Entries
  already on the post and entries the user typed are kept. The popup now receives a
  staged token together with every URL fetched for it (`applyRecord`), so the merge
  filters by what the background page fetched as well.
- **Token reuse without provenance.** The background page reused a token from the popup's
  copy of the post when its own record was gone, with nothing fetched recorded for it. It
  now reuses only a token its registry keeps. That record holds the token, the fetched
  URLs and the incomplete-chain flag together (`keptFile`, `stagedFile`). Otherwise it
  stages again, or lets the instance fetch the URL. Staging from a URL also counts the
  URL the instance fetched.

**Tests:**
- `src/tests/mergePost.spec.ts` (5) mounts the merge editor. It covers a fetched media
  URL, a URL that only background staging fetched (current content kept), a URL first
  fetched by the merge's own staging, sources the user typed, and an incomplete chain.
- `src/tests/uploadPost.spec.ts` gains 3 cases for a popup token without provenance and
  a URL staging; the token and expiry cases now stage in the background first.
- Unit tests: `mergedSource` (3) in `src/tests/attribution.spec.ts`, provenance in
  `applyRecord` (1) in `src/tests/operations.spec.ts`.

**Mutation checks:** the previous merge editor fails 4 of the 5 merge tests, and not
copying provenance in `applyRecord` fails 1. The previous background page fails the 3
new upload cases.
