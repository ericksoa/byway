"""USGS 3DEP ground and estimated cover from USGS Imagery Only.

Input rasters stay outside the checkout. A z12 file contains only z16
cells intersecting the survey. Coordinates remain independent of the drive.
"""

import argparse
import base64
from collections import Counter, defaultdict
from functools import lru_cache
import gzip
import hashlib
from io import BytesIO
import json
import math
from pathlib import Path
import re
import time
from urllib.parse import urlencode, urlsplit

import numpy as np
from PIL import Image
import rasterio
import requests
from scipy import ndimage as nd
import shapely as sh

N = 65536
SIZE = 3584
ORTHO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
DEM = "https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current"


def tile(lon, lat):
    return (lon + 180) * N / 360, (
        1 - math.asinh(math.tan(math.radians(lat))) / math.pi
    ) * N / 2


def ll(x, y):
    return x * 360 / N - 180, np.degrees(np.arctan(np.sinh((1 - y * 2 / N) * np.pi)))


def meters(t):
    m = re.fullmatch(r"([0-9]+(?:\.[0-9]+)?)\s*(m|ft|')?", t or "")
    if m:
        v = round(float(m[1]) * (0.3048 if m[2] in ("ft", "'") else 1), 1)
        if 0.3 <= v < 400:
            return v


def get(url):
    r = requests.get(url, timeout=85)
    r.raise_for_status()
    return r


def imagery(work, i, j, fetch):
    path = work / f"{i}-{j}.jpg"
    s = math.pi * 6378137 / 4096
    bbox = [s * (i - 4096), s * (4095 - j), s * (i - 4095), s * (4096 - j)]
    url = (
        ORTHO
        + "?"
        + urlencode(
            dict(
                bbox=",".join(str(round(v, 4)) for v in bbox),
                bboxSR=3857,
                imageSR=3857,
                adjustAspectRatio="false",
                size=f"{SIZE},{SIZE}",
                format="jpg",
            )
        )
    )
    if fetch and not path.exists():
        spec = get(url + "&f=json").json()
        if urlsplit(spec["href"]).netloc != urlsplit(ORTHO).netloc:
            raise ValueError("Unknown imagery host")
        content = get(spec["href"]).content
        # Force a full decode before accepting a remotely generated image.
        # A partial JPEG can pass header-only verification.
        with Image.open(BytesIO(content)) as image:
            image.load()
            if image.size != (SIZE, SIZE) or image.mode != "RGB":
                raise ValueError("Unexpected aerial tile")
        path.write_bytes(content)
        path.with_suffix(".json").write_text(
            json.dumps(dict(url=url, extent=spec["extent"]))
        )
        time.sleep(0.6)
    meta = json.loads(path.with_suffix(".json").read_text())
    if meta["url"] != url or any(
        abs(meta["extent"][k] - v) > 0.1
        for k, v in zip(("xmin", "ymin", "xmax", "ymax"), bbox)
    ):
        raise ValueError("Unexpected imagery extent")
    image = Image.open(path)
    if image.size != (SIZE, SIZE) or image.mode != "RGB":
        raise ValueError("Unexpected imagery")
    return np.asarray(image), hashlib.sha256(path.read_bytes()).hexdigest()


@lru_cache(5)
def dem(work, key, fetch):
    path = work / (key + ".tif")
    if fetch and not path.exists():
        path.write_bytes(get(f"{DEM}/{key}/USGS_13_{key}.tif").content)
    return rasterio.open(path)


def ground(work, i, j, fetch):
    # Sample shared edge nodes in the same raster, including degree boundaries.
    x, y = ll(*np.meshgrid(i + np.arange(65) / 64, j + np.arange(65) / 64))
    out = np.full_like(x, -9999)
    cols = np.floor(x).astype(int)
    rows = np.ceil(y).astype(int)
    for a in np.unique(cols):
        for b in np.unique(rows):
            mask = (cols == a) & (rows == b)
            if not mask.any():
                continue
            key = (
                f"{'n' if b >= 0 else 's'}{abs(b):02}{'w' if a < 0 else 'e'}{abs(a):03}"
            )
            raster = dem(work, key, fetch)
            col, row = ~raster.transform * (x[mask], y[mask])
            left, top = int(col.min()) - 1, int(row.min()) - 1
            data = raster.read(
                1, window=((top, int(row.max()) + 2), (left, int(col.max()) + 2))
            )
            v = nd.map_coordinates(data, [row - top - 0.5, col - left - 0.5], order=1)
            if not np.isfinite(v).all() or v.min() < -100 or v.max() > 6000:
                raise ValueError("Invalid ground")
            out[mask] = np.rint(v * 10)
    return np.diff(out.astype(int).ravel(), prepend=0).tolist()


def flora(rgb, i, j):
    # About 1.1 m/pixel here. Sample spectral contrasts, local texture
    # and dark, connected patches. Exclude smooth lawns and open water.
    r, g, b = rgb.astype("f").transpose(2, 0, 1)
    foliage = (g > r * 1.025) & (g > b * 1.10) & (g > 32) & (g < 152)
    dry = (r > g * 1.015) & (g > b * 1.18) & (r < g * 1.28) & (g > 88)

    def avg(a):
        return nd.uniform_filter(a.astype("f"), 4)[1::4, 1::4]

    cover = np.where(avg(foliage) > 0.28, 1, np.where(avg(dry) > 0.55, 2, 0))
    cover = nd.zoom(cover, 128 / cover.shape[0], order=0)
    packed = (cover.reshape(-1, 4) @ np.array([1, 4, 16, 64])).astype("uint8")
    # Estimate crown centers, never claim a surveyed trunk or tree height.
    texture = nd.uniform_filter(g * g, 9) - nd.uniform_filter(g, 9) ** 2
    score = nd.gaussian_filter((foliage & (g < 117)).astype("f"), 2.8)
    quality = score * (0.94 + 0.06 * np.minimum(texture / 350, 1))
    y, x = np.nonzero(
        (quality == nd.maximum_filter(quality, 15)) & (quality > 0.42) & (texture > 75)
    )
    trees = []
    for a, b in zip(x, y):
        lon, lat = ll(i + (a + 0.5) / rgb.shape[1], j + (b + 0.5) / rgb.shape[0])
        trees.append(
            [
                round(float(lon), 7),
                round(float(lat), 7),
                round(4 + float(score[b, a]) * 10, 1),
                0,
            ]
        )
    return base64.b64encode(packed.tobytes()).decode(), trees


def crossings(work, cells):
    """Only mapped bridges that actually cross an unraised motorway."""

    def line(w):
        return sh.LineString([(p["lon"], p["lat"]) for p in w["geometry"]])

    roads = [
        r for r in map(json.loads, (work / "roads.ndjson").open()) if r["type"] == "way"
    ]
    lower = [
        r
        for r in roads
        if r["tags"].get("highway") == "motorway"
        and r["tags"].get("layer", "0") == "0"
        and not r["tags"].get("bridge")
        and not r["tags"].get("tunnel")
    ]
    index = sh.STRtree(list(map(line, lower)))
    for way in roads:
        t = way["tags"]
        if (
            t.get("bridge") != "yes"
            or t.get("layer") != "1"
            or t.get("tunnel")
            or t.get("highway")
            not in (
                "motorway",
                "trunk",
                "primary",
                "secondary",
                "tertiary",
                "residential",
                "unclassified",
            )
            or not re.fullmatch("[1-6]", t.get("lanes", ""))
        ):
            continue
        upper = line(way)
        a, b = upper.coords[0], upper.coords[-1]
        chord = sh.LineString([a, b])
        if (
            not 0.00045 < chord.length < 0.0026
            or upper.hausdorff_distance(chord) > 0.000015
        ):
            continue
        hits = []
        for j in sorted(index.query(upper, predicate="crosses")):
            base = lower[j]
            if not set(base["nodes"]).isdisjoint(way["nodes"]):
                continue
            p = upper.intersection(line(base))
            if p.geom_type != "Point":
                continue
            at = upper.project(p, normalized=True)
            if min(at, 1 - at) * chord.length < 0.00014:
                continue
            hits.append([base["id"], round(at, 5)])
        if not hits:
            continue
        center = chord.interpolate(0.5, normalized=True)
        cell = tuple(map(int, tile(center.x, center.y)))
        lanes = int(t["lanes"])
        width = meters(t.get("width")) or 3.55 * lanes + (
            3.5 if t.get("cycleway:right") == "lane" else 2.1
        )
        cells[cell].setdefault("spans", []).append(
            dict(id=way["id"], line=[a, b], width=round(width, 2), crosses=hits)
        )


def details(work):
    cells = defaultdict(lambda: dict(buildings=[], barriers=[], trees=[]))
    for line in (work / "details.ndjson").open():
        key, pts, t = json.loads(line)
        h = meters(t.get("height"))
        if key.startswith("n"):
            cell = tuple(map(int, tile(*pts)))
            cells[cell]["trees"].append([*pts, h or 8, 0, key])
            continue
        cell = tuple(map(int, tile(*pts[len(pts) // 2])))
        if "building" in t:
            if len(pts) < 4 or pts[0] != pts[-1] or not sh.Polygon(pts).is_valid:
                continue
            props = {}
            if "osmRelation" in t:
                props["osmRelation"] = t["osmRelation"]
            if h and h > 1.8:
                props["height"] = h
            lv = t.get("building:levels", "")
            if lv.isdigit() and 1 <= int(lv) <= 80:
                props["levels"] = int(lv)
            if t["building"] not in ("yes", "building") and re.fullmatch(
                "[a-z_]{1,40}", t["building"]
            ):
                props["use"] = t["building"]
            cells[cell]["buildings"].append([key, pts[:-1], props])
        else:
            props = dict(kind="fence", evidence="mapped")
            if t.get("barrier") == "hedge":
                props["kind"] = "hedge"
            elif t.get("wall") in ("jet_blast", "jersey_barrier"):
                continue
            elif (
                t.get("wall") == "noise_barrier"
                or t.get("fence_type") == "noise_barrier"
            ):
                props.update(material="noise", height=h or 3.6)
            elif t.get("barrier") in ("wall", "retaining_wall"):
                props["material"] = "masonry"
            elif t.get("fence_type") in ("chain_link", "chain_link_fence"):
                props["material"] = "chain_link"
            elif t.get("material") == "wood":
                props["material"] = "wood"
            else:
                continue
            if h:
                props["height"] = h
            cells[cell]["barriers"].append([key, pts, props])
    crossings(work, cells)
    return cells


def compile_atlas(
    work,
    target,
    routes,
    fetch,
    *,
    terrain=None,
    description=None,
    aerial_trees=False,
    area=None,
):
    cells = details(work)
    pieces = defaultdict(list)
    if area:
        from area import read_cells

        for i, j in sorted(read_cells(area)):
            pieces[i // 16, j // 16].append((i, j))
    else:
        lines = [
            sh.LineString(
                [tile(*p) for p in json.loads(path.read_text())["coordinates"]]
            )
            for path in routes
        ]
        strip = sh.union_all(lines).buffer(1.16)
        sh.prepare(strip)
        left, top, right, bottom = map(int, strip.bounds)
        for i in range(left, right + 1):
            for j in range(top, bottom + 1):
                if strip.intersects(sh.box(i, j, i + 1, j + 1)):
                    pieces[i // 16, j // 16].append((i, j))
    source = json.loads((work / "source.json").read_text())
    regions = (
        {(i // 8, j // 8) for tiles in pieces.values() for i, j in tiles}
        if terrain
        else None
    )
    chunks = []
    for (a, b), tiles in sorted(pieces.items()):
        key = f"12/{a}/{b}"
        total = Counter()
        sources = {}
        surface = {}
        rows = []
        prev = None
        for i, j in sorted(tiles, key=lambda p: (p[0] // 8, p[1] // 8, p)):
            photo = i // 8, j // 8
            if photo != prev:
                img, digest = imagery(work, *photo, fetch)
                prev = photo
                sources[f"13/{photo[0]}/{photo[1]}"] = digest
            x, y = (i % 8) * (SIZE // 8), (j % 8) * (SIZE // 8)
            pixels = img[y : y + SIZE // 8, x : x + SIZE // 8]
            cover, trees = flora(pixels, i, j)
            row = cells[i, j]
            if aerial_trees or not terrain:
                row["trees"].extend(trees)
            if terrain:
                elevation = terrain(work, i, j, fetch, row, surface, pixels, regions)
            else:
                elevation = ground(work, i, j, fetch)
            total.update(
                dict(
                    spans=len(row.get("spans", [])),
                    mappedTrees=sum(len(t) > 4 for t in row["trees"]),
                    crowns=sum(len(t) == 4 for t in row["trees"]),
                    buildings=len(row["buildings"]),
                    barriers=len(row["barriers"]),
                )
            )
            rows.append(dict(key=f"16/{i}/{j}", cover=cover, ground=elevation, **row))
        encoded = json.dumps(
            dict(
                key=key,
                osm3s=source,
                imagery=sources,
                cells=rows,
                **({"terrain": description, "rasters": surface} if terrain else {}),
            ),
            separators=(",", ":"),
            allow_nan=False,
        ).encode()
        data = gzip.compress(encoded, compresslevel=6, mtime=0)
        path = target / key / "landscape.json.gz"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        west, south = ll(min(x for x, y in tiles), max(y for x, y in tiles) + 1)
        east, north = ll(max(x for x, y in tiles) + 1, min(y for x, y in tiles))
        chunks.append(
            dict(
                key=key,
                bbox=[west, south, east, north],
                cells=len(rows),
                **total,
                sha256=hashlib.sha256(data).hexdigest(),
            )
        )
        print(key, len(rows), total, len(data), flush=True)
    (target / "corridors.json").write_text(
        json.dumps(dict(version=1, chunks=chunks), indent=2) + "\n"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("routes", nargs="+", type=Path)
    parser.add_argument("--fetch", action="store_true")
    compile_atlas(**vars(parser.parse_args()))
