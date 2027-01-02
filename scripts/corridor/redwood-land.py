"""Build the joined US 101 and Avenue of the Giants survey in CA zone 10N.

Keep raw service responses in the supplied temporary directory. Pass --fetch
to fill missing windows, with bounded retries for individual source failures.
"""

from pathlib import Path
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
import argparse
import hashlib
import json
import math
import time
from urllib.parse import urlsplit

import numpy as np
import rasterio
import requests
import shapely as sh
import offline_water as water
import pacific
import relief
import plant_sources
from area import bands, cells, metric, read_cells
from landscape import imagery


def selection(routes, output):
    centerlines = [
        metric(sh.LineString(json.loads(r.read_bytes())["coordinates"])) for r in routes
    ]
    zone = sh.union_all([r.buffer(1610, quad_segs=48) for r in centerlines])
    keys = cells(zone.buffer(15))
    data = dict(
        zoom=16,
        metres=1609.344,
        drives=[p.stem for p in routes],
        regions=[],
        parks=[],
        unionKm2=round(zone.area / 1e6, 3),
        cells=len(keys),
        bands=bands(keys),
    )
    output.write_text(json.dumps(data, indent=2) + "\n")


def skyline(keys):
    return sorted(
        {
            (i + dx, j + dy)
            for x, y in keys
            for i, j in [(round(x / 128), round(y / 128))]
            for dx in (-1, 0)
            for dy in (-1, 0)
        }
    )


def relief_tile(work, key, fetch, trial):
    # A single z12 raster instead of 12 one-degree archives. Same height
    # convention and sample centers as the offline survey's 256-pixel mesh.
    x, y = key
    path = work / f"ridge-{x}-{y}.tif"
    if not path.is_file():
        if not fetch:
            raise FileNotFoundError(path)
        span = 40075016.68557849 / 4096
        bounds = [
            (x - 2048) * span,
            (2047 - y) * span,
            (x - 2047) * span,
            (2048 - y) * span,
        ]
        query = dict(
            bbox=",".join(str(round(v, 6 + trial)) for v in bounds),
            bboxSR=3857,
            imageSR=3857,
            size="256,256",
            format="tiff",
            pixelType="F32",
            interpolation="RSP_BilinearInterpolation",
            renderingRule='{"rasterFunction":"None"}',
            adjustAspectRatio="false",
            f="json",
        )
        info = requests.get(pacific.DEM, params=query, timeout=60)
        info.raise_for_status()
        url = info.json()["href"]
        if urlsplit(url).netloc != urlsplit(pacific.DEM).netloc:
            raise ValueError("Different 3DEP server")
        r = requests.get(url, timeout=85)
        r.raise_for_status()
        with rasterio.MemoryFile(r.content) as buf, buf.open() as img:
            if img.shape != (256, 256) or not np.allclose(
                img.bounds, bounds, atol=0.0001, rtol=0
            ):
                raise ValueError("Incorrect relief extent")
            img.read(1)
        path.write_bytes(r.content)
        path.with_suffix(".meta").write_text(
            json.dumps(dict(url=info.url, sha256=hashlib.sha256(r.content).hexdigest()))
        )
    if (
        json.loads(path.with_suffix(".meta").read_text())["sha256"]
        != hashlib.sha256(path.read_bytes()).hexdigest()
    ):
        raise ValueError(path)


def acquire(work, keys, target, fetch):
    def process(item):
        kind, x, y = item
        for trial in range(6):
            try:
                if kind == "elevation":
                    if fetch:
                        pacific.request(
                            work, x, y, size=(1024, 1028, 1152, 1280, 1536, 2048)[trial]
                        )
                    imagery(work, x, y, fetch)
                elif kind == "ridge":
                    relief_tile(work, (x, y), fetch, trial)
                else:
                    if fetch:
                        relief.acquire(work, (x, y))
                    relief.publish(work, target, (x, y))
                return
            except (OSError, requests.RequestException, KeyError, ValueError):
                if not fetch or trial == 5:
                    raise
                time.sleep(1 + trial * 2)

    items = (
        [("ridge", i, j) for i, j in sorted({(x >> 4, y >> 4) for x, y in keys})]
        + [("elevation", i, j) for i, j in sorted({(x >> 3, y >> 3) for x, y in keys})]
        + [("skyline", i, j) for i, j in skyline(keys)]
    )
    with ThreadPoolExecutor(4) as pool:
        results = [pool.submit(process, q) for q in items]
        errors = []
        for job, q in zip(results, items):
            if job.exception():
                errors.append((q, type(job.exception()).__name__))
        if errors:
            raise ValueError(errors)


def vegetation(work, keys):
    from rasterio.merge import merge

    inputs = []
    for i in range(2):
        for j in range(3):
            path = work / f"block{i}{j}"
            path.mkdir(exist_ok=True)
            w = -124.5 + i * 1.15
            s = 37.65 + j * 1.1
            plant_sources.vegetation(
                path,
                f"{w:.3f},{s:.3f},{w + 1.15:.3f},{s + 1.1:.3f}",
                resolution="4200,4400",
            )
            inputs.append(path / "evt.tif")
    (work / "evt.csv").write_bytes((work / "block00/evt.csv").read_bytes())
    merge(
        inputs,
        dst_path=work / "evt.tif",
        dst_kwds={"compress": "deflate", "tiled": True},
    )
    groups = defaultdict(set)
    for x, y in keys:
        groups[x // 128, y // 128].add(y % 128)
    for group in groups.items():
        plant_sources.canopy(work, group)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("action", choices=["area", "rasters", "vegetation", "water"])
    p.add_argument("work", type=Path)
    p.add_argument("--fetch", action="store_true")
    p.add_argument("--pbf", type=Path)
    args = p.parse_args()
    root = args.work
    work = root / "land"
    work.mkdir(exist_ok=True, parents=True)
    area = root / "area.json"
    paths = [
        Path("data/corridors") / (k + ".json")
        for k in ["redwood-highway", "redwood-avenue"]
    ]
    if args.action == "area":
        selection(paths, area)
    elif args.action == "rasters":
        acquire(work, read_cells(area), root / "pack", args.fetch)
    elif args.action == "vegetation":
        vegetation(work, read_cells(area))
    else:
        if not args.pbf:
            p.error("--pbf is required to extract the coastline and rivers")
        water.METERS = np.array([111320 * math.cos(math.radians(39.0)), 111320])
        water.ORIGIN = np.array([-123.0, 39.0])
        water.build(
            [args.pbf],
            root / "extra",
            paths,
            True,
            coastal_bounds=(-125.3, 37.26, -121.23, 41.58),
        )
