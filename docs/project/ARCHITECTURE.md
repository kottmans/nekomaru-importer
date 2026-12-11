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
- **History** of imports and searches is kept in `browser.storage.local` under the key
  `history`, written only by the background page (§3b, T-013).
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

**Choosing the image (T-014, REQ-027).** Under the post list, "Choose another image" opens
a chooser. The images come from the content script (`list_images`): the page's images and
videos with their natural sizes, and links straight to image or video files. Images under
32 pixels a side are left out, and the list holds at most 50, largest first. The user can
also enter an address, made absolute against the page; only `http` and `https` without a
user name or password are accepted (`src/imageChoice.ts`).

Choosing an image:
- replaces the post's content URL and type, and forgets its size, its results and its
  staged file, which belonged to the other image;
- records the address as fetched, so it is never sent as the source (T-008);
- gives the post a key of its own (`chosenKeyOf`), so its operations and staged file are
  its own. A chosen image's key never equals a scraped post's key, even for the address
  the page reader gave before the popup replaced it with a redirect target or a preferred
  address. `scrapedKey` keeps the scrape's key;
- reads the address's details with the popup's HEAD request. A failure is shown as
  "Couldn't load the image at this address: … Check the address, or choose another
  image." The import can still be tried. The popup's log says the address changed, never
  what it is: a fetched address can carry a signature.

A staged file's token is kept with the address it was staged from, and the background page
reuses it only for a post whose content is still that address.

The HEAD request treats an error status as a failure (`contentDetails` in
`src/api/source.ts`). A refusal of HEAD itself (405, 501) is inconclusive: the address is
used, and none of the answer's headers is read as the file's. Before, a missing
`extraContentUrl` replaced the content URL. "Use the page's image" goes back to what the
page reader found. The chosen image then goes through the same staging, upload and
duplicate checks as a scraped one.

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
records; the random `ScrapedPostDetails.id` is no longer used for matching. A post imported
with an image the user chose (T-014) has a key from that image. Its record also keeps the
scrape's key and the chosen address, in memory only. `get_operations` finds a record by
either key. A popup opened later switches the post to the chosen image when that image's
record is the newest for the post. The registry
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

<a id="arch-history-design"></a>

## 3b. Persistent history and safe retry (T-012 design, implemented by T-013)

Decided in [DEC-009](DECISIONS.md#dec-009) for REQ-023 to REQ-026. The in-memory registry
of §3a stays as it is. It keeps the staged token and the fetched URLs, which are never
stored. History is a separate, smaller record that the background page writes alongside
it.

**Storage area.** `browser.storage.local`, key `history`, written only by the background
page, through one queue so that writes never overlap.
- **Why there:** it survives a browser restart and an add-on reload, and the existing
  `storage` permission covers it, so the manifest does not change (NFR-004). It works in
  every Firefox version the manifest allows (113 and later, also on Android).
- **Not `storage.sync`:** it would copy browsing history to the Firefox account's servers.
- **Not `storage.session`:** it is lost on restart, and needs Firefox 115.
- **Not IndexedDB:** more code for the same result at this size.
- Uninstalling the add-on deletes the history, as it deletes the configuration.

**The stored entry**, one per instance and post, at most about 2 KB:

| Field | Content |
|---|---|
| `id` | SHA-256 of the instance ID and the post key (§3a), in hex. Matches a later scrape of the page without storing the content URL |
| `scrapedId` | For an image the user chose (T-014): the same hash of the scrape's key, so that the entry is found from the page. The chosen address is not stored |
| `instanceId` | The instance's ID from the configuration. Its address is looked up when the entry is shown, never stored again |
| `kind` | `import` or `search` |
| `title` | The post's name in the popup, at most 200 characters |
| `pageUrl` | The page's URL: no user information or fragment, query parameters with sensitive-looking names (below) removed, at most 500 characters |
| `state` | Import: `uploading`, `uploaded`, `duplicate`, `error` or `unknown`. Search: `searching`, `done`, `error` or `interrupted` |
| `postId` | The created post, or the existing post a duplicate or a check found |
| `similar` | A search's exact match and at most 10 similar posts, as post IDs and distances |
| `error` | The safe description below, at most 300 characters |
| `warnings` | Category and pool problems after creation, reduced the same way |
| `startedAt`, `updatedAt` | Times in milliseconds |
| `revision` | The registry revision (§3a), so the popup orders stored and live records alike |

**Never stored (REQ-025):**
- the instance's user name or token, or any request header;
- the staged content token or the fetched URLs;
- the content URL, which may be a signed CDN address;
- media bytes, tags, pools and notes;
- stack traces and error objects, or the console's descriptions (`describeError`).

**Safe description.** An error is reduced before it is stored:
1. Its text is taken as `getErrorMessage` shows it.
2. `Token`, `Basic` or `Bearer` followed by a value becomes `[removed]`.
3. Every URL loses its user information, query and fragment.
4. Any run of 24 or more letters, digits or `+/=_-` becomes `[removed]`.
5. The result is cut to 300 characters.

The same reduction applies to `warnings`. Sensitive-looking query parameter names are
those containing `token`, `key`, `auth`, `sig`, `session`, `sid`, `pass`, `secret` or
`code`, compared without case.

**Size and age.** Pruned on every write and when the background page starts:
- at most 100 entries, the oldest updates going first;
- at most 30 days since the last update;
- entries of an instance that the options no longer list.

**Clearing.** The history view has "Clear history", which asks for confirmation and then
removes the `history` key. Removing an instance in the options removes its entries.

**Writes.** An entry is written when an import or search starts, finishes or changes
state, and when post-creation warnings are added. Progress updates, such as the category
step's counter, are not written.

**After a restart.** When the background page starts, it reads the history first.
- An import still `uploading` becomes `unknown`, with "The browser or the add-on
  restarted before the instance answered." The popup adds, as for every unknown outcome,
  that the post may have been created and that Check and retry looks for it. It is never
  shown as uploaded or failed.
- A search still `searching` becomes `interrupted`. A search creates nothing, so it can
  simply run again.

**Showing it again (REQ-023).** `get_operations` answers with the in-memory records. For
a requested key with none, it answers with a record built from the stored entry: upload
state, error, post ID, and search result. So the popup shows a finished import or search
on that page after a restart, as it does after closing. No token comes back, so a later
import stages the content again.

**The history view (REQ-024).** The popup gains a History page listing the stored
entries, newest first. Each shows:
- the time, the title and the page as a link;
- what happened, in words ("Imported", "Already on the instance", "Failed",
  "Outcome unknown", "Similar posts found", "Search interrupted");
- a link to the post when there is one;
- the error or warnings.

The page opens in a new tab. An entry from an instance that no longer exists is not
shown. The view reads the history through a `get_history` message and clears it with
`clear_history`, both answered by the background page.

<a id="arch-safe-retry"></a>

**Safe retry (REQ-026).** Nothing is retried automatically:
- an `unknown` outcome, whether from a deadline, a gateway error or a restart, is never
  sent again by the extension itself;
- the existing retry after an expired staged file (§3) happens only when the instance
  refused the token, which creates nothing.

The popup offers **Check and retry** for an import whose state is `unknown` or `error`,
on the post's page. It sends `retry_upload`, and the background page checks before it
uploads:
1. **By content.** It stages the file again and runs the reverse search. An exact match
   means the post exists: the entry becomes `duplicate` with that post, the popup links
   to it, and nothing is uploaded.
2. **By source.** It searches `source:*<page URL>*`, with `\` before each of the
   query characters `* \ : - . ,`. That finds a post whose stored file differs, for
   example one the instance converted.
3. **Decision:**
   - **Nothing found by either check:** the upload is sent, as a new attempt that the
     user started.
   - **Content check impossible** (staging or the search failed) and nothing found by
     source: the popup says the file could not be checked and offers "Upload anyway". Only
     that second click uploads.
   - **Source check found posts, content did not:** the popup lists them as links and
     offers "Upload anyway".
   - **Source search failed:** treated as found nothing, because the content check
     already ran; the popup says so in the result.

The decision is one pure function (`retryDecision`), unit-tested apart from the requests.
From the history view, an `unknown` or failed import offers only "Open the page", since
the history keeps no content, tags or token to upload with.

**As implemented (T-013).**
- **Where the code is:** `src/history.ts` (the entry, its reductions, the store),
  `src/retry.ts` (the decision and the source query), the background page's `publish`,
  `get_operations`, `retry_upload`, `get_history` and `clear_history`, and the popup's
  History page (`src/popup/pages/PopupHistory.vue`, linked from "Basic info").
- **Import button:** for an upload whose state is `unknown` or `error`, it reads "Check
  and retry" and sends `retry_upload`.
- **While checking,** the popup says "Checking whether the post is already on the
  instance…".
- **A question** lists the posts found by source as links, with "Upload anyway".
- **An upload made after a failed source search** says so under its result.
- **History writes** are queued, so the last change is the one stored. A stored value
  that does not read as an entry is dropped, and every text field is reduced again when
  read.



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
