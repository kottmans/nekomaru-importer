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

## T-012 — Design persistent history and safe retry

**Status:** In Review (design written 2026-12-11; amended after review rounds 1 and 2)
**Owner:** Planner
**Phase:** 4
**Depends on:** T-011
**Relevant context:** REQ-023 to REQ-026; [DEC-007](DECISIONS.md#dec-007) and
ARCHITECTURE §3a (the in-memory operation registry); NFR-004; `SECURITY.md` (what the
extension stores)
**Risk:** Medium — decides what the extension writes to storage

### Acceptance criteria

- ARCHITECTURE describes the stored record: its fields, its size and age limits, and how it
  is cleared.
- It names what is never stored (REQ-025), and how an error is reduced to a safe
  description first.
- It says how an operation interrupted by a restart is shown: as outcome unknown, never
  as success or failure.
- It defines the retry: how an existing post is looked for (by content, source or both),
  what the user sees in each case, and that nothing retries automatically after a
  possible creation.
- It states the storage area used and why, the Firefox versions it works in, and that no
  new permission is needed.
- The decision is recorded in DECISIONS.

### Design record — 2026-12-11

Written as [ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design) and decided under the
maintainer's delegation as [DEC-009](DECISIONS.md#dec-009). Against the criteria:

- **Stored record:** the §3b table lists each field and its limit, about 2 KB an entry.
  At most 100 entries and 30 days are kept, pruned on every write and at start.
  - The post is matched by a SHA-256 of the instance and post key, so the content URL is
    never stored.
  - The History page clears everything; removing an instance clears its entries.
- **Never stored:** user names, tokens, headers, the staged token, fetched URLs, the
  content URL, media, tags, pools, notes and error objects.
  - Errors are kept only as a safe description: credentials, URL queries and long opaque
    runs removed, and 300 characters at most.
  - The page URL loses its fragment, user information and sensitive-looking parameters.
- **Interrupted operations:** at start, an import still uploading becomes "outcome
  unknown", with advice to check. A search still running becomes "interrupted".
- **Retry:**
  - **When:** only when the user starts it, from the post's page.
  - **First check:** a reverse search of the file staged again; an exact match links to
    that post.
  - **Second check:** a `source:` search for the page URL.
  - **Upload directly** only when the content check worked and both found nothing.
    Otherwise the user confirms with "Upload anyway".
  - **Never automatic:** nothing is retried after an outcome that may have created a
    post.
- **Storage area:** `browser.storage.local`, under the existing `storage` permission, in
  every Firefox version the manifest allows (113 and later). No new permission is needed.
  `storage.sync`, `storage.session` and IndexedDB were rejected, for the reasons in
  DEC-009.

### Review round 1 corrections — 2026-12-11

[Review round 1](reviews/T-012.md#round-1) found two gaps in the design, now amended in
[DEC-009](DECISIONS.md#dec-009-amendment-1) and
[ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design):
- **[T-012-F001](reviews/T-012.md#t-012-f001), unchecked data in storage.** The first
  design stored a title, a reduced page address and pattern-reduced error text. Now only
  checked values cross into storage: values of a known kind, a site name from a fixed
  list, a page link with a known provenance rebuilt from plain parts, and notes whose
  text is the extension's own. Older entries are rewritten with their outcome only.
- **[T-012-F002](reviews/T-012.md#t-012-f002), no marker before creation.** The
  `uploading` entry must be in storage before the file is staged or the post can be
  created. When it cannot be written, the import does not start and the popup says why.

The design also states how clearing and removed instances are ordered with other writes,
and that the retry's source search uses only addresses that may be sent (T-013's
findings, which follow from the same rules).

### Review round 2 corrections — 2026-12-11

[Review round 2](reviews/T-012.md#round-2) resolved T-012-F002 in the design and kept
[T-012-F001](reviews/T-012.md#t-012-f001) open. A named reader takes the page address
from the browser, so the reader's name does not make its parts safe. The narrow grammar
kept short opaque values, and the comparison with fetched addresses could not help when
the fetch chain was incomplete. [DEC-009](DECISIONS.md#dec-009-amendment-2) and
[ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design) are amended:
- the page link is rebuilt from a site's host, matched exactly, and a post number, for
  the sites in a fixed table (Danbooru and Safebooru, yande.re and Konachan, Gelbooru,
  e621 and e926, Zerochan, Pixiv, Twitter/X); any other page has no link, and entries
  already stored are read and rewritten under the same rule;
- the retry's source search carries that link, and other addresses only when every
  fetched address is known (T-013-F004);
- storage must acknowledge each import's own start, and an unreadable history is never
  written over (T-013-F002).

<a id="t-013"></a>

## T-013 — Implement persistent history and safe retry

**Status:** In Review (built 2026-12-11; corrected after review rounds 1 and 2)
**Owner:** Implementer
**Phase:** 4
**Depends on:** T-012
**Relevant context:** REQ-023 to REQ-026; the T-005 Firefox harness
(`e2e/firefox/reproduce.mjs`)
**Risk:** Medium — the popup's feedback path and extension storage

### Acceptance criteria

- An import's and a search's result is shown again after the browser restarts and after
  the add-on reloads (REQ-023).
- A history view lists recent operations with their states and links, and can be cleared
  (REQ-024).
- Stored history contains no token, password, media content or sensitive diagnostic,
  shown by a test that inspects storage after failures (REQ-025).
- A retry of an upload whose post already exists links to that post and uploads nothing.
  No upload is retried automatically after an attempt that may have created a post
  (REQ-026).
- Unit tests cover the stored record and the retry decision. The Firefox harness covers
  restart, reload, retry and clearing against the development instance.
- No new permission is requested, and the Phase 2 checks still pass.

### Implementation record — 2026-12-11

Built to [ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design) as T-012 designed it
([DEC-009](DECISIONS.md#dec-009)). One wording changed: the stored message for an import
a restart interrupted gives only the cause ("The browser or the add-on restarted before
the instance answered."), because the popup already adds what to do after every unknown
outcome.

**What was built.**
- **The history** (`src/history.ts`) is written through `publish`, so every import and
  search is covered. An entry is written only when what it says changes.
  - When the background page starts, it marks unfinished entries "outcome unknown" or
    "interrupted".
  - `get_operations` answers from the history for a post with no record in memory.
- **The retry:**
  - **The decision:** `retryDecision` in `src/retry.ts`, with the escaped
    `source:*…*` query.
  - **In the background:** `retry_upload` looks for the file with a reverse search, then
    for each of up to three sources.
  - **In the popup:** "Check and retry", the checking message, and the "Upload anyway"
    question.
- **The History page** lists entries newest first with their state in words, the page,
  the post and any error. "Clear history" asks first. Entries of a removed instance are
  dropped when the options change.
- **API client:** `findPostIds`.

**Tests.**
- `src/tests/history.spec.ts` (35) covers:
  - the safe description and page URL, and the hashed ID;
  - reading back a stored value;
  - each record-to-entry and entry-to-record case;
  - the descriptions;
  - the store's restart marking, limits, replacement, clearing, instance removal, write
    order and unreadable storage.
- `src/tests/retry.spec.ts` (6): every decision, the escaping and the sources checked.
- `src/tests/uploadPost.spec.ts`, against the background page with a fake storage:
  - an import shown again after a simulated restart;
  - an interrupted import shown as unknown and not sent again;
  - an interrupted search left to run again;
  - **REQ-025:** after an upload failure and a search failure whose errors hold a
    token, a Basic credential, a signed media address and an opaque ID, the stored
    history holds none of them;
  - clearing, and instance removal;
  - the retry's link, upload, question and note paths, and that nothing uploads by
    itself after an unknown outcome.
- **Results:** unit tests 238 passed. eslint, prettier, `tsc` and the build pass.
  `web-ext lint` gives 0 errors, 12 warnings and 1 notice, as at the baseline. The
  manifest is unchanged, so no new permission is requested.

**Firefox harness** (against the development instance, 2026-12-11):
- **`reload-during-import-then-retry`:**
  - the add-on reloads while the instance is still creating the post;
  - reopened, the popup shows "Outcome unknown: The browser or the add-on restarted…"
    and "Check and retry";
  - the retry shows "Post already uploaded (N)" for that post, and no second post is
    made;
  - the History page says "Already on the instance".
- **`restart-keeps-history`:** after Firefox quits and starts again on the same profile,
  the popup on the page shows "Uploaded post N", and the History page lists it.
  - The harness installs the add-on temporarily, so it sets Firefox's
    `extensions.webextensions.keepStorageOnUninstall` and `keepUuidOnUninstall`. They keep
    its storage across the reinstall, as a permanent installation does.
- **`history-clear`:** before clearing, it checks that the history every earlier
  scenario stored, failures included, holds neither the run's API token nor a token,
  fetched-URL or content-URL field. Then it clears the history from the History page and
  checks that storage is empty.
- **The whole harness:** 25 checks passed, none failed. They are the 20 earlier scenarios,
  these 3, and two checks for secrets: the console and the stored history. So the Phase 2
  checks still pass.

### Review round 1 corrections — 2026-12-11

[Review round 1](reviews/T-013.md#round-1) found six issues. The design is amended with
T-012's ([DEC-009](DECISIONS.md#dec-009-amendment-1),
[ARCHITECTURE §3b](ARCHITECTURE.md#arch-history-design)).

**[T-013-F001](reviews/T-013.md#t-013-f001), sensitive data in the history (Critical).**
`src/history.ts` now builds an entry (`v: 2`) only from checked values:
- hashes, an instance ID of plain characters, states from their lists, post IDs that are
  positive safe integers, finite distances and times;
- `site`, a name from the page readers' list (`SITES`), taken from the post's name;
- `pageUrl`, only for a page a named engine read, never when it is an address the
  content was fetched from (content, preferred, chosen, or reached by the popup or by
  staging), and rebuilt from parts that pass a narrow grammar (`storableLink`, `pageLink`);
- `notes`, from a fixed list, with the extension's own text (`NOTE_TEXT`).

Titles and error and warning texts are no longer stored; `safeDescription` and
`safePageUrl` are gone. `put` stores the entry read back, and `readEntry` builds a new
entry from checked values, so nothing nested survives. When storage holds anything other
than exactly the entries read, it is rewritten as soon as it is loaded; an entry of the
first form keeps only its outcome.

**[T-013-F002](reviews/T-013.md#t-013-f002), creation before the marker.** `uploadPost`
waits for the `uploading` entry to be in storage before staging or creating. `update`
returns the write's promise, and `HistoryStore.put` now rejects when storage fails, while
the queue goes on. When the start cannot be stored, the import ends with "The import was
not started, because the history could not be saved…" and nothing is sent.

**[T-013-F003](reviews/T-013.md#t-013-f003), a failed source search erased a match.**
Each address is searched in its own `try`. `SourceCheck` keeps every post found and the
first failure, and `retryDecision` asks whenever posts were found, noting the failure.
It takes only valid post IDs.

**[T-013-F004](reviews/T-013.md#t-013-f004), a fetched address in a search query
(Critical).** The candidates are now the page and the source run through `sourceToSend`
with every address fetched for the content, including what the retry's own staging
reached (`useFile` is applied before the search). `sourcesToCheck` takes only that list.
When no address may be searched, the source counts as not fully checked: the upload
note, and the question, say so.

**[T-013-F005](reviews/T-013.md#t-013-f005), deletion that failed silently or was undone.**
- One queue (`inHistoryOrder`) orders every history change of the background page:
  records' entries, clearing, removals, and the reading of `get_history`.
- `clear` keeps its entries until storage confirms, and rejects otherwise; the History
  page says the entries are still kept.
- `remember` reads the instance list before writing and writes nothing for an instance no
  longer listed, so an import that ends after its instance was removed leaves no entry.
- The background page's start removes the entries of instances removed while it was not
  running.
- The instance list counts only when every row has an ID.

**[T-013-F006](reviews/T-013.md#t-013-f006), a live chosen image hid the stored outcome.**
`get_operations` falls back to the stored entry for every key without a live record of
its own. A chosen image's record, found through `scrapedKey`, no longer stands in for it.

**Tests.**
- `src/tests/history.spec.ts` (44, rewritten): the site list, the link grammar and its
  provenance rule, a hostile failure (title, page, error text), an answer with objects
  where IDs belong, tampered and first-form entries read back, storage rewritten when it
  differs and not when it does not, a failed clear and a failed write.
- `src/tests/retry.spec.ts` (8): a match kept across a failed search; invalid IDs dropped;
  candidates only from the given list.
- `src/tests/uploadPost.spec.ts`, through the background page with a fake storage:
  - the REQ-025 check now also covers a fallback title, a path secret, the media host, the
    instance's texts and a malformed successful answer, on the raw storage;
  - the start is in storage before staging or creation (writes held open);
  - an import whose start cannot be written does not start;
  - a failed clear is reported and keeps the entries;
  - a malformed instance list removes nothing;
  - nothing is written for an instance removed during its import;
  - the start removes a removed instance's entries;
  - a stored original outcome is returned next to a live chosen record;
  - a match kept when a later source search fails;
  - no fetched address searched for, staging's redirect included;
  - an upload with its note when no address may be searched.
- **Mutation check:** each correction was undone in turn. Every one makes at least one
  test fail: the start written without waiting (8 tests), one `try` for all searches
  (1), the raw page as a candidate (2), no instance check on write (1), a swallowed
  clear failure (1), a lenient instance list (1), the chosen record standing in (1), no
  rewrite on load (3).
- **Results:** 265 unit tests passed. eslint (one warning, as at the baseline),
  prettier, `tsc --noEmit` and the build pass.
- **Firefox harness** (against the development instance, 2026-12-11): 25 checks passed,
  none failed. The stored-history checks now also fail on any field outside the entry's
  list and on a media file address, and found none. The popup helper waits up to 30
  seconds for the post list, since the first full run once read it too early just after
  Firefox restarted; that scenario passed on its own and in the next full run.

### Review round 2 corrections — 2026-12-11

[Review round 2](reviews/T-013.md#round-2) resolved T-013-F003 and T-013-F006, kept two
Critical findings open and left three others open as non-blocking. All five are
corrected here.

**[T-013-F001](reviews/T-013.md#t-013-f001) (Critical), opaque values from a named
reader's page.** `storableLink` and its grammar are gone. `pageLink(site, pageUrl)` keeps
a link only for a post page of a site in `POST_PAGES`, on one of its hosts exactly, and
rebuilds it as `https://<host><post page path>` from the post number. `readEntry` applies
the same rule to entries already written in the second format, so storage is rewritten
at the next start.

**[T-013-F004](reviews/T-013.md#t-013-f004) (Critical), a fetched address searched for.**
The retry searches the page's link as the history keeps it, and adds the page and source
less fetched addresses only when every fetched address is known. That holds once this
retry staged the file in content mode and no redirect went unseen. When staging fails,
what the browser saw is kept with the post and its record.

**[T-013-F002](reviews/T-013.md#t-013-f002), the start's acknowledgment.**
- `remember` returns the entry storage holds. For an import's start it writes even an
  entry the history in memory already holds, and throws for an instance the options no
  longer list. The import goes on only when storage acknowledged an `uploading` entry.
- When storage cannot be read, `HistoryStore.load` rejects and reads again on next use;
  until then nothing is written. `get_operations` and the retry still answer, without
  stored records.

**[T-013-F005](reviews/T-013.md#t-013-f005), instance IDs.** The options list is read only
when every ID is one the history keeps (`isInstanceId`); otherwise nothing is removed.

**[T-013-F007](reviews/T-013.md#t-013-f007), a malformed exact match.** An answer whose
match is not a post ID counts as a content check that could not be made, so the source is
looked for and the user is asked.

**Tests.**
- `src/tests/history.spec.ts`:
  - each site's link rebuilt and read back as itself;
  - no link for 25 other hosts, paths, values and sites, `__proto__` included;
  - a stored link rewritten under the rule;
  - nothing written over an unreadable history, which is read again later.
- `src/tests/uploadPost.spec.ts` adds 11:
  - a named reader's page reduced to the site's link at the actual storage write;
  - a stored link rewritten at startup;
  - no start for an instance no longer listed, nor for an entry the history would not
    keep;
  - the start written although memory held it;
  - no start while the history cannot be read, and the earlier start kept and marked;
  - operations and retries answering meanwhile;
  - the retry's search in URL mode, after a failed staging and without a link;
  - a malformed exact match;
  - an instance list with an ID the history would not keep.
- **Mutation check:** each correction was undone in turn, and each makes at least one test
  fail:
  - the host check (1) and the stored link kept as is (2);
  - the source searched whatever the provenance (2);
  - nothing kept from a failed staging (1);
  - the start not written again (1), the instance check (1) and the start's state not
    checked (1);
  - an unreadable history read as empty (2);
  - the lenient instance list (1);
  - a malformed match taken (1);
  - the read failures in operations and retries not caught (1 each).
- **Results:** 276 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass;
  web-ext lint 0 errors, 12 warnings, 1 notice, as at the baseline.
- **Firefox harness** (against the development instance, 2026-12-11): 25 checks passed,
  none failed, the stored-history and console checks included.


<a id="t-014"></a>

## T-014 — Let the user choose the image to import

**Status:** In Review (built 2026-12-11)
**Owner:** Implementer
**Phase:** 4
**Depends on:** T-011
**Relevant context:** REQ-027; upstream #14, #52 and #61;
`src/popup/pages/PopupMain.vue`; the operation registry's key, which uses the content URL
(DEC-007)
**Risk:** Medium — changes which content an import sends

### Acceptance criteria

- In the popup, the user can pick another image found on the page, or enter the image's
  address, before importing.
- The chosen address goes through the same checks, upload path and duplicate detection as
  a scraped one. It is never sent as the post's source unless the user sets it.
- An operation started with a chosen image is tracked and shown again like any other.
- An address that cannot be fetched gives an error the user can act on.
- Unit tests cover the choice, and the Firefox harness covers one import with a
  corrected image.
- No new permission is requested.

### Implementation record — 2026-12-11

Described in [ARCHITECTURE §3](ARCHITECTURE.md#arch-flows) ("Choosing the image").

**The chooser.** Under the post list, "Choose another image" lists the page's other images
and videos, largest first, and accepts an address.
- **The list** comes from the content script's new `list_images` message. It includes
  links straight to image files and leaves out images under 32 pixels a side.
- **An address** is made absolute against the page. Only `http` and `https` without
  credentials are accepted, each refusal with a message.
- **After choosing,** the popup says "Importing an image you chose." and offers "Use the
  page's image".
- **The code:** `src/imageChoice.ts`, `src/contentScripts/index.ts` and `PopupMain.vue`.

**Same path as a scraped image.**
- **Upload:** the post's content URL is replaced. Content mode stages the chosen file;
  URL mode lets the instance fetch it, with the same instance checks and duplicate
  detection.
- **Results:** they belonged to the other image, so they are cleared, and the post gets
  a key from the chosen address. A file staged for the page's image is therefore never
  used for the chosen one.
- **Source:** the chosen address is recorded as fetched, so it is never sent as the
  post's source.
  - This is stricter than the criterion's "unless the user sets it". Since T-008, every
    fetched URL is left out of a new post's source, even one the user typed. Relaxing
    that for typed entries would change a reviewed security rule, so it was left as it is.

**Shown again.** The operation record keeps the scrape's key and the chosen address, in
memory only. `get_operations` finds it from the page, and a reopened popup switches the
post to the chosen image when that operation is the newest. After the user chooses
themselves, nothing is switched.

**Errors the user can act on.**
- The popup's HEAD request now treats an error status as a failure, except 405 and 501,
  which mean the server refuses HEAD.
- A missing chosen image shows "Couldn't load the image at this address: The address
  answered HTTP 404. Check the address, or choose another image."
- The same check stops a missing `extraContentUrl` from replacing a scraped post's
  content URL, which it used to do.

**Tests.**
- `src/tests/imageChoice.spec.ts`:
  - address parsing and refusals;
  - the offered list: duplicates, schemes, tiny images, order and limit;
  - labels and video detection;
  - choosing, going back, and the source filter;
  - the reopened popup's switch, and its absence after the user's own choice.
- `src/tests/uploadPost.spec.ts`, against the background page:
  - the chosen file staged and sent, its address left out of the source;
  - the record found again by the scraped key;
  - the page image's staged file never reused;
  - URL mode.
- **Results:** unit tests 185 passed. eslint, prettier and the build pass. `web-ext lint`
  gives 0 errors, 12 warnings and 1 notice, as at the baseline. The manifest is
  unchanged.
- **Firefox harness:** the new `choose-image` scenario passed against the development
  instance. On a page with two images it:
  - listed the one the page reader did not take, and imported it;
  - checked that the post stores that file's checksum, with only the page as its source;
  - reopened the popup and found the import shown with the chosen image;
  - checked the messages for a `file:` address and for a missing image.

### Review round 1 corrections — 2026-12-11

[Review round 1](reviews/T-014.md#round-1) found three issues.

**[T-014-F001](reviews/T-014.md#t-014-f001), a token staged for another image.** The
popup makes a post's key from the scraped address, then may replace the content with a
redirect target or a preferred address. Choosing the scraped address again gave it the
scrape's key, so the background page reused the token staged for the replacement. Two
changes, each enough on its own:
- a chosen image gets a key of its own, `chosenKeyOf`, which never equals a scraped key;
- the background page keeps the address each token was staged from, and `keptFile`
  returns a token only for a post whose content is that address.

**[T-014-F002](reviews/T-014.md#t-014-f002), the redirected address in the console.** The
popup logged the address a HEAD request ended at, which the chooser now reaches with any
address. It logs only that the address changed.

**[T-014-F003](reviews/T-014.md#t-014-f003), HEAD refusals read as metadata.** The
answer is read by `contentDetails` (`src/api/source.ts`). A 405 or 501 gives no details
at all: no type error from a refusal page, and no size or type taken from it. The address
is still used, as before T-014.

**Tests.**
- `src/tests/imageChoice.spec.ts`: the scraped address chosen after the popup replaced it
  gets its own key; a chosen key never equals a scraped one.
- `src/tests/uploadPost.spec.ts`: a token staged for a redirect target is not used for
  the scraped address under the same key; the file is staged again.
- `src/tests/source.spec.ts`: `contentDetails` reads a good answer, refuses a 404 and a
  page, and reads nothing from a 405 or 501, whatever its headers say.
- **Mutation check:** against the previous background page, the token test fails; against
  the previous chooser key, 3 tests fail.
- **Results:** 245 unit tests passed. eslint (one warning, unchanged from the baseline),
  prettier, `tsc --noEmit` and the build pass.

**Adjacent findings, not changed here** (AGENTS §7): the popup's `console.dir` of the
scrape results prints every scraped address, and the background page's upload
notification shows the content address. Both predate T-014; they are reported for a
follow-up.

<a id="t-008"></a>

T-008, carried into this phase, is complete: [its record](COMPLETED_TASKS.md#t-008).
