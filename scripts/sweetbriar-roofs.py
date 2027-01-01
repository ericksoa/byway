"""Estimate roof orientation and paved approaches from open survey data.

The output contains measurements and OSM way ids, no imagery or addresses.
Run after scripts/district-inputs.py, with the Oregon inputs cached.
"""

from collections import Counter
from pathlib import Path
import numpy as np
from PIL import Image
import shapely as sh
import argparse
import json
import requests
import hashlib
import math
from scipy.ndimage import map_coordinates

ROOT = Path(__file__).resolve().parent.parent / "public/geography"
W, S, E, N = -122.3882, 45.5092, -122.3759, 45.5181
BASE = "https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2024/OSIP_2024_WM/ImageServer/exportImage"
SCALE = np.array([111320 * math.cos(math.radians((S + N) / 2)), 111320])
origin = np.array([W, S])


def orthos(cache, fetch):
    refs = []
    parts = []
    for i in range(4):
        dx, dy = (E - W) * 0.5, (N - S) * 0.5
        left, bottom = W + dx * (i % 2), S + dy * (i // 2)
        w, h = 3150, round(3150 * dy / (dx * math.cos(math.radians(bottom))))
        box = ",".join(str(round(v, 7)) for v in [left, bottom, left + dx, bottom + dy])
        query = dict(
            bbox=box,
            bboxSR=4326,
            imageSR=3857,
            adjustAspectRatio="false",
            size=f"{w},{h}",
            format="jpg",
            f="image",
        )
        path = cache / f"a{i}.jpg"
        if fetch and not path.exists():
            r = requests.get(BASE, params=query, timeout=40)
            r.raise_for_status()
            path.write_bytes(r.content)
        image = Image.open(path)
        if image.size != (w, h):
            raise ValueError(path)
        refs.append(dict(query=query, sha256=hashlib.sha256(path.read_bytes()).hexdigest()))
        parts.append(np.asarray(image))
    return np.vstack([np.hstack(parts[2:]), np.hstack(parts[:2])]), refs


def roof(xy, poly, heights, photo):
    # Fit both ridge directions to actual height samples. Ignore edges,
    # rooftop spikes, old treetops and slopes that lack enough relief.
    pts = np.asarray(poly.exterior.coords[:-1])
    lines = np.roll(pts, -1, axis=0) - pts
    v = lines[np.argmax(np.linalg.norm(lines, axis=1))]
    v = v / np.linalg.norm(v)
    axes = np.array([v, [-v[1], v[0]]])
    z = pts @ axes.T
    width = z.max(axis=0) - z.min(axis=0)
    if min(width) < 5:
        return {}
    loc = (xy @ axes.T - z.min(axis=0)) / width
    valid = (heights > 2.8) & (heights < 10.7)
    out = {}
    if valid.sum() >= 36 and valid.mean() > 0.63:
        z = heights[valid]
        profiles = []
        for dim in np.argsort(width):
            d = 1 - np.abs(loc[valid, dim] * 2 - 1)
            rise = np.clip(np.polyfit(d, z, 1)[0], 0, 3.9)
            base = np.median(z - rise * d)
            residual = np.median(np.abs(z - base - d * rise))
            profiles.append((float(residual), float(rise), float(base)))
        choice = int(profiles[1][0] < profiles[0][0])
        error, rise, eave = profiles[choice]
        if (
            error < 0.45
            and rise > 0.9
            and 2.55 < eave < 7.4
            and error + 0.13 < profiles[1 - choice][0]
            and abs(width[0] - width[1]) > 0.22
        ):
            out.update(turn=choice, rise=round(rise, 2))
    r, g, b = photo.astype(float).T
    neutral = (g < r * 1.105) & (r > 60) & (r < 232) & (g < 230) & (b < 244)
    if neutral.mean() > 0.48:
        # White balance using the blue cast on concrete in the same aerial.
        tone = np.median(photo[neutral], axis=0) * [0.92, 0.91, 0.88]
        out["tone"] = "#%02x%02x%02x" % tuple(np.clip(tone, 44, 209).astype(int))
    return out


def approach(poly, roads, sample):
    candidates = []
    pts = np.asarray(poly.exterior.coords)
    for index, (p, q) in enumerate(zip(pts, pts[1:])):
        length = np.linalg.norm(q - p)
        if length < 4:
            continue
        along = (q - p) / length
        normal = np.array([along[1], -along[0]]) * (1 if poly.exterior.is_ccw else -1)
        mid = (p + q) / 2
        ray = sh.LineString([mid, mid + normal * 27])
        hits = [sh.distance(sh.Point(mid), r.intersection(ray)) for r in roads if r.intersects(ray)]
        if not hits or min(hits) < 8.6:
            continue
        distance = min(hits)
        # Compare radiometry along an uninterrupted paved strip leading
        # to the far side of the sidewalk, including two vegetated margins.
        t = np.arange(-3, length + 3, 0.31)
        m = np.linspace(1.3, distance - 5.0, 14)
        xy = p + t[None, :, None] * along + m[:, None, None] * normal
        rgb = sample(xy.reshape(-1, 2)).astype(float).reshape(*xy.shape[:2], 3)
        r, g, b = rgb.transpose(2, 0, 1)
        gray = (
            (r > 113)
            & (g > 115)
            & (b > 105)
            & (np.maximum.reduce([r, g, b]) - np.minimum.reduce([r, g, b]) < 23)
            & (r < 236)
        )
        for size in [5.1, 3.1]:
            if size + 0.57 > length:
                continue
            for center in np.arange(size * 0.5 + 0.26, length - size * 0.5 - 0.23, 0.24):
                dist = np.abs(t - center)
                band = gray[:, dist < size * 0.45]
                flank = gray[:, (dist > size * 0.57) & (dist < size * 0.5 + 1.95)]
                strength = band.mean()
                margin = strength - flank.mean()
                if strength < 0.68 or margin < 0.26 or (band.mean(axis=1) > 0.46).sum() < 10:
                    continue
                if length < 6.25 and abs(center - length / 2) > 1:
                    continue
                score = strength + 0.62 * margin + 0.06 * size
                candidates.append((score, index, center / length, size))
    if not candidates:
        return {}
    score, wall, fraction, width = max(candidates)
    return dict(approach=[wall, round(float(fraction), 3), width])


def compile_data(district, cache, target, fetch):
    image, refs = orthos(cache, fetch)
    raster = district / "troutdale" / "CANOPY_HEIGHT10.tif"
    chm = np.asarray(Image.open(raster)) * 0.3048

    def sample(xy):
        u, v = ((xy / SCALE) / (E - W, N - S)).T
        return image[
            np.clip(((1 - v) * len(image)).astype(int), 0, len(image) - 1),
            np.clip((u * image.shape[1]).astype(int), 0, image.shape[1] - 1),
        ]

    def measure(xy):
        a, b = (xy / SCALE + origin).T
        return map_coordinates(
            chm,
            [
                ((45.536 - b) / 0.031) * chm.shape[0] - 0.5,
                ((a + 122.3995) / 0.0335) * chm.shape[1] - 0.5,
            ],
            order=1,
        )

    rows = [
        json.loads((ROOT / c["key"] / "district.json").read_text())
        for c in json.loads((ROOT / "districts.json").read_text())["chunks"]
        if c["area"] == "troutdale"
    ]
    streets = [
        sh.LineString((np.asarray(coords) - origin) * SCALE)
        for r in rows
        for _, coords, name in r["roads"]
        if name and len(coords) > 1 and not name.endswith("Troutdale Road")
    ]
    grid = sh.STRtree(streets)
    manifest = dict(
        source="Oregon Statewide Imagery Program 2024",
        url=BASE,
        photos=refs,
        relief="Oregon DOGAMI canopy height mosaic, feet",
        heightSha256=hashlib.sha256(raster.read_bytes()).hexdigest(),
        license="© OpenStreetMap contributors, ODbL 1.0",
        tiles={},
    )
    counts = Counter()
    for r in rows:
        entries = {}
        for key, ring, tags in r["buildings"]:
            if (
                tags.get("zone") != "residential"
                or tags.get("use", "house") not in ["house", "residential", "detached"]
                or not all(
                    W + 0.0002 < x < E - 0.0002 and S + 0.0002 < y < N - 0.0002 for x, y in ring
                )
            ):
                continue
            poly = sh.Polygon((np.asarray(ring) - origin) * SCALE)
            if not poly.is_valid or not 70 < poly.area < 380:
                continue
            a, b, c, d = poly.bounds
            x, y = np.meshgrid(np.arange(a, c, 0.72), np.arange(b, d, 0.72))
            ok = sh.contains_xy(poly.buffer(-0.68), x, y)
            xy = np.column_stack((x[ok], y[ok]))
            if len(xy) < 50:
                continue
            item = roof(xy, poly, measure(xy), sample(xy))
            item.update(approach(poly, [streets[i] for i in grid.query(poly.buffer(30))], sample))
            if not item:
                continue
            item["vertices"] = len(ring)
            item["anchor"] = ring[0]
            entries[key] = item
            counts.update(item.keys())
        if entries:
            by = json.dumps(entries, separators=(",", ":"), sort_keys=True).encode() + b"\n"
            p = target / r["key"] / "roofs.json"
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(by)
            manifest["tiles"][r["key"]] = dict(
                count=len(entries), sha256=hashlib.sha256(by).hexdigest()
            )
    (target / "roofs.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
    print(len(manifest["tiles"]), counts)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    for part in ["district", "cache", "target"]:
        p.add_argument(part, type=Path)
    p.add_argument("--fetch", action="store_true")
    compile_data(**vars(p.parse_args()))
