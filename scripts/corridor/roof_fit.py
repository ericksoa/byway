"""Infer selected roof properties from an OSM outline, USGS imagery and laser returns.

Separate EPT resolution levels before estimating the shape. All heights are
local to the surrounding ground. Output is for Byway, not an OSM import.
"""

from pathlib import Path
from functools import lru_cache
import argparse
import json
import numpy as np
import shapely as sh

from landscape import tile, imagery, SIZE


def merc(lon, lat):
    return np.column_stack(
        (6378137 * np.radians(lon), 6378137 * np.arcsinh(np.tan(np.radians(lat))))
    )


@lru_cache(4)
def photo(work, x, y):
    return imagery(work, x, y, False)[0]


def color(work, ring):
    # Use the full-resolution source rather than the smoothed ground texture.
    # Leave straddling roofs alone, instead of sampling only half the roof.
    coords = np.asarray(ring)
    lon, lat = coords.mean(axis=0)
    outline = merc(*coords.T)
    u, v = tile(lon, lat)
    i, j = int(u // 8), int(v // 8)
    # A mapped outline may cross the survey boundary, with its centroid
    # in an unsampled neighboring window. Leave its color unspecified.
    if not (work / f"{i}-{j}.json").is_file():
        return
    step = 40075016.68557849 / 8192 / SIZE
    start = np.array([(i - 4096) * SIZE * step, (4096 - j) * SIZE * step])
    poly = sh.Polygon((outline - start) / [step, -step]).buffer(-1.25)
    if poly.is_empty:
        return
    w, n, e, s = poly.bounds
    if w < 0 or n < 0 or e > SIZE or s > SIZE or (e - w) * (s - n) > 8000:
        return
    x, y = np.meshgrid(
        np.arange(max(0, int(w)), min(SIZE, int(e) + 1)),
        np.arange(max(0, int(n)), min(SIZE, int(s) + 1)),
    )
    interior = sh.contains_xy(poly, x + 0.5, y + 0.5)
    if interior.sum() < 18:
        return
    px = photo(work, i, j)[y[interior], x[interior]].astype("f")
    r, g, b = px.T
    valid = (r > 52) & (g < r * 1.09) & (r < 235) & (b < 242)
    if valid.mean() < 0.72:
        return
    # Fit on alternate 3 by 3 pixel patches, then check the other patches.
    # A roof split between shadow, canopy and sunlight is unreliable.
    training = ((x[interior] // 3 + y[interior] // 3) % 2) == 0
    a, b = px[training & valid], px[~training & valid]
    if min(len(a), len(b)) < 9:
        return
    center = np.median(a, axis=0)
    if np.max(abs(np.median(b, axis=0) - center)) > 12:
        return
    if np.median(abs(px[valid] - center)) > 16:
        return
    return "#%02x%02x%02x" % tuple(np.clip(center, 50, 211).astype(int))


def fit(row, work, points):
    key, ring, tags, areas = row
    coords = np.array(ring[:-1])
    if len(coords) < 3:
        return
    lon, lat = coords.mean(axis=0)
    xyz = merc(*coords.T)
    origin = (xyz.min(axis=0) + xyz.max(axis=0)) / 2
    scale = np.cos(np.radians(lat))
    outline = (xyz - origin) * scale
    poly = sh.Polygon(outline)
    if not poly.is_valid or poly.area < 35 or poly.area > 2200:
        return
    inside = poly.buffer(-0.65)
    if inside.is_empty:
        return
    # Split single-return surface points by octree resolution. The coarser
    # levels below 10 are held out, including points that disagree with a fit.
    xy = points[:, :2].astype(float) * scale
    ground = (points[:, 3] == 2) & sh.contains_xy(poly.buffer(4.5), *xy.T)
    if ground.sum() < 18:
        return
    base = np.median(points[ground, 2])
    roof = (points[:, 3] == 1) & sh.contains_xy(inside, *xy.T)
    z = points[roof, 2].astype(float) - float(base)
    train = points[roof, 4] == 10
    if train.sum() < 30 or (~train).sum() < 16:
        return
    v = np.roll(outline, -1, axis=0) - outline
    vec = v[np.linalg.norm(v, axis=1).argmax()]
    vec = vec / np.linalg.norm(vec)
    axes = np.array([vec, [-vec[1], vec[0]]])
    limits = outline @ axes.T
    widths = np.ptp(limits, axis=0)
    if widths.min() < 4:
        return
    position = (xy[roof] @ axes.T - limits.min(axis=0)) / widths
    if np.min(np.ptp(position[train], axis=0)) < 0.55:
        return
    choices = []
    for turn, dim in enumerate(widths.argsort()):
        profile = 1 - abs(position[:, dim] * 2 - 1)
        mask = train & (z > 1.8) & (z < 19)
        if mask.sum() < 24:
            continue
        for _ in range(3):
            x = profile[mask]
            y = z[mask]
            rise = float(
                np.clip(
                    ((x - x.mean()) @ (y - y.mean())) / max(0.001, x.var() * len(x)),
                    0,
                    4.0,
                )
            )
            wall = float(np.median(y - rise * x))
            delta = abs(z - wall - rise * profile)
            mask = train & (delta < max(0.31, 2.45 * np.median(delta[train])))
            if mask.sum() < 16:
                break
        choices.append((float(np.median(delta[train])), turn, rise, wall, delta))
    if len(choices) < 2:
        return
    choices.sort(key=lambda c: c[0])
    error, turn, rise, wall, delta = choices[0]
    ridge = (
        rise > 0.85
        and error + 0.11 < choices[1][0]
        and abs(widths[0] - widths[1]) > 0.22
    )
    if not ridge:
        wall = float(np.median(z[train]))
        rise = 0
        delta = abs(z - wall)
    check = delta[~train]
    residual = float(np.median(check))
    if not (
        2.4 <= wall <= 15.5
        and wall + rise <= 18.0
        and residual <= 0.42
        and np.percentile(check, 75) <= 0.85
        and np.median(delta[train]) <= 0.45
    ):
        return
    if tags.get("building:levels", "").isdigit():
        levels = int(tags["building:levels"])
        if abs((wall + rise) - levels * 3.2) > 3.2:
            return
    record = dict(
        vertices=len(coords),
        anchor=ring[0],
        height=round(wall + rise, 2),
        errorCm=round(100 * residual),
        checks=len(check),
    )
    if ridge:
        record.update(turn=int(turn), rise=round(rise, 2))
    elif np.percentile(check, 75) < 0.22:
        record["flat"] = True
    tone = color(work, coords)
    if tone:
        record["tone"] = tone
    return record


def build(work, inputs, path):
    rows = json.loads((inputs / "subset.json").read_text())
    points = np.load(inputs / "profiles.npz")

    def cell(r):
        x, y = tile(*r[1][0])
        return int(x // 8), int(y // 8)

    accepted = {}
    for n, r in enumerate(sorted(rows, key=cell)):
        if n % 1000 == 0:
            print(n, "of", len(rows), flush=True)
        if r[0] not in points.files:
            continue
        result = fit(r, work, points[r[0]])
        if result:
            accepted[r[0]] = result
    path.write_text(json.dumps(accepted, separators=(",", ":")))
    print(
        len(accepted),
        "fits",
        sum("rise" in r for r in accepted.values()),
        "ridges",
        sum("flat" in r for r in accepted.values()),
        "level",
        sum("tone" in r for r in accepted.values()),
        "tones",
        sum(r["checks"] for r in accepted.values()),
        "held out",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("work", "inputs", "path"):
        parser.add_argument(name, type=Path)
    build(**vars(parser.parse_args()))
