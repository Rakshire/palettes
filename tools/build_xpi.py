#!/usr/bin/env python3
"""Build a deterministic development .xpi archive for Palette Themes."""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INCLUDE_ROOTS = (
    "LICENSE",
    "manifest.json",
    "icons",
    "src",
)


def included_files() -> list[Path]:
    files: list[Path] = []
    for entry in INCLUDE_ROOTS:
        path = ROOT / entry
        if path.is_file():
            files.append(path)
        elif path.is_dir():
            files.extend(child for child in path.rglob("*") if child.is_file())
    return sorted(files, key=lambda item: item.relative_to(ROOT).as_posix())


def build() -> Path:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    version = manifest["version"]
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    output = dist / f"palette-themes-{version}.xpi"

    with zipfile.ZipFile(output, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in included_files():
            relative = path.relative_to(ROOT).as_posix()
            info = zipfile.ZipInfo(relative, date_time=(1980, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            archive.writestr(info, path.read_bytes())

    return output


if __name__ == "__main__":
    result = build()
    print(result)
