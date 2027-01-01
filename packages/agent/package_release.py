"""Build the standalone agent and skill archives after npm run build."""
from pathlib import Path
import argparse
import json
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parent
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
SKILL = "skills/marketmind/SKILL.md"


def make_archive(destination, name, entries):
    filename = destination / f"MarketMind-{name}-v{VERSION}.zip"
    with zipfile.ZipFile(filename, "w") as archive:
        for source, target in entries.items():
            # Fixed timestamps and permissions keep local paths and file times out of the zip.
            entry = zipfile.ZipInfo(target)
            entry.create_system = 3
            entry.external_attr = (0o100755 if source.endswith(".cjs") else 0o100644) << 16
            archive.writestr(entry, (ROOT / source).read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    print(filename)


def package(destination):
    executable = "dist/marketmind.cjs"
    version = subprocess.check_output(["node", str(ROOT / executable), "--version"], text=True).strip()
    if version != VERSION:
        raise ValueError("Stale build. Run npm run build before packaging.")
    destination.mkdir(parents=True, exist_ok=True)
    files = ["README.md", executable, "dist/LICENSE", "dist/THIRD-PARTY.txt", SKILL]
    make_archive(destination, "Agent", {path: path for path in files})
    make_archive(destination, "Skill", {SKILL: "marketmind/SKILL.md", "dist/LICENSE": "marketmind/LICENSE"})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    package(parser.parse_args().destination)
