# Puts each addon with its files into a folder, for the website: python tools/pack.py [OUT]
import json
import shutil
import sys
from pathlib import Path
from zipfile import ZipFile, ZipInfo

SHELF = Path(__file__).parents[1] / "addons"


# The extension of Firefox with the manifest fields of Chrome. Load unpacked needs no signature.
# ZipInfo and no compression: the file has the same checksum on every machine and day
def chrome(folder: Path, target: Path) -> None:
    manifest = json.loads((folder / "extension/manifest.json").read_text("utf-8"))
    manifest |= json.loads((folder / "chrome.json").read_text("utf-8"))
    del manifest["browser_specific_settings"]

    with ZipFile(target, "w") as archive:
        for file in sorted((folder / "extension").glob("[!.]*")):
            info = ZipInfo(file.name)
            info.create_system = 3
            data = file.read_bytes()

            if file.name == "manifest.json":
                data = json.dumps(manifest, indent=2).encode() + b"\n"

            archive.writestr(info, data)


def pack(out: Path) -> None:
    for entry in sorted(SHELF.glob("*/addon.json")):
        folder, target = entry.parent, out / entry.parent.name
        target.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(entry, target / entry.name)

        for name in json.loads(entry.read_text("utf-8"))["files"]:
            if (folder / name).is_file():
                shutil.copyfile(folder / name, target / name)
            else:
                chrome(folder, target / name)


if __name__ == "__main__":
    pack(Path(sys.argv[1] if sys.argv[1:] else "dist"))
