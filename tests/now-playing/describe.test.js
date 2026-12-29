const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const code = readFileSync(join(__dirname, '../../addons/now-playing/extension/describe.js'), 'utf8');
const page = vm.createContext({});
vm.runInContext(code, page);

const describe = (...args) => JSON.parse(JSON.stringify(page.describe(...args)));
const { same } = page;
const song = { currentTime: 30, duration: 200, playbackRate: 1 };

test('a song has its title, artist, cover and times', () => {
    const artwork = [
        { src: 'https://example.com/small.png' },
        { src: 'https://example.com/large.png' },
        { src: 'blob:https://example.com/1' }
    ];
    const metadata = { title: 'Song', artist: 'Band', album: 'Album', artwork };

    assert.deepEqual(describe(song, metadata, 'Tab', 1000), {
        details: 'Song',
        state: 'Band',
        large_image: { key: 'https://example.com/large.png', text: 'Album' },
        timestamps: { mode: 'custom', start: 970, end: 1170 }
    });
});

test('a page without metadata shows its title', () => {
    assert.equal(describe(song, null, 'A film', 1000).details, 'A film');
});

test('a live stream has no end, and a player outside the page no times', () => {
    const live = { ...song, duration: Infinity };
    assert.deepEqual(describe(live, null, 'Live', 1000).timestamps, { mode: 'custom', start: 970 });
    assert.equal(describe(null, null, 'Radio', 1000).timestamps, undefined);
});

test('double speed halves the time that is left', () => {
    const fast = { ...song, playbackRate: 2 };
    assert.deepEqual(describe(fast, null, 'Talk', 1000).timestamps, {
        mode: 'custom',
        start: 985,
        end: 1085
    });
});

test('a long title is cut between characters, a short one is left out', () => {
    assert.equal(describe(song, { title: '🎵'.repeat(200) }, 'Tab', 0).details, '🎵'.repeat(128));
    assert.equal(describe(song, { title: 'X' }, 'X - Site', 0).details, 'X - Site');
    assert.equal(describe(song, { title: '🎵' }, 'Radio', 0).details, 'Radio');
});

test('the small picture is the most exact word on what plays next', () => {
    const small = (next) => describe(song, null, 'Tab', 0, next).small_image;

    assert.deepEqual(small('loop shuffle'), {
        key: 'https://dps.mattfor.com/images/shuffle.png',
        text: 'Playlist shuffled, Looping the playlist'
    });
    assert.deepEqual(small('loop-one'), {
        key: 'https://dps.mattfor.com/images/loop-one.png',
        text: 'Looping this video'
    });
    assert.deepEqual(small('loop-video'), {
        key: 'https://dps.mattfor.com/images/loop.png',
        text: 'Looping this video'
    });
    // The favourite keeps its own, also when a page writes words of its own
    assert.deepEqual([small(''), small(undefined), small('constructor x')], [undefined, undefined, undefined]);
});

test('an open page can get the file again', () => {
    assert.doesNotThrow(() => vm.runInContext(code, page));
});

test('only a real change is sent again', () => {
    const at = (time, now) => describe({ ...song, currentTime: time }, null, 'Tab', now);

    assert.ok(same(at(30, 1000), at(31.4, 1002)));
    assert.ok(!same(at(30, 1000), at(90, 1002)));
    assert.ok(!same(at(30, 1000), null));
    assert.ok(same(null, null));
    assert.ok(!same(at(30, 1000), { ...at(30, 1000), details: 'Next' }));
});

const describeYouTube = (...args) => {
    const out = page.describeYouTube(...args);
    return out ? JSON.parse(JSON.stringify(out)) : null;
};

const baseVideo = {
    kind: 'watch',
    host: 'www.youtube.com',
    videoId: 'abc123XYZ',
    title: 'How Compilers Work',
    author: 'Low Level Lab',
    chapter: 'Register Allocation',
    thumbnail: 'https://i.ytimg.com/vi/abc123XYZ/maxresdefault.jpg',
    videoUrl: 'https://www.youtube.com/watch?v=abc123XYZ',
    channelUrl: 'https://www.youtube.com/@lowlevellab',
    channelAvatar: 'https://yt3.ggpht.com/avatar=s512',
    isLive: false,
    isPremiere: false,
    isMusic: false,
    isUnlisted: false,
    isPrivate: false,
    isAd: false,
    paused: false,
    ended: false,
    currentTime: 65,
    duration: 600,
    playbackRate: 1,
    playlistTitle: 'Compiler Series',
    playlistIndex: 3,
    playlistLength: 12,
    playlistUrl: 'https://www.youtube.com/playlist?list=PL123',
    views: '142K',
    likes: '8.4K',
    next: ''
};

test('YouTube video emits rich fields: clickable URLs, chapter, party, speed and buttons', () => {
    const res = describeYouTube(
        { ...baseVideo, playbackRate: 1.5, next: 'shuffle loop' },
        { paused: false, ended: false, currentTime: 60, duration: 600, playbackRate: 1.5 },
        null,
        {},
        2000
    );

    assert.equal(res.priority, 2);
    assert.deepEqual(res.presence, {
        activity_type: 3,
        details: 'How Compilers Work',
        state: 'Low Level Lab',
        details_url: 'https://www.youtube.com/watch?v=abc123XYZ',
        state_url: 'https://www.youtube.com/@lowlevellab',
        party: { size: 3, maximum: 12 },
        large_image: {
            key: 'https://i.ytimg.com/vi/abc123XYZ/maxresdefault.jpg',
            text: 'Register Allocation',
            url: 'https://www.youtube.com/watch?v=abc123XYZ'
        },
        small_image: {
            key: 'https://dps.mattfor.com/images/shuffle.png',
            text: 'Playlist shuffled, Looping the playlist · 1.5x',
            url: 'https://www.youtube.com/playlist?list=PL123'
        },
        timestamps: { mode: 'custom', start: 1960, end: 2360 },
        buttons: [
            { label: 'Watch video', url: 'https://www.youtube.com/watch?v=abc123XYZ' },
            { label: 'View channel', url: 'https://www.youtube.com/@lowlevellab' }
        ]
    });
});

test('YouTube Music and Music videos switch to Listening automatically', () => {
    const ytMusic = describeYouTube(
        {
            ...baseVideo,
            kind: 'music',
            host: 'music.youtube.com',
            title: 'Midnight Signal',
            author: 'Dune Radio',
            album: 'Side B',
            chapter: '',
            playlistIndex: 0,
            playlistLength: 0,
            videoUrl: 'https://music.youtube.com/watch?v=abc123XYZ',
            channelUrl: 'https://music.youtube.com/channel/UC123',
            isMusic: true
        },
        null,
        { artwork: [{ src: 'https://lh3.googleusercontent.com/cover-square=w544-h544' }] },
        {},
        1000
    );

    assert.equal(ytMusic.presence.activity_type, 2);
    assert.equal(ytMusic.presence.large_image.key, 'https://lh3.googleusercontent.com/cover-square=w544-h544');
    assert.equal(ytMusic.presence.large_image.text, 'Side B');
    assert.equal(ytMusic.presence.small_image.key, 'https://dps.mattfor.com/images/music.png');
    assert.deepEqual(ytMusic.presence.buttons, [
        { label: 'Listen on YT Music', url: 'https://music.youtube.com/watch?v=abc123XYZ' },
        { label: 'View artist', url: 'https://music.youtube.com/channel/UC123' }
    ]);
});

test('Live stream uses real broadcast start time and Shorts gets Shorts badge', () => {
    const live = describeYouTube(
        { ...baseVideo, isLive: true, liveStart: 1500, duration: Infinity, playlistIndex: 0, playlistLength: 0 },
        null,
        null,
        {},
        2000
    );
    assert.deepEqual(live.presence.timestamps, { mode: 'custom', start: 1500 });
    assert.equal(live.presence.small_image.key, 'https://dps.mattfor.com/images/live.png');
    assert.equal(live.presence.buttons[0].label, 'Watch stream');

    const short = describeYouTube(
        {
            ...baseVideo,
            kind: 'short',
            videoUrl: 'https://www.youtube.com/shorts/abc123XYZ',
            playlistIndex: 0,
            playlistLength: 0
        },
        null,
        null,
        {},
        2000
    );
    assert.equal(short.presence.small_image.key, 'https://dps.mattfor.com/images/shorts.png');
    assert.equal(short.presence.buttons[0].label, 'Watch Short');
});

test('Paused shows paused timestamp, lowers priority, and respects hidePaused', () => {
    const paused = describeYouTube({ ...baseVideo, paused: true, currentTime: 125 }, null, null, {}, 2000);
    assert.equal(paused.priority, 1);
    assert.equal(paused.presence.small_image.key, 'https://dps.mattfor.com/images/pause.png');
    assert.equal(paused.presence.small_image.text, 'Paused at 2:05');
    assert.deepEqual(paused.presence.timestamps, { mode: 'none' });

    const hidden = describeYouTube({ ...baseVideo, paused: true }, null, null, { hidePaused: true }, 2000);
    assert.equal(hidden, null);
});

test('Unlisted, private, ad and privacy mode protect links and details', () => {
    const unlisted = describeYouTube({ ...baseVideo, isUnlisted: true }, null, null, {}, 2000);
    assert.equal(unlisted.presence.details_url, '');
    assert.equal(unlisted.presence.large_image, undefined);
    assert.deepEqual(unlisted.presence.buttons, []);

    const priv = describeYouTube(baseVideo, null, null, {}, 2000, true);
    assert.equal(priv.presence.details, 'Watching a video');
    assert.equal(priv.presence.state, '');
    assert.equal(priv.presence.large_image, undefined);
    assert.deepEqual(priv.presence.buttons, []);
    assert.equal(priv.presence.small_image.key, 'https://dps.mattfor.com/images/privacy.png');

    const adWithTitle = describeYouTube({ ...baseVideo, isAd: true }, null, null, {}, 2000);
    assert.equal(adWithTitle.presence.details, 'How Compilers Work');
    assert.equal(adWithTitle.presence.small_image.key, 'https://dps.mattfor.com/images/ad.png');
    assert.deepEqual(adWithTitle.presence.timestamps, { mode: 'none' });
});

test('Templates strip dangling separators and honour {0} deletion', () => {
    assert.equal(page.formatTemplate('%uploader% · %chapter%', { uploader: 'Band', chapter: '' }), 'Band');
    assert.equal(page.formatTemplate('%title% (%playlistQueue%)', { title: 'Song', playlistQueue: '' }), 'Song');
    assert.equal(page.formatTemplate('%title%', { title: 'Artist - Track -' }), 'Artist - Track -');
    assert.equal(page.formatTemplate('{0}', { title: 'Song' }), '');

    const custom = describeYouTube(
        { ...baseVideo, chapter: '' },
        null,
        null,
        {
            detailsTemplate: '%title% (%views%)',
            stateTemplate: '%uploader% · %chapter%',
            statusDisplay: 'details'
        },
        2000
    );
    assert.equal(custom.presence.details, 'How Compilers Work (142K)');
    assert.equal(custom.presence.state, 'Low Level Lab');
    assert.equal(custom.presence.status_display, 2);
});

test('Browsing and Studio emit priority 0 and honour hideHome, showSearch and privacy', () => {
    const home = {
        kind: 'browse',
        host: 'www.youtube.com',
        isHome: true,
        details: 'Browsing YouTube Home',
        browsingSince: 500
    };
    assert.equal(describeYouTube(home, null, null, {}, 1000).priority, 0);
    assert.equal(describeYouTube(home, null, null, { hideHome: true }, 1000), null);

    const search = {
        kind: 'browse',
        host: 'www.youtube.com',
        isSearch: true,
        details: 'Searching YouTube',
        state: 'rust async',
        browsingSince: 500
    };
    assert.equal(describeYouTube(search, null, null, {}, 1000), null);
    assert.equal(describeYouTube(search, null, null, { showSearch: true }, 1000).presence.state, 'rust async');
    assert.equal(describeYouTube(search, null, null, { showSearch: true, privacy: true }, 1000).presence.state, '');

    const studio = {
        kind: 'studio',
        host: 'studio.youtube.com',
        details: 'Editing video',
        state: 'Demo',
        browsingSince: 500
    };
    const studioOut = describeYouTube(studio, null, null, {}, 1000);
    assert.equal(studioOut.presence.small_image.key, 'https://dps.mattfor.com/images/studio.png');
    assert.equal(describeYouTube(studio, null, null, { privacy: true }, 1000).presence.details, 'Using YouTube Studio');
});
