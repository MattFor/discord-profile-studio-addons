# The addons, the tool that takes submissions, and the files for the website
import base64
import hashlib
import importlib.util
import json
import re
import subprocess
from pathlib import Path
from types import ModuleType
from typing import Any
from zipfile import ZipFile

import pytest
from discord_profile_studio.browser import manifest as studio
from discord_profile_studio.core.validation import validate_presence
from discord_profile_studio.storage.serializers import presence_from_dict
from typer.testing import CliRunner

ROOT = Path(__file__).parents[1]
ENTRIES = sorted((ROOT / "addons").glob("*/addon.json"))
PLAYING = ROOT / "addons/now-playing"
FILE = "https://github.com/someone/dice/releases/download/v1.0.0/dice.zip"
BODY = f"""### Name

Dice

### What it shows

Shows the last throw
on the profile.

### Kind

Program or script

### Version

1.0.0

### Files

Windows and Linux: {FILE}
macOS: [dice.py](https://github.com/user-attachments/files/123/dice.py)
Anything else: https://example.com/dice.exe

### Source code

https://github.com/someone/dice

### Licence

MIT

### Install

1. Unpack it.
2. Run `dice.py`.

### Author

_No response_
"""


def load(name: str) -> ModuleType:
    spec = importlib.util.spec_from_file_location(f"addons_{name}", ROOT / f"tools/{name}.py")
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def store(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    module = load("store")
    monkeypatch.setattr(module, "ROOT", tmp_path)
    monkeypatch.setattr(module, "SHELF", tmp_path / "shelf")
    monkeypatch.setattr(module, "WORK", tmp_path / "work")
    return module


def submitted(store: ModuleType, monkeypatch: pytest.MonkeyPatch, body: str = BODY) -> list[str]:
    fetched: list[str] = []

    def fetch(link: str, target: Path) -> None:
        fetched.append(link)

        if target.suffix == ".zip":
            with ZipFile(target, "w") as archive:
                archive.writestr("../../out.py", "import subprocess\n")
                archive.writestr("manifest.json", '{"permissions": ["cookies"]}')
        else:
            target.write_text("print('https://a.example/b')\n", encoding="utf-8")

    issue = json.dumps({"body": body, "author": {"login": "someone"}})
    monkeypatch.setattr(store, "gh", lambda *_: issue)
    monkeypatch.setattr(store, "fetch", fetch)
    return fetched


@pytest.fixture(scope="module")
def packed(tmp_path_factory: pytest.TempPathFactory) -> Path:
    out = tmp_path_factory.mktemp("packed")
    load("pack").pack(out)
    return out


@pytest.mark.parametrize("path", ENTRIES, ids=lambda path: path.parent.name)
def test_an_addon_is_whole(store: ModuleType, packed: Path, path: Path) -> None:
    entry: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    name = path.parent.name

    assert store.problems(entry) == []
    assert name == store.slug(entry["title"])
    assert {file.name for file in (packed / name).iterdir()} == {"addon.json", *entry["files"]}
    # The studio draws the card of the entry on the website
    assert "card" not in entry or presence_from_dict(entry["card"])

    changes = path.with_name("CHANGELOG.md")
    newest = (
        re.search(r"^## \[(\d.*?)\]", changes.read_text("utf-8"), re.M)
        if changes.exists()
        else None
    )
    assert newest is None or newest[1] == entry["version"]


# Mozilla signs a version once: a change of the extension needs a new version, then its signature
def test_the_signed_extension_is_the_source() -> None:
    with ZipFile(PLAYING / "discord-profile-studio.xpi") as archive:
        assert "META-INF/mozilla.rsa" in archive.namelist()
        signed = {
            name: archive.read(name)
            for name in archive.namelist()
            if not name.startswith("META-INF/")
        }

    source = {path.name: path.read_bytes() for path in (PLAYING / "extension").iterdir()}
    manifests = [json.loads(files.pop("manifest.json")) for files in (signed, source)]
    assert manifests[0] == manifests[1]
    assert signed == source
    assert manifests[1]["version"] == json.loads((PLAYING / "addon.json").read_text())["version"]


# The browser starts dps only for the IDs that `dps browser install` of the released studio writes
def test_the_extension_uses_the_names_of_the_studio(packed: Path) -> None:
    source = json.loads((PLAYING / "extension/manifest.json").read_text(encoding="utf-8"))
    assert source["browser_specific_settings"]["gecko"]["id"] == studio.EXTENSION_ID

    for script in ("background.js", "popup.js"):
        assert f"'{studio.HOST}'" in (PLAYING / "extension" / script).read_text(encoding="utf-8")

    with ZipFile(packed / "now-playing/discord-profile-studio-chrome.zip") as archive:
        chrome = json.loads(archive.read("manifest.json"))
        # No time or system of this machine, so that the checksum is the same everywhere
        assert {(info.date_time[0], info.create_system) for info in archive.infolist()} == {
            (1980, 3)
        }

    # Chrome before 121 refuses background.scripts
    assert chrome["background"] == {"service_worker": "background.js"}
    assert chrome.keys() - source.keys() == {"key", "minimum_chrome_version"}
    assert source.keys() - chrome.keys() == {"browser_specific_settings"}

    # Chrome makes the ID from the key: the start of its SHA-256, with the letters a to p
    digest = hashlib.sha256(base64.b64decode(chrome["key"])).hexdigest()[:32]
    letters = str.maketrans("0123456789abcdef", "abcdefghijklmnop")
    assert digest.translate(letters) == studio.CHROME_EXTENSION_ID


def test_the_extension_asks_for_no_site_on_install() -> None:
    declared = json.loads((PLAYING / "extension/manifest.json").read_text(encoding="utf-8"))
    assert not [name for name in declared["permissions"] if re.search(r"[:*<]", name)]
    assert "host_permissions" not in declared


def test_the_form_asks_for_what_the_tool_reads(store: ModuleType) -> None:
    form = (ROOT / ".github/ISSUE_TEMPLATE/addon.yml").read_text(encoding="utf-8")

    for name in (*store.answers(BODY), *store.KINDS):
        assert f"label: {name}\n" in form or f"- {name}\n" in form


def test_a_submission_is_shown_and_then_published_as_it_was_read(
    store: ModuleType, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    fetched = submitted(store, monkeypatch)
    run = CliRunner().invoke

    assert run(store.app, ["add", "7"]).exit_code == 1
    shown = run(store.app, ["look", "7"])
    assert shown.exit_code == 0, shown.output
    # A file from anywhere else is left out
    assert fetched == [FILE, "https://github.com/user-attachments/files/123/dice.py"]
    assert "permissions [['cookies'], None, None]" in shown.output
    assert "out.py:1: import subprocess" in shown.output
    assert "a.example" in shown.output
    assert not list(tmp_path.glob("out.py"))
    assert not (tmp_path / "work/7/out.py").exists()

    assert run(store.app, ["add", "7"], input="n\n").exit_code == 1
    assert run(store.app, ["add", "7"], input="y\n").exit_code == 0
    assert len(fetched) == 2
    entry = json.loads((tmp_path / "shelf/dice/addon.json").read_text(encoding="utf-8"))
    assert entry["files"] == {"dice.zip": "Windows and Linux", "dice.py": "macOS"}
    assert entry["install"] == ["Unpack it.", "Run `dice.py`."]
    assert (entry["author"], entry["about"]) == ("someone", "Shows the last throw on the profile.")
    assert (tmp_path / "shelf/dice/dice.zip").exists()

    assert run(store.app, ["remove", "../work"], input="y\n").exit_code == 1
    assert run(store.app, ["remove", "dice"], input="y\n").exit_code == 0
    assert not (tmp_path / "shelf/dice").exists()


def test_a_submission_without_a_file_downloads_nothing(
    store: ModuleType, monkeypatch: pytest.MonkeyPatch
) -> None:
    fetched = submitted(
        store, monkeypatch, BODY.replace("https://github.com/", "http://github.com/")
    )
    shown = CliRunner().invoke(store.app, ["look", "7"])

    assert fetched == []
    assert "missing: there is no file" in shown.output
    assert "missing: the source code has no https link" in shown.output
    assert CliRunner().invoke(store.app, ["add", "7"], input="y\n").exit_code == 1


def test_own_files_go_in_with_a_few_questions(store: ModuleType, tmp_path: Path) -> None:
    file = tmp_path / "clock.py"
    file.write_text("print()\n", encoding="utf-8")
    told = "Clock\n\nShows the time.\n\n\n\nhttps://github.com/MattFor/clock\n\nRun it.\n\n"
    done = CliRunner().invoke(store.app, ["add", str(file)], input=told)

    assert done.exit_code == 0, done.output
    entry = json.loads((tmp_path / "shelf/clock/addon.json").read_text(encoding="utf-8"))
    assert (entry["author"], entry["kind"], entry["install"]) == ("MattFor", "program", ["Run it."])


def test_an_addon_with_its_source_here_is_not_replaced(store: ModuleType, tmp_path: Path) -> None:
    folder = tmp_path / "shelf/clock"
    folder.mkdir(parents=True)
    (folder / "CHANGELOG.md").touch()
    file = tmp_path / "clock.py"
    file.touch()
    told = "Clock\n\nShows the time.\n\n\n\nhttps://github.com/MattFor/clock\n\nRun it.\n\n"

    assert CliRunner().invoke(store.app, ["add", str(file)], input=told).exit_code == 1
    assert (folder / "CHANGELOG.md").exists()


def test_all_addon_files_have_unique_names(packed: Path) -> None:
    seen: dict[str, str] = {}

    for entry in ENTRIES:
        name = entry.parent.name

        for file in (packed / name).iterdir():
            if file.name == "addon.json":
                continue

            assert file.name not in seen, f"{file.name} is in both {seen[file.name]} and {name}"
            seen[file.name] = name


def test_youtube_presences_pass_studio_validation() -> None:
    script = """
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('addons/now-playing/extension/describe.js', 'utf8');
const ctx = vm.createContext({ URL });
vm.runInContext(code, ctx);
const base = {
  kind: 'watch', host: 'www.youtube.com', videoId: 'abc123XYZ',
  title: 'How Compilers Work', author: 'Low Level Lab', chapter: 'Register Allocation',
  thumbnail: 'https://i.ytimg.com/vi/abc123XYZ/maxresdefault.jpg',
  videoUrl: 'https://www.youtube.com/watch?v=abc123XYZ',
  channelUrl: 'https://www.youtube.com/@lowlevellab',
  channelAvatar: 'https://yt3.ggpht.com/avatar=s512',
  currentTime: 65, duration: 600, playbackRate: 1.5,
  playlistTitle: 'Compiler Series', playlistIndex: 3, playlistLength: 12,
  playlistUrl: 'https://www.youtube.com/playlist?list=PL123', next: 'shuffle loop', views: '142K'
};
const run = (snap, opts = {}) => ctx.describeYouTube(snap, null, null, opts, 2000);
const cases = [
  run(base),
  run({ ...base, kind: 'music', host: 'music.youtube.com', album: 'Side B', isMusic: true }),
  run({ ...base, isLive: true, liveStart: 1500, duration: Infinity }),
  run({ ...base, kind: 'short', videoUrl: 'https://www.youtube.com/shorts/abc123XYZ' }),
  run({ ...base, paused: true }),
  run({ ...base, isAd: true }),
  run({ ...base, isUnlisted: true }),
  run(base, { privacy: true }),
  run({ ...base, title: '🎵'.repeat(200), author: 'X' }, { statusDisplay: 'details' }),
  run({
    kind: 'browse', host: 'www.youtube.com', details: 'Viewing channel', state: 'MattFor',
    url: 'https://www.youtube.com/@mattfor', buttonLabel: 'View channel', browsingSince: 500
  }),
  run({
    kind: 'studio', host: 'studio.youtube.com', details: 'Editing video',
    state: 'Demo', browsingSince: 500
  }),
];
process.stdout.write(JSON.stringify(cases.map((c) => c.presence)));
"""
    raw = subprocess.check_output(["node", "-e", script], cwd=ROOT, text=True)  # noqa: S603, S607

    for item in json.loads(raw):
        presence = presence_from_dict({**item, "client_id": "123456789012345678"})
        assert validate_presence(presence) == {}, item
