"""Check the built site (_site) before publishing: SEO tags, structured data, links, placeholders.

Usage (from portfolio-site/, after scripts/render_site.py):
    python scripts/check_site.py

Fails (exit 1) listing every problem. Checks, for each page of both languages:
- <html lang>, <title>, meta description (at most 200 characters), og:title, og:description,
  og:image (absolute, served by the site, 1200x630 PNG);
- canonical and hreflang (es, en, x-default) matching scripts/render_site.py PAIRS;
- local links and images that resolve to a file;
- no literal [PLACEHOLDER] left.
And for the site: JSON-LD Person on both home pages, sitemap.xml with every page, robots.txt.
Only the standard library.
"""

from __future__ import annotations

import json
import re
import struct
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render_site as rs

PLACEHOLDER = re.compile(r"\[[A-Z][A-Z0-9_ÑÁÉÍÓÚ]{2,}\]")
SKIP_LINK = re.compile(r"^(https?:|mailto:|data:|javascript:|#)")


class Head(HTMLParser):
    """Collects <html lang>, <title>, meta, link, JSON-LD and every href/src."""

    def __init__(self) -> None:
        super().__init__()
        self.lang = ""
        self.title = ""
        self.meta: dict[str, str] = {}
        self.links: list[dict[str, str]] = []
        self.refs: list[str] = []
        self.jsonld: list[str] = []
        self._in_title = False
        self._in_jsonld = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: v or "" for k, v in attrs}
        if tag == "html":
            self.lang = a.get("lang", "")
        elif tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = a.get("property") or a.get("name")
            if key:
                self.meta[key] = a.get("content", "")
        elif tag == "link":
            self.links.append(a)
        elif tag == "script" and a.get("type") == "application/ld+json":
            self._in_jsonld = True
            self.jsonld.append("")
        for attr in ("href", "src"):
            if a.get(attr):
                self.refs.append(a[attr])

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        elif tag == "script":
            self._in_jsonld = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        if self._in_jsonld:
            self.jsonld[-1] += data


def png_size(path: Path) -> tuple[int, int] | None:
    head = path.read_bytes()[:24]
    if head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", head[16:24])


def check_page(out: Path, base: str, own: str, es: str, en: str) -> list[str]:
    problems = []
    html = (out / own).read_text(encoding="utf-8")
    h = Head()
    h.feed(html)
    want_lang = "en" if own == en else "es"
    if h.lang != want_lang:
        problems.append(f'lang="{h.lang}", expected {want_lang}')
    if not h.title.strip():
        problems.append("empty <title>")
    description = h.meta.get("description", "")
    if not description or len(description) > 200:
        problems.append(f"meta description missing or over 200 characters ({len(description)})")
    for key in ("og:title", "og:description", "og:image"):
        if not h.meta.get(key):
            problems.append(f"missing {key}")
    image = h.meta.get("og:image", "")
    if image:
        local = out / image.removeprefix(base + "/") if image.startswith(base + "/") else None
        if local is None or not local.is_file():
            problems.append(f"og:image not served by the site: {image}")
        elif png_size(local) != (1200, 630):
            problems.append(f"og:image is not a 1200x630 PNG: {image}")
    canonical = [x["href"] for x in h.links if x.get("rel") == "canonical"]
    if canonical != [rs.page_url(base, own)]:
        problems.append(f"canonical {canonical}")
    hreflang = {x["hreflang"]: x["href"] for x in h.links if x.get("hreflang")}
    want = {
        "es": rs.page_url(base, es),
        "en": rs.page_url(base, en),
        "x-default": rs.page_url(base, es),
    }
    if hreflang != want:
        problems.append(f"hreflang {hreflang}")
    for ref in h.refs:
        url = ref.split("#")[0].split("?")[0]
        if not url or SKIP_LINK.match(ref):
            continue
        target = (out / own).parent / urllib.parse.unquote(url)
        if target.is_dir():
            target = target / "index.html"
        if not target.resolve().exists():
            problems.append(f"broken local link {ref}")
    text = re.sub(r"<(script|style)\b.*?</\1>", "", html, flags=re.S)
    problems += [f"placeholder left: {p}" for p in sorted(set(PLACEHOLDER.findall(text)))]
    if own in ("index.html", "en/index.html"):
        problems += check_person(h.jsonld)
    return problems


def check_person(blocks: list[str]) -> list[str]:
    try:
        people = [d for d in map(json.loads, blocks) if d.get("@type") == "Person"]
    except json.JSONDecodeError as error:
        return [f"invalid JSON-LD: {error}"]
    if len(people) != 1:
        return [f"expected one JSON-LD Person, found {len(people)}"]
    person = people[0]
    problems = [
        f"JSON-LD Person without {k}"
        for k in ("name", "url", "jobTitle", "sameAs")
        if not person.get(k)
    ]
    problems += [
        f"JSON-LD sameAs not https: {u}"
        for u in person.get("sameAs", [])
        if not u.startswith("https://")
    ]
    return problems


def check_site(out: Path, base: str) -> list[str]:
    problems = []
    for es, en in rs.PAIRS.items():
        for own in (es, en):
            problems += [f"{own}: {p}" for p in check_page(out, base, own, es, en)]
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [e.text for e in ET.parse(out / "sitemap.xml").getroot().findall("s:url/s:loc", ns)]
    pages = [rs.page_url(base, p) for pair in rs.PAIRS.items() for p in pair]
    if sorted(locs) != sorted(pages):
        problems.append(f"sitemap.xml: {len(locs)} URLs, expected the {len(pages)} pages")
    robots = (out / "robots.txt").read_text(encoding="utf-8")
    if f"Sitemap: {base}/sitemap.xml" not in robots:
        problems.append("robots.txt does not point at the sitemap")
    return problems


def main() -> int:
    out = rs.SITE / "_site"
    problems = check_site(out, rs.site_url())
    for p in problems:
        print(p)
    pages = 2 * len(rs.PAIRS)
    print(f"{pages} pages checked: {'OK' if not problems else f'{len(problems)} problem(s)'}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
