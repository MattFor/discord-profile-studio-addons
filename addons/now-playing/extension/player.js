// Runs on the sites the user picked, and tells background.js what plays there
if (!globalThis.watching) {
    let port = null;
    let sent = null;
    let sentPriority = null;
    let ytSettings = { ...DEFAULT_YOUTUBE_SETTINGS };
    let privateVideos = {};
    let lastSnapshot = null;

    const PRIVACY_TTL_MS = 7 * 24 * 60 * 60 * 1000;
    const isYouTube = () => YOUTUBE_HOSTS.includes(globalThis.location?.hostname ?? '');

    const prunePrivate = (map) => {
        const now = Date.now();
        const clean = {};

        for (const [id, until] of Object.entries(map ?? {})) {
            if (typeof until === 'number' && until > now) {
                clean[id] = until;
            }
        }

        return clean;
    };

    const isPrivateVideo = (videoId) => Boolean(videoId && privateVideos[videoId] > Date.now());

    const toggleVideoPrivacy = async (videoId) => {
        if (!videoId || !chrome.storage?.local) {
            return;
        }

        const next = prunePrivate(privateVideos);

        if (next[videoId]) {
            delete next[videoId];
        } else {
            next[videoId] = Date.now() + PRIVACY_TTL_MS;
        }

        privateVideos = next;
        await chrome.storage.local.set({ youtubePrivateVideos: next });
        syncPrivacyButton();
        tick();
    };

    const makeEyeSvg = (hidden) => {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '22');
        svg.setAttribute('height', '22');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.style.display = 'block';
        svg.style.margin = 'auto';

        const eye = document.createElementNS(ns, 'path');
        eye.setAttribute('d', 'M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z');
        svg.append(eye);

        const pupil = document.createElementNS(ns, 'circle');
        pupil.setAttribute('cx', '12');
        pupil.setAttribute('cy', '12');
        pupil.setAttribute('r', '2.8');
        svg.append(pupil);

        if (hidden) {
            const slash = document.createElementNS(ns, 'path');
            slash.setAttribute('d', 'M3 21L21 3');
            svg.append(slash);
        }

        return svg;
    };

    const syncPrivacyButton = () => {
        if (!isYouTube() || !document.querySelector || !document.createElement) {
            return;
        }

        const existing = document.querySelector('#dps-privacy-btn');
        const videoId = lastSnapshot?.videoId;
        const show =
            ytSettings.playerPrivacyButton &&
            Boolean(videoId) &&
            (lastSnapshot?.kind === 'watch' || lastSnapshot?.kind === 'short');

        if (!show) {
            existing?.remove();
            return;
        }

        const parent = document.querySelector('.ytp-chrome-controls .ytp-right-controls');

        if (!parent) {
            return;
        }

        const active = ytSettings.privacy || isPrivateVideo(videoId);
        let button = existing;

        if (!button) {
            button = document.createElement('button');
            button.id = 'dps-privacy-btn';
            button.type = 'button';
            button.className = 'ytp-button';
            button.style.display = 'inline-flex';
            button.style.alignItems = 'center';
            button.style.justifyContent = 'center';
            button.addEventListener('click', () => {
                if (lastSnapshot?.videoId) {
                    toggleVideoPrivacy(lastSnapshot.videoId);
                }
            });
            parent.prepend(button);
        }

        const label = active ? 'Hidden on Discord (click to show)' : 'Hide this video on Discord';

        if (button.dataset.state !== String(active)) {
            button.dataset.state = String(active);
            button.title = label;
            button.setAttribute('aria-label', label);
            button.style.opacity = active ? '0.6' : '1';
            button.replaceChildren(makeEyeSvg(active));
        }
    };

    const activeMedia = (metadata) =>
        [...document.querySelectorAll('video, audio')]
            .filter((item) => !item.paused && !item.ended && (item.seeking || item.readyState > 2))
            // Muted without a title is a preview or a background loop
            .filter((item) => metadata || !item.muted)
            .sort((a, b) => a.muted - b.muted)[0];

    const youtubeMedia = (kind) => {
        if (kind === 'short') {
            const shortVideo = document.querySelector?.('ytd-reel-video-renderer[is-active] video');

            if (shortVideo) {
                return shortVideo;
            }
        }

        const playerVideo = document.querySelector?.('#movie_player video');

        if (playerVideo) {
            return playerVideo;
        }

        const all = [...document.querySelectorAll('video, audio')];
        return (
            all.find((item) => !item.paused && !item.ended && item.readyState > 0) ??
            all.find((item) => item.readyState > 0 || item.currentSrc) ??
            null
        );
    };

    const readYouTube = () => {
        const raw = document.documentElement.dataset.dpsYoutube;

        if (!raw) {
            return null;
        }

        try {
            return JSON.parse(raw);
        } catch {
            return null;
        }
    };

    const current = () => {
        const metadata = navigator.mediaSession?.metadata ?? null;
        const now = Date.now() / 1000;

        if (isYouTube()) {
            const snapshot = readYouTube();
            lastSnapshot = snapshot;
            syncPrivacyButton();

            if (snapshot) {
                const media = youtubeMedia(snapshot.kind);
                return describeYouTube(snapshot, media, metadata, ytSettings, now, isPrivateVideo(snapshot.videoId));
            }
        }

        const media = activeMedia(metadata);

        if (!media && !(metadata && navigator.mediaSession.playbackState === 'playing')) {
            return null;
        }

        const next = document.documentElement.dataset.dpsNext;
        return { presence: describe(media ?? null, metadata, document.title, now, next), priority: 2 };
    };

    const forget = () => {
        port = null;
        sent = null;
        sentPriority = null;
    };

    const tick = () => {
        const result = current();
        const now = result?.presence ?? null;
        const priority = result?.priority ?? null;

        if (same(now, sent) && priority === sentPriority) {
            return;
        }

        try {
            if (!port) {
                port = chrome.runtime.connect();
                // The browser ended background.js, the next tick starts it again
                port.onDisconnect.addListener(forget);
            }

            // Plain object for active playback keeps compatibility; lower priority carries its rank
            const payload = now && priority !== 2 ? { presence: now, priority } : now;
            port.postMessage(payload);
            sent = now;
            sentPriority = priority;
        } catch {
            // The extension was removed or updated
            clearInterval(globalThis.watching);
        }
    };

    const loadSettings = async () => {
        if (!chrome.storage?.local) {
            return;
        }

        const stored = await chrome.storage.local.get(['youtube', 'youtubePrivateVideos']);
        ytSettings = { ...DEFAULT_YOUTUBE_SETTINGS, ...(stored.youtube ?? {}) };
        privateVideos = prunePrivate(stored.youtubePrivateVideos);
        syncPrivacyButton();
        tick();
    };

    chrome.storage?.local?.onChanged?.addListener?.((changes) => {
        if (changes.youtube) {
            ytSettings = { ...DEFAULT_YOUTUBE_SETTINGS, ...(changes.youtube.newValue ?? {}) };
        }

        if (changes.youtubePrivateVideos) {
            privateVideos = prunePrivate(changes.youtubePrivateVideos.newValue);
        }

        if (changes.youtube || changes.youtubePrivateVideos) {
            syncPrivacyButton();
            tick();
        }
    });

    chrome.runtime?.onMessage?.addListener?.((message, _sender, reply) => {
        if (message?.cmd === 'status') {
            reply({
                snapshot: lastSnapshot,
                videoPrivate: isPrivateVideo(lastSnapshot?.videoId),
                shown: sent
            });
        } else if (message?.cmd === 'togglePrivacy' && lastSnapshot?.videoId) {
            toggleVideoPrivacy(lastSnapshot.videoId).then(() => {
                reply({ videoPrivate: isPrivateVideo(lastSnapshot?.videoId) });
            });
            return true;
        }

        return undefined;
    });

    document.addEventListener?.('dps-youtube-update', tick);

    // Firefox leaves the port open while it keeps the page for the back button
    window.addEventListener('pagehide', () => {
        port?.disconnect();
        forget();
    });

    globalThis.watching = setInterval(tick, 2000);
    loadSettings();
    tick();
}
