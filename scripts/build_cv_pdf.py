"""Build the CV PDFs (es, en) from cv/cv.yml with Quarto's Pandoc and Typst.

Usage (from portfolio-site/):
    python scripts/build_cv_pdf.py

Same source and filter as the HTML pages (cv/cv.yml, cv/cv.lua); layout in cv/cv-template.typ.
The PDFs are committed and served as page resources, so the site build (CI) needs no Typst
fonts. Only the standard library; Quarto must be on the PATH.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
NAME = "Pedro Milla Sanhueza"
OUTPUTS = {
    "es": SITE / "cv" / "pedro-milla-cv-es.pdf",
    "en": SITE / "en" / "cv" / "pedro-milla-cv-en.pdf",
}
PLACEHOLDER = re.compile(r"\[[A-Z][A-Z0-9_ÑÁÉÍÓÚ]{2,}\]")


def quarto() -> str:
    exe = shutil.which("quarto")
    if exe is None:
        raise SystemExit("quarto not found on the PATH")
    return exe


def build(lang: str, out: Path, tmp: Path) -> None:
    cv = SITE / "cv"
    typ = tmp / f"cv-{lang}.typ"
    subprocess.run(
        [
            quarto(), "pandoc", "-f", "markdown", "-t", "typst", "-s",
            "--template", str(cv / "cv-template.typ"),
            "--metadata-file", str(cv / "cv.yml"),
            "--lua-filter", str(cv / "cv.lua"),
            "-M", f"cv-lang={lang}", "-M", f"lang={lang}",
            "-M", f"title=CV {NAME}", "-M", f"author={NAME}",
            "-o", str(typ),
        ],
        input="", text=True, check=True,
    )  # fmt: skip
    source = typ.read_text(encoding="utf-8")
    left = PLACEHOLDER.findall(source)
    if left:
        raise SystemExit(f"placeholders left in the {lang} CV: {', '.join(sorted(set(left)))}")
    out.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([quarto(), "typst", "compile", str(typ), str(out)], check=True)
    print(f"{out.relative_to(SITE)}: {out.stat().st_size // 1024} KB")


def main() -> int:
    with tempfile.TemporaryDirectory() as tmp:
        for lang, out in OUTPUTS.items():
            build(lang, out, Path(tmp))
    return 0


if __name__ == "__main__":
    sys.exit(main())
