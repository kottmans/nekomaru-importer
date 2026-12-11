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

**Status:** In Review (design written 2026-12-11)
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

<a id="t-013"></a>

## T-013 — Implement persistent history and safe retry

**Status:** Ready (T-012's design is written; its review runs alongside)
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

<a id="t-008"></a>

T-008, carried into this phase, is complete: [its record](COMPLETED_TASKS.md#t-008).
