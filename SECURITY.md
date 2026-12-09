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
- Operation history, logs and diagnostics never contain passwords, tokens, media contents
  or request headers.
- Signing keys and Mozilla credentials never enter the repository or CI logs.

## Known weaknesses at the baseline

| Weakness | Impact | Status |
|---|---|---|
| Instance user names and API tokens are stored unencrypted in `browser.storage.local` | Anything able to read the Firefox profile can use the token. Browser extensions offer no stronger built-in store; tokens can be revoked on the instance. | Accepted upstream design; documented |
| Host permission for all sites and a content script on every page | A defect in the extension or `neo-scraper` runs with wide reach. | Inherited; reviewed when permissions change |
| Requests have no timeout | Operations can hang without a result. | IMPORT-001 |

## Secrets and private data

- No instance URL, account name, token, e-mail or Mozilla credential is committed.
- Test fixtures are synthetic.
- Debug output must not print configuration objects that contain tokens.
