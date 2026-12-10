# ARCHITECTURE.md — Nekomaru Importer

**Purpose:** The current approved technical design and its boundaries.
**Owner:** Planner · **Maintainer:** Sean Kottman
**Last updated:** 2026-12-09
**Update when:** A component, message flow, storage use, permission or build mechanism
changes.

At the baseline (`ba70f248`, upstream v0.14.1, see [UPSTREAM](../UPSTREAM.md)) the design
is upstream SzuruChrome's unchanged. This document describes it to the depth IMPORT-001
needs and links to the sources rather than restating them.

<a id="arch-components"></a>

## 1. Components

| Component | Location | Runs in | Responsibility |
|---|---|---|---|
| Popup | `src/popup/` (Vue 3, PrimeVue, Pinia) | Browser-action popup page | Scrape results, tag and pool editing, Find Similar, starting imports, showing their state |
| Options | `src/options/` | Extension page in a tab | Instance list (URL, user name, token) and preferences |
| Background page | `src/background/main.ts` | Persistent Manifest V2 background page | Creates posts, fixes tag categories, adds pools, sends notifications, performs privileged fetches |
| Content script | `src/contentScripts/index.ts` | Every `http`/`https` page | Runs the `neo-scraper` package on request and returns what it found |
| API client | `src/api/index.ts` | Popup and background | szurubooru REST calls with axios, authenticated with `Token base64(user:token)` |
| Models and stores | `src/models/`, `src/stores/` | Shared | Message types, view models, configuration store |

Site-specific scraping lives in the separate npm package `neo-scraper` (neobooru),
pinned in `package.json`.

<a id="arch-storage"></a>

## 2. State and storage

- **Configuration**, including every instance's user name and API token, is kept in
  `browser.storage.local` under the key `config` (`src/stores/index.ts`,
  `src/composables/useStorageLocal.ts`). It persists across sessions.
- **Popup state** (scraped posts, upload state, similarity results) is an in-memory Pinia
  store (`usePopupStore`) inside the popup page. Firefox destroys the popup page whenever
  the popup closes, which happens as soon as it loses focus, and this state goes with it.

<a id="arch-flows"></a>

## 3. Main flows (current)

**Import.**

1. The popup asks the active tab's content script to scrape (`grab_post`). Each scraped
   post gets an upload mode, "url" or "content", from the scraper result; the "always
   upload as content" option forces "content" for every result except the fallback entry
   named "Upload as URL". Each post also gets a key from its page URL, scraped content URL
   and name, the same on every scrape of the page (T-011).
2. The popup asks the background page for the operations it holds for those keys
   (`get_operations`) and shows them: an import or search that finished, or still runs,
   while the popup was closed.
3. On Import, the popup sends `upload_post` to the background page. The background page
   stages the content when the post is in "content" mode and has no token yet, fetching
   the media itself with the post's `Referer`. A staged token that its registry keeps from
   an earlier Find Similar is reused, together with every URL fetched for it; a token
   known only to the popup is never used. It then creates the post with `POST /posts`,
   sending `contentToken` or else `contentUrl`, which makes the instance download the
   media itself. The source sent leaves out every fetched URL (T-008).
4. It then gives new tags their category from the source site when the instance lacks tag
   import (T-007, T-008), adds the post to each pool, each failure shown as a warning that
   leaves the post uploaded, and optionally shows a notification.
5. Every change is kept in the background page's operation registry and broadcast as
   `operation_updated`; an open popup applies the updates whose post key it holds.

**Find Similar.** The popup sends `find_similar`; the background page stages the content
if needed (in "url" mode by asking the instance to download it, `POST /uploads` with
`contentUrl`; in "content" mode by fetching and sending the bytes), calls
`POST /posts/reverse-search` with the token, and keeps the result in the registry, so that
it survives the popup closing. A finished search is not repeated, unless an upload's
outcome has become unknown since.

**Merge.** When a post is already on the instance, the popup's merge editor updates it.
Its automatically appended sources pass the same filter, again at merge time by every URL
fetched by then; sources already on the post or typed by the user are kept (T-008).

**Deadlines.** Instance requests time out after 30 seconds, the reverse search after 120,
staging and post creation after 300, the source-site fetch and the popup's HEAD request
for the content's details after 120 (stored settings without an options UI). A post
creation without an answer, or answered by a gateway's 502, 503 or 504, is reported as an
unknown outcome. Desktop notifications after an import are off by default
(`sendUploadNotifications: false`) and are independent of Firefox's notification
permission.

The stored option `useContentTokens` has no consumer; it controls none of these paths.

<a id="arch-feedback-design"></a>

## 3a. Reliable feedback (T-010 design, implemented by T-011)

Decided in [DEC-007](DECISIONS.md#dec-007) to fix the causes in §4; implemented by
[T-011](COMPLETED_TASKS.md#t-011). §3 describes the resulting flows.

**Operations live in the background page.** The background page keeps a registry of
operations, one record per instance and post: the upload's state (as `PostUploadInfo`
today), the Find Similar state and result, the staged content token with every URL fetched for
it, and the exact duplicate's post ID. The token and its fetched URLs are kept and given
out together; a token is reused only from this record. A post is identified by a key made when it is scraped, from its page
URL and its scraped content URL, so a popup that scrapes the same page again finds the same
records; the random `ScrapedPostDetails.id` is no longer used for matching. The registry
is in memory (Firefox keeps an MV2 background page loaded) and bounded: the 200 most
recent records, each kept for 24 hours. A browser restart or add-on reload loses it;
persistent history is Phase 4.

**The popup reads, then listens.** On opening, after scraping, the popup asks the
background for the records of its posts' keys (`get_operations`) and shows them; then it
applies each `operation_updated` broadcast whose key it holds. Broadcast failures, such as
no popup being open, are caught and ignored. Each record carries a revision that increases
with every change, also within one millisecond. The popup ignores a record older than the
one it last applied for that post and instance, because a reply to `get_operations` or
`find_similar` can arrive after a newer broadcast.

**Find Similar and staging move to the background.** The popup sends `find_similar`; the
background stages the content if needed and runs the reverse search, so closing the popup
no longer cancels it. Staging by content needs the post's `Referer`. The background's
fetch carries a marker header with a random ID, and its `webRequest` hook swaps that
header for the `Referer` registered under the ID. A request without the marker, such as a
tab's, is never changed, and overlapping fetches of the same URL keep their own. The
popup's own hook, which gives its image preview the post's `Referer`, leaves marked
requests alone and changes only requests from the extension's own pages, never a tab's.
A missing per-instance entry is created, never a silent return.

**Every request has a deadline.** Instance requests time out: 30 seconds for reads, 120
for the reverse search, 300 for staging and post creation (the instance may download a
large file); the source-site fetch for content staging and the popup's HEAD request for
the content's details, 120. A timeout or network failure of post creation leaves the
outcome unknown, because the instance may have created the post. So does a 502, 503 or 504,
which only a gateway in front of the instance sends. The popup says so and suggests Find
similar to check (REQ-015). Find similar then searches again, even after an earlier search
found nothing. Any other request
that times out is an error that names the step and the deadline. The deadlines are stored
settings with these defaults and no options UI, so that tests can shorten them.

**Steps after creation never fail the upload.** Once the post exists, the upload is
"uploaded". The category step already reports its own failure (T-007); pools do the same:
each pool is tried, and failures are shown as a warning under the confirmation.

**Errors are shown as text.** Every popup status uses `getErrorMessage`, so an error object
is shown by its description or message. The console gets only the error's name and the
request's method, endpoint and status (`describeError`, T-006), never that text. No Axios
error, which carries the `Authorization` header in its configuration, leaves the API
client: `requestError` turns each into the instance's own error, an unanswered error, a
`RequestError` or a `CanceledError`. The popup and options page set Vue's `errorHandler`,
so an error no component handles is logged by `describeError` too.

**What the user sees, per T-005 scenario:** closing the popup during an import, then
reopening it, shows "Uploading…" while it runs and the confirmation or error when it ends;
a duplicate shows its warning after reopening; Find Similar keeps running and its result is
shown on reopening; a hung instance ends in an error or an unknown outcome at the deadline;
a pool failure leaves "Uploaded post N" with a warning; Find Similar always sends its
request or shows why not; a staging failure shows the instance's message. Notifications are
unchanged and independent of the popup (REQ-016).

<a id="arch-hypotheses"></a>

## 4. IMPORT-001 hypotheses and results

These followed from reading the code. [T-005](COMPLETED_TASKS.md#t-005) tested each in
headless Firefox 161 against the development instance on 2026-12-10, with
`e2e/firefox/reproduce.mjs` ([DEVELOPMENT](../DEVELOPMENT.md#reproducing-in-firefox)).
All four are confirmed; together they produce every symptom in REQUIREMENTS §1. T-011
fixed each of them (§3a).

- **H1, confirmed.** A result broadcast while the popup is closed has no listener: the
  background's `set_post_upload_info` is rejected with "Could not establish connection.
  Receiving end does not exist." and nothing keeps it. A reopened popup scrapes the page
  again with new random post IDs, so a later broadcast about the original post matches no
  post and is dropped. Imports closed mid-request created their posts (the instance shows
  them), yet the reopened popup showed nothing, whether it was reopened before or after
  the post was created. The duplicate warning (`set_exact_post_id`) is lost the same way,
  and Find Similar, which runs entirely in the popup, ends with the popup.
- **H2, confirmed.** Requests have no timeout. With the instance never answering, the
  popup showed "Uploading…" (post creation and file staging) or "Searching for similar
  posts…" for the whole observation (30 s and 60 s runs) and never changed.
- **H3, confirmed for pools.** A failed pool lookup after the post was created is shown as
  "Couldn't upload post." although the post exists. A failure of the tag-category step no
  longer does this since T-007.
- **H4, confirmed by injecting the state.** With no per-instance data for the selected
  instance, Find Similar sends no request and shows nothing (it only logs "This should
  never happen!"). How that state arises in normal use was not found; the other early
  returns are not explanations, as before.
- **New: unreadable staging errors.** When staging the file (`POST /uploads`) fails, the
  popup shows "Couldn't upload post. [object Object]": it formats the instance's error
  object with `toString()` instead of its message (REQ-013).

Controls behaved: an import with the popup open confirmed with a link to the post, also
after a 20-second instance delay; an exact duplicate showed "Post already uploaded" with
its link; an instance error showed its message; notifications followed their setting.

<a id="arch-permissions"></a>

## 5. Permissions and trust

The manifest (`src/manifest.ts`) requests `storage`, `activeTab`, `webRequest`,
`webRequestBlocking`, `notifications` and `<all_urls>`, and injects the content script into
every page. The instance is the trust boundary for authorization; the extension holds a
user's token and acts as that user. Fetches made from the background page are not limited
by page CORS rules.

<a id="arch-build"></a>

## 6. Build and packaging

- Vite builds the popup, options and background pages (`vite.config.ts`) and the content
  script (`vite.config.content.ts`) into `extension/dist/`.
- `scripts/prepare.ts` writes `extension/manifest.json` from `src/manifest.ts`. The add-on
  ID comes from the `SZ_GECKO_ID` environment variable; without it the manifest has no
  `browser_specific_settings`. The version comes from `VITE_SZ_VERSION` when set, falling
  back to `package.json` (`0.0.0`); nothing sets it until the versioning scheme is chosen
  in Phase 5 ([DEC-005](DECISIONS.md#dec-005)).
- `web-ext` builds, runs and signs the extension (`package.json` scripts).
- Continuous integration (`.github/workflows/ci.yaml`, T-004) runs on GitHub-hosted
  Ubuntu runners for pushes to `main`, pull requests and manual dispatch: install from the
  lockfile, lint, test, build, `web-ext lint`, and upload the unsigned `extension/`
  directory as a run artifact kept for 14 days. It has read-only repository access, uses
  no secrets, sets no add-on ID, signs nothing and pins third-party actions to commit
  hashes. Upstream's workflow, which signed with upstream's add-on IDs and Mozilla
  credentials, and its GitVersion setup were removed.

<a id="arch-testing"></a>

## 7. Testing architecture

Vitest is configured (`pnpm test`), with jsdom and `@vue/test-utils` available. The only
test is upstream's placeholder; upstream's component test for a `Logo.vue` that does not
exist was removed in T-004. Commands and gates are in [TESTING](TESTING.md).

<a id="arch-proposed"></a>

## 8. Proposed changes (not approved)

IMPORT-001's design is now §3a, decided under the maintainer's delegation as
[DEC-007](DECISIONS.md#dec-007) after the reproduction (T-005). It keeps operation state in
the background page's memory rather than in persistent storage, which this section had
expected: persistence across browser restarts is left to Phase 4's history.
