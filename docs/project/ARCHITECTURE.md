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
   named "Upload as URL".
2. A temporary-upload token (from `POST /uploads`) is used if the post already has one.
   In "content" mode the popup ensures one before importing, by fetching the media itself
   and sending the bytes. In "url" mode no temporary upload happens at import time; the
   post has a token only if an earlier Find Similar for it obtained one.
3. The popup sends `upload_post` to the background page with `runtime.sendMessage` and
   awaits the reply, which arrives only after the whole background operation finishes.
4. The background page creates the post with `POST /posts`, sending `contentToken` when
   the post has a token and otherwise `contentUrl`, which makes the instance download the
   media itself. It then gives new tags their category from the source site (only tags
   still in the instance's default category, under an option; `src/tagCategories.ts`),
   updates pools in the same `try` block, and optionally shows a notification.
5. Progress and results reach the popup only as broadcast `runtime.sendMessage` messages
   (`set_post_upload_info`, `set_exact_post_id`) handled by a listener in
   `src/popup/App.vue`, which matches them to scraped posts by ID. Nothing records them
   anywhere else.

The stored option `useContentTokens` has no consumer in the baseline source; it does not
control any of these paths.

**Find Similar.** The popup ensures a temporary-upload token exists, which in "url" mode
asks the instance to download the URL (`POST /uploads` with `contentUrl`) and in
"content" mode fetches and sends the bytes. It then calls `POST /posts/reverse-search`
with the token and stores the result in the popup store. It runs entirely in the popup.

Requests have no timeout. Desktop notifications after an import are off by default
(`sendUploadNotifications: false`) and are independent of Firefox's notification
permission.

<a id="arch-hypotheses"></a>

## 4. Hypotheses for IMPORT-001 (unconfirmed)

These follow from reading the code and are to be tested by
[T-005](TASKS.md#t-005), not treated as causes:

- A result broadcast while the popup is closed has no listener. After the popup is
  reopened, posts are scraped again with new random IDs (`ScrapedPostDetails.id`), so a
  later broadcast about the original post reaches the listener but matches no post and is
  dropped. Nothing restores either result.
- A request without a timeout can leave "Uploading…" or the similarity spinner forever.
- A failure while updating tag categories or pools, after the post was created, is shown
  as an import failure.
- Find Similar returns without visible output when the post has no per-instance data
  (it only logs to the console). Its other early returns are not by themselves
  explanations: a cached result is already rendered, and missing configuration or
  instance selection is displayed as an error.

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

IMPORT-001 is expected to move operation state out of the popup into persistent extension
storage owned by the background page, with bounded request times and explicit outcomes.
The design follows the reproduction (T-005) and is approved by the maintainer before
implementation.
