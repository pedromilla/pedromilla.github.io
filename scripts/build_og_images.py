"""Build the Open Graph images (1200x630 PNG, es and en) with Quarto's Typst.

Usage (from portfolio-site/):
    python scripts/build_og_images.py

Palette D (petrol background, copper accent) and the portrait in assets/img. The PNGs are
committed, so the site build needs no Typst fonts. Only the standard library; Quarto must be on
the PATH.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
PORTRAIT = SITE / "assets" / "img" / "pedro-milla.webp"
TEXT = {
    "es": {
        "out": SITE / "assets" / "img" / "og-es.png",
        "tagline": (
            "Ingeniería mecánica + ciencia de datos para que vehículos y máquinas paren menos."
        ),
        "line": "4 proyectos · modelo contra baseline · demo pública",
        "url": "pedromilla.github.io",
    },
    "en": {
        "out": SITE / "en" / "assets" / "img" / "og-en.png",
        "tagline": "Mechanical engineering + data science so that vehicles and machines stop less.",
        "line": "4 projects · model against baseline · public demo",
        "url": "pedromilla.github.io/en",
    },
}

TEMPLATE = """\
#set page(width: 1200pt, height: 630pt, margin: 0pt, fill: rgb("#0E4A4C"))
#set text(font: ("Segoe UI", "Arial"), fill: rgb("#F2F5F4"))
#place(top + left, rect(width: 1200pt, height: 14pt, fill: rgb("#A4521B")))
#place(top + left, dx: 80pt, dy: 120pt, block(width: 700pt)[
  #text(size: 76pt, weight: "bold")[Pedro Milla]
  #v(18pt)
  #text(size: 34pt, fill: rgb("#F2A46B"), weight: "semibold")[{tagline}]
  #v(30pt)
  #text(size: 24pt)[{line}]
])
#place(bottom + left, dx: 80pt, dy: -60pt, text(size: 24pt, fill: rgb("#DCE5E2"))[{url}])
#place(top + left, dx: 850pt, dy: 165pt,
  box(width: 290pt, height: 290pt, radius: 145pt, clip: true, stroke: 6pt + rgb("#A4521B"),
    image("{portrait}", width: 290pt, height: 290pt)))
"""


def main() -> int:
    quarto = shutil.which("quarto")
    if quarto is None:
        raise SystemExit("quarto not found on the PATH")
    with tempfile.TemporaryDirectory() as tmp:
        portrait = Path(tmp) / PORTRAIT.name
        shutil.copy(PORTRAIT, portrait)
        for lang, t in TEXT.items():
            typ = Path(tmp) / f"og-{lang}.typ"
            typ.write_text(
                TEMPLATE.format(
                    portrait=portrait.name, **{k: t[k] for k in ("tagline", "line", "url")}
                ),
                encoding="utf-8",
            )
            t["out"].parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(
                [
                    quarto,
                    "typst",
                    "compile",
                    "--format",
                    "png",
                    "--ppi",
                    "72",
                    str(typ),
                    str(t["out"]),
                ],
                check=True,
            )
            print(f"{t['out'].relative_to(SITE)}: {t['out'].stat().st_size // 1024} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
