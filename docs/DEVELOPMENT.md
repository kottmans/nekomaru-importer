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

- **Node.js** 24 or later (upstream CI uses 26) and **pnpm** 12. Without root:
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

A build without `SZ_GECKO_ID` has no add-on ID and version `0.0.0`. Signing and the
fork's own add-on ID are Phase 5 work; never use upstream's IDs.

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
token created for it in the instance's account settings. This path is exercised by
[T-005](project/TASKS.md#t-005); it has not been verified yet.

## Conventions

Work rules, roles and Git policy are in [AGENTS.md](../AGENTS.md); the upstream
relationship is in [UPSTREAM](UPSTREAM.md). Code follows upstream's style (prettier,
eslint).
