# Security policy — Nekomaru Importer

**Purpose:** Vulnerability reporting, security expectations and known weaknesses.
**Owner:** Planner · **Maintainer:** Sean Kottman
**Last updated:** 2026-12-09
**Update when:** A weakness is found or fixed, a reporting route changes, or a release
changes the supported versions.

## Supported versions

There is no release yet. Only `main` is maintained.

## Reporting a vulnerability

Please do not open a public issue or pull request. Report privately through GitHub's
**Security → Report a vulnerability** form on this repository, with the affected commit,
steps to reproduce and the impact you observed. If the weakness also exists in upstream
SzuruChrome, say whether you have contacted upstream.

## Security model

The extension acts as a signed-in szurubooru user. The instance enforces authorization;
the extension must never ask an instance to weaken it (no anonymous endpoints, no
access-proxy exclusions). It reads the page the user asks it to import from and sends
media and metadata only to the instance the user selected.

- Manifest permissions are as narrow as the features allow; a new permission needs a
  stated reason and a security-focused review.
- Rule for new and changed code: operation history, logs and diagnostics never contain
  passwords, tokens, media contents or request headers. **The baseline does not meet this
  rule**; see the first weakness below.
- Signing keys and Mozilla credentials never enter the repository or CI logs.

## Known weaknesses at the baseline

| Weakness | Impact | Status |
|---|---|---|
| The background page writes every message it receives to the console with `console.dir` (`src/background/main.ts`). Upload and update commands carry the selected instance configuration, including its API token (`src/models/index.ts`). When a request fails without a szurubooru error response (network failure, proxy error page), the error logged with `console.error` is the axios error, whose request configuration includes the `Authorization` header, an encoding of user name and token (`src/api/index.ts`). | Anyone who can see the background page's console (for example through `about:debugging`), or a copied log or screenshot, can obtain the token. Whether Firefox keeps these console entries after the session was not verified. | Fixed in [T-006](docs/project/COMPLETED_TASKS.md#t-006) (2026-12-09; corrected 2026-12-10), approved in the combined review and pushed on 2026-12-10: commands are logged by name only, failures by a one-line description built from checked fields, and status messages are always text. No Axios error leaves the API client, and each extension page logs an error no component handled by that description too. |
| Instance user names and API tokens are stored unencrypted in `browser.storage.local` | Anything able to read the Firefox profile can use the token. Browser extensions offer no stronger built-in store; tokens can be revoked on the instance. | Accepted upstream design; documented |
| The history of imports and searches is kept unencrypted in `browser.storage.local` (T-013) | Anything able to read the Firefox profile can see which site pages were imported, to which instance post, and with what outcome. Only checked values are stored: no token, password, header, content address, title, error text or media, and a page link only for a page a site's reader recognized, never an address the content was fetched from ([ARCHITECTURE §3b](docs/project/ARCHITECTURE.md#arch-history-design)). At most 100 entries and 30 days are kept, and the History page clears them. | By design ([DEC-009](docs/project/DECISIONS.md#dec-009), amended 2026-12-11) |
| Host permission for all sites and a content script on every page | A defect in the extension or `neo-scraper` runs with wide reach. | Inherited; reviewed when permissions change |
| Requests have no timeout | Operations can hang without a result. | IMPORT-001 |

## Secrets and private data

- No instance URL, account name, token, e-mail or Mozilla credential is committed.
- Test fixtures are synthetic.
- Debug output must not print configuration objects, commands or request errors that
  contain tokens or authorization headers.
