"""Assemble the frames written by record_demos.mjs into a looping GIF and a still poster.

Usage (any Python with Pillow, e.g. a project's .venv):
    python make_gif.py <frames-dir> <out.gif> [--width 960] [--poster out.webp] [--poster-frame N]

One shared palette for all frames (no dithering, so text stays crisp), so Pillow stores each frame
as the rectangle that changed. The poster is one frame (WebP or PNG, by extension), for pages
that show a still image until the reader asks for the animation.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image


def load(frames_dir: Path, width: int) -> tuple[list[Image.Image], list[int]]:
    timeline = json.loads((frames_dir / "timeline.json").read_text(encoding="utf-8"))
    images, durations = [], []
    for item in timeline:
        im = Image.open(frames_dir / item["file"]).convert("RGB")
        if im.width != width:
            im = im.resize((width, round(im.height * width / im.width)), Image.Resampling.LANCZOS)
        images.append(im)
        durations.append(int(item["ms"]))
    return images, durations


def shared_palette(images: list[Image.Image]) -> Image.Image:
    sample = images[:: max(1, len(images) // 8)]
    w, h = sample[0].size
    sheet = Image.new("RGB", (w, h * len(sample)))
    for i, im in enumerate(sample):
        sheet.paste(im, (0, h * i))
    return sheet.quantize(colors=255, method=Image.Quantize.MEDIANCUT)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("frames", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--width", type=int, default=960)
    parser.add_argument("--poster", type=Path)
    parser.add_argument("--poster-frame", type=int, default=1)
    args = parser.parse_args()
    images, durations = load(args.frames, args.width)
    palette = shared_palette(images)
    frames = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in images]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    frames[0].save(
        args.out, save_all=True, append_images=frames[1:], duration=durations, loop=0, disposal=1
    )
    if args.poster:
        still = images[min(args.poster_frame, len(images) - 1)]
        if args.poster.suffix.lower() == ".webp":
            still.save(args.poster, quality=82, method=6)
        else:
            still.save(args.poster, optimize=True)
    size = args.out.stat().st_size / 1e6
    print(f"{args.out.name}: {len(frames)} frames, {sum(durations) / 1000:.1f} s, {size:.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
