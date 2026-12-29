# Discord Profile Studio Addons

[![CI](https://github.com/MattFor/discord-profile-studio-addons/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/MattFor/discord-profile-studio-addons/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Reviewed addons for Discord Profile Studio: programs, scripts and browser extensions that put more on a Discord profile.

![Four views in the dark theme: the page of the addons, the page of Now Playing, its popup on a music site, and Focus Timer printing one round after another](docs/images/showcase.gif)

## Features

- [Now Playing](https://dps.mattfor.com/addons/now-playing.html), a browser extension: the song or video of a tab, with
  its cover and its time. It works only on the sites that are allowed.
- [Focus Timer](https://dps.mattfor.com/addons/focus-timer.html), a script: each round of work and each break, with the
  time that is left.
- Every addon has its own version and its own [releases](https://github.com/MattFor/discord-profile-studio-addons/releases).
  Firefox installs a new version of the extension by itself.
- The code of every submission is read before the file goes online, and the page lists the SHA-256 of each file.

## Requirements

- [Discord Profile Studio](https://dps.mattfor.com/#install), with a favourite that has a client ID.
- Python 3.12 or newer for the scripts.

## Install

Every addon has its files and its steps on the [page of the addons](https://dps.mattfor.com/addons.html). A script also
runs from a clone:

```bash
git clone https://github.com/MattFor/discord-profile-studio-addons
cd discord-profile-studio-addons
python addons/focus-timer/focus-timer.py Focus    # Focus is the name of the favourite
```

## Usage

```bash
dps browser install                                     # lets the browser extension start the studio
python addons/focus-timer/focus-timer.py Focus 50 10    # 50 minutes of work, 10 of break
```

The [guide](https://dps.mattfor.com/programs.html) shows how any other program can put something on the profile.

## Contributing

Anyone can [submit an addon](https://github.com/MattFor/discord-profile-studio-addons/issues/new?template=addon.yml) or
[report a problem](https://github.com/MattFor/discord-profile-studio-addons/issues/new?template=problem.yml) with one.
[CONTRIBUTING.md](CONTRIBUTING.md) has the rules, the layout of the repository and the checks.

## License

MIT, see [LICENSE](LICENSE). By [MattFor](https://github.com/MattFor). An addon by someone else has the licence that its
page names. Discord is a trademark of Discord Inc. This project is not affiliated with Discord.
