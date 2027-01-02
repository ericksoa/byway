"""Build Central Coast terrain from the USGS 3DEP dynamic bare-earth service.

The raster windows include overlap for interpolation at roads and tile edges.
Only derived geometry, imagery checksums and input provenance are published.
"""

import argparse
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import time
from urllib.parse import urlsplit

import numpy as np
import rasterio
import requests
from scipy import ndimage
from scipy.spatial import cKDTree
from shapely import LineString, segmentize

from landscape import compile_atlas, ll

DEM = "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
SIZE = 2048
PAD = 0.08
SCALE = np.array([90200.0, 111320.0])


def request(work, i, j, size=SIZE):
    path = work / f"{i}-{j}-3dep.tif"
    if path.exists() and path.with_suffix(".meta").exists():
        return
    w, n = ll(i * 8 - PAD, j * 8 - PAD)
    e, s = ll(i * 8 + 8 + PAD, j * 8 + 8 + PAD)
    query = dict(
        bbox=",".join(str(round(v, 9)) for v in [w, s, e, n]),
        bboxSR=4326,
        imageSR=4326,
        adjustAspectRatio="false",
        size=f"{size},{size}",
        format="tiff",
        pixelType="F32",
        interpolation="RSP_BilinearInterpolation",
        renderingRule='{"rasterFunction":"None"}',
        f="json",
    )
    info = requests.get(DEM, params=query, timeout=90)
    info.raise_for_status()
    url = info.json()["href"]
    if urlsplit(url).netloc != urlsplit(DEM).netloc:
        raise ValueError("Unexpected 3DEP host")
    data = requests.get(url, timeout=110)
    data.raise_for_status()
    with rasterio.MemoryFile(data.content) as mem, mem.open() as f:
        if (f.width, f.height) != (size, size) or not np.allclose(
            f.bounds, [w, s, e, n], atol=1e-7, rtol=0
        ):
            raise ValueError("Unexpected raster bounds")
    path.write_bytes(data.content)
    path.with_suffix(".meta").write_text(
        json.dumps(dict(url=info.url, sha256=hashlib.sha256(data.content).hexdigest()))
    )
    time.sleep(0.6)


@lru_cache(6)
def raster(work, i, j, fetch):
    if fetch:
        request(work, i, j)
    path = work / f"{i}-{j}-3dep.tif"
    meta = json.loads(path.with_suffix(".meta").read_text())
    if hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
        raise ValueError("Corrupt 3DEP window")
    with rasterio.open(path) as f:
        data = f.read(1, masked=True).filled(np.nan)
        data[~np.isfinite(data) | (data < -100) | (data > 6000)] = np.nan
        return data, ~f.transform, meta


def sample(table, lon, lat):
    data, affine, _ = table
    col, row = affine * (lon, lat)
    return ndimage.map_coordinates(
        data, (row - 0.5, col - 0.5), order=1, mode="nearest"
    )


@lru_cache(1)
def roadbed(work):
    points = []
    with (work / "roads.ndjson").open() as rows:
        for line in rows:
            row = json.loads(line)
            tags = row.get("tags", {})
            if row["type"] != "way" or tags.get("highway") not in (
                "primary",
                "secondary",
                "tertiary",
                "trunk",
                "motorway",
                "unclassified",
            ):
                continue
            if (
                tags.get("bridge")
                or tags.get("tunnel")
                or tags.get("layer", "0") != "0"
            ):
                continue
            line = np.array([(p["lon"], p["lat"]) for p in row["geometry"]]) * SCALE
            if len(line) > 1:
                points.extend(segmentize(LineString(line), 1).coords)
    if points:
        return cKDTree(points)


def surface(work, i, j, fetch, props, source, photo, regions):
    # Use integer grid indices for shared corners. A region outside the
    # survey is never chosen just because its file is in the cache.
    u, v = np.meshgrid(i + np.arange(65) / 64, j + np.arange(65) / 64)
    x, y = ll(u, v)
    ground = np.full_like(x, np.nan)
    index = roadbed(work)
    for a in range((i + 1) // 8, (i - 1) // 8 - 1, -1):
        for b in range((j + 1) // 8, (j - 1) // 8 - 1, -1):
            match = (
                (u >= 8 * a)
                & (u <= 8 * (a + 1))
                & (v >= 8 * b)
                & (v <= 8 * (b + 1))
                & np.isnan(ground)
            )
            if (a, b) not in regions or not match.any():
                continue
            table = raster(work, a, b, fetch)
            source[f"{a}-{b}-3dep"] = table[2]
            xy = np.column_stack((x[match], y[match]))
            z = sample(table, *xy.T)
            if index is not None:
                # A driver just beside a bluff sees the surface of the road,
                # not the average of the rock face and the cliff below.
                dist, ids = index.query(xy * SCALE, distance_upper_bound=9)
                hits = dist < 9
                snap = index.data[ids[hits]] / SCALE
                road_z = sample(table, *snap.T)
                weight = np.clip((9 - dist[hits]) / 3, 0, 1)
                z[hits] += weight * (road_z - z[hits])
            ground[match] = z
    # 3DEP may have voids offshore. The terrain mesh masks the water using
    # coastline polygons. A missing value on a surveyed road is an error.
    missing = ~np.isfinite(ground)
    if missing.any():
        if index is not None:
            d, _ = index.query(np.column_stack((x[missing], y[missing])) * SCALE)
            if d.min() < 10:
                raise ValueError(f"Missing road elevation in {i}/{j}")
        ground[missing] = 0
    return np.diff(np.rint(ground.ravel() * 10).astype(int), prepend=0).tolist()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("routes", nargs="+", type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument(
        "--area",
        type=Path,
        help="Select complete neighborhood cells from an area survey",
    )
    compile_atlas(
        **vars(parser.parse_args()),
        terrain=surface,
        aerial_trees=True,
        description="USGS 3DEP · dynamic bare earth",
    )
