"""Render the Spanish site and its English mirror into _site (local builds and CI).

Usage (from portfolio-site/):
    python scripts/render_site.py

1. `quarto render`      Spanish site into _site (cleans it first).
2. `quarto render en`   English mirror, its own Quarto project, into en/_site.
3. Copy en/_site to _site/en.
Only the standard library; Quarto must be on the PATH.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]


def main() -> int:
    quarto = shutil.which("quarto")
    if quarto is None:
        raise SystemExit("quarto not found on the PATH")
    subprocess.run([quarto, "render"], cwd=SITE, check=True)
    subprocess.run([quarto, "render", "en"], cwd=SITE, check=True)
    target = SITE / "_site" / "en"
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(SITE / "en" / "_site", target)
    pages = len(list((SITE / "_site").rglob("*.html")))
    print(f"_site: {pages} HTML pages (Spanish + English mirror)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
