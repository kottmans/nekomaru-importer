# UPSTREAM.md — Nekomaru Importer and upstream SzuruChrome

**Purpose:** The upstream relationship: baseline, fork boundary, sync procedure and the
register of evaluated upstream issues and pull requests.
**Owner:** Planner; Researcher maintains the register
**Last updated:** 2026-12-09
**Update when:** An upstream sync, a triage pass, or a change to an entry's disposition.

<a id="upstream"></a>

## Upstream

| | |
|---|---|
| Repository | [neobooru/SzuruChrome](https://github.com/neobooru/SzuruChrome), default branch `master` |
| Licence | MIT (`LICENSE`), © 2019 neobooru |
| Baseline | `ba70f24805ad779fa6c01dc92e27da3539d2e66b`, tag `v0.14.1` (2026-11-24) ([DEC-002](project/DECISIONS.md#dec-002)) |
| Scraping library | `neo-scraper`, a separate neobooru npm package |
| Remotes | `origin` = `kottmans/nekomaru-importer`; `upstream` = `neobooru/SzuruChrome`, fetch-only |

<a id="boundary"></a>

## Fork boundary

Upstream owns `LICENSE`, `docs/design/`, `docs/screenshots/`, the source layout, the
manifest generator, and the lint, format and TypeScript configuration. The fork changes
them only where a task requires it, with small diffs. The fork owns `AGENTS.md`,
`SECURITY.md`, `README.md`, `docs/UPSTREAM.md` and `docs/project/`.
`git diff upstream/master...main` shows every change.

<a id="sync-procedure"></a>

## Sync procedure

Each sync is its own task.

1. `git fetch upstream` and review `git log main..upstream/master`.
2. Note dependency and manifest changes: `git diff main upstream/master -- package.json pnpm-lock.yaml src/manifest.ts`.
3. Merge on `main` with a merge commit (`git merge --no-ff upstream/master`); never rebase.
4. Resolve conflicts. A resolution that changes behavior is a reviewed change of its own.
5. Run the dependency checks in TESTING §1 and the manual checks in §5.
6. Record the new baseline commit here and update the register.

<a id="contributing-upstream"></a>

## Contributing upstream

Fixes useful to other SzuruChrome users, starting with the feedback problem in issue #50,
are offered upstream on a branch from `upstream/master`, with the maintainer's agreement,
containing no fork-specific change such as the add-on ID.

<a id="register"></a>

## Issue and pull-request register

Dispositions: **Fix in fork** (an existing task owns it) · **Proposed** (a task is proposed
for the maintainer's decision) · **Fixed at baseline** · **Not applicable** · **Watch**
(real or plausible, below the bar for a task; revisit at a sync or when the area is
worked on) · **Feature** (an enhancement request; see
[Feature candidates](#feature-candidates)) · **Support** (a question or local problem; no defect shown) · **Declined**
(the maintainer decided against it) · **neo-scraper** (belongs to the scraping library,
not the extension).

**Triage at the baseline** ([T-003](project/COMPLETED_TASKS.md#t-003), 2026-12-09): all 17 open
issues and the 1 open pull request, checked against `ba70f248` and the `neo-scraper`
version its lockfile pins (0.11.1, the latest release). No item was opened or closed
upstream between the baseline and the triage. Claims about site behavior were checked
against the scraper code only, not against the live sites.

| Disposition | Count |
|---|---|
| Fix in fork | 3 |
| Fixed at baseline | 1 |
| neo-scraper | 3 |
| Watch | 3 |
| Feature | 8 |

The triage proposed no new task. On 2026-12-10 the maintainer required tag types to carry
over (REQ-020), which made #65 a task (T-007). The pull request (#57) is an input to the
IMPORT-001 fix design, which reworks the same result links.

<a id="feature-candidates"></a>

### Feature candidates

The 8 feature requests are candidates for later improvements. None is planned; a chosen
candidate becomes a requirement and a phase in the plan. The first release puts
reliability first (REQ-034).

- **Strongest:** choosing or correcting the image to import (#14), which also works
  around scraper misses such as #52 and #61.
- **Useful, with a permission review (NFR-004):** importing several selected tabs at once
  (#36) and keyboard shortcuts for importing (#70).
- **Later:** importing a whole pool from a site's pool page (#18); an icon of the
  fork's own, following Nekomaru's visual identity (#46).
- **Depends on the server:** ugoira animations (#21, #53) need conversion to a format
  szurubooru supports.
- **Needs a maintainer decision:** reverse search through SauceNAO (#26) sends viewed
  images to a third party.

### Issues

| Upstream | Title | Disposition | Evidence and reason |
|---|---|---|---|
| [#3](https://github.com/neobooru/SzuruChrome/issues/3) | Bug: When clicking on a (popup) link in an icognito window it opens in a normal window | Watch | Popup links open through `<base target="_blank">` (`src/popup/index.html`); the private-window behavior is unverified. Affects only private browsing. The result links are reworked under IMPORT-001, which can open them in the popup's own window (see PR #57). |
| [#14](https://github.com/neobooru/SzuruChrome/issues/14) | Feature: Manually specify imageUrl (for when the tool can't correctly guess which element you want to upload) | Feature | The popup edits rating, source, tags and pools, but not the content URL (`src/popup/pages/PopupMain.vue`). |
| [#18](https://github.com/neobooru/SzuruChrome/issues/18) | Feature: Pool Support | Feature | Adding a post to existing or new pools exists (`src/components/PoolInput.vue`, `createPool` in `src/api/index.ts`); importing a whole pool from a site's pool page does not. |
| [#21](https://github.com/neobooru/SzuruChrome/issues/21) | Feature: Pixiv's Ugoira support | Feature | szurubooru has no ugoira type, so support needs conversion to a video format, in the extension or the server. Same request as #53. |
| [#26](https://github.com/neobooru/SzuruChrome/issues/26) | Feature: Lookup source with saucenao.com | Feature | Would send viewed images to a third-party service, a new recipient of browsing data that needs a maintainer decision. Upstream rated it low priority. |
| [#36](https://github.com/neobooru/SzuruChrome/issues/36) | Feature: Mass Import | Feature | Importing several selected tabs at once would need a tab context-menu entry, and with it a manifest permission the extension does not have today (`src/manifest.ts`; NFR-004). |
| [#43](https://github.com/neobooru/SzuruChrome/issues/43) | Release version 1.0 and improve automatic versioning | Fix in fork — T-004 | Automatic, versioned builds are a fork requirement (REQ-033); T-004 decides the version source. Upstream's 1.0 milestone and artifact hosting do not apply. |
| [#46](https://github.com/neobooru/SzuruChrome/issues/46) | Consider creating a unique icon | Feature | The extension uses szurubooru's icon. The first release puts reliability before rebranding (REQ-034); a later icon can follow Nekomaru's visual identity. |
| [#50](https://github.com/neobooru/SzuruChrome/issues/50) | Upload feedback stops working randomly on Firefox | Fix in fork — IMPORT-001 (T-005 onward) | Matches the observed symptoms. The upstream maintainer suspected a slow server and had seen "Uploading…" never change; no cause was established. |
| [#52](https://github.com/neobooru/SzuruChrome/issues/52) | Extension only detects first image in "manga" type of posts on Pixiv. | neo-scraper | The Pixiv engine collects only the image links present in the page (`dist/engines/Pixiv.js` in 0.11.1); pages Pixiv has not loaded yet are missed. Unverified on the live site. The popup already handles several images per page. |
| [#53](https://github.com/neobooru/SzuruChrome/issues/53) | Feature request: Automatic conversion of "ugoira" (animated images) Pixiv posts into GIF/WEBM/etc. files. | Feature | Same request as #21. |
| [#60](https://github.com/neobooru/SzuruChrome/issues/60) | Feature request: Select unsafe when the artwork has R-18 tag on Pixiv | Fixed at baseline | The pinned scraper sets the rating to unsafe when the page links the R-18 tag (`dist/engines/Pixiv.js` in 0.11.1), and the popup uses the scraped rating (`ScrapedPostDetails` in `src/models/index.ts`). Not verified on the live site. |
| [#61](https://github.com/neobooru/SzuruChrome/issues/61) | Feature request: Bluesky support. | neo-scraper | Basic support exists. When no full-size image is open, the Bluesky engine takes any feed image on the page (`dist/engines/Bluesky.js` in 0.11.1), which matches the report of the timeline's first image being picked. |
| [#65](https://github.com/neobooru/SzuruChrome/issues/65) | Feature request: Automatic categorization of tags on import | Fix in fork — T-007 | Present since 2021 (`73c0d3f`) but conditional: after upload, only tags whose category is literally named `default` get the scraped category (`src/background/main.ts`), so an instance whose default category has another name never categorizes any. REQ-020. |
| [#69](https://github.com/neobooru/SzuruChrome/issues/69) | Input fields are getting hidden behind keyboard on Android | Watch | The manifest declares Firefox for Android (`gecko_android` in `src/manifest.ts`); the layout problem is unverified. Desktop Firefox is the fork's primary target (REQ-002). |
| [#70](https://github.com/neobooru/SzuruChrome/issues/70) | Feature Request: Add customizable hotkeys to quickly save images | Feature | Would add a `commands` manifest entry (NFR-004) and an import path that does not open the popup. |
| [#71](https://github.com/neobooru/SzuruChrome/issues/71) | e621 doesn't import tags | neo-scraper | The e621 engine reads tags from the page's tag list (`dist/engines/e621.js` in 0.11.1). The report says only the fallback engine ran; the upstream maintainer could not reproduce it on 2026-08-18, the day 0.11.1 was published. Unverified. |

### Pull requests

| Upstream | Title | Disposition | Evidence and reason |
|---|---|---|---|
| [PR #57](https://github.com/neobooru/SzuruChrome/pull/57) | Fix hyperlinks by opening a new tab in background using browser.tabs | Watch | Addresses #3 by opening result links with `browser.tabs.create` in the background; one file, +13/−6, mergeable. One link lacks `@click.prevent`, and background tabs change current behavior. Considered in the IMPORT-001 fix design, which reworks these links. |
