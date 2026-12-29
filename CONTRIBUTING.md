# Contributing

## Submit an addon

1. Put the source code online, with an open licence.
2. Fill in the [form](https://github.com/MattFor/discord-profile-studio-addons/issues/new?template=addon.yml) and attach
   the files. A new version goes through the same form.
3. The code is read before anything is published. An addon that is verified and proven safe goes on
   [the page](https://dps.mattfor.com/addons), with a copy of its files.

An addon is refused if it reads tokens, cookies or browser profiles, loads code later, or hides what it sends. It asks
only for the permissions that it uses.

The [guide](https://dps.mattfor.com/programs) shows how a program talks to the studio.
[Focus Timer](addons/focus-timer/focus-timer.py) is a whole addon in about 50 lines.

## Change an addon of this repository

`addons/NAME` holds everything of one addon:

| File           | Content                                                                                   |
|----------------|-------------------------------------------------------------------------------------------|
| `addon.json`   | The entry for the page: title, version, files, install steps and the card that it shows.  |
| `CHANGELOG.md` | The versions of this addon. It is there when the source is.                               |
| `extension/`   | The source of a browser extension. `chrome.json` has the manifest fields only for Chrome. |
| Other files    | What the page offers. A `.zip` that is not there is made from `extension/`.               |

A change to a browser extension needs a new version and the signature of Mozilla before it can go to `master`, because a
test compares the signed file with the source. A pull request may leave both out.

## Before a pull request

[uv](https://docs.astral.sh/uv/) and Node.js 24 are needed.

```bash
uv run ruff check . && uv run ruff format --check .
uv run basedpyright
uv run pytest
node --test tests/*/*.test.js
npx prettier@3.9.6 --check .
```

## Versions

Repository [releases](https://github.com/MattFor/discord-profile-studio-addons/releases) use standard `vX.Y.Z` tags
and bundle all addons with their checksums. Each addon keeps its own version in `addon.json` (and `manifest.json` for
browser extensions) for the website and automatic updates.
