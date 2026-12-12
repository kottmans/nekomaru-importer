# Changelog — Nekomaru Importer

Changes since upstream SzuruChrome v0.14.1, the fork's baseline. Versions are described
in [DEC-010](docs/project/DECISIONS.md#dec-010); how a release is made, in
[RELEASE](docs/RELEASE.md).

## 1.0.0 — unreleased

The fork's first signed release, installable in release Firefox beside upstream
SzuruChrome under an add-on ID of its own.

### Fixed

- Imports and Find Similar no longer stop when the popup closes: they run in the
  background, and their results show again when the popup reopens. Every request has a
  deadline; an upload that gets no answer is shown as having an unknown outcome instead
  of as failed; a pool that cannot be updated is a warning; errors read as text, not
  `[object Object]`.
- The API token and the `Authorization` header are no longer written to the console, and
  no scraped, content or fetched address appears in the console or in the upload
  notification.
- New tags get their category from the source's tag type, whatever the instance's
  default category is called (an option). Names holding a percent escape are
  categorized on a Nekomaru instance, and reported, never silently left out, elsewhere.
- A server that refuses a HEAD request no longer changes the address of the image you
  chose.

### Added

- On an instance that imports tags itself, the scraped tags are sent with their types,
  as the instance's setting asks. An address the content was fetched from is never sent
  as the post's source, and an expired staged file is staged again once.
- A history of imports and searches that survives a browser restart and an add-on
  reload, which you can read and clear. It keeps only checked values: no title, error
  text, token, password, media or image address.
- Check and retry: after an unknown outcome or a failure, Import looks for the post by
  its file, then by its source, and links to it instead of uploading again.
- Choosing the image to import from the page's images, or by its address.

### Requires

- Firefox 140 or later (142 on Android), which asks you to accept the data the add-on
  sends to your instance.
