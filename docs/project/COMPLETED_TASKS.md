# COMPLETED_TASKS.md — Nekomaru Importer

**Purpose:** Completed and cancelled tasks, with their outcome and evidence.
**Owner:** Planner; Implementer and Researcher for their own tasks
**Last updated:** 2026-12-13
**Update when:** A task closes or reopens, or a closed record needs a dated correction.

Historical record. Unfinished work is in [TASKS](TASKS.md). Each entry keeps its task ID and
heading; dated closure and correction sections follow the original entry.

---

<a id="t-001"></a>

## T-001 — Adopt the documentation convention and record the fork baseline

**Status:** Complete
**Completed:** 2026-12-09
**Owner:** Planner
**Phase:** 0
**Relevant context:** DOC-001, DEC-001 to DEC-004
**Review base:** `main@ba70f248`
**Review record:** [reviews/T-001.md](reviews/T-001.md) — round 1 (head `942019e`):
Changes requested
**Risk:** Low — documentation only; no code, build or behavior change
**Required checks:** relative links and anchors resolve; no instance details or secrets in
the diff

### Scope

Create AGENTS, README, SECURITY, `docs/UPSTREAM.md` and the `docs/project/` set; record
the adoption, fork and baseline decisions; ignore handoff files.

### Acceptance criteria

- A fresh session can find the purpose, current phase, next task, canonical sources,
  role boundaries, required checks and Git rules from the repository alone.
- No upstream-owned file other than `README.md` and `.gitignore` changes.
- The diff contains no instance host name, domain, account, e-mail or credential.
- An independent review of the project definition records no open blocking finding.

### Out of scope

Code, manifest, build or CI changes.

### Closure — 2026-12-09

**Outcome:** The documentation set, adoption record (DOC-001) and fork decisions (DEC-001
to DEC-004) are in place. Review surfaced an inherited credential-logging weakness, now
documented in SECURITY.md with a proposed fix ([T-006](#t-006)).

**Reviewed range:** `ba70f248..f28c105`. Independent review by Codex in fresh sessions,
two rounds, recorded in [reviews/T-001.md](reviews/T-001.md):

| Round | Head | Verdict |
|---|---|---|
| 1 | `942019e` | Changes requested (F-001, F-002, F-003 blocking; F-004 to F-006 Low) |
| 2 | `f28c105` | Approved; F-001 to F-004 and F-006 resolved; F-005 open (Low); F-007 opened (Low) |

Human acceptance of the approved head has not been recorded.

**F-005 and F-007 disposition:** non-blocking wording corrections applied in this closure
commit as completion synchronization: ARCHITECTURE §6 now notes that tag pushes bypass the
path filters and that the listed build's manual-dispatch arm does not match as written
(F-005), and ARCHITECTURE §3 excludes the "Upload as URL" fallback from the
"always upload as content" override (F-007). The commit after the approved head contains
only that wording, this record and coordination updates; reviewer verification of F-005 and
F-007 is pending and may ride the next review that covers these files. T-004 replaces the
workflow that F-005 describes.

**Checks:** relative links and anchors resolved in both rounds; whitespace and private-data
checks passed. No runtime checks apply to this documentation-only task.

**Limits carried forward:** whether Firefox retains background-page console entries is
unverified; the hypotheses in ARCHITECTURE §4 are untested until T-005.

---

<a id="t-002"></a>

## T-002 — Record the unmodified baseline and document local development

**Status:** Complete
**Completed:** 2026-12-09
**Owner:** Implementer
**Phase:** 0
**Depends on:** T-001 committed
**Relevant context:** ARCHITECTURE §6–§7; TESTING §2
**Risk:** Low — no source change
**Required checks:** the commands below, on the baseline tree

### Scope

On `ba70f248`, without modification: install dependencies from the lockfile with the
pnpm major version upstream CI uses; run lint, tests, the production build and
`web-ext lint`; load the build in a temporary Firefox profile with `web-ext run`. Record
tool versions, commands, results and failures. Create `docs/DEVELOPMENT.md`.

### Acceptance criteria

- TESTING records the verified commands and baseline results; every failure is a known
  gap, not fixed in passing (the test importing a missing `Logo.vue` is expected to fail).
- `docs/DEVELOPMENT.md` lets a new contributor build and load the extension.
- The temporary profile is discarded; the maintainer's Firefox profile is untouched.

### Closure — 2026-12-09

**Outcome:** Dependencies install from the lockfile; lint, build and `web-ext lint` pass;
the build loads in Firefox; the upstream test suite fails on its broken placeholder test.
`docs/DEVELOPMENT.md` documents setup and commands. The formatting question is settled:
`.prettierignore` excludes the project documentation (TESTING §8).

**Environment:** development workstation, Fedora, Node.js 24.22.3, pnpm 12.28.0 (installed
for the user under `~/.local`), Firefox 161. Tree identical to `ba70f248` apart from
documentation.

```text
pnpm install --frozen-lockfile: 751 packages; lockfile passes pnpm's supply-chain checks;
  5 dependencies built (@parcel/watcher, esbuild and others)
pnpm lint (eslint 8.57.1): exit 0
pnpm test (vitest 1.6.1): starts watch mode and does not exit
CI=true pnpm test: exit 1; tests/demo.spec.ts passed (1 test);
  components/__tests__/Logo.test.ts failed: cannot resolve "../Logo.vue"
pnpm build: exit 0; extension/manifest.json version 0.0.0, manifest_version 2, no add-on ID
pnpm extlint (web-ext 8.10.0): exit 0; 0 errors, 12 warnings
  (UNSAFE_VAR_ASSIGNMENT x9, ICON_SIZE_INVALID x2, DANGEROUS_EVAL x1),
  1 notice (MISSING_DATA_COLLECTION_PERMISSIONS)
web-ext run, headless temporary profile: "Installed .../extension as a temporary add-on";
  stopped after 60 s; the leftover temporary profile was deleted
prettier 3.9.6 --check . before .prettierignore: 11 documentation files plus
  pnpm-lock.yaml and pnpm-workspace.yaml; after: only the two pnpm files
```

**Review:** none required. The task changed documentation and added `.prettierignore`,
which affects only the manual formatter, not the build, lint, tests or manifest
(TESTING §7).

**Not fixed, by scope:** the failing placeholder test, the `web-ext lint` warnings and the
missing data-collection declaration are recorded as known gaps.

---

<a id="t-003"></a>

## T-003 — Triage upstream issues and pull requests at the baseline

**Status:** Complete
**Completed:** 2026-12-09
**Owner:** Researcher
**Phase:** 0
**Relevant context:** DEC-004; `docs/UPSTREAM.md`
**Risk:** Low — documentation; proposals only

### Acceptance criteria

- Every open issue (17) and pull request (1) in `neobooru/SzuruChrome` at the baseline has
  a register entry with a disposition and evidence.
- Entries that belong to `neo-scraper` rather than the extension are identified.
- Proposed tasks are listed for the maintainer's decision; none is created without it.

### Closure — 2026-12-09

**Outcome:** All 17 open issues and the 1 open pull request have a register entry in
[UPSTREAM](../UPSTREAM.md#register), with a disposition and the evidence or reason for it:
2 owned by existing fork work (#50 by IMPORT-001, #43 by T-004), 1 fixed at the baseline
(#60), 3 belonging to `neo-scraper` (#52, #61, #71), 3 to watch (#3, #69, PR #57) and 9
feature requests.

**Method:** the open lists were read from GitHub on 2026-12-09; none was opened or closed
after the baseline, so the set equals the set at `ba70f248`. Each claim was checked against
the baseline source and, for scraping behavior, against the pinned `neo-scraper` 0.11.1
package (the latest release). Nothing was run against the live sites, so entries about
site behavior say "unverified" where the code alone cannot settle them.

**Proposed tasks:** none. No item is both a confirmed defect in the extension and outside
existing work. PR #57 (popup links in private windows, #3) is recorded as an input to the
IMPORT-001 fix design, which reworks the same result links.

**Register vocabulary:** the dispositions **Proposed**, **Feature** and **Support** were
added so that a feature request or a question is not recorded as a declined item; a
decline is the maintainer's decision.

**Review:** none required; the task changed documentation only (TESTING §7).

---

<a id="t-004"></a>

## T-004 — Replace the upstream CI workflow and enable Actions

**Status:** Complete
**Completed:** 2026-12-10
**Owner:** Implementer
**Phase:** 0
**Depends on:** T-002
**Relevant context:** ARCHITECTURE §6; DEC-001; REQ-033; upstream issue #43
**Risk:** Medium — the upstream workflow signs with upstream's add-on IDs and credentials
**Required checks:** workflow syntax check; one successful run on the fork after enabling

### Scope

Replace `.github/workflows/build.yaml` with a workflow that installs, lints, tests and
builds an unsigned artifact, with no signing step and no upstream add-on ID. Decide
whether GitVersion (which needs .NET) stays for version numbers. Enable Actions only after
the change is pushed with the maintainer's approval.

### Acceptance criteria

- No workflow references upstream's add-on IDs or signing secrets.
- The workflow passes on the fork.

### Closure — 2026-12-10

**Outcome:** upstream's signing workflow, its GitVersion setup and `GitVersion.yml` are
removed, and `.github/workflows/ci.yaml` installs from the lockfile, lints, tests, builds,
runs `web-ext lint` and uploads the unsigned `extension/` directory for 14 days. It has
read-only repository access, uses no secrets, sets no add-on ID and pins actions to commit
hashes. GitVersion's removal is [DEC-005](DECISIONS.md#dec-005). Upstream's failing test
for a nonexistent `Logo.vue` is removed. Actions is enabled on the fork with only
GitHub-owned actions and `pnpm/action-setup` allowed and commit pinning required; the
default workflow token is read-only and cannot approve pull requests.

**Reviewed range:** `136df01..30f13b3`. Independent review by Codex in a fresh session,
one round, approved at `30f13b3` ([reviews/T-004.md](reviews/T-004.md)).

**First run on the fork:**
[run 48443711844](https://github.com/kottmans/nekomaru-importer/actions/runs/48443711844),
manual dispatch on `99cc9fb`, successful: lint, tests, build and `web-ext lint` (0 errors,
12 warnings, the baseline); artifact `nekomaru-importer-unsigned`, 409,688 bytes, expiring
2026-12-24.

**Limits carried forward:** the artifact is unsigned, so Firefox loads it only temporarily
until signed releases in Phase 5; the `web-ext lint` warnings and missing data-collection
declaration remain known gaps.

---

<a id="t-007"></a>

## T-007 — Carry tag types into instances whose default category has another name

**Status:** Complete
**Completed:** 2026-12-09
**Owner:** Implementer
**Phase:** 2 (carried in; not a Phase 2 deliverable)
**Depends on:** T-002
**Relevant context:** REQ-020, REQ-022; upstream issue #65; T-008, which later hands the
rules to an instance that offers them
**Risk:** Low — the post-upload tag update and one option
**Required checks:** lint, tests, build

### Scope

After an upload, the extension sets the scraped category only on tags whose category is
literally named `default` (`src/background/main.ts`), so on an instance whose default
category has another name no tag is ever categorized. Use the default category the
instance reports (`default: true` in its tag-category list) there. The two display checks
that compare against the same name (`src/utils.ts`, `src/options/App.vue`) only choose
tag colours: a default category with another name is shown in its own colour, as the
instance shows it. They stay unchanged, to keep the fix small enough to offer upstream,
which the maintainer agreed to on 2026-12-10 once it has been reviewed.

### Acceptance criteria

- With a default category of any name and categories named after the scraped types, an
  imported post's new tags get those categories; tags already in a non-default category
  are unchanged; types with no matching category stay in the default category.
- Automated tests cover a default category named `default` and one with another name.
- An option, on by default, enables or disables carrying tag types over; with it off, no
  tag's category is changed.
- A planned tag is written only if the tag found still has exactly the names the post
  listed and is in the instance's default category as read just before the write, and
  the target category still exists. Each write carries the freshly fetched tag's
  version. The concurrency limit of the server's tag API is stated in the code
  ([T-007-F001](reviews/T-007.md#t-007-f001), rounds 1 and 2).
- Every planned tag is fetched by its literal name (`tag/<name>`, no search syntax),
  however many there are and whatever characters the name contains; a name that is only
  `.` or `..` cannot be used in a request path and is left alone. Each planned tag is
  counted once and written at most once. The finished state says how many tags changed
  and how many were left alone, including after an error
  ([T-007-F002](reviews/T-007.md#t-007-f002), rounds 1 to 3).
- A failure while setting categories, whatever value it rejects with, is reported as
  that step's failure: the post stays reported as uploaded and pool updates still run.
  Each field of the error is read once and checked. The popup always shows a failure
  message, as plain, bounded text or a fixed fallback, and the log line has a fixed form
  ([T-007-F003](reviews/T-007.md#t-007-f003), rounds 1 to 3).
- Tests through the background message handler cover these cases and a failed post
  creation.

### Closure — 2026-12-09

**Outcome:** after an upload, new tags get the category their type has on the source site
whatever the instance's default category is named, under the option "Give new tags their
category from the source site", on by default. The step lives in `src/tagCategories.ts`:
each planned tag is fetched again by name and written only if it still has the names the
post listed and is still in the default category as read just before the write. A
failure in the step leaves the post reported as uploaded and pool updates running, and
the popup reports how many tags changed, how many were left alone and why the step
stopped. The display checks in `src/utils.ts` and `src/options/App.vue` are unchanged,
as scoped.

**Reviewed range:** `e021cab..8ae703f`, plus the formatting-only `f2a8335`. Independent
review by Codex in fresh sessions, four rounds ([reviews/T-007.md](reviews/T-007.md));
rounds 3 and 4 were authorized under the maintainer's delegation. F001 and F003 are
resolved. The round 4 verdict stands at Changes requested for F002 (Medium). The
maintainer directed on 2026-12-09 that round 4 is the final pass unless a Critical issue
is found. On that direction, the task closes under the maintainer's delegation with the
limit below accepted and tracked as [T-009](#t-009), not approved by review.

**Accepted limit (T-007-F002, round 4):** a tag name that contains a percent escape,
such as `sample%20tag`, is decoded twice on the way to the server (Waitress forms the
path, then the server unquotes the route parameter), so its lookup finds no tag, or a
different tag. The step then leaves it unchanged and reports it as missing. No other tag
is written in its place, because the names check rejects any tag the post did not list.
The criterion that every planned tag is fetched by its literal name holds except for
these names.

**Checks at `f2a8335`:** 50 tests, lint, Prettier on `src`, `tsc --noEmit`, the production
build and `web-ext lint` (0 errors, 12 warnings, 1 notice, the baseline) pass. The four
code commits apply cleanly to upstream at `ba70f248`.

**Not verified:** an end-to-end import in Firefox against the development instance.

### Correction — 2026-12-09

T-007 is not offered upstream. The maintainer withdrew the agreement recorded in its scope:
the fork is self-contained ([DEC-006](DECISIONS.md#dec-006)). The prepared branch was
deleted unopened. The display checks were left unchanged partly to keep the change small
for that offer; with the offer gone, they stay as scoped, because they show a default
category in its own colour, as the instance does.

---

<a id="t-006"></a>

## T-006 — Stop writing credentials to the console

**Status:** Complete; approved in the combined review (T-006-F002 verified on 2026-12-10)
**Completed:** 2026-12-09
**Owner:** Implementer
**Phase:** 2 (first task of the phase)
**Depends on:** T-002
**Relevant context:** `SECURITY.md` (first known weakness); review finding F-001 in
[reviews/T-001.md](reviews/T-001.md); AGENTS §7 (Credentials and stored data)
**Risk:** Medium — security fix in shared message and error paths
**Required checks:** lint, tests, build; security-focused review

### Scope

Remove the API token and authorization headers from everything the extension logs: the
background page's logging of received commands, logged request errors, and any other
console output that can contain the instance configuration.

### Acceptance criteria

- No console output from the popup, options or background page contains an API token or
  an `Authorization` header value, in success and failure paths.
- Automated tests feed synthetic token-bearing commands and failing requests through the
  logging paths and fail if the token appears in console output.
- Errors still identify the failing operation, endpoint and status, so diagnosis remains
  possible.

### Closure — 2026-12-09

**Outcome:** `src/logging.ts` describes commands by name and failures in one line built
from individually read, checked fields: a request error by method, endpoint (origin and
path only) and status or error code; a szurubooru error by name and description (by name
only since the review round 1 corrections below). The
background page's and the popup's logs of every received command, the background page's
`console.error` of upload and update failures, the popup's log of a failed content check,
and the dump of each new post's request body now use it. `getErrorMessage` always returns
text, so a raw error object never reaches a status message or the console, and it no
longer throws on `null`.

**Tests:** `src/tests/logging.spec.ts` (8) feeds request errors carrying a synthetic token
in the `Authorization` header, request body and URL through the helpers.
`src/tests/uploadPost.spec.ts` adds 3 tests through the background message handler, with a
token-bearing instance configuration: a successful upload, an upload failing without a
server response, and a failing post update. They fail if the token, or its Base64 form in
the header, appears in any console output. Against the previous source, these 4 of the 61
tests fail. Lint, Prettier on `src`, `tsc --noEmit`, the build and `web-ext lint` (0
errors, 12 warnings, 1 notice, the baseline) pass.

**Review:** done without a per-task review, by the maintainer's choice of one combined
review on 2026-12-09. The security-focused review TESTING asks for is part of that review.

**Not verified:** the console of a running Firefox; the popup's message log is covered
through the shared helper, not by mounting the popup.

### Review round 1 corrections — 2026-12-10

[T-006-F001](reviews/T-006.md#round-1): `describeError` copied an instance error's
`description`, and other errors' `message`, into the console. Either text can echo
request data. It now writes known identifiers only:
- an error's name, or else its class, and only when it is an identifier;
- for a request error, the method, the endpoint (origin and path) and the numeric status
  or Axios error code (`describeRequest`).

When `requestError` converts a request error into the instance's own error or an
unanswered one, it keeps that request description in a non-enumerable property. So the
log still says which request failed, for example
`PostAlreadyUploadedError: POST https://…/api/posts failed: HTTP 409`. The popup still
shows the instance's own text through `getErrorMessage`.

**Tests:**
- `src/tests/logging.spec.ts`: 4 new or rewritten cases put a synthetic marker in a
  description, a title, a message, a name and an error code.
- `src/tests/uploadPost.spec.ts`: one case puts a marker in the instance's error
  description for a post creation, a pool, a reverse search and a post update, through
  the background handler. It checks the marker reaches the popup's state and no console
  line. It does not depend on the Axios configuration tests.

**Mutation check:** all 5 fail against the previous formatter.

### Review round 2 correction — 2026-12-10

[T-006-F002](reviews/T-006.md#round-2): `requestError` returned an Axios error unchanged
when it was neither the instance's error nor an unanswered request, for example an HTTP 500
with an HTML body. That error carries its request configuration, `Authorization` header
included. The merge popup's post load had no error handler, and its staging rethrew. Vue's
production build writes an unhandled component error to the console as the object itself.

- **No Axios error leaves the API client.** `requestError` now turns every remaining Axios
  failure into a plain error in the instance's shape: `RequestError` ("The instance
  answered HTTP 500.", or "The request to the instance failed." without a response) or,
  for a request the extension cancelled, `CanceledError`. Each keeps only the request
  description of round 1, in its non-enumerable property. Browser `fetch` errors, which
  carry no credentials, are unchanged.
- **The merge popup handles its failures.** A failed post load shows "Couldn't load post
  N." with the error's message, a failed staging shows "Couldn't upload content.", and a
  failed hand-off to the background page marks that merge as failed. Each is logged with
  `describeError`.
- **Every page logs an unhandled error safely.** `setupApp`, used by the popup and the
  options page, sets Vue's `errorHandler` to `logUnhandledError`, which writes only
  `describeError` of the error.
- The tag and pool autocomplete lookups had no error handling either. They now ignore a
  query that a newer one cancelled and log any other failure with `describeError`.

**Tests:** `src/tests/requestErrors.spec.ts` (8) runs the real API client over Axios with
only its network adapter replaced, so the errors are the ones Axios builds, with the
`Authorization` header in their configuration:
- an HTTP 500 with an HTML body, an HTTP 418 with a JSON body that is not the instance's
  error, a request Axios could not make, a cancelled request and the instance's own error.
  Each error, inspected with non-enumerable properties, holds neither the synthetic token
  nor its Base64 form.
- the merge popup mounted with that client: the failed post load and the failed staging
  are shown, and no console call holds the token. The mount writes an unhandled error to
  the console as Vue's production build does.
- `setupApp` installs `logUnhandledError`, which logs a raw Axios error by its request
  description only.

**Mutation check:** against the previous source, 6 of the 8 fail. They still fail with
only their leak assertions kept, both merge paths included. The cancelled request and the
instance's own error never carried the request, so they pass on both.

**Checks:** 162 tests in 11 files, eslint, Prettier, `tsc --noEmit`, the build and
`web-ext lint` (0 errors, 12 warnings, 1 notice, the baseline) pass. The Firefox harness,
run with this build against the development instance, passed all 20 checks, and no token
appeared in its 274 lines of browser output.

---

<a id="t-009"></a>

## T-009 — Categorize tags whose names contain a percent escape

**Status:** Complete; approved in the combined review (round 1)
**Completed:** 2026-12-10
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

### Closure — 2026-12-10

**Decision (under the maintainer's delegation):** fix the decoding in the server, and have
the extension tell such names apart on servers that still decode twice. Nekomaru T-021
now decodes each route parameter once, so on a Nekomaru instance a name such as
`sample%20tag` is fetched and categorized like any other. The extension still encodes each
name once, as both web clients do; no encoding of its own could address these names on
every stack.

**Outcome:** the tag path is built in one place, `tagPath` in `src/api/paths.ts`. When a
planned tag whose name holds a percent escape is not found, or the lookup returns a tag
with other names, the category step leaves it as `unaddressable`, logged as "the
instance cannot look up its name in a request path", never as missing or renamed. A bare
`%` without two hex digits is unaffected and categorized on either server.

**Tests:** the fake instance in `src/tests/uploadPost.spec.ts` now resolves each request
the way the server does: it encodes the name with the extension's `tagPath` and decodes
the path once (Nekomaru after T-021) or twice (upstream), with Python's `unquote`
semantics. Every existing category test therefore runs through the real encoding. Four
new cases: an escaped name categorized when decoded once; reported as unaddressable when
decoded twice; a twice-decoded name that reaches another tag (`x%41` reaching `xA`) writes
nothing; a bare `%` categorized on both. Without the new rule, 2 fail. The server side is
tested against a real Waitress server in nekomaru's `test_app_paths.py` and was checked
in the development instance (nekomaru T-021). All 94 tests, lint, Prettier,
`tsc --noEmit`, the build and `web-ext lint` (0 errors, 12 warnings, 1 notice, the
baseline) pass.

**Review:** part of the maintainer's combined review.

---

<a id="t-005"></a>

## T-005 — Reproduce the missing feedback and trace the lifecycle

**Status:** Complete; approved in the combined review (round 2)
**Completed:** 2026-12-10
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

### Closure — 2026-12-10

**Method.** `e2e/firefox/reproduce.mjs` (new; how to run it is in
[DEVELOPMENT](../DEVELOPMENT.md#reproducing-in-firefox)) drives the production build in
headless Firefox 161.0 on a throwaway profile through WebDriver BiDi. It installs the build
as a temporary add-on under a test-only ID, opens the popup page in a background tab next
to a local test page so that the popup scrapes that page as it does from the toolbar, and
reads what the popup shows. The add-on reaches the development instance (nekomaru at
`1d6467bb`, tag import on) through a loopback proxy that can delay, hang or fail chosen
requests. The harness creates an API token for the development regular user and deletes
it, and deletes only the posts made from the images it generated. Firefox's own toolbar
popup was not driven; a popup page in a tab loads the same code and closes the same way.
Firefox's notification permission is not involved: the setting decides alone.

**Results** (run of 2026-12-10 on the build of `23b122b`, hang scenarios observed for
30 s; an earlier run held them for 60 s with the same result; after T-008's correction of
the tag import line, `bb2f1e7`, the import control, the pool failure and T-008's checks
were run again with the same outcomes and no empty tag line):

| Scenario | Hypothesis | Result |
|---|---|---|
| import, popup open | control | "Uploaded post 65" with its link |
| close during import, reopen after | H1 | post 66 created; reopened popup shows nothing |
| close and reopen during import | H1 | post 67 created; reopened popup shows nothing, also after completion |
| import an exact duplicate | control | "Post already uploaded (68)" with its link |
| duplicate, popup closed and reopened | H1 | reopened popup shows no warning |
| Find Similar, popup closed and reopened | H1 | reopened popup shows nothing |
| instance never answers post creation | H2 | "Uploading…" throughout |
| instance never answers Find Similar | H2 | "Searching for similar posts…" throughout |
| instance never answers file staging | H2 | "Uploading…" throughout |
| post creation delayed 20 s, popup open | control | "Uploaded post 70" |
| pool lookup fails after creation | H3 | post created; popup says "Couldn't upload post." |
| Find Similar without per-instance data (injected) | H4 | no request, nothing shown |
| post creation fails (HTTP 500) | control | "Couldn't upload post." with the instance's message |
| file staging fails (HTTP 502) | new | "Couldn't upload post. [object Object]" |
| notifications off, then on | control | 0, then 1 notification created |

Every hypothesis is confirmed (ARCHITECTURE [§4](ARCHITECTURE.md#arch-hypotheses)), and each
symptom in REQUIREMENTS §1 has a reliable reproduction: no confirmation after an import
(H1, H2), no result from Find Similar (H1, H2, H4), and a missing duplicate warning (H1).

**Automated reproductions.** The harness reports each case as `REPRODUCED` on this
baseline and is the regression check for the fix; it needs Firefox and a running
development instance, so it does not run in CI. The one case expressible as a unit test,
H3, is `it.fails` in `src/tests/uploadPost.spec.ts`: it passes while the defect exists and
fails once it is fixed (checked by inverting its assertion). The popup's own logic (H1's
matching, H4, the error formatting) has no unit test, because the popup component is not
tested in isolation yet.

**Also checked in the same runs:** no API token or `Authorization` value in 175 lines of
browser console output (T-006), and T-008's tag import and source rules (recorded there).

**Next:** [T-010](COMPLETED_TASKS.md#t-010), the design of the fix.

**Review:** part of the maintainer's combined review.

### Review round 1 corrections — 2026-12-10

[T-005-F001](reviews/T-005.md#round-1): the harness created its API token before the
`try`/`finally`, so a failed browser launch skipped revoking it and removing the profile.
A failed post or tag deletion during cleanup also stopped the revocation. Now:
- All of setup, token and browser launch included, runs inside the `try`.
- Each cleanup step runs on its own, its failure reported and counted as a failed run:
  quitting Firefox, deleting the run's posts, deleting its tags, revoking the token,
  removing the profile.
- The API helper's errors name the method, the first path segment and the status only,
  since a `user-token/<name>/<token>` path holds the token.
- A missing Firefox binary is reported as a setup failure; before, it ended Node before
  cleanup ran.

**Checked:** a run with a nonexistent Firefox path ended with "setup: Firefox could not
start: ENOENT", then the cleanup line, and left no harness token on the development
instance. The `TASKS.md` link to T-010 above now points at its completed record.

---

<a id="t-010"></a>

## T-010 — Design reliable feedback for imports and Find Similar

**Status:** Complete; approved in the combined review (round 1)
**Completed:** 2026-12-10
**Owner:** Implementer; decided under the maintainer's delegation
**Phase:** 2
**Depends on:** T-005
**Relevant context:** REQ-010 to REQ-018; ARCHITECTURE §3 and [§4](ARCHITECTURE.md#arch-hypotheses)
**Risk:** Medium — changes how the popup and the background page share operation state

### Scope

Design the fix for every cause T-005 confirmed: results kept only in the popup and
delivered only by broadcast (H1), requests without a timeout (H2), post-creation steps
sharing the upload's error path (H3), Find Similar's silent return (H4), and error objects
shown as `[object Object]`. Decide where operation state lives (for example the
background page or extension storage), how a reopened popup finds the operations of the
page it shows, which requests get which timeouts, and how an unknown outcome is shown
(REQ-015). Record the decision in DECISIONS and the design in ARCHITECTURE.

### Acceptance criteria

- The design states, for each T-005 scenario, what the user sees after the fix.
- It keeps notifications independent of the popup (REQ-016) and leaves upstream's
  behavior unchanged where T-005 found it correct.
- The implementation task it defines turns each `REPRODUCED` scenario of
  `e2e/firefox/reproduce.mjs` into a passing check, and the expected-failure unit test in
  `src/tests/uploadPost.spec.ts` into a normal one.

### Closure — 2026-12-10

The design is ARCHITECTURE [§3a](ARCHITECTURE.md#arch-feedback-design), decided as
[DEC-007](DECISIONS.md#dec-007) under the maintainer's delegation. It states what the user
sees for each T-005 scenario, keeps notifications independent, and defines
[T-011](#t-011), whose criteria require every reproduced scenario of the Firefox
harness and the expected-failure unit test to pass after the fix.

**Review:** part of the maintainer's combined review.

---

<a id="t-011"></a>

## T-011 — Implement reliable feedback for imports and Find Similar

**Status:** Complete; approved in the combined review (round 2)
**Completed:** 2026-12-10
**Owner:** Implementer
**Phase:** 2
**Depends on:** T-010
**Relevant context:** REQ-010 to REQ-018; ARCHITECTURE [§3a](ARCHITECTURE.md#arch-feedback-design);
[DEC-007](DECISIONS.md#dec-007)
**Risk:** Medium — moves Find Similar and staging into the background page

### Acceptance criteria

- The design in ARCHITECTURE §3a is implemented: background operation registry keyed by
  page and content URL, `get_operations` on opening, updates applied by key, Find Similar
  and staging in the background with the `Referer` hook, deadlines with an unknown outcome
  for post creation, pools that never fail the upload, errors shown as text.
- `pnpm e2e:firefox` shows every scenario that was `REPRODUCED` in T-005 as fixed, with
  the controls and checks still `ok`; the harness's expectations are updated to the
  fixed behavior.
- The expected-failure unit test for pools becomes a normal test, and unit tests cover the
  registry, key matching, deadlines and the unknown outcome.
- Lint, tests, the build and `web-ext lint` pass.

### Closure — 2026-12-10

**Outcome.** The design in ARCHITECTURE [§3a](ARCHITECTURE.md#arch-feedback-design) is
implemented; §3 describes the resulting flows.

- `src/operations.ts`: the bounded registry (200 records, 24 hours), post keys from page
  URL, scraped content URL and name, and `applyRecord`, which shows a record on the
  popup's posts with its key.
- `src/background/main.ts`: every upload and search change is published under the post's
  key as `operation_updated`, ignoring a missing popup; `get_operations` and `find_similar`
  are handled; content is staged in the background with the post's `Referer` through its
  own `webRequest` hook, and what staging fetched is kept with the operation, so that a
  later upload still filters those URLs from the source (SEC-001); an expired token is
  staged again once for the search as for the upload; pools are tried one by one and
  their failures shown as `poolsError`; a timeout or lost connection on post creation is
  the `unknown` state.
- `src/api/index.ts` and `src/api/errors.ts`: per-request deadlines (`read` 30 s, `search`
  120 s, `write` 300 s, source `fetch` 120 s, stored as `timeouts` without an options UI)
  and plain `TimeoutError` and `NetworkError` objects in the instance's error shape.
- `src/popup/`: keys are set at scraping; the popup restores operations after scraping,
  applies updates by key, sends Import and Find Similar to the background, creates a
  missing per-instance entry, and shows the unknown outcome, the pool warning and every
  error as text. The old `set_post_upload_info` and `set_exact_post_id` messages are gone.

**Tests.** `src/tests/operations.spec.ts` (14): the registry's limits, keys, `applyRecord`
and the error classification. `src/tests/uploadPost.spec.ts` gains 11 cases through the
background handler: publishing by key and `get_operations`, the unknown outcome for a
timeout and for no connection, an instance error still failing, the duplicate kept,
staging with the `Referer` only during its fetch, and Find Similar's result, its single
run, its failure and retry, and a later upload reusing its token and filtering what it
fetched. T-005's expected-failure pool test is now a normal test with the warning
asserted. All 121 tests, lint, Prettier, `tsc --noEmit`, the build and `web-ext lint` (0
errors, 12 warnings, 1 notice, the baseline) pass.

**Firefox.** `e2e/firefox/reproduce.mjs` now checks the fixed behavior. Against the
development instance with 8-second deadlines, all 17 checks are `ok`:

| T-005 scenario | Now |
|---|---|
| close during import, reopen after | reopened popup shows "Uploaded post N" |
| close and reopen during import | "Uploading…" on reopening, then "Uploaded post N" |
| duplicate, popup closed and reopened | "Post already uploaded (N)" |
| Find Similar, popup closed and reopened | "No similar posts found" |
| instance never answers post creation | "Outcome unknown: The instance didn't answer within 8 seconds. The post may have been created; use Find similar to check." |
| instance never answers Find Similar | "Couldn't reverse search. The instance didn't answer within 8 seconds." |
| instance never answers file staging | "Couldn't upload post. The instance didn't answer within 8 seconds." |
| pool lookup fails after creation | "Uploaded post N" with "Couldn't add the post to the pool '…': Injected HTTP 500." |
| Find Similar without per-instance data | the search runs; "No similar posts found" |
| file staging fails (HTTP 502) | "Couldn't upload post. Injected HTTP 502." |

The controls (import, duplicate from another page, an answer 5 seconds before the
deadline, an instance error, notifications off and on), T-008's tag import and source
checks and the console token check stay `ok`. In the first full run the two
close-and-reopen scenarios still used 8- and 10-second instance delays, so post creation
hit the 8-second deadline and the popup reported an unknown outcome, correctly, since the
instance created the post after the extension gave up; with delays below the deadline both
pass.

**Requirements.** REQ-010 (confirmation with a link) and REQ-011 (duplicate with a link):
the import and duplicate checks. REQ-012 (Find Similar always ends): the reopen, hung and
missing-entry checks. REQ-013 (no silent failure): the failed import, staging and pool
checks. REQ-014 (pending shown): "Uploading…" and "Searching for similar posts…", also on
reopening. REQ-015 (unknown outcome): the hung import. REQ-016 (notifications distinct):
the notification check; the popup does not depend on them. REQ-017 (reopening keeps the
result): the four close-and-reopen checks. REQ-018 (regression tests): the harness and the
unit tests above.

**Limits.** The registry is in memory: a browser restart or add-on reload during an
operation loses it (persistent history is Phase 4). The harness opens the popup page in a
tab, not Firefox's toolbar popup; both load the same page and close the same way. The
harness needs Firefox and the development instance, so it is not in CI.

**Review:** part of the maintainer's combined review; Phase 2's exit also needs it.

### Review round 1 corrections — 2026-12-10

Findings from the [round 1 review](reviews/T-011.md#round-1):

- **T-011-F001.** A reply to `get_operations` or `find_similar` could arrive after a newer
  `operation_updated` broadcast and replace it. Every registry change now gives the record
  a higher `revision`: one more than the last, at least the clock in microseconds, so it
  also orders changes within one millisecond. `applyRecord`, which all three paths use,
  ignores a record older than the last one applied for that post and instance.
- **T-011-F002.** A gateway's 502, 503 or 504 after the request was forwarded was reported
  as a failed upload, though the instance never sends these statuses itself. `requestError`
  now turns them into a `GatewayError`, which `isUnanswered` treats like a timeout, so post
  creation reports an unknown outcome. From that state Find similar searches again, in the
  popup and in the background page, even after an earlier search found nothing. A new
  search clears the previous result. The search status lines also show while an upload's
  outcome is unknown.
- **T-011-F003.** The background page's Referer hook matched by URL across all requests.
  Its content fetch now carries a marker header with a random ID (`src/referrer.ts`). The
  hook swaps that header for the Referer registered under the ID and changes no other
  request, so a tab's request is never touched. Each overlapping fetch has its own ID. The
  popup's hook leaves marked requests alone and returns no headers for requests it does not
  change, so it cannot undo the background page's change. It also gave a tab's request for
  a scraped image's URL the post's Referer while the popup was open; it now changes only
  requests from the extension's own pages (`fromExtensionPage`), such as its image
  preview.
- **T-011-F004.** The popup's HEAD request for the content's details had no deadline. It
  now has the source fetch's deadline (`headWithDeadline`, `cfg.timeouts.fetch`). A timeout
  is logged and handled like any failed check, as before.

Also: the trailing blank line in `DECISIONS.md` is removed.

**Tests:** 18 new across 6 files.

| File | New tests | What they cover |
|---|---|---|
| `src/tests/operations.spec.ts` | 7 | revisions within one millisecond; an earlier reply against a later broadcast; a new search clearing the old result; 502, 503 and 504 as no answer whatever the body; the instance's own 500 kept |
| `src/tests/uploadPost.spec.ts` | 5 | an unknown outcome on a gateway answer; a fresh search after it; the marker-based Referer (only with the marked fetch, never a tab's request to the same URL, overlapping fetches, no marker without a referrer) |
| `src/tests/referrer.spec.ts` | 5 | the marker helpers; requests from the extension's own pages only |
| `src/tests/source.spec.ts` | 2 | the HEAD deadline |

**Mutation checks** (each against one reverted fix):
- Without the revision check, 1 test fails.
- Without the gateway class, 3 fail.
- With the previous background dedupe, 1 fails.
- Without the HEAD deadline, 1 fails.
- With the previous URL-keyed hook, 2 fail.

**Firefox.** The harness gains 3 scenarios:
- `gateway-error-then-find-similar`: a 502 from the proxy on post creation shows an
  unknown outcome naming the status, and Find similar sends a new search after one that
  found nothing.
- `referrer-only-on-own-fetch`: the page server receives the background page's fetch with
  the post's Referer, no marker header and no preflight request. With the popup open and
  the Referer set on every scraped entry, the page's own request for the image keeps the
  page as its Referer and the popup's own request carries the post's. Against the popup
  hook before `fromExtensionPage`, the page's request carried the post's Referer.
- `hung-source-preflight`: with HEAD requests unanswered, the automatic Find Similar result
  appears after the deadlines.

`failed-staging-message` now expects the gateway's text for its injected 502.

Two full runs against the development instance with 8-second deadlines:
- **First run:** 19 of the 20 checks passed. `tag-import-and-source` failed once: the
  popup opened on the image page did not list its posts within the harness's 10-second
  wait. It passed in 4 later runs, alone and after the scenarios that preceded it.
- **Second run:** all 20 checks `ok`.
- **Third run,** after the popup hook change, against the development instance rebuilt
  with nekomaru's round 1 corrections (`37af4541`): all 20 checks `ok`, and no token in 274
  lines of browser output.

---

<a id="t-008"></a>

## T-008 — Use the instance's tag import when it offers one

**Status:** Complete; approved in the combined review (round 2)
**Completed:** 2026-12-10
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

### Closure — 2026-12-10

Round 2 of the combined review approved T-008 and resolved T-008-F001
([record](reviews/T-008.md#round-2)). Not pushed until the maintainer approves.

---

<a id="t-014"></a>

## T-014 — Let the user choose the image to import

**Status:** Complete; approved in its own review (round 2, the final pass)
**Completed:** 2026-12-11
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

### Closure — 2026-12-11

The independent review approved T-014 in round 2, the final pass
([record](reviews/T-014.md#round-2)): T-014-F001 and T-014-F002 are resolved. Two limits
stay open as non-blocking, and are tracked as [T-015](TASKS.md#t-015):
- [T-014-F003](reviews/T-014.md#t-014-f003) (Medium): after a redirected HEAD request
  that the server refuses (405 or 501), the popup still takes the address it ended at as
  the image's address;
- a scraped title ending in the chosen key's marker can give a scraped key equal to a
  chosen one.

The adjacent findings above, the scrape dump and the notification's address, are
[T-016](TASKS.md#t-016).

Pushed with the maintainer's approval on 2026-12-11 (`81c82de`).

---

<a id="t-012"></a>

## T-012 — Design persistent history and safe retry

**Status:** Complete; approved in its own review (round 3)
**Completed:** 2026-12-11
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

### Closure — 2026-12-11

The independent review approved the design in round 3
([record](reviews/T-012.md#round-3)): T-012-F001 and T-012-F002 are resolved. Its
implementation is [T-013](TASKS.md#t-013).

Pushed with the maintainer's approval on 2026-12-11 (`81c82de`).

---

<a id="t-013"></a>

## T-013 — Implement persistent history and safe retry

**Status:** Complete; approved in its own review (round 4), with a later correction accepted under the maintainer's delegation
**Completed:** 2026-12-11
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

### Review round 3 corrections — 2026-12-11

[Review round 3](reviews/T-013.md#round-3) resolved T-013-F001 and T-013-F005, and kept
[T-013-F004](reviews/T-013.md#t-013-f004) open as Critical, with T-013-F002 and
T-013-F007 open as non-blocking. All three are corrected here.

**T-013-F004 (Critical), provenance taken from the wrong staging.** Two paths reached
the search with a source address while the fetch chain was unknown:
- a token kept from the instance's own URL-mode staging, reused by a retry in content
  mode for the same key;
- a successful staging followed by a failed restage, which left the earlier permission
  set. Round 2's review had found that check redundant, and it was wrongly removed.

Now `stagedFile` reports `traced` only for its own staging by the browser that saw every
redirect, never for a kept token or a URL-mode staging. A content-mode retry always stages
again, so that the fetch is its own. Each staging attempt withdraws the permission first.

**T-013-F002, the start pruned before it was written.** `HistoryStore.put` pruned the
history before saving, and the start could be the entry pruned, for example after the
clock was set back. Now a full history drops its oldest other entry, never the one being
written. `put` returns the entry as the written snapshot holds it, and `remember` passes
that on to the start's check.

**T-013-F007, a match without an ID.** `contentCheckOf` reads the answer: no match, a
match with a post ID, or, for any other shape (a match without an ID, an answer that is
not an object), a check that could not be made.

**Tests.** `src/tests/uploadPost.spec.ts` adds 5 and `src/tests/history.spec.ts` adds 1:
- a content-mode retry after a URL-mode token: staged again in content mode, and only
  the page's link searched when that staging fails;
- a content-mode retry staging again and then searching the source too;
- a failed restage after a successful staging: only the page's link searched;
- a full history of later-dated entries keeps the start at creation time, and `put`
  keeps and returns the entry it writes;
- a match of another shape, and an answer that is not an object.

- **Mutation check:**
  - each change undone fails at least one test: no reset when staging again (1), the
    kept token used in content mode (8), that with the earlier permission rule (3), the
    written entry pruned like the others (2), a match without an ID read as none (1), an
    answer of another type read as none (1);
  - two checks are second layers behind one the tests catch, so undoing either alone
    fails nothing: `traced` from the staging itself, behind the restage in content mode
    and the reset; and the start's check of the written snapshot, behind `put` never
    pruning its own entry. Undoing both of the second pair fails 2.
- **Results:** 282 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass;
  web-ext lint 0 errors, 12 warnings, 1 notice, as at the baseline. Firefox harness
  against the development instance: 25 checks passed.

### Review round 4 and closure — 2026-12-11

[Review round 4](reviews/T-013.md#round-4) approved T-013: T-013-F004 and T-013-F002 are
resolved. [T-013-F007](reviews/T-013.md#t-013-f007) stayed open as non-blocking: an
answer that is a JSON array, or an object without the search's fields, has no match
either, and was read as a checked miss, so an upload could follow without the user's
confirmation.

**Correction after the final pass.** `contentCheckOf` now reads "no match" only from an
answer of the search's own form: an object, not an array, with its list of similar posts.
Any other answer counts as a file that could not be checked, and the user is asked. The
test of other shapes adds a JSON array, an unrelated object and a list that is not one;
against the previous check it fails. 282 unit tests passed. eslint, prettier,
`tsc --noEmit` and the build pass; web-ext lint 0 errors, 12 warnings, 1 notice. The
Firefox harness passed 25 checks. The correction was checked by the implementer and is
accepted under the maintainer's delegation, without a further independent review.

**Accepted limit:** clearing the history while an import runs removes its start, so a
restart during that import shows no outcome for it (ARCHITECTURE §3b).

Pushed with the maintainer's approval on 2026-12-11 (`81c82de`).

---

<a id="t-016"></a>

## T-016 — Keep scraped and content addresses out of the console and notifications

**Status:** Complete; approved in its own review (round 2)
**Completed:** 2026-12-11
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

### Closure — 2026-12-11

The independent review approved T-016 in round 2 ([record](reviews/T-016.md#round-2)):
the built content script returned the expected results without console output in the
malformed-metadata fixture.

<a id="t-015"></a>

## T-015 — Close T-014's review limits

**Status:** Complete; approved in its own review (round 5)
**Completed:** 2026-12-11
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

### Review round 3 corrections — 2026-12-11

[Review round 3](reviews/T-015.md#round-3) resolved T-015-F001 and found that, after a
restart, Find Similar started a live record with the search alone, so the lookup skipped
the stored import and the search's history entry replaced it
([T-015-F002](reviews/T-015.md#t-015-f002)).

- `findSimilar` first seeds the post's live record, when there is none, from what
  `get_operations` would give: the stored import outcome under the key, or an earlier
  chosen key's as uncertain. The search then adds to that record, and its history entry
  stays an import with the search's result kept beside it.
- **Tests:** an upload that succeeded and one whose outcome is unknown, each followed by a
  restart and a search, keep their outcome in the record and, after a second restart, in
  storage. Without the seeding, the test fails.
- **Results:** 292 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass,
  `build:check` included; web-ext lint 0 errors, 12 warnings, 1 notice, as at the
  baseline. Firefox harness against the development instance: 26 checks passed.

### Review round 4 corrections — 2026-12-11

[Review round 4](reviews/T-015.md#round-4) found T-015-F002 still open, in two ways. The
seeding took the first record the lookup gave, which can be the live record of an image
chosen on the same page: a search on the original copied the chosen image's upload and
post ID over its own unknown outcome. And when the history could not be read as the
search started but could again by its end, the search's entry replaced the stored
import.

- **The seed** takes only the record of the same instance and key; for a chosen key,
  that includes the earlier key's outcome as uncertain, as the lookup gives it.
- **A search's entry keeps a stored import** (`entryFromRecord`): when the record holds
  only a search and the entry stored for the key is an import, the entry stays an import
  with its state, post ID and notes, and the search's result is kept beside it.
- **The live record gets it back:** when such a write finds a stored import that the live
  record lacks, the record takes that outcome as the seeding would have, and the popup is
  told, so that it offers Check and retry without a restart.
- **Tests** (4 more): a search on the original after a chosen image from the same page
  was imported keeps the original's unknown outcome, before and after a restart; a
  search that starts while the history cannot be read and ends after it can again keeps
  the stored import, in storage and in the live record, and after a restart; and the
  entry built from a search-only record over a stored import, unit-tested. The round-3
  code fails three of them; the round-3 test of a search after a restart still passes.
- **Mutation check:** the seed taking the first record fails 1; the entry not keeping a
  stored import fails 2; the write not giving the live record the outcome fails 1.
- **Results:** 295 unit tests passed. eslint, prettier, `tsc --noEmit` and the build pass,
  `build:check` included; web-ext lint 0 errors, 12 warnings, 1 notice, as at the
  baseline. Firefox harness against the development instance: 26 checks passed.

### Correction — 2026-12-11 (a test that failed in CI)

CI failed on `4538b42`, a commit that changed only documentation: the test "keeps an
image's earlier uncertain import next to a search under its new key" read its search's
outcome after a restart, and found none. A search's history entry is written after the
search answers, and the test restarted the background page without waiting for it, so a
slow runner could restart first. The test "keeps a stored import outcome when a search
runs after a restart" restarted the same way after an import.

- Both tests now wait for the stored entry before the restart, as the file's other tests
  do. The extension's behavior is unchanged: an outcome a restart cuts off is shown as
  unknown, which offers Check and retry.
- With every history write slowed by 30 ms, the first test fails without the wait, with
  CI's error, and passes with it. Under that delay one test still fails when the whole
  file runs: a write from a page an earlier test restarted can land after the next
  test has set up its storage. It does not fail at normal speed; making each restart
  wait for the old page's writes would change what several tests check, so it is
  recorded, not changed.
- Results: 295 unit tests passed in 50 runs. eslint, prettier and `tsc --noEmit` pass.

<a id="t-017"></a>

## T-017 — Prepare the signed release

**Status:** Complete; approved in its own review (round 3, the final pass)
**Owner:** Implementer; the maintainer chooses the add-on ID and the data collection
declaration, provides the signing credentials and pushes the release tag
**Phase:** 5
**Depends on:** none
**Relevant context:** REQ-030 to REQ-034; [DEC-010](DECISIONS.md#dec-010)
**Risk:** Medium — the add-on ID and the data declaration are permanent once signed

### Scope

- The manifest of a release build carries the add-on ID, the data collection declaration
  and Firefox 140 (142 on Android) as the minimum, from the repository's settings.
- `scripts/checkRelease.mjs`, which refuses a release build that lacks either setting,
  declares an unknown data type, or whose version is `0.0.0` or not the tag's.
- `.github/workflows/release.yaml`: for a release tag, lint, test, build, check and sign
  unlisted with the maintainer's credentials, keeping the signed `.xpi` as an artifact.
- `docs/RELEASE.md` and `CHANGELOG.md` (from upstream v0.14.1 to 1.0.0).

### Acceptance criteria

- A release build with an ID and a declaration passes the check and web-ext lint; one
  without either, with an unknown type, or with a version that is not the tag's, fails;
  tests show it.
- The workflow passes actionlint; nothing is signed until the maintainer sets the
  credentials and pushes a release tag.

### Implementation record — 2026-12-11

- **Release manifest** (`src/manifest.ts`): with `SZ_GECKO_ID`, the manifest also
  declares `SZ_DATA_COLLECTION`'s comma-separated types as
  `gecko.data_collection_permissions.required`, and requires Firefox 140 and 142 on
  Android, which show that declaration for consent (it was 113). A build without an ID is
  unchanged.
- **`scripts/checkRelease.mjs`** (`pnpm release:check [--tag vX.Y.Z]`): refuses a version
  that is not `MAJOR.MINOR.PATCH`, is `0.0.0`, differs from `package.json`'s or from the
  tag's; a missing ID or one that is not a UUID; a missing declaration, a type
  addons-linter's schema does not accept as required (`technicalAndInteraction` is only
  optional), or `none` beside another type; and minimums below 140 and 142. A type
  declaration file lets the tests import it.
- **`package.json`:** `release:check`, and `sign:firefox` on the unlisted channel into
  `signed/`, which `.gitignore` excludes.
- **`.github/workflows/release.yaml`:** for an annotated `vMAJOR.MINOR.PATCH` tag on
  `main` only; stops before building, naming each one, when the variables `SZ_GECKO_ID`
  or `SZ_DATA_COLLECTION` or the secrets `AMO_API_KEY` or `AMO_API_SECRET` are missing;
  then installs from the lockfile, lints, tests, builds with the variables, runs
  `release:check` with the tag and `web-ext lint`, signs, and keeps the signed `.xpi` for
  90 days. Read-only repository access; the CI workflow's comment points to it.
- **`docs/RELEASE.md`** (once: the ID, the declaration, the credentials; each release:
  version, tag, signing, install, record), **`CHANGELOG.md`** (1.0.0, from upstream
  v0.14.1), TESTING §6's release gate made concrete; ARCHITECTURE §6, DEVELOPMENT and
  AGENTS updated.
- **Tests** (`src/tests/release.spec.ts`, 8): a release manifest carries the ID, the
  declaration and both minimums, and passes the check with its tag; `none` alone passes;
  a development build, a build without a declaration, an unknown type, an optional-only
  type, `none` beside another, a version `0.0.0`, `1.2`, not `package.json`'s or not the
  tag's, an ID that is not a UUID and minimums of 113 are each refused; the eleven types.
- **A release build,** with a test ID, the declaration `browsingActivity,websiteContent,
  authenticationInfo` and `package.json` at 1.0.0 for the run: `release:check --tag
  v1.0.0` passed and `--tag v1.0.1` was refused; `web-ext lint` gave 0 errors, the
  baseline's 12 warnings and no notice (the development build's
  `MISSING_DATA_COLLECTION_PERMISSIONS` notice is gone); `web-ext run` installed it in
  headless Firefox 161 as a temporary add-on under its ID. The workflow passes actionlint
  1.7.12, and its settings check, run locally, named all four missing settings and passed
  with them set. Signing itself first runs with the first release tag.
- **Results:** 303 unit tests passed; eslint, prettier on the changed files and
  `tsc --noEmit` pass; the build with `build:check` passes; `web-ext lint` 0 errors, 12
  warnings, 1 notice, as at the baseline; Firefox harness against the development
  instance, 26 of 26.
- **For the maintainer, before the first release:** the add-on ID, and the data
  collection declaration, a privacy decision; RELEASE gives the options.

### Pre-review corrections — 2026-12-11

An independent pre-review, run before handing the task to its review, found:
- **The tag check would refuse every release** (High): `actions/checkout` can leave an
  annotated tag as a plain one, so the check failed closed. The tag is now fetched as
  pushed before it is checked. nekomaru's release workflow had the same check (T-040).
- **The credentials shared a job with the build** (Medium): code run while installing,
  testing or building could have reached them. Signing is now a job of its own in the
  environment `release`, where the maintainer can require approval; it installs the
  locked dependencies without running their scripts, checks the downloaded build again,
  and checks that the credentials are set, so they can live in the environment.
- **No source went with the minified build** (Medium): Mozilla's reviewers need it. The
  signing uploads the commit's source (`git archive`), and DEVELOPMENT says how to
  rebuild a release from it.
- **The check could pass in silence** (Low): run through a link, the script exited 0
  without checking, and `--tag=…` or `--tag` without a value skipped the tag. It now
  runs however its path is given, and refuses unknown arguments and a missing value
  (exit 2); `--manifest` and `--package` name other files, for tests.
- **Test gaps** (Low): a declaration exported in the tester's shell could leak into one
  test; it is now set either way. 3 tests run the command: a release and another tag, the
  usage errors, and a run through a link. The committed script fails all 3.
- **RELEASE's advice for a timeout** (Low): a version that timed out waiting for Mozilla
  stays on addons.mozilla.org; download it later instead of releasing the next version.
- **A moved tag** (Low, found by the second reading of nekomaru's T-040): nothing
  checked that the tag still named the commit being built, so a tag moved while the run
  waited would have been checked and its old commit built. The tag step now compares the
  two; in a scratch repository it refused a tag moved after the run started and accepted
  one left in place. RELEASE says not to move a pushed tag.
- **Results:** 306 unit tests passed; eslint, prettier on the changed files and
  `tsc --noEmit` pass; actionlint passes both workflows; the build with `build:check`
  passes; `web-ext lint` 0 errors, 12 warnings, 1 notice; Firefox harness 26 of 26.

### Review round 1 corrections — 2026-12-12

[Round 1](reviews/T-017.md#round-1) requested changes; all four findings are corrected
([DEC-010's amendment](DECISIONS.md#dec-010-amendment-1)).
- **[T-017-F001](reviews/T-017.md#t-017-f001), the signing boundary depended on where
  the credentials were stored.** The workflow header, DEC-010 and RELEASE now agree:
  the credentials are secrets of the environment `release` only. A new first job,
  `settings`, runs in no environment, so it sees only repository secrets, and refuses
  to go on if either credential is one. It also reads the environment and the
  repository's rulesets through GitHub's API. It requires a required reviewer, only the
  tag rule `v*` as the environment's deployment policy, and an active tag ruleset
  covering `v*` that restricts updates and deletions. The signing job needs it.
  RELEASE's first-release steps say how to create each.
- **[T-017-F002](reviews/T-017.md#t-017-f002), signing could outlive the tag check.**
  The build job records the tag object it checked. Just before signing, after any wait
  for approval, the signing job fetches the tag again and requires the same object,
  naming the commit being signed. The ruleset keeps the tag from moving at all.
- **[T-017-F003](reviews/T-017.md#t-017-f003), the check validated shape, not the
  approved settings.** `release:check` now requires `--expect-id` and `--expect-data`;
  the workflow passes the repository variables, separately from the build. It refuses
  a manifest whose ID or declaration differs from them, a declaration naming a type
  twice, and approved settings that are missing or whose ID is not a UUID. It also
  refuses a declaration that leaves out a type for what a release transmits, read from
  the code: the page's address (`browsingActivity`), the media and tags
  (`websiteContent`) and the instance token (`authenticationInfo`). So `none` is
  refused.
- **[T-017-F004](reviews/T-017.md#t-017-f004), versions outside Mozilla's format.** Each
  of the three numbers must now be `0` or start with a non-zero digit, and have at most
  nine digits.
- **Tests:** `src/tests/release.spec.ts` grows from 11 tests to 15. They cover:
  - the approved settings in any order and an approved ID in braces;
  - `none` refused;
  - another ID, fewer or more types, and a type declared twice, each refused;
  - approved settings missing, not a UUID, or leaving out a flow;
  - versions `01.2.3`, `1.02.3`, `1.2.03`, `1.2.1234567890`, `1.2.3.4` and `1.2.3-beta`
    refused, and `0.0.1`, `1.0.0`, `10.20.30` and `1.2.123456789` accepted;
  - the command run without the approved values, with one given twice, or with another
    ID.
- **The workflow's steps,** taken from the file and run locally:
  - The `settings` job accepted a protected setup. It refused a missing environment, no
    reviewer or an empty reviewer list, any branch or protected branches as the
    deployment policy, `main` beside `v*`, a branch pattern `v*`, a tag pattern `*`, no
    policy, no ruleset, and a ruleset without the deletion rule. It refused either
    credential as a repository secret. GitHub's API was a stand-in answering with
    examples of its documented responses.
  - In scratch repositories, the signing job's tag check accepted the tag the build
    recorded. It refused a tag moved to another commit, re-made on the same commit,
    re-made plain, or deleted, and a missing record from the build.
- **Results:** 310 unit tests pass. eslint, prettier and `tsc --noEmit` pass, and
  actionlint passes both workflows. A release build with a test ID passed `release:check`
  against those values (exit 0). The check refused another approved ID and an approved
  `none` (exit 1), and a run without approved values (exit 2). `web-ext lint` gave 0
  errors and the baseline's 12 warnings. The Firefox harness was not run again: the
  extension's code is unchanged.
- **Not verified:** GitHub's real answers for this repository's environment and
  rulesets, and signing itself; the first release tag runs them.

### Review round 2 corrections — 2026-12-13

[Round 2](reviews/T-017.md#round-2) resolved T-017-F001 and left three findings open;
each is corrected.
- **[T-017-F002](reviews/T-017.md#t-017-f002), a bypassable ruleset was accepted.** The
  settings job now also refuses a ruleset whose bypass list it can see that is not empty,
  and one its own token may bypass (`current_user_can_bypass` other than `never`). It
  says in its log when the list is hidden from it. The evidence that the list is empty
  is the maintainer's check with their own administrator credentials before tagging:
  RELEASE's step 3 gives the command, which prints `bypass list 0`, or `not shown`
  without administrator access (no evidence). RELEASE step 6 checks, before the GitHub
  release, that the tag still names the signed commit. The signing job's tag recheck
  stays.
- **[T-017-F003](reviews/T-017.md#t-017-f003), optional types passed.**
  `release:check` now compares the whole declaration: any key beside `required`
  (`optional` included) is refused as not approved, since none is. Declared types must be
  strings and are compared strictly.
- **[T-017-F004](reviews/T-017.md#t-017-f004), a non-string version passed.** The
  version must be a string; it is compared with `package.json`'s strictly, and a
  `package.json` version that is not a string is refused.
- **Tests:** 2 new in `src/tests/release.spec.ts` (17). One covers an optional type and
  another key beside the required types. The other covers a version as an array, a
  number and null, a `package.json` version that is not a string, and a declared type
  that is an array.
- **Checks:** 312 unit tests pass. eslint, prettier and `tsc --noEmit` pass, and
  actionlint passes both workflows. A release build with a test ID passed
  `release:check` (exit 0). Codex's two scratch cases, the same manifest with
  `optional: ["technicalAndInteraction"]` and the version as `["1.0.0"]`, were refused
  (exit 1). `web-ext lint` gave 0 errors and 12 warnings. The settings step, on
  fixtures, accepted a hidden or empty bypass list and refused an always-bypass actor and
  a token that may bypass.
- **Not verified:** this repository's real ruleset answer, which needs administrator
  credentials; signing.

### Review round 3 — 2026-12-13

[Round 3](reviews/T-017.md#round-3), the final pass, approved T-017; T-017-F003 and F004
are resolved. T-017-F002 stays open as a Medium, accepted under the review cap: the
administrator's check before tagging tested the ruleset's name, enforcement and bypass
count, not that the same ruleset covers release tags with both restrictions, and the tag
command ran whatever it printed. Its follow-up is [T-018](TASKS.md#t-018).

<a id="t-018"></a>

## T-018 — Make the administrator's ruleset check before tagging strict and blocking

**Status:** Complete; approved in its own review (round 2)
**Owner:** Implementer; the maintainer runs the check before each release tag
**Phase:** 5
**Depends on:** T-017
**Relevant context:** [T-017-F002](reviews/T-017.md#round-3); RELEASE step 3
**Risk:** Low — the maintainer's release checklist

### Problem

T-017's final review left a Medium finding open, accepted under the review cap. GitHub
shows a ruleset's bypass list only to administrators, so the maintainer's check with
their own credentials is the evidence that no one can move a release tag. That check
printed a ruleset's name, enforcement and bypass count. It did not show that the same
ruleset covers release tags and restricts both updates and deletions; a ruleset for
another pattern printed the same line. The tag was then made and pushed whatever it
printed.

### Scope

RELEASE step 3 only: the check, and running the tag commands only after it passes.

### Acceptance criteria

- The check names, by ID, an active ruleset covering `refs/tags/v*` (or all tags) with
  no exclusion, the update and deletion rules, and a bypass list that is shown and
  empty.
- It refuses, and nothing is tagged, when the rulesets cannot be read, the list is
  hidden or not empty, or no ruleset matches.

### Implementation record — 2026-12-13

- **RELEASE step 3** defines `tagrules`, which reads every tag ruleset with the
  maintainer's credentials and prints `ruleset <ID>, <name>: active, covers v* tags,
  restricts updates and deletions, bypass list empty` for one that qualifies. Any
  failed read, or no such ruleset, ends it non-zero. The tag commands follow
  `tagrules &&`, so they run only after it passes.
- **Checks:** the block was taken from RELEASE and run with a stand-in for `gh`
  answering with examples of GitHub's ruleset responses, and `git` stubbed. It tagged
  for a qualifying ruleset, and for the second of two when only that one qualified. It
  refused, with no tag, a hidden list, an always-bypass actor, another tag pattern, a
  missing deletion rule, an exclusion, `evaluate` enforcement, a failed listing and a
  failed ruleset read. This repository's block differs from the other's only in names.
- **Not verified:** the answer for the real ruleset, which needs the maintainer's
  administrator credentials.

### Review round 1 corrections — 2026-12-13

[Round 1](reviews/T-018.md) requested one change and noted one non-blocking point; both
are done.
- **T-018-F001:** `has("bypass_actors")` with `length == 0` also accepted `null`, an
  empty object and an empty string. The filter now requires `(.bypass_actors | type) ==
  "array"` with length 0.
- **T-018-F002:** the listing now reads every page (`gh api --paginate`).
- **Checks:** the block was run again with the `gh` stand-in, now also accepting flags
  before the endpoint, and `git` stubbed. An empty array tagged. `null`, `{}`, `""`, an
  absent list, one actor and a failed listing each refused without tagging. Both
  repositories' blocks behaved the same.

Review round 2 approved T-018 ([record](reviews/T-018.md#round-2)).
