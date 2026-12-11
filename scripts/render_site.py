"""Render the Spanish site and its English mirror into _site (local builds and CI).

Usage (from portfolio-site/):
    python scripts/render_site.py

1. `quarto render`      Spanish site into _site (cleans it first).
2. `quarto render en`   English mirror, its own Quarto project, into en/_site.
3. Copy en/_site to _site/en.
4. SEO across both languages: canonical and hreflang links in every page (PAIRS), one sitemap
   with language alternates and one robots.txt at the root.
5. Performance without changing content: figure images load lazily (they sit below the fold)
   and the diagram scripts (mermaid, 2.7 MB) are deferred; Quarto draws diagrams on `load`.
Only the standard library; Quarto must be on the PATH.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
from pathlib import Path

SITE = Path(__file__).resolve().parents[1]
# Every Spanish page and its English counterpart (paths inside _site).
PAIRS = {
    "index.html": "en/index.html",
    "proyectos/index.html": "en/projects/index.html",
    "proyectos/partsplanner.html": "en/projects/partsplanner.html",
    "proyectos/fieldsignal.html": "en/projects/fieldsignal.html",
    "proyectos/fleethealth.html": "en/projects/fleethealth.html",
    "proyectos/energylens.html": "en/projects/energylens.html",
    "demos.html": "en/demos.html",
    "cv/index.html": "en/cv/index.html",
    "herramientas.html": "en/tools.html",
    "sobre-mi.html": "en/about.html",
    "contacto.html": "en/contact.html",
}


LAZY_FIGURE = re.compile(r'<img (?![^>]*\bloading=)([^>]*class="[^"]*figure-img)')
DEFER_DIAGRAM = re.compile(r'<script src="([^"]*/quarto-diagram/mermaid(?:\.min|-init)\.js)">')


def site_url(config: Path = SITE / "_quarto.yml") -> str:
    match = re.search(r'^\s*site-url:\s*"?([^"\s]+)"?', config.read_text(encoding="utf-8"), re.M)
    if match is None:
        raise SystemExit("site-url missing in _quarto.yml")
    return match.group(1).rstrip("/")


def page_url(base: str, path: str) -> str:
    """Public URL of a page: folders for index.html, the file otherwise."""
    if path == "index.html" or path.endswith("/index.html"):
        path = path[: -len("index.html")]
    return f"{base}/{path}"


def head_links(base: str, es: str, en: str, own: str) -> str:
    links = [
        f'<link rel="canonical" href="{page_url(base, own)}">',
        f'<link rel="alternate" hreflang="es" href="{page_url(base, es)}">',
        f'<link rel="alternate" hreflang="en" href="{page_url(base, en)}">',
        f'<link rel="alternate" hreflang="x-default" href="{page_url(base, es)}">',
    ]
    return "\n".join(links) + "\n"


def sitemap(base: str) -> str:
    rows = []
    for es, en in PAIRS.items():
        alternates = "".join(
            f'\n    <xhtml:link rel="alternate" hreflang="{lang}" href="{page_url(base, p)}"/>'
            for lang, p in (("es", es), ("en", en), ("x-default", es))
        )
        for own in (es, en):
            rows.append(f"  <url>\n    <loc>{page_url(base, own)}</loc>{alternates}\n  </url>")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n'
        '        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + "\n".join(rows) + "\n</urlset>\n"
    )


def add_seo(out: Path, base: str) -> int:
    """Insert canonical/hreflang links and write the sitemap and robots.txt; returns pages done."""
    pages = {p.relative_to(out).as_posix() for p in out.rglob("*.html")} - {
        p.relative_to(out).as_posix() for p in out.rglob("site_libs/**/*.html")
    }
    expected = set(PAIRS) | set(PAIRS.values())
    if pages != expected:
        raise SystemExit(
            f"pages without a language pair: {sorted(pages - expected)}; "
            f"missing pages: {sorted(expected - pages)}"
        )
    for es, en in PAIRS.items():
        for own in (es, en):
            path = out / own
            html = path.read_text(encoding="utf-8")
            if 'rel="canonical"' in html or html.count("</head>") != 1:
                raise SystemExit(f"{own}: unexpected <head> (canonical already present?)")
            html = html.replace("</head>", head_links(base, es, en, own) + "</head>")
            html = LAZY_FIGURE.sub(r'<img loading="lazy" decoding="async" \1', html)
            html = DEFER_DIAGRAM.sub(r'<script defer src="\1">', html)
            path.write_text(html, encoding="utf-8", newline="\n")
    for stale in (out / "en" / "sitemap.xml", out / "en" / "robots.txt"):
        stale.unlink(missing_ok=True)
    (out / "sitemap.xml").write_text(sitemap(base), encoding="utf-8", newline="\n")
    (out / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\n\nSitemap: {base}/sitemap.xml\n", encoding="utf-8", newline="\n"
    )
    return len(expected)


def main() -> int:
    quarto = shutil.which("quarto")
    if quarto is None:
        raise SystemExit("quarto not found on the PATH")
    subprocess.run([quarto, "render"], cwd=SITE, check=True)
    subprocess.run([quarto, "render", "en"], cwd=SITE, check=True)
    out = SITE / "_site"
    target = out / "en"
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(SITE / "en" / "_site", target)
    pages = add_seo(out, site_url())
    print(f"_site: {pages} pages (Spanish + English mirror) with canonical, hreflang and sitemap")
    return 0


if __name__ == "__main__":
    sys.exit(main())
