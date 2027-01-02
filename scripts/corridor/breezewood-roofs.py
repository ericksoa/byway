"""Fit an extra layer of commercial roofs in Breezewood from 2019 USGS lidar.

Run after breezewood-land.py and the terrain pack. The point cloud and sparse
tiles stay in the local working directory. No inferred geometry goes to OSM.
"""

import argparse
import gzip
import json
import math
from pathlib import Path
import numpy as np
import shapely as sh
from scipy.spatial import cKDTree
from scipy.interpolate import LinearNDInterpolator
from roof_fit import color, merc

# Only sites reviewed against the overhead photograph and local map.
sites = {
    151505031: "lodging",
    420403240: "lodging",
    887912820: "motel",
    887912821: "motel",
    1076662219: "motel",
    153009766: "restaurant",
    220648297: "service",
    220648298: "workshop",
    229729210: "wash",
    337265729: "closed",
    420403239: "closed",
    314618550: "closed",
    887912822: "service",
    1076663112: "restaurant",
    1076663113: "fuel",
    1076663114: "fuel",
    1351917399: "workshop",
    472967939: "church",
}
origin = [39.9995, -78.237]
base = merc(np.array([origin[1]]), np.array([origin[0]]))[0]
scale = math.cos(math.radians(origin[0]))


def fit(key, coords, cloud, work):
    poly = sh.Polygon((merc(*np.array(coords).T) - base) * [scale, -scale])
    if not poly.is_valid:
        return
    poly = sh.orient_polygons(poly)
    centroid = poly.centroid.coords[0]
    lo, top, hi, bottom = poly.bounds
    x, y = cloud[:, :2].T
    nearby = cloud[(x > lo - 5) & (x < hi + 5) & (y > top - 5) & (y < bottom + 5)]
    ground = nearby[
        (nearby[:, 3] == 2) & sh.contains_xy(poly.buffer(4), *nearby[:, :2].T), 2
    ]
    q = nearby[
        (nearby[:, 3] == 1) & sh.contains_xy(poly.buffer(-0.75), *nearby[:, :2].T), :3
    ].astype(float)
    if len(ground) < 20 or len(q) < 70:
        return
    level = float(np.median(ground))
    q[:, 2] -= level
    # Reserve a stable one-fifth before any surface filtering.
    order = np.lexsort((q[:, 1], q[:, 0]))
    held = q[order[::5]]
    train = q[np.delete(order, np.arange(0, len(q), 5))]
    use = train[(train[:, 2] > 2.1) & (train[:, 2] < 18)]
    if len(use) < 50:
        return
    tree = cKDTree(use[:, :2])
    edge = sh.segmentize(poly, 3.0)
    ring = np.array(edge.exterior.coords[:-1])
    pts = ring.tolist()
    ix, iy = np.meshgrid(np.arange(lo, hi, 2.6), np.arange(top, bottom, 2.6))
    keep = sh.contains_xy(poly.buffer(-1), ix, iy)
    pts.extend(np.column_stack([ix[keep], iy[keep]]).tolist())
    pts = np.array(pts)
    dist, indices = tree.query(pts, k=7)
    z = np.median(use[indices, 2], axis=1)
    if np.quantile(dist[:, 0], 0.95) > 4.3:
        return
    model = LinearNDInterpolator(pts, z)
    error = abs(held[:, 2] - model(held[:, :2]))
    if (
        not np.isfinite(error).all()
        or np.median(error) > 0.53
        or np.percentile(error, 85) > 1.42
    ):
        return
    faces = model.tri.simplices
    idx = sh.covered_by(sh.polygons(pts[faces]), edge.buffer(0.01))
    faces = faces[idx]
    area = sh.area(sh.polygons(pts[faces])).sum()
    if area < 0.99 * poly.area:
        return
    print(key, len(held), round(np.median(error), 3), round(area / poly.area, 4))
    return dict(
        id=key,
        kind=sites[int(key[1:])],
        center=np.round(centroid, 2).tolist(),
        base=round(level, 2),
        outline=np.round(poly.exterior.coords[:-1], 2).tolist(),
        edge=len(ring),
        points=np.round(np.column_stack((pts, z)), 2).tolist(),
        triangles=faces.flatten().tolist(),
        tone=color(work, coords),
        checks=len(held),
        medianCm=round(float(np.median(error)) * 100),
        p85Cm=round(float(np.percentile(error, 85)) * 100),
    )


def build(folder, points, out):
    cloud = np.load(points)
    rows = []
    for f in sorted(
        Path("public/geography/12").glob("115[78]/155[01]/landscape.json.gz")
    ):
        group = json.loads(gzip.decompress(f.read_bytes()))
        for cell in group["cells"]:
            for k, r, _ in cell["buildings"]:
                if int(k[1:]) in sites:
                    item = fit(k, r, cloud, folder)
                    if item:
                        rows.append(item)
    print(len(rows), sum(x["checks"] for x in rows), "held returns")
    out.write_text(
        json.dumps(
            dict(
                origin=origin,
                source="USGS 3DEP PA_Northcentral_B1_2019 with OpenStreetMap outlines (ODbL)",
                roofs=rows,
            ),
            separators=(",", ":"),
        )
        + "\n"
    )


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    for arg in ("folder", "points", "out"):
        ap.add_argument(arg, type=Path)
    build(**vars(ap.parse_args()))
