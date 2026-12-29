const $ = (id) => document.getElementById(id);
const say = (text) => {
    $('status').textContent = text;
};

const CHECKS = [
    'privacy',
    'hidePaused',
    'showBrowsing',
    'hideHome',
    'showSearch',
    'showButtons',
    'showTimestamps',
    'playerPrivacyButton'
];
const SELECTS = ['activityType', 'largeImage', 'smallImage', 'statusDisplay'];
const TEXTS = ['detailsTemplate', 'stateTemplate', 'imageTextTemplate'];

async function initYouTube(tab, allowed) {
    document.body.classList.add('youtube');
    $('youtube').hidden = false;

    const { youtube: saved = {} } = await chrome.storage.local.get('youtube');
    const settings = { ...DEFAULT_YOUTUBE_SETTINGS, ...saved };

    const applyValues = () => {
        for (const key of CHECKS) {
            $(`yt-${key}`).checked = Boolean(settings[key]);
        }

        for (const key of SELECTS) {
            $(`yt-${key}`).value = settings[key];
        }

        for (const key of TEXTS) {
            $(`yt-${key}`).value = settings[key];
        }
    };

    const persist = () => chrome.storage.local.set({ youtube: { ...settings } });
    applyValues();

    for (const key of CHECKS) {
        $(`yt-${key}`).addEventListener('change', (event) => {
            settings[key] = event.target.checked;
            persist();
        });
    }

    for (const key of SELECTS) {
        $(`yt-${key}`).addEventListener('change', (event) => {
            settings[key] = event.target.value;
            persist();
        });
    }

    let textTimer = null;

    for (const key of TEXTS) {
        $(`yt-${key}`).addEventListener('input', (event) => {
            settings[key] = event.target.value;
            clearTimeout(textTimer);
            textTimer = setTimeout(persist, 250);
        });
    }

    $('yt-reset').addEventListener('click', () => {
        for (const key of TEXTS) {
            settings[key] = DEFAULT_YOUTUBE_SETTINGS[key];
        }

        applyValues();
        persist();
    });

    if (!allowed || !tab.id) {
        return;
    }

    try {
        const info = await chrome.tabs.sendMessage(tab.id, { cmd: 'status' });
        const snap = info?.snapshot;

        if (!snap?.videoId) {
            return;
        }

        $('video-row').hidden = false;
        $('video-title').textContent = snap.title || snap.videoId;
        const btn = $('toggle-video-privacy');
        const paint = (hidden) => {
            btn.textContent = hidden ? 'Show' : 'Hide';
            btn.classList.toggle('active', hidden);
        };
        paint(Boolean(info.videoPrivate));

        btn.addEventListener('click', async () => {
            const res = await chrome.tabs.sendMessage(tab.id, { cmd: 'togglePrivacy' });
            paint(Boolean(res?.videoPrivate));
        });
    } catch {
        // Content script not running on this tab yet
    }
}

async function open() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = new URL(tab.url ?? 'about:blank');

    if (url.protocol !== 'https:') {
        $('form').hidden = true;
        say('Open an https site that plays something first.');
        return;
    }

    const site = url.hostname;
    const request = { origins: [`https://${site}/*`] };
    const { sites = {} } = await chrome.storage.local.get('sites');
    const allowed = await chrome.permissions.contains(request);
    const active = Boolean(sites[site] && allowed);
    $('site').textContent = site;

    if (active) {
        $('save').textContent = 'Save';
        $('stop').hidden = false;
        say((await chrome.storage.session.get(site))[site] ?? '');
    }

    if (YOUTUBE_HOSTS.includes(site)) {
        initYouTube(tab, active);
    }

    $('form').addEventListener('submit', async (event) => {
        event.preventDefault();
        // Not awaited: the browser asks only straight from the click, and may close this popup
        chrome.storage.local.set({ sites: { ...sites, [site]: $('favourite').value } });

        if (await chrome.permissions.request(request)) {
            window.close();
        } else {
            say('The browser gave no access to this site, so it cannot be shown.');
        }
    });

    $('stop').addEventListener('click', async () => {
        delete sites[site];
        await chrome.storage.local.set({ sites });
        await chrome.permissions.remove(request);
        window.close();
    });

    let reply;

    try {
        reply = await chrome.runtime.sendNativeMessage('discord_profile_studio', {
            cmd: 'favourites'
        });
    } catch {
        reply = { error: 'Discord Profile Studio does not answer. Run: dps browser install' };
    }

    const names = reply.favourites ?? [];
    $('favourite').replaceChildren(...names.map((name) => new Option(name, name, false, name === sites[site])));
    $('save').disabled = !names.length;

    if (reply.error) {
        say(reply.error);
    } else if (!names.length) {
        say('Save a favourite with a client ID in the studio first.');
    }
}

open();
