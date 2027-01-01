"""Pack the Central Coast's USGS ground surveys without another network pass.

python scripts/corridor/photographs.py <landscape-work> <staging-root>
Requires Pillow with WebP. Overlay the generated 12/ tree in public/geography/.
The National Map's Imagery Only service describes its contiguous US 1 m
orthoimagery as public domain. Alaska has a different license. Accept only
this survey's California windows, endpoint, projection and actual extents.
https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer
"""

import argparse
import hashlib
import json
import math
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from PIL import Image, ImageFilter


SERVICE = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer"
SOURCE = 3584
SIZE = 1408
SPAN = math.pi * 6378137 / 4096


def pack(photo, output):
    x, y = map(int, photo.stem.split("-"))
    if not (1320 <= x <= 1350 and 3197 <= y <= 3239):
        raise ValueError(f"Outside the Central Coast survey: {photo}")
    data = json.loads(photo.with_suffix(".json").read_text())
    url = urlsplit(data["url"])
    params = parse_qs(url.query)
    extent = data["extent"]
    expected = [SPAN * n for n in (x - 4096, 4095 - y, x - 4095, 4096 - y)]
    actual = [extent[key] for key in ("xmin", "ymin", "xmax", "ymax")]
    if (
        url._replace(query="").geturl() != SERVICE + "/export"
        or params.get("bboxSR") != ["3857"]
        or params.get("imageSR") != ["3857"]
        or params.get("size") != [f"{SOURCE},{SOURCE}"]
        or extent["spatialReference"].get("latestWkid") != 3857
        or not all(abs(a - b) < 0.1 for a, b in zip(actual, expected))
    ):
        raise ValueError(f"Unexpected imagery provenance or footprint: {photo}")
    source = photo.read_bytes()
    with Image.open(BytesIO(source)) as image:
        if image.format != "JPEG" or image.size != (SOURCE, SOURCE) or image.mode != "RGB":
            raise ValueError(f"Unexpected source dimensions or format: {photo}")
        # Only ground color should survive downsampling. Suppress bright car
        # outlines and roof edges that could compete with the actual geometry.
        reduced = image.resize((SIZE, SIZE), Image.Resampling.LANCZOS)
        texture = reduced.filter(ImageFilter.GaussianBlur(0.45))
    buffer = BytesIO()
    texture.save(buffer, "WEBP", quality=61, method=3)
    encoded = buffer.getvalue()
    with Image.open(BytesIO(encoded)) as test:
        test.load()
        if test.size != (SIZE, SIZE):
            raise ValueError(f"Invalid texture: {photo}")
    folder = output / str(x // 2) / str(y // 2)
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"ground-{x % 2}{y % 2}.webp"
    path.write_bytes(encoded)
    return f"{x}/{y}", {
        "sourceSha256": hashlib.sha256(source).hexdigest(),
        "sha256": hashlib.sha256(encoded).hexdigest(),
        "bytes": len(encoded),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--workers", type=int, default=3)
    args = parser.parse_args()
    photos = sorted(args.work.glob("[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9].jpg"))
    if not photos:
        parser.error("No USGS landscape survey windows found")
    root = args.output / "12"
    with ThreadPoolExecutor(args.workers) as pool:
        entries = dict(pool.map(lambda p: pack(p, root), photos))
    manifest = {
        "version": 1,
        "zoom": 13,
        "size": SIZE,
        "source": "USDA, USGS The National Map: Orthoimagery",
        "url": SERVICE,
        "license": "Public domain, contiguous US orthoimagery",
        "modifications": "Color resampling and low-pass filtering for terrain",
        "tiles": entries,
    }
    target = root / "coast-photos.json"
    target.write_text(json.dumps(manifest, indent=2) + "\n")
    size = target.stat().st_size + sum(v["bytes"] for v in entries.values())
    print(f"{len(entries)} checked WebP textures, {size:,} bytes including index")


if __name__ == "__main__":
    main()
