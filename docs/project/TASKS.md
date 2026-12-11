# TASKS.md — Nekomaru Importer

**Purpose:** Unfinished work: ready, active, blocked or in review.
**Owner:** Planner (definitions); Implementer and Researcher (status of their own tasks)
**Last updated:** 2026-12-11
**Update when:** A task is added, starts, is blocked, changes scope, or closes.

Closed tasks move to [COMPLETED_TASKS](COMPLETED_TASKS.md) in the same update that closes
them. Statuses: Proposed · Ready · In Progress · Blocked · In
Review · Complete · Cancelled. Review policy: [TESTING §7](TESTING.md#review-policy).

---

## Phase 2 — Reliable feedback (IMPORT-001)

No open task: T-005, T-010 and T-011 are complete and approved in the combined review.

---

## Phase 4 — Operation history and import improvements

Scoped by the maintainer on 2026-12-10 ([DEC-008](DECISIONS.md#dec-008)).

<a id="t-012"></a>

T-012 is complete: [its record](COMPLETED_TASKS.md#t-012).

<a id="t-013"></a>

T-013 is complete: [its record](COMPLETED_TASKS.md#t-013).

<a id="t-014"></a>

T-014 is complete: [its record](COMPLETED_TASKS.md#t-014).

<a id="t-015"></a>

## T-015 — Close T-014's review limits

**Status:** In Review (built 2026-12-11; corrected after review rounds 1 and 2)
**Owner:** Implementer
**Phase:** 4 (follow-up of T-014)
**Depends on:** T-014
**Relevant context:** [T-014 review round 2](reviews/T-014.md#round-2); REQ-027
**Risk:** Low to medium — which address an import sends

### Scope

- After a HEAD answer that says nothing (405 or 501), keep the address the user chose,
  not the address the request ended at ([T-014-F003](reviews/T-014.md#t-014-f003)).
- Make chosen and scraped operation keys disjoint by structure, with an explicit mode,
  so that no title can make a scraped key equal to a chosen one.

### Acceptance criteria

- A redirected 405 or 501 leaves the chosen address as the upload address; a fixture
  shows it, and fails against the current popup.
- No scraped key equals a chosen key for any title, page or content address; a test
  with a title ending in the current marker shows it.

### Implementation record — 2026-12-11

- **The address after a refused HEAD request.** The popup's decision moves into
  `contentAddressAfter(requested, answer)` (`src/api/source.ts`): the address the
  request ended at, unless the answer is a 405 or 501, which says nothing about the file,
  or names no address. Then the address asked for stays. `updatePostWithRemoteInfo` uses
  it. The redirect's address is still recorded as fetched, so it is never sent as the
  source.
- **Disjoint keys.** `chosenKeyOf` returns a NUL character followed by a JSON structure
  with `mode: "chosen"`, the page, the content address and the name. A scraped key
  (`postKeyOf`, unchanged, so stored history keeps matching) starts with its page's
  address, which holds no NUL, or with the line break after an empty one.
- **Tests:** `src/tests/source.spec.ts`: a successful answer is followed; a redirected 405
  and 501 keep the requested address; an answer without one keeps it.
  `src/tests/imageChoice.spec.ts`: no scraped key equals a chosen key for titles ending in
  the old marker, JSON, a NUL or nothing, with or without a page; distinct chosen images
  keep distinct keys.
- **Mutation check:** the earlier chosen key fails the key test; following the redirect
  of a 405 or 501 fails both HEAD tests.
- **Results:** 288 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass;
  web-ext lint 0 errors, 12 warnings, 1 notice, as at the baseline. Firefox harness: 26
  checks passed, `choose-image` included.

### Review round 1 corrections — 2026-12-11

[Review round 1](reviews/T-015.md#round-1) found that the key change lost the outcome of an
image chosen before it ([T-015-F001](reviews/T-015.md#t-015-f001)): the history holds it
under the earlier key, and choosing the same image again looked only under the new one, so
an unknown outcome could be offered a normal import.

- `legacyChosenKeyOf` gives a chosen key's earlier form. When no live record and no stored
  entry exist under the new key, `get_operations` looks under the earlier one.
- An import found there is restored only as an unknown outcome, whatever it said, with
  the message "An earlier version of the add-on recorded an import of this image; its
  outcome is not certain." Import then becomes Check and retry, which looks for the post
  first. No post ID or token is taken from it, because the earlier form could coincide
  with a scraped key. A search found there is not restored; it runs again.
- **Tests:** an earlier entry that said "uploaded" comes back as unknown, without a post
  ID; an earlier search does not come back; `legacyChosenKeyOf` answers only for a
  chosen key. Without the lookup, the first fails.
- A trailing space in the record above is removed.
- **Results:** 290 unit tests passed. eslint, prettier (source and harness), `tsc --noEmit` and the
  build pass, `build:check` included; web-ext lint 0 errors, 12 warnings, 1 notice, as
  at the baseline. Firefox harness against the development instance: 26 checks passed.

### Review round 2 corrections — 2026-12-11

[Review round 2](reviews/T-015.md#round-2) found that the earlier key's outcome was looked
for only when nothing existed under the new key: a Find Similar record under the new key,
live or stored, hid the earlier uncertain import, and Check and retry was lost.

- `get_operations` now adds the earlier import's uncertain outcome to the chosen image's
  own record whenever that record holds no import, live or stored, and makes a record of
  it only when there is none. An import under the new key replaces it.
- **Tests:** a live search under the new key, then the same search stored after a restart,
  both come back with the uncertain import; an upload under the new key then shows its
  own outcome. The round-2 lookup fails it.
- **Results:** 291 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass,
  `build:check` included; web-ext lint 0 errors, 12 warnings, 1 notice, as at the
  baseline.

<a id="t-016"></a>

## T-016 — Keep scraped and content addresses out of the console and notifications

**Status:** In Review (built 2026-12-11; corrected after review round 1)
**Owner:** Implementer
**Phase:** 4 (adjacent findings of T-014)
**Depends on:** none
**Relevant context:** T-014's adjacent findings; REQ-025; T-006 (credentials kept out of
the console)
**Risk:** Low

### Scope

- The popup's `console.dir` of the scrape results prints every scraped address, signed
  media addresses included. Log only what the step needs, without addresses.
- The background page's upload notification shows the content address. Show the post
  and the site instead.

### Acceptance criteria

- No scraped, content or fetched address reaches the console or a notification in the
  import and Find Similar paths; a test checks the console output and the notification.

### Implementation record — 2026-12-11

- **Popup:** the scrape results are no longer dumped with `console.dir`; the popup logs
  how many posts each page reader found. Setting an image request's Referer is logged
  without the referrer or the image's address (`src/popup/App.vue`), a third place found
  while looking.
- **Notification:** "Uploaded post <id> from <site>", the site being the page reader's
  name when it is a known one, instead of the content's address.
- **Tests:** `src/tests/uploadPost.spec.ts` records notifications; an upload and a Find
  Similar with signed media, redirect and page addresses leave none of them in the
  notification or the background page's console, and the notification names the post
  and the site. Against the previous notification text, it fails.
- **Firefox harness:** a new check, `no-address-in-console`, fails when any line of the
  browser's output names a test page's address, the popup's included.
- **The scraper library's own dump.** The Firefox harness's new check found the
  `neo-scraper` library printing every scraped address with `console.dir` in the page's
  console as well. Replacing `console.dir` for the call broke scraping in Firefox's
  content script, so the content script now runs the library's own loop over its public
  engines and fallback engine, in the same order, without the dump (`grabPost`).
- **Results:** 288 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass;
  web-ext lint 0 errors, 12 warnings, 1 notice, as at the baseline. Firefox harness
  against the development instance: 26 checks passed, `no-address-in-console` included
  (299 lines of browser output).

### Review round 1 corrections — 2026-12-11

[Review round 1](reviews/T-016.md#round-1) found that the scraper's engines still log page
text when their parsing fails ([T-016-F001](reviews/T-016.md#t-016-f001)): a Zerochan
page's malformed metadata printed a synthetic signed media address through
`parseResolutionString`, and other helpers log raw data too.

- The content script is built without any console call: `vite.config.content.ts` sets
  esbuild's `drop: ["console"]` for that bundle, which removes the library's and every
  engine's console output, on every path.
- `build:check` (`scripts/checkContentScript.mjs`) runs after the build and fails it when
  the bundle still refers to the console. CI builds, so the check runs there too. With
  the setting removed, the build fails.
- `grabPost` calls the library's `scrapeDocument(document, true)` again; the loop added in
  the implementation above is no longer needed.
- The Firefox harness file is formatted with Prettier.
- **Results:** 290 unit tests passed. eslint, prettier (source and harness), `tsc --noEmit` and the
  build pass, `build:check` included; web-ext lint 0 errors, 12 warnings, 1 notice, as
  at the baseline. Firefox harness against the development instance: 26 checks passed.

<a id="t-008"></a>

T-008, carried into this phase, is complete: [its record](COMPLETED_TASKS.md#t-008).
