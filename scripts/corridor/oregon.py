"""Compile a public Oregon drive against DOGAMI terrain and surface models.

Keep raster sources in the input cache. Scene tiles store resampled heights,
estimated crowns and the source URL, extent, pixel spacing and hash. The flat
apron is constrained by survey elevations, in geographic space for both
approaches. See docs/field/columbia-gorge.md for limitations.
"""

import argparse
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import time
from urllib.parse import urlsplit

import numpy as np
from PIL import Image
from scipy import ndimage as nd
from scipy.spatial import cKDTree
from shapely import LineString, Polygon, contains_xy, segmentize
import requests

from landscape import compile_atlas, ll

BASE = "https://gis.dogami.oregon.gov/arcgis/rest/services/lidar"
SIDE = 3116
CROWN = (-122.24437835, 45.5395671)


def request(work, x, y, kind):
    f = work / f"{x}-{y}-{kind}.tif"
    west, north = ll(x * 8 - 0.06, y * 8 - 0.06)
    east, south = ll((x + 1) * 8 + 0.06, (y + 1) * 8 + 0.06)
    bbox = ",".join(str(round(v, 9)) for v in [west, south, east, north])
    params = dict(
        bbox=bbox,
        bboxSR=4326,
        imageSR=4326,
        adjustAspectRatio="false",
        size=f"{SIDE},{SIDE}",
        format="tiff",
        pixelType="F32",
        f="json",
    )
    base = f"{BASE}/{kind}_MODEL_MOSAIC/ImageServer/exportImage"
    q = requests.get(base, params=params, timeout=80)
    q.raise_for_status()
    meta = q.json()
    if urlsplit(meta["href"]).hostname != urlsplit(BASE).hostname:
        raise ValueError("Unexpected raster host")
    r = requests.get(meta["href"], timeout=90)
    r.raise_for_status()
    f.write_bytes(r.content)
    f.with_suffix(".meta").write_text(
        json.dumps(
            dict(url=q.url, sha256=hashlib.sha256(r.content).hexdigest(), extent=meta["extent"])
        )
    )
    time.sleep(0.7)


@lru_cache(5)
def read(work, x, y, kind, fetch):
    f = work / f"{x}-{y}-{kind}.tif"
    if fetch and not f.exists():
        request(work, x, y, kind)
    meta = json.loads(f.with_suffix(".meta").read_text())
    if hashlib.sha256(f.read_bytes()).hexdigest() != meta["sha256"]:
        raise ValueError("Raster changed")
    a = np.array(Image.open(f))
    if a.shape != (SIDE, SIDE) or meta["extent"]["spatialReference"]["wkid"] != 4326:
        raise ValueError("Wrong image extent")
    return a * 0.3048, meta


def sample(table, x, y):
    a, meta = table
    ext = meta["extent"]
    i = (x - ext["xmin"]) * SIDE / (ext["xmax"] - ext["xmin"]) - 0.5
    j = (ext["ymax"] - y) * SIDE / (ext["ymax"] - ext["ymin"]) - 0.5
    if i.min() < 0 or i.max() > SIDE - 1 or j.min() < 0 or j.max() > SIDE - 1:
        raise ValueError("Missing raster margin")
    return nd.map_coordinates(a, [j, i], order=1)


def distance(x, y):
    return np.hypot((x - CROWN[0]) * 77972, (y - CROWN[1]) * 111320)


def vegetation(table, i, j, photo, props):
    # Sample the canopy raster in the same frame as each orthophoto.
    # OpenStreetMap trunks have priority in district-survey.js.
    n = photo.shape[0]
    x, y = ll(*np.meshgrid(i + (np.arange(n) + 0.5) / n, j + (np.arange(n) + 0.5) / n))
    height = sample(table, x, y)
    r, g, b = photo.astype(float).transpose(2, 0, 1)
    wooded = (g > r * 0.938) & (g > b * 1.02) & (g < 175) & (g > 23)
    density = nd.uniform_filter(wooded.astype("f"), 8)
    smooth = nd.gaussian_filter(np.clip(height, 0, 48), 1.35)
    # A tree is supported by both a local surface peak and a patch of
    # vegetation. Intervening pavement and water cannot generate trunks.
    high = (
        (smooth == nd.maximum_filter(smooth, 19))
        & (smooth >= 4)
        & (density > 0.39)
        & (height >= 4)
        & (height < 65)
    )
    candidates = []
    for lon, lat, value in zip(x[high], y[high], height[high]):
        if distance(lon, lat) < 27:
            continue
        candidates.append([round(float(lon), 7), round(float(lat), 7), round(float(value), 1), 0])
    props["trees"].extend(candidates)
    # Assign approximate heights only to well sampled roofs without
    # existing measured heights or floor counts.
    for _, ring, tags in props["buildings"]:
        if tags.get("height") or tags.get("levels"):
            continue
        poly = Polygon(ring)
        west, south, east, north = poly.bounds
        clip = (x >= west) & (x <= east) & (y >= south) & (y <= north)
        if clip.sum() < 24:
            continue
        interior = contains_xy(poly, x[clip], y[clip])
        nonTree = interior & (density[clip] < 0.46)
        if nonTree.sum() < max(16, interior.sum() * 0.5):
            continue
        z = height[clip][nonTree]
        roof = z[(z > 2.4) & (z < 60)]
        if len(roof) < max(14, len(z) * 0.6):
            continue
        low, top = np.percentile(roof, [16, 82])
        if top - low < max(4, top * 0.45):
            tags["surfaceHeight"] = round(float(top), 1)


# Local tangent-plane metres, used only for the search radius. The actual
# sampled point is always on the mapped way, in the raster's native frame.
SCALE = np.array([77972.0, 111320.0])


@lru_cache(1)
def roadbed(work):
    points = []
    for record in (work / "roads.ndjson").open():
        row = json.loads(record)
        tags = row["tags"]
        if row["type"] != "way" or tags.get("highway") not in ("primary", "secondary", "tertiary"):
            continue
        if tags.get("bridge") or tags.get("tunnel") or tags.get("layer", "0") != "0":
            continue
        line = np.array([(p["lon"], p["lat"]) for p in row["geometry"]]) * SCALE
        points.extend(segmentize(LineString(line), 1).coords)
    if points:
        return cKDTree(points)


def fit_road(table, index, x, y, ground):
    if index is None:
        return
    # A 6.7 m grid can straddle a cliff and wrongly lift a road by metres.
    # Constrain the interpolation footprint with the much finer lidar on
    # the carriageway, keeping measured terrain outside the shoulder.
    d, ids = index.query(np.column_stack((x, y)) * SCALE, distance_upper_bound=8)
    hits = d < 8
    if not hits.any():
        return
    a, b = (index.data[ids[hits]] / SCALE).T
    w = np.clip((8 - d[hits]) / 2.5, 0, 1)
    ground[hits] += w * (sample(table, a, b) - ground[hits])


def surface(work, i, j, fetch, props, source, photo, regions):
    u, v = np.meshgrid(i + np.arange(65) / 64, j + np.arange(65) / 64)
    x, y = ll(u, v)
    ground = np.full_like(x, np.nan)
    # Both sides of a shared edge or corner use the same authoritative
    # raster. Derive ownership from the survey footprint, never the cache
    # contents or download order.
    for a, b in sorted(regions, reverse=True):
        if abs(i // 8 - a) > 1 or abs(j // 8 - b) > 1:
            continue
        match = (
            (u >= 8 * a) & (u <= 8 * (a + 1)) & (v >= 8 * b) & (v <= 8 * (b + 1)) & np.isnan(ground)
        )
        if not match.any():
            continue
        table = read(work, a, b, "DIGITAL_TERRAIN", fetch)
        source[f"{a}-{b}-dtm"] = table[1]
        heights = sample(table, x[match], y[match])
        fit_road(table, roadbed(work), x[match], y[match], heights)
        ground[match] = heights
    if not np.isfinite(ground).all() or ground.min() < -100 or ground.max() > 5000:
        raise ValueError("Missing DTM")
    # DTM around the 108 m loop measures 224.82–224.99 m. Prevent the
    # cliff face from pulling down the concrete apron at the grid edge.
    w = np.clip((23.0 - distance(x, y)) / 2.5, 0, 1)
    ground += w * (224.94 - ground)
    trees = read(work, i // 8, j // 8, "CANOPY_HEIGHT", fetch)
    source[f"{i // 8}-{j // 8}-chm"] = trees[1]
    vegetation(trees, i, j, photo, props)
    props["trees"] = [p for p in props["trees"] if distance(*p[:2]) >= 23]
    return np.diff(np.rint(ground.ravel() * 10).astype(int), prepend=0).tolist()


def compile(work, target, routes, fetch):
    compile_atlas(
        work,
        target,
        routes,
        fetch,
        terrain=surface,
        description="Oregon DOGAMI lidar · DTM and CHM",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("routes", nargs="+", type=Path)
    parser.add_argument("--fetch", action="store_true")
    compile(**vars(parser.parse_args()))
