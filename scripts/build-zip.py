#!/usr/bin/env python3
"""Rebuild qariai-plugin-submission.zip with plugin/ contents at the archive root."""
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
src, out = root / "plugin", root / "qariai-plugin-submission.zip"
out.unlink(missing_ok=True)
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for p in sorted(src.rglob("*")):
        if p.is_file():
            z.write(p, p.relative_to(src).as_posix())
print(*sorted(zipfile.ZipFile(out).namelist()), sep="\n")
