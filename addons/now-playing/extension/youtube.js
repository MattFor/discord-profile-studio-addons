// Reads YouTube, YouTube Music and YouTube Studio state from the page world for player.js.
// Runs in MAIN so player APIs and playlist button icons work in every UI language without extra network calls.
(() => {
    if (globalThis.dpsYoutubeInit) {
        return;
    }

    globalThis.dpsYoutubeInit = true;
    const browsingSince = Math.floor(Date.now() / 1000);
    let lastJson = '';
    let liveVideo = { id: '', startedAt: browsingSince };

    const safe = (fn) => {
        try {
            return fn();
        } catch {
            return undefined;
        }
    };

    const textOf = (selector, root = document) => root?.querySelector(selector)?.textContent?.trim() || '';

    const cleanImg = (src) => {
        if (!src || !src.startsWith('https://')) {
            return '';
        }

        return src.replace(/=s\d+(-[^?&]*)?/, '=s512-c-k-c0x00ffffff-no-rj');
    };

    const compactCount = (raw) => {
        const num = Number(raw);

        if (!Number.isFinite(num) || num <= 0) {
            return '';
        }

        if (num >= 1e9) {
            return `${Number((num / 1e9).toFixed(1))}B`;
        }

        if (num >= 1e6) {
            return `${Number((num / 1e6).toFixed(1))}M`;
        }

        if (num >= 1e3) {
            return `${Number((num / 1e3).toFixed(1))}K`;
        }

        return String(Math.floor(num));
    };

    const stripSite = (title) => {
        const cleaned = String(title || '')
            .replace(/^\(\d+\)\s*/, '')
            .replace(/\s*-\s*YouTube(?:\s+Music|\s+Studio)?$/i, '')
            .trim();
        return /^YouTube(?:\s+Music|\s+Studio)?$/i.test(cleaned) ? '' : cleaned;
    };

    const queryParam = (search, key) => {
        const raw = String(search || '').replace(/^\?/, '');

        if (!raw) {
            return '';
        }

        if (typeof URLSearchParams === 'function') {
            return new URLSearchParams(raw).get(key) || '';
        }

        for (const pair of raw.split('&')) {
            const [k, v = ''] = pair.split('=');

            if (k === key) {
                return decodeURIComponent(v.replace(/\+/g, ' '));
            }
        }

        return '';
    };

    const urlVideoId = () => {
        const { pathname = '', search = '' } = location;

        if (pathname.startsWith('/shorts/')) {
            return pathname.slice(8).split('/')[0] || '';
        }

        if (pathname.startsWith('/live/')) {
            return pathname.slice(6).split('/')[0] || '';
        }

        return queryParam(search, 'v');
    };

    const activePlayer = (isShort) => {
        if (isShort) {
            return (
                document.querySelector('ytd-reel-video-renderer[is-active] #shorts-player') ??
                document.querySelector('#shorts-player') ??
                document.querySelector('#movie_player')
            );
        }

        const mini = document.querySelector('ytd-miniplayer[active] #movie_player');

        if (mini && location.pathname !== '/watch') {
            return mini;
        }

        return document.querySelector('#movie_player');
    };

    const activeVideo = (player, isShort) => {
        const inside = player?.querySelector?.('video');

        if (inside) {
            return inside;
        }

        if (isShort) {
            return (
                document.querySelector('ytd-reel-video-renderer[is-active] video') ??
                document.querySelector('video.video-stream')
            );
        }

        const direct = document.querySelector('#movie_player video');

        if (direct) {
            return direct;
        }

        return [...(document.querySelectorAll?.('video') ?? [])].find((v) => v.readyState > 0 || v.currentSrc) ?? null;
    };

    // Fallback when player controls are hidden: read chapter markers from ytInitialData
    const chapterFromData = (currentTime) => {
        const bar =
            globalThis.ytInitialData?.playerOverlays?.playerOverlayRenderer?.decoratedPlayerBarRenderer
                ?.decoratedPlayerBarRenderer?.playerBar?.multiMarkersPlayerBarRenderer;
        const list = bar?.markersMap?.find((m) => m.key === 'DESCRIPTION_CHAPTERS' || m.key === 'AUTO_CHAPTERS')?.value
            ?.chapters;

        if (!Array.isArray(list) || !list.length) {
            return '';
        }

        const ms = currentTime * 1000;
        let found = '';

        for (const item of list) {
            const chapter = item?.chapterRenderer;

            if (!chapter) {
                continue;
            }

            if (Number(chapter.timeRangeStartMillis) <= ms) {
                found = chapter.title?.simpleText || chapter.title?.runs?.map((r) => r.text).join('') || '';
            } else {
                break;
            }
        }

        return found.trim();
    };

    const playlistModes = (host, video) => {
        if (host === 'music.youtube.com') {
            const bar = document.querySelector('ytmusic-player-bar');
            const repeat = bar?.getAttribute('repeat-mode') || '';
            const shuffle = bar?.querySelector('.shuffle')?.getAttribute('aria-pressed') === 'true';
            const next = {
                'loop-one': repeat === 'ONE',
                shuffle,
                loop: repeat === 'ALL'
            };
            return Object.keys(next)
                .filter((name) => next[name])
                .join(' ');
        }

        if (location.pathname !== '/watch') {
            return '';
        }

        const list = document.querySelector('ytd-playlist-panel-renderer:not([hidden])');
        const loop = list?.querySelector('ytd-playlist-loop-button-renderer ytd-button-renderer')?.data?.icon?.iconType;
        const toggles = [...(list?.querySelectorAll('ytd-toggle-button-renderer') ?? [])];
        const looping = Boolean(video?.loop);
        const next = {
            'loop-one': looping && Boolean(loop),
            'loop-video': looping && !loop,
            shuffle: toggles.some(({ data }) => data?.defaultIcon?.iconType === 'SHUFFLE' && data.isToggled),
            loop: loop === 'LOOP_ACTIVE'
        };
        return Object.keys(next)
            .filter((name) => next[name])
            .join(' ');
    };

    const bestThumb = (thumbnails, videoId) => {
        const picked = [...(thumbnails ?? [])]
            .filter((item) => item?.url?.startsWith('https://'))
            .sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url;
        return picked || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '');
    };

    const readMusic = () => {
        const bar = document.querySelector('ytmusic-player-bar');
        const player = document.querySelector('#movie_player');
        const video = activeVideo(player, false);
        const title = textOf('.title.ytmusic-player-bar', bar);

        if (!title && (!video || !video.duration)) {
            return null;
        }

        const vdata = safe(() => player?.getVideoData?.()) ?? {};
        const resp = safe(() => player?.getPlayerResponse?.()) ?? {};
        const vd = resp.videoDetails?.videoId === vdata.video_id ? resp.videoDetails : null;
        const videoId = vdata.video_id || vd?.videoId || urlVideoId();
        const links = [...(bar?.querySelectorAll('.byline a') ?? [])];
        const bylineParts = textOf('.byline.ytmusic-player-bar', bar)
            .split(/\s*[•·]\s*/)
            .map((part) => part.trim())
            .filter(Boolean);
        const author = bylineParts[0] || vdata.author || vd?.author || '';
        const album = bylineParts[1] && !/^\d{4}$/.test(bylineParts[1]) ? bylineParts[1] : '';
        const channelLink = links.find((a) => /\/channel\//.test(a.href))?.href || '';
        const channelUrl = channelLink || (vd?.channelId ? `https://music.youtube.com/channel/${vd.channelId}` : '');
        const thumb = cleanImg(bar?.querySelector('img.image')?.src) || bestThumb(vd?.thumbnail?.thumbnails, videoId);
        const playlistId = safe(() => player?.getPlaylistId?.()) || queryParam(location.search, 'list');
        const playlistIdx = safe(() => player?.getPlaylistIndex?.());
        const playlistItems = safe(() => player?.getPlaylist?.());
        const next = playlistModes('music.youtube.com', video);

        return {
            kind: 'music',
            host: 'music.youtube.com',
            videoId,
            title: title || vdata.title || vd?.title || '',
            author,
            album,
            thumbnail: thumb,
            videoUrl: videoId ? `https://music.youtube.com/watch?v=${videoId}` : '',
            channelUrl,
            channelAvatar: '',
            isMusic: true,
            isLive: Boolean(vd?.isLive || vdata.isLive),
            isPremiere: false,
            isUnlisted: Boolean(resp.microformat?.playerMicroformatRenderer?.isUnlisted),
            isPrivate: Boolean(vd?.isPrivate),
            isAd: Boolean(safe(() => player?.getAdState?.()) === 1 || player?.classList?.contains('ad-showing')),
            paused: Boolean(video ? video.paused : safe(() => player?.getPlayerState?.()) === 2),
            ended: Boolean(video ? video.ended : safe(() => player?.getPlayerState?.()) === 0),
            currentTime: Number(safe(() => player?.getCurrentTime?.()) ?? video?.currentTime ?? 0),
            duration: Number(safe(() => player?.getDuration?.()) ?? video?.duration ?? NaN),
            playbackRate: Number(safe(() => player?.getPlaybackRate?.()) ?? video?.playbackRate ?? 1),
            playlistId,
            playlistTitle: textOf('ytmusic-player-queue-item[selected] .song-title') ? textOf('#queue .subtitle') : '',
            playlistIndex: Number.isInteger(playlistIdx) && playlistIdx >= 0 ? playlistIdx + 1 : 0,
            playlistLength: Array.isArray(playlistItems) ? playlistItems.length : 0,
            playlistUrl:
                playlistId && !/^(RD|WL|LL)/.test(playlistId)
                    ? `https://music.youtube.com/playlist?list=${playlistId}`
                    : '',
            next
        };
    };

    const readVideo = (host) => {
        const { pathname, search } = location;
        const isShort = pathname.startsWith('/shorts/');
        const player = activePlayer(isShort);
        const video = activeVideo(player, isShort);
        const playerState = safe(() => player?.getPlayerState?.());
        const isWatch = pathname === '/watch' || pathname.startsWith('/live/');
        const miniActive = Boolean(document.querySelector('ytd-miniplayer[active]'));

        if (!isWatch && !isShort && !miniActive) {
            return null;
        }

        if (!video && playerState !== 1 && playerState !== 2 && playerState !== 3) {
            return null;
        }

        const isAd = Boolean(
            safe(() => player?.getAdState?.()) === 1 ||
            player?.classList?.contains?.('ad-showing') ||
            document.querySelector('.ytp-ad-player-overlay, .ytp-ad-player-overlay-layout')
        );
        const vdata = isAd ? {} : (safe(() => player?.getVideoData?.()) ?? {});
        const resp = isAd ? {} : (safe(() => player?.getPlayerResponse?.()) ?? {});
        const wantedId = urlVideoId();
        const videoId = vdata.video_id || wantedId || resp.videoDetails?.videoId || '';
        // Guard against stale SPA playerResponse from the previous video
        const respMatches = !videoId || !resp.videoDetails?.videoId || resp.videoDetails.videoId === videoId;
        const vd = respMatches ? resp.videoDetails : null;
        const mf = respMatches ? resp.microformat?.playerMicroformatRenderer : null;

        const shortRoot = isShort ? document.querySelector('ytd-reel-video-renderer[is-active]') : null;
        const title =
            vdata.title ||
            vd?.title ||
            (isShort
                ? textOf('.ytShortsVideoTitleViewModelShortsVideoTitle, h2.title, .title', shortRoot ?? document)
                : textOf('h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string')) ||
            stripSite(document.title);
        const author =
            vdata.author ||
            vd?.author ||
            (isShort
                ? textOf('yt-channel-name #text, .ytReelChannelBarViewModelChannelName a', shortRoot ?? document)
                : textOf('#owner ytd-channel-name a, ytd-video-owner-renderer #channel-name a')) ||
            '';

        const domChannelLink = isShort
            ? shortRoot?.querySelector('a[href^="/@"], a[href^="/channel/"]')?.href
            : document.querySelector('#owner ytd-channel-name a, ytd-video-owner-renderer a.yt-simple-endpoint')?.href;
        const channelUrl =
            mf?.ownerProfileUrl ||
            domChannelLink ||
            (vd?.channelId ? `https://www.youtube.com/channel/${vd.channelId}` : '');

        const avatarEl = isShort
            ? shortRoot?.querySelector('#channel-thumbnail img, yt-avatar-shape img')
            : document.querySelector('#owner #avatar img, ytd-video-owner-renderer #img, .ytwVideoOwnerAvatar img');
        const channelAvatar = cleanImg(avatarEl?.src);

        const isLive = Boolean(
            vd?.isLive ||
            vdata.isLive ||
            mf?.liveBroadcastDetails?.isLiveNow ||
            player?.classList?.contains?.('ytp-live') ||
            document.querySelector('.ytwPlayerTimeDisplayContentLiveDot')
        );
        const dur = Number(safe(() => player?.getDuration?.()) ?? video?.duration ?? NaN);
        const cur = Number(safe(() => player?.getCurrentTime?.()) ?? video?.currentTime ?? 0);
        const isPremiere = Boolean(
            vd?.isUpcoming || (isLive && vd?.isLiveContent && !vd?.isLive && Number.isFinite(dur) && dur > 0)
        );
        const liveParsed = mf?.liveBroadcastDetails?.startTimestamp
            ? Math.floor(Date.parse(mf.liveBroadcastDetails.startTimestamp) / 1000)
            : 0;

        if (isLive && videoId && liveVideo.id !== videoId) {
            liveVideo = { id: videoId, startedAt: Math.floor(Date.now() / 1000) };
        }

        const isUnlisted = Boolean(
            mf?.isUnlisted ||
            vdata.isListed === false ||
            document.querySelector('badge-shape[aria-label="Unlisted"], yt-icon[aria-label="Unlisted"]')
        );
        const isPrivate = Boolean(vd?.isPrivate);
        const isMusic = Boolean(
            mf?.category === 'Music' ||
            / - Topic$/.test(author) ||
            document.querySelector(
                'ytd-music-description-shelf-renderer, #owner badge-shape[aria-label*="Official Artist"]'
            )
        );

        const chapter =
            textOf('.ytp-chapter-title-content') ||
            textOf('.ytwPlayerTimeDisplayTimeMacro') ||
            (Number.isFinite(cur) ? chapterFromData(cur) : '');

        const listPanel = document.querySelector('ytd-playlist-panel-renderer:not([hidden])');
        const playlistId = safe(() => player?.getPlaylistId?.()) || queryParam(search, 'list');
        const playlistTitle =
            textOf('#header-description h3 a, .title a', listPanel) || textOf('.playlist-panel-list-title');
        let playlistIndex = Number(safe(() => player?.getPlaylistIndex?.()));
        playlistIndex = Number.isInteger(playlistIndex) && playlistIndex >= 0 ? playlistIndex + 1 : 0;
        let playlistLength = Number(safe(() => player?.getPlaylist?.()?.length) ?? 0);

        if (!playlistIndex || !playlistLength) {
            const idxText = textOf('.index-message, #publisher-container', listPanel);
            const m = idxText.match(/(\d+)\s*\/\s*(\d+)/);

            if (m) {
                playlistIndex = Number(m[1]);
                playlistLength = Number(m[2]);
            }
        }

        const next = playlistModes(host, video);
        const likes = textOf(
            'like-button-view-model .yt-spec-button-shape-next__button-text-content, #segmented-like-button .yt-spec-button-shape-next__button-text-content'
        );

        return {
            kind: isShort ? 'short' : 'watch',
            host,
            videoId,
            title,
            author,
            chapter,
            thumbnail: bestThumb(vd?.thumbnail?.thumbnails, videoId),
            videoUrl: videoId
                ? isShort
                    ? `https://www.youtube.com/shorts/${videoId}`
                    : `https://www.youtube.com/watch?v=${videoId}`
                : '',
            channelUrl,
            channelAvatar,
            isLive,
            isPremiere,
            liveStart: Number.isFinite(liveParsed) && liveParsed > 0 ? liveParsed : 0,
            startedAt: liveVideo.startedAt,
            isMusic,
            isUnlisted,
            isPrivate,
            isAd,
            paused: Boolean(video ? video.paused : playerState === 2),
            ended: Boolean(video ? video.ended : playerState === 0),
            currentTime: cur,
            duration: dur,
            playbackRate: Number(safe(() => player?.getPlaybackRate?.()) ?? video?.playbackRate ?? 1),
            playlistId,
            playlistTitle,
            playlistIndex,
            playlistLength,
            playlistUrl:
                playlistId && !/^(RD|WL|LL)/.test(playlistId)
                    ? `https://www.youtube.com/playlist?list=${playlistId}`
                    : '',
            views: compactCount(vd?.viewCount),
            likes,
            next
        };
    };

    const readStudio = () => {
        const { pathname } = location;
        const entity = textOf('#entity-name');
        let details = 'YouTube Studio dashboard';
        let state = '';

        if (pathname.includes('/video/')) {
            state = entity;

            if (pathname.includes('/edit')) {
                details = 'Editing video';
            } else if (pathname.includes('/analytics')) {
                details = 'Video analytics';
            } else if (pathname.includes('/comments')) {
                details = 'Video comments';
            } else if (pathname.includes('/translations')) {
                details = 'Video subtitles';
            } else {
                details = 'Managing video';
            }
        } else if (pathname.includes('/videos')) {
            details = 'Channel content';
        } else if (pathname.includes('/analytics')) {
            details = 'Channel analytics';
        } else if (pathname.includes('/comments')) {
            details = 'Channel comments';
        } else if (pathname.includes('/translations')) {
            details = 'Channel subtitles';
        } else if (pathname.includes('/music') || pathname.includes('/audiolibrary')) {
            details = 'Audio Library';
        } else if (pathname.includes('/monetization') || pathname.includes('/earn')) {
            details = 'Channel monetization';
        } else if (pathname.includes('/editing') || pathname.includes('/customization')) {
            details = 'Channel customization';
        }

        return {
            kind: 'studio',
            host: 'studio.youtube.com',
            details,
            state,
            browsingSince
        };
    };

    const readBrowse = (host) => {
        const { pathname = '', search = '' } = location;
        const param = (key) => queryParam(search, key);
        const base = { kind: 'browse', host, browsingSince };

        if (host === 'music.youtube.com') {
            if (pathname.startsWith('/search')) {
                return {
                    ...base,
                    isSearch: true,
                    details: 'Searching YouTube Music',
                    state: param('q') || document.querySelector('ytmusic-search-box input')?.value?.trim() || ''
                };
            }

            if (pathname.startsWith('/explore')) {
                return { ...base, details: 'Exploring YouTube Music' };
            }

            if (pathname.startsWith('/library')) {
                return { ...base, details: 'Viewing Music Library' };
            }

            if (pathname.startsWith('/playlist')) {
                const list = param('list');
                const publicList = list && !/^(WL|LL|LM)/.test(list);
                return {
                    ...base,
                    details: 'Viewing playlist',
                    state:
                        textOf('ytmusic-responsive-header-renderer h1, .title.ytmusic-detail-header-renderer') ||
                        stripSite(document.title),
                    url: publicList ? `https://music.youtube.com/playlist?list=${list}` : '',
                    buttonLabel: publicList ? 'Open playlist' : ''
                };
            }

            if (pathname.startsWith('/channel/')) {
                return {
                    ...base,
                    details: 'Viewing artist',
                    state:
                        textOf('ytmusic-immersive-header-renderer h1, ytmusic-visual-header-renderer h1') ||
                        stripSite(document.title),
                    url: `https://music.youtube.com${pathname}`,
                    buttonLabel: 'View artist'
                };
            }

            return { ...base, isHome: pathname === '/', details: 'Browsing YouTube Music' };
        }

        if (pathname === '/') {
            const chip = document.querySelector(
                'yt-chip-cloud-chip-renderer[selected], ytd-feed-filter-chip-bar-renderer .iron-selected'
            );
            const chipText = chip?.textContent?.trim() || '';
            const siblings = chip?.parentElement ? [...chip.parentElement.children] : [];
            const index = chip ? siblings.indexOf(chip) : -1;

            if (index > 0 && chipText) {
                return { ...base, isHome: false, details: `Browsing ${chipText}` };
            }

            return { ...base, isHome: true, details: 'Browsing YouTube Home' };
        }

        if (pathname.startsWith('/results')) {
            const query =
                param('search_query') ||
                document.querySelector('input[name="search_query"], #search-input input')?.value?.trim() ||
                '';
            return { ...base, isSearch: true, details: 'Searching YouTube', state: query };
        }

        if (/^\/(@|channel\/|c\/|user\/)/.test(pathname)) {
            const name =
                textOf('yt-page-header-view-model h1, #channel-header #channel-name #text') ||
                stripSite(document.title);
            const avatar = cleanImg(
                document.querySelector(
                    'yt-page-header-view-model yt-avatar-shape img, #channel-header #avatar img, .yt-spec-avatar-shape img'
                )?.src
            );
            const rootPath = pathname.match(/^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+|user\/[^/]+)/)?.[0] || '';
            const channelUrl = rootPath ? `https://www.youtube.com${rootPath}` : '';

            if (pathname.endsWith('/search')) {
                return {
                    ...base,
                    isSearch: true,
                    details: name ? `Searching ${name}` : 'Searching channel',
                    state: param('query'),
                    channelAvatar: avatar,
                    url: channelUrl,
                    buttonLabel: channelUrl ? 'View channel' : ''
                };
            }

            const tabMap = {
                '/videos': 'Browsing videos',
                '/shorts': 'Browsing Shorts',
                '/streams': 'Browsing live streams',
                '/playlists': 'Browsing playlists',
                '/releases': 'Browsing releases',
                '/podcasts': 'Browsing podcasts',
                '/community': 'Viewing channel posts',
                '/posts': 'Viewing channel posts',
                '/about': 'Reading channel info'
            };
            const matched = Object.keys(tabMap).find((suffix) => pathname.endsWith(suffix));
            return {
                ...base,
                details: matched ? tabMap[matched] : 'Viewing channel',
                state: name,
                channelAvatar: avatar,
                url: channelUrl,
                buttonLabel: channelUrl ? 'View channel' : ''
            };
        }

        if (pathname.startsWith('/playlist')) {
            const list = param('list');

            if (list === 'WL') {
                return { ...base, details: 'Viewing Watch Later' };
            }

            if (list === 'LL') {
                return { ...base, details: 'Viewing Liked videos' };
            }

            const title =
                textOf('yt-page-header-view-model h1, ytd-playlist-header-renderer h1, #text-displayed') ||
                stripSite(document.title);
            const publicUrl = list ? `https://www.youtube.com/playlist?list=${list}` : '';
            return {
                ...base,
                details: 'Viewing playlist',
                state: title,
                url: publicUrl,
                buttonLabel: publicUrl ? 'Open playlist' : ''
            };
        }

        if (pathname.startsWith('/post/')) {
            return {
                ...base,
                details: 'Viewing community post',
                state: textOf('#author-text, .ytPostHeaderHostAuthorText')
            };
        }

        const feeds = {
            '/feed/subscriptions': 'Browsing Subscriptions',
            '/feed/history': 'Viewing History',
            '/feed/you': 'Viewing Library',
            '/feed/library': 'Viewing Library',
            '/feed/playlists': 'Viewing Playlists',
            '/feed/trending': 'Browsing Trending',
            '/feed/explore': 'Browsing Explore',
            '/feed/courses': 'Browsing Courses',
            '/gaming': 'Browsing YouTube Gaming',
            '/podcasts': 'Browsing Podcasts',
            '/premium': 'Reading about YouTube Premium'
        };
        const feedMatch = Object.keys(feeds).find((prefix) => pathname.startsWith(prefix));
        return { ...base, details: feedMatch ? feeds[feedMatch] : 'Browsing YouTube' };
    };

    const snapshot = () => {
        const host = location.hostname || 'www.youtube.com';

        if (host === 'studio.youtube.com') {
            return readStudio();
        }

        if (host === 'music.youtube.com') {
            return readMusic() ?? readBrowse(host);
        }

        return readVideo(host) ?? readBrowse(host);
    };

    const publish = () => {
        const data = snapshot();
        const json = JSON.stringify(data);
        // Keep legacy dpsNext populated for compatibility
        document.documentElement.dataset.dpsNext = data?.next || '';

        if (json === lastJson) {
            return;
        }

        lastJson = json;
        document.documentElement.dataset.dpsYoutube = json;

        if (typeof CustomEvent === 'function') {
            document.dispatchEvent?.(new CustomEvent('dps-youtube-update'));
        }
    };

    const bind = (target, name, capture = false) => target?.addEventListener?.(name, publish, capture);
    bind(globalThis.window, 'yt-navigate-finish');
    bind(globalThis.window, 'yt-page-data-updated');
    bind(globalThis.window, 'popstate');
    bind(document, 'play', true);
    bind(document, 'pause', true);
    bind(document, 'seeked', true);
    bind(document, 'ratechange', true);
    bind(document, 'loadedmetadata', true);

    globalThis.dpsNext = setInterval(publish, 1000);
    publish();
})();
