"""Classify a public corridor's existing cells from canopy and vegetation rasters.

Use WRI/Meta v6 for height estimates and LANDFIRE EVT for the dominant
plant community. Preserve OSM trees. Do not publish the source rasters.
"""

import argparse
import base64
from collections import Counter, defaultdict
import csv
import gzip
import hashlib
import json
from pathlib import Path
import zlib

import numpy as np
import rasterio
import shapely as sh
from shapely.geometry import shape
from rasterio.windows import Window
from scipy import ndimage as nd

from landscape import ll


def quad(x, y):
    return "".join(str((x >> k & 1) + 2 * (y >> k & 1)) for k in reversed(range(9)))


def habitat(label):
    if "Redwood" in label:
        return 1
    if "Conifer" in label or "Pine" in label or "Evergreen Forest" in label:
        return 2
    if "Oak" in label or "Evergreen Woodland" in label:
        return 3
    if "Riparian" in label or "Wetland" in label:
        return 4
    if "Dune" in label or "Beach" in label:
        return 5
    if "Scrub" in label or "Shrub" in label or "Chaparral" in label:
        return 6
    if "Grass" in label or "Pasture" in label or "Meadow" in label:
        return 7
    if "Cliff" in label or "Barren" in label:
        return 8
    return 0


def vegcamp(work):
    # Regional ground surveys take priority over the national classification.
    # Rasterize at the same centers as EVT. Preserve mapped clearings and
    # class boundaries on opposite banks instead of tinting an entire route.
    habitats = {
        "Redwood": 1,
        "Closed-Cone Pine-Cypress": 2,
        "Ponderosa Pine": 2,
        "Coastal Oak Woodland": 3,
        "Montane Hardwood": 3,
        "Blue Oak Woodland": 3,
        "Valley Foothill Riparian": 4,
        "Montane Riparian": 4,
        "Fresh Emergent Wetland": 4,
        "Coastal Scrub": 6,
        "Mixed Chaparral": 6,
        "Chamise-Redshank Chaparral": 6,
        "Annual Grassland": 7,
        "Perennial Grassland": 7,
        "Wet Meadow": 7,
        "Barren": 8,
        "Eucalyptus": 9,
        "Saline Emergent Wetland": 10,
    }
    areas, kinds = [], []
    for f in sorted((work / "veg").glob("habitat*.geojson")):
        for item in sorted(
            json.loads(f.read_bytes())["features"],
            key=lambda x: x["properties"]["OBJECTID"],
        ):
            info = item["properties"]
            name = info.get("MCVName") or ""
            kind = habitats.get(info.get("CWHRType"))
            if "Arctostaphylos" in name:
                kind = 11
            if "Lupinus" in name:
                kind = 12
            if "Salix " in name:
                kind = 4
            if "Sequoia sempervirens" in name:
                kind = 1
            if "Eucalyptus" in name:
                kind = 9
            if kind:
                areas.append(shape(item["geometry"]))
                kinds.append(kind)
    if not areas:
        raise ValueError("Missing VegCAMP polygons")
    index = sh.STRtree(areas)

    def classify(x, y, types):
        match = index.query(sh.box(x.min(), y.min(), x.max(), y.max()))
        for k in sorted(match):
            types[sh.contains_xy(areas[k], x, y)] = kinds[k]

    return classify


def raster_cells(work, cells):
    # BigTIFF strips are an entire row. Decode each band only once and
    # share it across the cells with that latitude.
    groups = defaultdict(list)
    for i, j in cells:
        groups[(i // 128, j // 128, j)].append(i)
    cache = work / "canopy"
    cache.mkdir(exist_ok=True)
    for (a, b, j), cols in sorted(groups.items()):
        stem = quad(a, b)
        key = (work / (stem + ".etag")).read_text().strip('"')
        paths = {i: cache / f"{i}-{j}-{key}.bin" for i in cols}
        if not all(p.exists() for p in paths.values()):
            with rasterio.open(work / (stem + ".tif")) as source:
                if (
                    source.width != 65536
                    or source.height != 65536
                    or source.crs.to_epsg() != 3857
                ):
                    raise ValueError("Unexpected WRI/Meta tile dimensions")
                start = min(cols)
                span = max(cols) - start + 1
                strip = source.read(
                    1, window=Window(start % 128 * 512, j % 128 * 512, 512 * span, 512)
                )
                for i, path in paths.items():
                    k = (i - start) * 512
                    path.write_bytes(zlib.compress(strip[:, k : k + 512].tobytes(), 1))
        for i, path in paths.items():
            yield (
                (i, j),
                np.frombuffer(zlib.decompress(path.read_bytes()), dtype="u1").reshape(
                    512, 512
                ),
            )


def crowns(i, j, raw, communities):
    # Locate peaks in contiguous canopy. The minimum filter support
    # rejects isolated roof-edge pixels. The maximum filter handles
    # equal-height plateaus through a fixed coordinate tie break.
    raw = np.where(raw <= 100, raw, 0)
    smoothed = nd.gaussian_filter(raw.astype("f"), 1.7)
    u, v = np.indices(raw.shape, dtype="uint32")
    tie = ((u * 374761393 + v * 668265263) % 1543) / 1543000.0
    score = smoothed + tie.astype("f")
    high = (score == nd.maximum_filter(score, 11)) & (smoothed > 3.45) & (raw >= 4)
    y, x = np.nonzero(high)
    plant = communities[y // 32, x // 32]
    # Suppress densely spaced double tops. Keep short trees, but
    # distinguish them from the sparse low shrubs at the waterline.
    out = []
    bins = defaultdict(list)
    for n in np.argsort(-smoothed[y, x], kind="stable"):
        a, b = int(x[n]), int(y[n])
        h = int(raw[b, a])
        if plant[n] in (5, 6, 7, 8) and h < 5:
            continue
        m, k = a // 14, b // 14
        if any(
            (a - u) ** 2 + (b - v) ** 2 < min(14, max(6, 0.24 * (h + old))) ** 2
            for j2 in range(k - 1, k + 2)
            for i2 in range(m - 1, m + 2)
            for u, v, old in bins.get((i2, j2), ())
        ):
            continue
        bins[m, k].append((a, b, h))
        lon, lat = ll(i + (a + 0.5) / 512, j + (b + 0.5) / 512)
        out.append(
            [
                round(lon, 7),
                round(float(lat), 7),
                min(h, 100 if plant[n] in (13, 14) else 64),
                int(plant[n]),
            ]
        )
    return out


def build(work, source, target, national_only=False, redwood=False):
    rows = {}
    atlas = json.loads((source / "corridors.json").read_text())
    packets = {}
    for meta in atlas["chunks"]:
        group = json.loads(
            gzip.decompress((source / meta["key"] / "landscape.json.gz").read_bytes())
        )
        packets[meta["key"]] = group
        for c in group["cells"]:
            rows[tuple(map(int, c["key"].split("/")[1:]))] = c
    with rasterio.open(work / "evt.tif") as dataset:
        evt = dataset.read(1)
        to_px = ~dataset.transform
    codes = {
        int(e["VALUE"]): habitat(e["EVT_NAME"])
        for e in csv.DictReader((work / "evt.csv").open(encoding="latin1"))
    }
    habitats = Counter()
    local = None if national_only else vegcamp(work)
    north = None
    if redwood:
        from north_forest import classifier

        north = classifier(work / "north")
    for n, ((i, j), tile) in enumerate(raster_cells(work, rows)):
        if n % 100 == 0:
            print(n, "cells", flush=True)
        grid = (np.arange(16) + 0.5) / 16
        x, y = ll(*np.meshgrid(i + grid, j + grid))
        u, v = to_px * (x, y)
        if (
            u.min() < 0
            or v.min() < 0
            or u.max() >= evt.shape[1]
            or v.max() >= evt.shape[0]
        ):
            raise ValueError(f"Missing EVT {i}/{j}")
        classes = evt[v.astype(int), u.astype(int)]
        types = np.array([codes[int(q)] for q in classes.ravel()], dtype="u1").reshape(
            16, 16
        )
        if local:
            local(x, y, types)
        if north:
            north(x, y, types, classes)
        # Each byte retains both a community and canopy cover in sixteenths.
        share = (tile >= 4).reshape(16, 32, 16, 32).mean(axis=(1, 3))
        code = (np.rint(share * 15).astype("u1") << 4) | types
        row = rows[i, j]
        row["habitat"] = base64.b64encode(code.tobytes()).decode()
        # A continuous canopy can have few distinct local maxima. Keep
        # the local upper quartile in 8x8 pixel cells (~7.7 m). Require
        # nearly half the pixels above 3 m to preserve breaks and roads.
        blocks = tile.reshape(64, 8, 64, 8).transpose(0, 2, 1, 3).reshape(64, 64, 64)
        heights = np.partition(blocks, 47, axis=-1)[:, :, 47].copy()
        heights[((blocks >= 4) & (blocks <= 80)).sum(axis=-1) < 30] = 0
        heights[heights > 80] = 0
        row["canopyGrid"] = base64.b64encode(heights.tobytes()).decode()
        row["trees"] = [p for p in row["trees"] if len(p) > 4] + crowns(
            i, j, tile, types
        )
        habitats.update(p[3] for p in row["trees"] if len(p) == 4)
    print("canopy estimates", sum(habitats.values()), habitats, flush=True)
    evt_hash = hashlib.sha256((work / "evt.tif").read_bytes()).hexdigest()
    for meta in atlas["chunks"]:
        group = packets[meta["key"]]
        keys = sorted(
            {
                quad(i // 128, j // 128)
                for i, j in [
                    tuple(map(int, c["key"].split("/")[1:])) for c in group["cells"]
                ]
            }
        )
        group["canopy"] = {
            k: (work / (k + ".etag")).read_text().strip('"') for k in keys
        }
        group["vegetation"] = {
            "source": "LANDFIRE 2024 EVT CONUS",
            "sha256": evt_hash,
            "vegcamp": [] if national_only else [2945, 3193],
        }
        if north:
            group["vegetation"].update(
                northernCoast=3196, structure="08ac649ce6184e2ba74270a22b359f0f"
            )
        data = gzip.compress(
            json.dumps(group, separators=(",", ":"), allow_nan=False).encode(),
            compresslevel=6,
            mtime=0,
        )
        f = target / meta["key"] / "landscape.json.gz"
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(data)
        meta["crowns"] = sum(
            1 for c in group["cells"] for p in c["trees"] if len(p) == 4
        )
        meta["sha256"] = hashlib.sha256(data).hexdigest()
    (target / "corridors.json").write_text(json.dumps(atlas, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for arg in ("work", "source", "target"):
        parser.add_argument(arg, type=Path)
    parser.add_argument(
        "--national-only",
        action="store_true",
        help="Use LANDFIRE instead of California vegetation polygons",
    )
    parser.add_argument(
        "--redwood",
        action="store_true",
        help="Overlay prepared northern coast vegetation and redwood stand structure",
    )
    build(**vars(parser.parse_args()))
