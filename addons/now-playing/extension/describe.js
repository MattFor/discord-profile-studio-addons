// Limits of Discord Profile Studio, in characters
// var, because an open page can get this file again
var MAX_TEXT = 128;
var MIN_TEXT = 2;
var MAX_URL = 256;
var MAX_BUTTON_LABEL = 32;
var MAX_BUTTON_URL = 512;
var IMAGE_BASE = 'https://dps.mattfor.com/images/';
var YOUTUBE_HOSTS = ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'music.youtube.com', 'studio.youtube.com'];

// What plays next, the most exact first: the small picture shows the first one, its text all of them
var NEXT = {
    'loop-one': ['loop-one', 'Looping this video'],
    'loop-video': ['loop', 'Looping this video'],
    shuffle: ['shuffle', 'Playlist shuffled'],
    loop: ['loop', 'Looping the playlist']
};

var DEFAULT_YOUTUBE_SETTINGS = {
    privacy: false,
    playerPrivacyButton: true,
    hidePaused: false,
    showBrowsing: true,
    hideHome: false,
    showSearch: false,
    showButtons: true,
    showTimestamps: true,
    largeImage: 'thumbnail',
    smallImage: 'state',
    activityType: 'auto',
    statusDisplay: 'favourite',
    detailsTemplate: '%title%',
    stateTemplate: '%uploader%',
    imageTextTemplate: '%chapter%'
};

var STATUS_DISPLAY = { name: 0, state: 1, details: 2 };

function clip(text, limit = MAX_TEXT) {
    const kept = [...String(text ?? '').trim()].slice(0, limit).join('').trim();
    return [...kept].length < MIN_TEXT ? '' : kept;
}

function clipButton(text) {
    return [...String(text ?? '').trim()].slice(0, MAX_BUTTON_LABEL).join('').trim();
}

function validUrl(value, limit = MAX_URL) {
    const text = String(value ?? '').trim();

    if (!text || !text.startsWith('https://') || text.length > limit || /\s/.test(text)) {
        return '';
    }

    if (typeof URL !== 'function') {
        return /^https:\/\/[^/\s?#[\]]+/.test(text) ? text : '';
    }

    try {
        return new URL(text).hostname ? text : '';
    } catch {
        return '';
    }
}

function formatTime(seconds) {
    const whole = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(whole / 3600);
    const minutes = Math.floor((whole % 3600) / 60);
    const secs = String(whole % 60).padStart(2, '0');
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${secs}` : `${minutes}:${secs}`;
}

// Replaces %tokens% and removes dangling separators left beside an empty token
function formatTemplate(template, vars) {
    const raw = String(template ?? '');

    if (!raw || raw.includes('{0}')) {
        return '';
    }

    const parts = raw.split(/(%[a-zA-Z]+%)/g);
    const entries = parts.map((part) => {
        const match = part.match(/^%([a-zA-Z]+)%$/);

        if (!match) {
            return { token: false, text: part };
        }

        const key = match[1];
        const value = Object.hasOwn(vars, key) ? String(vars[key] ?? '').trim() : part;
        return { token: true, text: value, empty: !value };
    });

    const isSep = (text) => /^[\s·•|/\-–—,:]+$/.test(text);
    const out = [];

    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];

        if (entry.token) {
            if (!entry.empty) {
                out.push(entry.text);
            }

            continue;
        }

        const prev = entries[i - 1];
        const next = entries[i + 1];

        if (isSep(entry.text) && (prev?.empty || next?.empty)) {
            continue;
        }

        // Drop empty parentheses or brackets that wrapped an empty token
        if (
            /^\s*[([\u3010]\s*$/.test(entry.text) &&
            next?.empty &&
            /^\s*[)\]\u3011]\s*$/.test(entries[i + 2]?.text ?? '')
        ) {
            i += 2;
            continue;
        }

        out.push(entry.text);
    }

    return out.join('').trim();
}

function smallBadge(name, text, url = '') {
    const badge = { key: `${IMAGE_BASE}${name}.png` };
    const cleanText = clip(text);
    const cleanUrl = validUrl(url);

    if (cleanText) {
        badge.text = cleanText;
    }

    if (cleanUrl) {
        badge.url = cleanUrl;
    }

    return badge;
}

// What is playing, as the presence fields to replace. media is null for a player outside the page, and next
// has names of NEXT
function describe(media, metadata, title, now, next = '') {
    const presence = { details: clip(metadata?.title) || clip(title) };
    const artist = clip(metadata?.artist);
    const cover = metadata?.artwork?.map((image) => image.src).findLast((src) => validUrl(src));

    if (artist) {
        presence.state = artist;
    }

    if (cover) {
        presence.large_image = { key: cover, text: clip(metadata.album) };
    }

    const modes = Object.keys(NEXT).filter((name) => next.split(' ').includes(name));

    if (modes.length) {
        presence.small_image = {
            key: `${IMAGE_BASE}${NEXT[modes[0]][0]}.png`,
            text: modes.map((name) => NEXT[name][1]).join(', ')
        };
    }

    if (media) {
        const speed = media.playbackRate || 1;
        const start = Math.round(now - media.currentTime / speed);
        presence.timestamps = { mode: 'custom', start };

        // A live stream has no end
        if (Number.isFinite(media.duration)) {
            presence.timestamps.end = Math.max(start + 1, Math.round(start + media.duration / speed));
        }
    }

    return presence;
}

function applyYouTubeCommon(presence, settings, isMusic, host) {
    if (settings.activityType === 'listening') {
        presence.activity_type = 2;
    } else if (settings.activityType === 'watching') {
        presence.activity_type = 3;
    } else if (settings.activityType === 'auto') {
        presence.activity_type = isMusic || host === 'music.youtube.com' ? 2 : 3;
    }

    if (Object.hasOwn(STATUS_DISPLAY, settings.statusDisplay)) {
        presence.status_display = STATUS_DISPLAY[settings.statusDisplay];
    }
}

function describeYouTubeMedia(snapshot, media, metadata, settings, now, priv) {
    const paused = Boolean(media ? media.paused : snapshot.paused);
    const ended = Boolean(media ? media.ended : snapshot.ended);
    const inactive = paused || ended;

    if (inactive && settings.hidePaused) {
        return null;
    }

    const priority = inactive ? 1 : 2;
    const isShort = snapshot.kind === 'short';
    const isMusicSite = snapshot.kind === 'music' || snapshot.host === 'music.youtube.com';
    const isMusic = Boolean(isMusicSite || snapshot.isMusic);
    const isLive = Boolean(snapshot.isLive);
    const isPremiere = Boolean(snapshot.isPremiere);
    const isAd = Boolean(snapshot.isAd);
    const unlisted = Boolean(snapshot.isUnlisted);
    const safeLinks = !priv && !unlisted;

    const presence = {};
    applyYouTubeCommon(presence, settings, isMusic, snapshot.host);

    if (priv) {
        presence.details = isLive
            ? 'Watching a live stream'
            : isShort
              ? 'Watching a Short'
              : isMusic
                ? 'Listening to music'
                : 'Watching a video';
        presence.state = '';
        presence.details_url = '';
        presence.state_url = '';
        presence.buttons = [];
        presence.timestamps = { mode: 'none' };

        if (settings.smallImage !== 'favourite') {
            presence.small_image = smallBadge('privacy', inactive ? 'Paused · Privacy mode' : 'Privacy mode');
        }

        return { presence, priority };
    }

    const title = String(snapshot.title || metadata?.title || '').trim();
    const uploader = String(snapshot.author || metadata?.artist || '').trim();

    if (isAd && !title) {
        presence.details = 'Watching an ad';
        presence.state = '';
        presence.details_url = '';
        presence.state_url = '';
        presence.buttons = [];
        presence.timestamps = { mode: 'none' };

        if (settings.smallImage !== 'favourite') {
            presence.small_image = smallBadge('ad', 'Ad break');
        }

        return { presence, priority };
    }

    const album = String(snapshot.album || metadata?.album || '').trim();
    const chapter = String(snapshot.chapter || '').trim();
    const playlistTitle = String(snapshot.playlistTitle || '').trim();
    const hasQueue =
        Number.isInteger(snapshot.playlistIndex) &&
        snapshot.playlistIndex > 0 &&
        Number.isInteger(snapshot.playlistLength) &&
        snapshot.playlistLength >= snapshot.playlistIndex;
    const playlistQueue = hasQueue ? `${snapshot.playlistIndex}/${snapshot.playlistLength}` : '';
    const rate = Number(media?.playbackRate || snapshot.playbackRate || 1) || 1;
    const speed = Math.abs(rate - 1) >= 0.05 ? `${Number(rate.toFixed(2))}x` : '';
    const vars = {
        title,
        uploader,
        chapter,
        playlistTitle,
        playlistQueue,
        album,
        speed,
        views: String(snapshot.views || '').trim(),
        likes: String(snapshot.likes || '').trim()
    };

    const details = clip(formatTemplate(settings.detailsTemplate, vars)) || clip(title) || 'YouTube';
    const state = clip(formatTemplate(settings.stateTemplate, vars));
    const videoUrl = safeLinks ? validUrl(snapshot.videoUrl) : '';
    const channelUrl = safeLinks ? validUrl(snapshot.channelUrl) : '';
    const playlistUrl = safeLinks ? validUrl(snapshot.playlistUrl) : '';
    const videoButtonUrl = safeLinks ? validUrl(snapshot.videoUrl, MAX_BUTTON_URL) : '';
    const channelButtonUrl = safeLinks ? validUrl(snapshot.channelUrl, MAX_BUTTON_URL) : '';
    const playlistButtonUrl = safeLinks ? validUrl(snapshot.playlistUrl, MAX_BUTTON_URL) : '';

    presence.details = details;
    presence.state = state;
    presence.details_url = videoUrl;
    presence.state_url = state ? channelUrl : '';

    const queueInText =
        String(settings.detailsTemplate).includes('%playlistQueue%') ||
        String(settings.stateTemplate).includes('%playlistQueue%');

    if (hasQueue && !queueInText && state) {
        presence.party = { size: snapshot.playlistIndex, maximum: snapshot.playlistLength };
    }

    const artworkUrl = metadata?.artwork?.map((image) => image.src).findLast((src) => validUrl(src)) ?? '';
    const fallbackThumb = snapshot.videoId ? `https://i.ytimg.com/vi/${snapshot.videoId}/hqdefault.jpg` : '';
    const cover = isMusicSite
        ? validUrl(artworkUrl) || validUrl(snapshot.thumbnail) || validUrl(fallbackThumb)
        : validUrl(snapshot.thumbnail) || validUrl(artworkUrl) || validUrl(fallbackThumb);
    const avatar = validUrl(snapshot.channelAvatar);
    const imageText =
        clip(formatTemplate(settings.imageTextTemplate, vars)) || clip(chapter) || clip(album) || clip(playlistTitle);

    if (safeLinks && settings.largeImage === 'thumbnail' && cover) {
        presence.large_image = { key: cover, text: imageText, url: videoUrl };
    } else if (safeLinks && settings.largeImage === 'channel' && avatar) {
        presence.large_image = { key: avatar, text: clip(uploader) || imageText, url: channelUrl };
    }

    const cur = Number.isFinite(media?.currentTime) ? media.currentTime : Number(snapshot.currentTime);
    const dur = Number.isFinite(media?.duration) ? media.duration : Number(snapshot.duration);
    const nextStr = String(snapshot.next || '');
    const modes = Object.keys(NEXT).filter((name) => nextStr.split(' ').includes(name));

    if (settings.smallImage === 'channel' && safeLinks && avatar) {
        presence.small_image = { key: avatar, text: clip(uploader), url: channelUrl };
    } else if (settings.smallImage === 'state') {
        let icon = 'play';
        let label = 'Playing';
        let badgeUrl = '';

        if (isAd) {
            icon = 'ad';
            label = 'Ad break';
        } else if (inactive) {
            icon = 'pause';
            label = !isLive && Number.isFinite(cur) && cur >= 1 ? `Paused at ${formatTime(cur)}` : 'Paused';
        } else if (isLive) {
            icon = 'live';
            label = isPremiere ? 'Premiere' : 'Live';
        } else if (modes.length) {
            icon = NEXT[modes[0]][0];
            label = modes.map((name) => NEXT[name][1]).join(', ');
            badgeUrl = playlistUrl;
        } else if (isShort) {
            icon = 'shorts';
            label = 'YouTube Shorts';
        } else if (isMusic) {
            icon = 'music';
            label = isMusicSite ? 'YouTube Music' : 'Listening';
        }

        if (speed && !inactive && !isAd && !isLive) {
            label = `${label} · ${speed}`;
        }

        presence.small_image = smallBadge(icon, label, badgeUrl);
    }

    if (!settings.showTimestamps || inactive || isAd) {
        presence.timestamps = { mode: 'none' };
    } else if (isLive && !isPremiere) {
        const liveStart = Number(snapshot.liveStart);
        const start =
            Number.isFinite(liveStart) && liveStart > 0 && liveStart <= now
                ? Math.round(liveStart)
                : Math.round(snapshot.startedAt ?? now);
        presence.timestamps = { mode: 'custom', start };
    } else if (Number.isFinite(cur) && cur >= 0) {
        const start = Math.round(now - cur / rate);
        presence.timestamps = { mode: 'custom', start };

        if (Number.isFinite(dur) && dur > 0) {
            presence.timestamps.end = Math.max(start + 1, Math.round(start + dur / rate));
        }
    }

    if (settings.showButtons && safeLinks) {
        const buttons = [];

        if (videoButtonUrl) {
            const watchLabel = isLive
                ? isPremiere
                    ? 'Watch premiere'
                    : 'Watch stream'
                : isShort
                  ? 'Watch Short'
                  : isMusicSite
                    ? 'Listen on YT Music'
                    : 'Watch video';
            buttons.push({ label: clipButton(watchLabel), url: videoButtonUrl });
        }

        if (channelButtonUrl) {
            buttons.push({ label: clipButton(isMusicSite ? 'View artist' : 'View channel'), url: channelButtonUrl });
        } else if (playlistButtonUrl) {
            buttons.push({ label: 'Open playlist', url: playlistButtonUrl });
        }

        presence.buttons = buttons;
    } else if (unlisted) {
        presence.buttons = [];
    }

    return { presence, priority };
}

function describeYouTubeBrowse(snapshot, settings, now, priv) {
    if (!settings.showBrowsing) {
        return null;
    }

    if (snapshot.isHome && settings.hideHome) {
        return null;
    }

    if (snapshot.isSearch && !settings.showSearch) {
        return null;
    }

    const isStudio = snapshot.kind === 'studio';
    const isSearch = Boolean(snapshot.isSearch);
    const presence = {};
    applyYouTubeCommon(presence, settings, snapshot.host === 'music.youtube.com', snapshot.host);

    if (priv) {
        presence.details = isStudio
            ? 'Using YouTube Studio'
            : isSearch
              ? 'Searching YouTube'
              : snapshot.host === 'music.youtube.com'
                ? 'Browsing YouTube Music'
                : 'Browsing YouTube';
        presence.state = '';
        presence.details_url = '';
        presence.state_url = '';
        presence.buttons = [];

        if (settings.smallImage !== 'favourite') {
            presence.small_image = smallBadge('privacy', 'Privacy mode');
        }
    } else {
        presence.details =
            clip(snapshot.details) ||
            (isStudio
                ? 'YouTube Studio'
                : snapshot.host === 'music.youtube.com'
                  ? 'Browsing YouTube Music'
                  : 'Browsing YouTube');
        presence.state = clip(snapshot.state);

        const pageUrl = validUrl(snapshot.url);
        const buttonUrl = validUrl(snapshot.url, MAX_BUTTON_URL);
        presence.details_url = snapshot.buttonLabel ? pageUrl : '';
        presence.state_url = '';

        const avatar = validUrl(snapshot.channelAvatar);

        if (avatar && settings.largeImage !== 'favourite') {
            presence.large_image = { key: avatar, text: clip(snapshot.state || snapshot.details), url: pageUrl };
        }

        if (settings.smallImage !== 'favourite') {
            const icon = isStudio ? 'studio' : isSearch ? 'search' : 'browse';
            const label = isStudio ? 'YouTube Studio' : isSearch ? 'Searching' : 'Browsing';
            presence.small_image = smallBadge(icon, label);
        }

        if (settings.showButtons && buttonUrl && snapshot.buttonLabel) {
            presence.buttons = [{ label: clipButton(snapshot.buttonLabel), url: buttonUrl }];
        } else {
            presence.buttons = [];
        }
    }

    if (settings.showTimestamps) {
        presence.timestamps = { mode: 'custom', start: Math.round(snapshot.browsingSince ?? now) };
    } else {
        presence.timestamps = { mode: 'none' };
    }

    return { presence, priority: 0 };
}

function describeYouTube(snapshot, media, metadata, rawSettings, now, isVideoPrivate = false) {
    if (!snapshot || typeof snapshot !== 'object') {
        return null;
    }

    const settings = { ...DEFAULT_YOUTUBE_SETTINGS, ...(rawSettings ?? {}) };
    const priv = Boolean(settings.privacy || isVideoPrivate || snapshot.isPrivate);

    if (snapshot.kind === 'watch' || snapshot.kind === 'short' || snapshot.kind === 'music') {
        return describeYouTubeMedia(snapshot, media, metadata, settings, now, priv);
    }

    if (snapshot.kind === 'browse' || snapshot.kind === 'studio') {
        return describeYouTubeBrowse(snapshot, settings, now, priv);
    }

    return null;
}

// Rounding and buffering move the times by a second or two, a seek moves them by more
function same(a, b) {
    const near = (x, y) => x === y || Math.abs(x - y) <= 2;
    const { timestamps: s, ...left } = a ?? {};
    const { timestamps: t, ...right } = b ?? {};

    return (
        !a === !b &&
        s?.mode === t?.mode &&
        near(s?.start, t?.start) &&
        near(s?.end, t?.end) &&
        JSON.stringify(left) === JSON.stringify(right)
    );
}
