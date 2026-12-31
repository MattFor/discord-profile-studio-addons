# Discord Profile Studio Addons

[![CI](https://github.com/MattFor/discord-profile-studio-addons/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/MattFor/discord-profile-studio-addons/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![|](https://img.shields.io/badge/-6e7681?style=flat)
[![Discord](https://img.shields.io/badge/Discord-5865F2?logo=discord&logoColor=white)](https://discord.gg/T2yNra8A9x)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-FF5E5B?logo=kofi&logoColor=white)](https://ko-fi.com/mattfor)

Reviewed addons for Discord Profile Studio: programs, scripts and browser extensions that put more on a Discord profile.

![Four views in the Discord Profile Studio dark theme: the addons store, live YouTube and YouTube Music presence cards, the Now Playing popup on YouTube, and Focus Timer printing rounds](docs/images/showcase.gif)

## Features

- [Now Playing](https://dps.mattfor.com/addons/now-playing), a browser extension: the song or video of an allowed
  tab, with full YouTube, YouTube Music, Shorts, live stream, chapter, playlist, browsing, Studio and privacy support.
- [Focus Timer](https://dps.mattfor.com/addons/focus-timer), a script: each round of work and each break, with the
  time that is left.
- Unified [releases](https://github.com/MattFor/discord-profile-studio-addons/releases) bundle every addon with
  checksums, while Firefox installs newer versions of the extension automatically.
- The code of every submission is read before the file goes online, and the page lists the SHA-256 of each file.

## Requirements

- [Discord Profile Studio](https://dps.mattfor.com/#install), with a favourite that has a client ID.
- Python 3.12 or newer for the scripts.

## Install

Every addon has its files and its steps on the [page of the addons](https://dps.mattfor.com/addons). A script also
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

The [guide](https://dps.mattfor.com/programs) shows how any other program can put something on the profile.

## Contributing

Anyone can [submit an addon](https://github.com/MattFor/discord-profile-studio-addons/issues/new?template=addon.yml) or
[report a problem](https://github.com/MattFor/discord-profile-studio-addons/issues/new?template=problem.yml) with one.
[CONTRIBUTING.md](CONTRIBUTING.md) has the rules, the layout of the repository and the checks.

## License

MIT, see [LICENSE](LICENSE). By [MattFor](https://github.com/MattFor). An addon by someone else has the licence that its
page names. Discord is a trademark of [Discord Inc.](https://discord.com) This project is not affiliated with Discord.
