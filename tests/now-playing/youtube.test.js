const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const code = readFileSync(join(__dirname, '../../addons/now-playing/extension/youtube.js'), 'utf8');

// The page as YouTube builds it: the buttons have their icons in data
function nextOn({ pathname = '/watch', video = {}, loop, toggles = [], playlist = true }) {
    const list = {
        querySelector: () => loop && { data: { icon: { iconType: loop } } },
        querySelectorAll: () =>
            toggles.map(([icon, isToggled]) => ({ data: { defaultIcon: { iconType: icon }, isToggled } }))
    };
    const documentElement = { dataset: {} };
    const page = {
        location: { pathname },
        document: {
            documentElement,
            querySelector: (css) => (css.startsWith('#movie') ? video : playlist ? list : null)
        },
        setInterval: (look) => (page.look = look) && 1
    };
    vm.createContext(page);
    vm.runInContext(code, page);
    page.look();

    return documentElement.dataset.dpsNext;
}

test('each state of the two buttons has its name', () => {
    assert.equal(nextOn({ loop: 'LOOP', toggles: [['SHUFFLE', false]] }), '');
    assert.equal(nextOn({ loop: 'LOOP_ACTIVE' }), 'loop');
    assert.equal(nextOn({ loop: 'LOOP_ONE_ACTIVE', video: { loop: true } }), 'loop-one');
    assert.equal(nextOn({ loop: 'LOOP_ACTIVE', toggles: [['SHUFFLE', true]] }), 'shuffle loop');
    assert.equal(nextOn({ loop: 'LOOP', toggles: [['LIKE', true]] }), '');
});

test('a video without a loopable playlist uses plain loop, a short always loops silently', () => {
    assert.equal(nextOn({ video: { loop: true }, playlist: false }), 'loop-video');
    // A YouTube Mix has a playlist panel but no playlist loop button
    assert.equal(nextOn({ video: { loop: true }, playlist: true }), 'loop-video');
    assert.equal(nextOn({ loop: 'LOOP', video: { loop: true } }), 'loop-one');
    assert.equal(nextOn({ video: { loop: true }, playlist: false, pathname: '/shorts/1' }), '');
    assert.equal(nextOn({ video: null, playlist: false }), '');
});

function snapshotOn({
    hostname = 'www.youtube.com',
    pathname = '/watch',
    search = '?v=vid123',
    title = 'Video Title - YouTube',
    elements = {},
    player = null,
    ytInitialData = null
}) {
    const documentElement = { dataset: {} };
    const page = {
        location: { hostname, pathname, search },
        ytInitialData,
        document: {
            title,
            documentElement,
            querySelector: (css) => {
                if (css === '#movie_player' && player) {
                    return player;
                }

                return elements[css] ?? null;
            },
            querySelectorAll: () => []
        },
        setInterval: (look) => (page.look = look) && 1
    };
    vm.createContext(page);
    vm.runInContext(code, page);
    return JSON.parse(documentElement.dataset.dpsYoutube);
}

test('YouTube watch page reads player API, chapters, music category, unlisted and playlist queue', () => {
    const player = {
        getVideoData: () => ({
            video_id: 'vid123',
            title: 'Synth Suite',
            author: 'Dune Radio',
            isLive: false,
            isListed: false
        }),
        getPlayerResponse: () => ({
            videoDetails: {
                videoId: 'vid123',
                title: 'Synth Suite',
                author: 'Dune Radio',
                channelId: 'UC99',
                viewCount: '2500000'
            },
            microformat: {
                playerMicroformatRenderer: {
                    category: 'Music',
                    isUnlisted: true,
                    ownerProfileUrl: 'https://www.youtube.com/@duneradio'
                }
            }
        }),
        getPlaylistId: () => 'PLabc',
        getPlaylistIndex: () => 2,
        getPlaylist: () => ['a', 'b', 'c', 'd'],
        getCurrentTime: () => 95,
        getDuration: () => 300,
        getPlaybackRate: () => 1.25,
        getPlayerState: () => 1,
        getAdState: () => -1,
        querySelector: () => ({ paused: false, ended: false, loop: false })
    };
    const data = snapshotOn({
        player,
        elements: { '.ytp-chapter-title-content': { textContent: 'Part Two' } }
    });

    assert.equal(data.kind, 'watch');
    assert.equal(data.title, 'Synth Suite');
    assert.equal(data.author, 'Dune Radio');
    assert.equal(data.chapter, 'Part Two');
    assert.equal(data.isMusic, true);
    assert.equal(data.isUnlisted, true);
    assert.equal(data.playlistIndex, 3);
    assert.equal(data.playlistLength, 4);
    assert.equal(data.views, '2.5M');
    assert.equal(data.channelUrl, 'https://www.youtube.com/@duneradio');
});

test('YouTube ad ignores ad player metadata and falls back to DOM video info', () => {
    const player = {
        getAdState: () => 1,
        getVideoData: () => ({ video_id: 'AD_999', title: 'Buy Things Now', author: 'Ad Corp' }),
        getPlayerState: () => 1,
        querySelector: () => ({ paused: false, ended: false })
    };
    const data = snapshotOn({
        player,
        search: '?v=REAL_1',
        title: 'Real Video - YouTube',
        elements: {
            'h1.ytd-watch-metadata yt-formatted-string, h1.title yt-formatted-string': { textContent: 'Real Video' },
            '#owner ytd-channel-name a, ytd-video-owner-renderer #channel-name a': { textContent: 'Real Channel' }
        }
    });

    assert.equal(data.isAd, true);
    assert.equal(data.videoId, 'REAL_1');
    assert.equal(data.title, 'Real Video');
    assert.equal(data.author, 'Real Channel');
});

test('YouTube Music reads track, album, repeat and shuffle state', () => {
    const bar = {
        getAttribute: (name) => (name === 'repeat-mode' ? 'ONE' : null),
        querySelector: (sel) => {
            if (sel === '.title.ytmusic-player-bar') return { textContent: 'Low Tide' };
            if (sel === '.byline.ytmusic-player-bar') return { textContent: 'Dune Radio • Side B • 2026' };
            if (sel === '.shuffle') return { getAttribute: () => 'true' };
            if (sel === 'img.image') return { src: 'https://lh3.googleusercontent.com/art=s60' };
            return null;
        },
        querySelectorAll: () => [{ href: 'https://music.youtube.com/channel/UC77' }]
    };
    const data = snapshotOn({
        hostname: 'music.youtube.com',
        pathname: '/watch',
        search: '?v=song1',
        elements: { 'ytmusic-player-bar': bar }
    });

    assert.equal(data.kind, 'music');
    assert.equal(data.title, 'Low Tide');
    assert.equal(data.author, 'Dune Radio');
    assert.equal(data.album, 'Side B');
    assert.equal(data.next, 'loop-one shuffle');
    assert.equal(data.channelUrl, 'https://music.youtube.com/channel/UC77');
    assert.match(data.thumbnail, /=s512/);
});

test('YouTube browsing and Studio pages produce structured browsing snapshots', () => {
    const channel = snapshotOn({
        pathname: '/@mattfor/videos',
        search: '',
        title: 'MattFor - YouTube'
    });
    assert.equal(channel.kind, 'browse');
    assert.equal(channel.details, 'Browsing videos');
    assert.equal(channel.state, 'MattFor');
    assert.equal(channel.url, 'https://www.youtube.com/@mattfor');

    const watchLater = snapshotOn({ pathname: '/playlist', search: '?list=WL' });
    assert.equal(watchLater.details, 'Viewing Watch Later');
    assert.equal(watchLater.url, undefined);

    const studio = snapshotOn({
        hostname: 'studio.youtube.com',
        pathname: '/video/abc/analytics',
        search: '',
        elements: { '#entity-name': { textContent: 'Release Trailer' } }
    });
    assert.equal(studio.kind, 'studio');
    assert.equal(studio.details, 'Video analytics');
    assert.equal(studio.state, 'Release Trailer');
});
