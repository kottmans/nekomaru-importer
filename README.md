# Nekomaru Importer

A Firefox extension that imports media from the page you are viewing into a
[szurubooru](https://github.com/rr-/szurubooru) instance. It finds the media and its
tags, tells you whether the instance already has the file or similar ones, and creates the
post. It is a fork of [SzuruChrome](https://github.com/neobooru/SzuruChrome) and works with
any szurubooru instance, including [Nekomaru](https://github.com/kottmans/nekomaru).

## Status

**Early setup. The extension currently behaves exactly like upstream SzuruChrome v0.14.1.**
The work so far is documentation and a recorded baseline. Current state and active work:
[STATUS](docs/project/STATUS.md).

The goal of the first release is reliability. In upstream 0.14.1, imports succeed but the
confirmation, duplicate warning or similarity results often fail to appear (upstream issue
[#50](https://github.com/neobooru/SzuruChrome/issues/50)). The cause has not been
reproduced yet. Planned, not implemented:

- Every import and similarity search ends in visible feedback: success with a link,
  duplicate with a link, no results, an actionable error, or "outcome unknown".
- Results survive closing and reopening the popup.
- A signed build installable in standard Firefox beside upstream SzuruChrome.

## Installing

There is no signed release yet. To try a development build, see `docs/DEVELOPMENT.md`
(task T-002); upstream's build steps are `pnpm install` and `pnpm build`, then load
`extension/` as a temporary add-on in `about:debugging`.

## Documentation

| Question | Where |
|---|---|
| What must it do? | [Requirements](docs/project/REQUIREMENTS.md) |
| How is it built? | [Architecture](docs/project/ARCHITECTURE.md) |
| Why was it built this way? | [Decisions](docs/project/DECISIONS.md) |
| What is underway? | [Status](docs/project/STATUS.md), [tasks](docs/project/TASKS.md), [plan](docs/project/IMPLEMENTATION_PLAN.md) |
| How is it tested and reviewed? | [Testing](docs/project/TESTING.md) |
| How does it relate to upstream? | [Upstream](docs/UPSTREAM.md) |
| How do I report a vulnerability? | [Security](SECURITY.md) |

Upstream's design images and screenshots remain in `docs/design/` and `docs/screenshots/`.

## License and credits

Based on SzuruChrome, © 2019 neobooru, under the [MIT License](LICENSE). Changes in this
fork are by Sean Kottman and are released under the same license.
