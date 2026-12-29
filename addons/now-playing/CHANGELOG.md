# Changelog

## [1.2.0] - 15:18 CET 29-12-2026

### Added

- Full YouTube, YouTube Music, mobile YouTube and YouTube Studio support: chapters, playlists with queue progress,
  loop and shuffle modes, live streams with real broadcast start time, premieres, Shorts, and playback speed.
- Automatic Listening mode for YouTube Music and music videos, plus configurable member list display.
- Clickable links on the title, channel, images and buttons (Watch video, View channel, Open playlist).
- Optional browsing and YouTube Studio activity with separate toggles for Home and search queries.
- Global Privacy mode, per-video privacy toggle in the popup and player bar, and automatic link hiding for unlisted
  and private videos.
- Custom text templates (`%title%`, `%uploader%`, `%chapter%`, `%playlistTitle%`, `%playlistQueue%`, `%album%`,
  `%speed%`, `%views%`, `%likes%`, and `{0}` to omit a row).
- Multi-tab priority so an active playing tab is never overwritten by a browsing or paused tab.

### Changed

- Ad breaks keep the real video title with an ad badge instead of showing ad metadata.
- Paused videos show the paused timestamp and lower tab priority, with an option to hide paused playback.
- Restyled the popup in the theme of Discord Profile Studio.

## [1.1.1] - 13:43 CET 29-12-2026

### Fixed

- A video that repeats without a playlist has the plain picture of a loop. The picture with the 1 shows only in a
  playlist that can loop.

## [1.1.0] - 05:54 CET 27-12-2026

### Added

- On YouTube, the small picture shows what plays next: the same video again, a shuffled playlist or a playlist that
  loops.

## [1.0.0] - 21:53 CET 26-12-2026

### Added

- The title, artist, cover and time of what a site plays, on the Discord profile.
- A favourite of Discord Profile Studio for each site. No site is allowed before a click on "Show this site".
- One extension for Firefox, Chrome and their forks, from Firefox 140 and Chromium 120.

[1.2.0]: https://github.com/MattFor/discord-profile-studio-addons/releases/tag/v1.0.0
[1.1.1]: https://github.com/MattFor/discord-profile-studio-addons/releases/tag/now-playing-v1.1.1
