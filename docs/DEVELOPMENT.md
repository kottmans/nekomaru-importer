# DEVELOPMENT.md — Nekomaru Importer

**Purpose:** Setting up a workstation, building and loading the extension, and the
day-to-day commands.
**Owner:** Implementer (commands and prerequisites); Documentation Maintainer (wording)
**Last updated:** 2026-12-09
**Last verified:** 2026-12-09 on Fedora with Node.js 24.22.3, pnpm 12.28.0 and Firefox
161: install, lint, tests, build, `web-ext lint`, and loading the build in a headless
temporary profile ([T-002](project/COMPLETED_TASKS.md#t-002)).
**Update when:** Prerequisites, commands or the build change.

Required checks and review policy are in [TESTING](project/TESTING.md); this file only
repeats the commands for convenience.

## Prerequisites

- **Node.js** 24 or later (CI uses 24) and **pnpm** 12. Without root:
  `npm install -g --prefix ~/.local pnpm@12`, with `~/.local/bin` on `PATH`.
- **Firefox** for loading the extension; **git**.

## Repository setup

```bash
git clone git@github.com:kottmans/nekomaru-importer.git
cd nekomaru-importer
git remote add upstream https://github.com/neobooru/SzuruChrome.git
git remote set-url --push upstream DISABLED   # upstream is fetch-only
git config user.email "<your GitHub no-reply address>"   # the repository is public
pnpm install --frozen-lockfile
```

pnpm keeps its package store on the same filesystem as the project; when the project is
not on the home filesystem, that is a `.pnpm-store` directory at the root of the project's
filesystem.

## Commands

| Command | Effect |
|---|---|
| `pnpm lint` | eslint over the repository |
| `CI=true pnpm test` | vitest, one run. Plain `pnpm test` starts vitest's watch mode and never exits. |
| `pnpm build` | Production build into `extension/` (manifest generated from `src/manifest.ts`) |
| `pnpm extlint` | `web-ext lint` on `extension/` |
| `pnpm start:firefox` | `web-ext run`: opens Firefox with a temporary profile and the built extension |
| `pnpm pretty` | prettier `--write` over the repository; documentation is excluded by `.prettierignore` |

A build without `SZ_GECKO_ID` has no add-on ID and version `0.0.0`. A release build
sets `SZ_GECKO_ID` and `SZ_DATA_COLLECTION`, and `pnpm release:check --expect-id <ID>
--expect-data <types>` checks it against the approved values; only the release workflow
signs ([RELEASE](RELEASE.md)). Never use upstream's IDs.

To rebuild a signed release from its source, as Mozilla's reviewers do: Node.js 24 and
pnpm 12, `pnpm install --frozen-lockfile`, then `pnpm build` with `SZ_GECKO_ID` and
`SZ_DATA_COLLECTION` set to the release's values; `extension/` then holds the files that
were signed.

## Loading the extension

- **Temporary profile (recommended):** `pnpm start:firefox`. For an unattended check that
  the build loads, without opening a window:

  ```bash
  timeout 60 pnpm exec web-ext run --source-dir ./extension --target=firefox-desktop \
    --arg=-headless --no-input --no-reload
  ```

  Success is the line "Installed … as a temporary add-on". Stopping it this way can leave
  a `/tmp/firefox-profile*` directory behind; delete it once no Firefox process uses it.
- **Your own profile:** `about:debugging` → This Firefox → Load Temporary Add-on → select
  `extension/manifest.json`. It is removed when Firefox restarts.

## Testing against Nekomaru

Use the isolated development instance from the `nekomaru` repository
(`dev/nekomaru-dev`, default <http://127.0.0.1:8180/>), never a production instance. In
the extension's options, add that address with the development regular user and a login
token created for it in the instance's account settings.

<a id="reproducing-in-firefox"></a>

## Reproducing in Firefox

`e2e/firefox/reproduce.mjs` drives the production build in headless Firefox against the
development instance, with no window and no manual step. It checks the popup feedback
cases that T-005 reproduced and T-011 fixed, control cases, and behaviors only a running
browser shows (T-006's console, T-008's tag import and sources).

```bash
pnpm build
pnpm e2e:firefox --credentials ../nekomaru/dev/local/credentials.json            # every scenario
pnpm e2e:firefox --credentials ../nekomaru/dev/local/credentials.json hung-import  # one scenario
```

Options: `--instance` (default <http://127.0.0.1:8180>), `--firefox` (default
`/usr/bin/firefox`), `--deadline` (the request deadline the run stores, in seconds,
default 8, at least 6), `--port` (BiDi, default 9333). Each line of output is a scenario,
`ok` or `FAILED`; the exit status is 1 if any failed. The version that reproduced the
defects is the one committed with T-005.

What it does, so that nothing it touches is a surprise:

- It reads the development credentials file and never copies it. It creates an API token
  for the regular user, configures the add-on with it, and deletes the token at the end,
  also when setup, a scenario or another cleanup step fails. Its own error messages never
  include a request path, which can hold the token.
- It copies `extension/` and the Firefox profile into a temporary directory, removed at
  the end. The copy gets a test-only add-on ID; Firefox runs with
  `MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1`, because WebDriver BiDi does not navigate to extension
  pages otherwise. It installs the build as a temporary add-on: signing is not involved.
- The popup page opens in a background tab beside a local test page, so its scrape finds
  that page as it does from the toolbar.
- The add-on talks to the instance through a loopback proxy that can delay, hang or fail
  chosen requests; test pages and images come from a loopback server, which logs each
  image request's method and Referer and can leave HEAD requests unanswered.
- At the end it deletes, with the administrator account, only the posts made from the
  images it generated (matched by checksum) and the tags it named.

## Conventions

Work rules, roles and Git policy are in [AGENTS.md](../AGENTS.md); the upstream
relationship is in [UPSTREAM](UPSTREAM.md). Code follows upstream's style (prettier,
eslint).
