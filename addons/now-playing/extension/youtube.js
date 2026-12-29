// What YouTube plays after a video, for player.js. It runs as a part of the page, because only there the
// buttons of a playlist name their icons: the words on them are in the language of the user
globalThis.dpsNext ??= setInterval(() => {
    const list = document.querySelector('ytd-playlist-panel-renderer:not([hidden])');
    const loop = list?.querySelector('ytd-playlist-loop-button-renderer ytd-button-renderer')?.data?.icon?.iconType;
    const toggles = [...(list?.querySelectorAll('ytd-toggle-button-renderer') ?? [])];
    const video = document.querySelector('#movie_player video')?.loop;
    const next = {
        'loop-one': video && loop,
        'loop-video': video && !loop,
        shuffle: toggles.some(({ data }) => data?.defaultIcon?.iconType === 'SHUFFLE' && data.isToggled),
        loop: loop === 'LOOP_ACTIVE'
    };

    // Every short is a loop, so there it says nothing
    document.documentElement.dataset.dpsNext =
        location.pathname === '/watch' ? Object.keys(next).filter((name) => next[name]).join(' ') : '';
}, 1000);
