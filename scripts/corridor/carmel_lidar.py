"""Stage a public USGS point cloud for a regional roof fit.

The EPT grid is Web Mercator. Each selected footprint requests an 11 m
context and the range of elevations around its 3DEP ground. Keep raw
returns and working directories out of the published packets.
"""

import argparse
import collections
import json
from pathlib import Path
import time
import concurrent.futures as cf

import laspy
import numpy as np
import requests
from shapely.geometry import Polygon, shape
import shapely as sh
from scipy.spatial import cKDTree

from pacific import raster, sample
from landscape import tile


def select(work, areas):
    zones = [shape(json.loads(path.read_bytes())["geometry"]) for path in areas]
    for zone in zones:
        sh.prepare(zone)
    selected = []
    with (work / "details.ndjson").open() as lines:
        for line in lines:
            key, points, tags = json.loads(line)
            if "building" not in tags or len(points) < 4 or points[0] != points[-1]:
                continue
            poly = Polygon(points)
            overlaps = [i for i, zone in enumerate(zones) if poly.intersects(zone)]
            if overlaps:
                selected.append([key, points, tags, overlaps])
    return selected


base = "https://usgs-lidar-public.s3.us-west-2.amazonaws.com/CA_FEMA_Z4_B1_2018"


def grab(k):
    kind = (
        ""
        if k == "ept.json"
        else "ept-hierarchy/"
        if k.endswith(".json")
        else "ept-data/"
    )
    p = shots / k
    if p.exists():
        return p
    if not args.fetch:
        raise FileNotFoundError(p)
    for i in range(4):
        try:
            a = requests.get(base + "/" + kind + k, timeout=50)
            a.raise_for_status()
            if k.endswith(".laz"):
                assert a.content[:4] == b"LASF"
            else:
                a.json()
            p.write_bytes(a.content)
            return p
        except Exception:
            if i == 3:
                raise
            time.sleep(1 + 2 * i)
    return None


def merc(lon, lat):
    return 6378137 * np.radians(lon), 6378137 * np.arcsinh(np.tan(np.radians(lat)))


def jobs():
    items = collections.defaultdict(list)
    for k, ring, tags, areas in json.loads((d / "subset.json").read_text()):
        p = Polygon(ring)
        if not p.is_valid:
            continue
        x, y = p.centroid.coords[0]
        i, j = [int(a) // 8 for a in tile(x, y)]
        items[i, j].append((k, p.bounds, x, y, areas))
    bounds = {}
    for (i, j), rows in items.items():
        x, y = np.array([(x, y) for _, _, x, y, _ in rows]).T
        heights = sample(raster(args.work, i, j, False), x, y)
        for ht, (k, (w, s, e, n), x, y, areas) in zip(heights, rows):
            a, b = merc(w, s)
            c, f = merc(e, n)
            bounds[k] = [
                float(a - 11),
                float(b - 11),
                float(ht - 16),
                float(c + 11),
                float(f + 11),
                float(ht + 42),
            ]
    (d / "radar.json").write_text(json.dumps(bounds))
    left = np.array(list(bounds.values()))[:, :3]
    right = np.array(list(bounds.values()))[:, 3:]
    o = np.array(raw["bounds"][:3])
    span = np.array(raw["bounds"][3:]) - o
    notes = collections.defaultdict(list)
    table = json.loads(grab("0-0-0-0.json").read_text())
    jobs = {}
    for depth in range(6, 11):
        side = span / (1 << depth)
        lo = np.floor((left - o) / side).astype(int)
        hi = np.floor((right - o) / side).astype(int)
        allkeys = collections.defaultdict(list)
        for key, first, h in zip(bounds, lo, hi):
            for i in range(first[0], h[0] + 1):
                for j in range(first[1], h[1] + 1):
                    for a in range(first[2], h[2] + 1):
                        allkeys[f"{depth}-{i}-{j}-{a}"].append(key)
        for nm in sorted(allkeys):
            if table.get(nm) == -1:
                p = grab(nm + ".json")
                if p:
                    table.update(json.loads(p.read_bytes()))
            if table.get(nm, 0) > 0:
                jobs[nm] = table[nm]
                for k in allkeys[nm]:
                    notes[k].append(nm)
        print(depth, len(jobs), sum(jobs.values()), flush=True)
    (d / "jobs.json").write_text(json.dumps(notes))
    return jobs


def scan(k):
    pts = laspy.read(d / "laz" / (k + ".laz"), laz_backend=laspy.LazBackend.Lazrs)
    box = np.array([bounds[id] for id in byTile[k]])
    x = (box[:, 0] + box[:, 3]) / 2
    y = (box[:, 1] + box[:, 4]) / 2
    coords = np.column_stack((np.array(pts.x), np.array(pts.y)))
    tree = cKDTree(coords)
    radius = np.minimum(175, np.hypot(box[:, 3] - box[:, 0], box[:, 4] - box[:, 1]) / 2)
    picks = tree.query_ball_point(np.stack([x, y], axis=1), radius)
    Z = np.asarray(pts.z)
    cls = np.asarray(pts.classification)
    single = np.asarray(pts.number_of_returns) == 1
    out = []
    for j, ids in enumerate(picks):
        if not ids:
            continue
        indices = np.array(ids)
        dif = coords[indices] - [x[j], y[j]]
        within = (np.abs(dif) < (box[j, 3:5] - box[j, 0:2]) / 2).all(axis=1)
        valid = indices[within]
        flags = np.where(
            cls[valid] == 2, 2, np.where((cls[valid] == 1) & single[valid], 1, 0)
        )
        take = flags > 0
        if take.any():
            valid = valid[take]
            out.append(
                (
                    byTile[k][j],
                    np.column_stack(
                        [
                            dif[within][take],
                            Z[valid],
                            flags[take],
                            np.full(len(valid), int(k.split("-")[0])),
                        ]
                    ).astype("f"),
                )
            )
    return out


def go():
    groups = collections.defaultdict(list)
    with cf.ThreadPoolExecutor(4) as t:
        for i, batch in enumerate(t.map(scan, sorted(byTile))):
            if i % 250 == 0:
                print(i, flush=True)
            for id, data in batch:
                groups[id].append(data)
    print("saving", len(groups), flush=True)
    np.savez(d / "profiles.npz", **{k: np.concatenate(a) for k, a in groups.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("inputs", type=Path)
    parser.add_argument("areas", nargs="+", type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument(
        "--collection",
        choices=["CA_FEMA_Z4_B1_2018", "PA_Northcentral_B1_2019"],
        default="CA_FEMA_Z4_B1_2018",
    )
    args = parser.parse_args()
    base = base.rsplit("/", 1)[0] + "/" + args.collection
    d = args.inputs
    shots = d / "laz"
    shots.mkdir(exist_ok=True, parents=True)
    raw = json.loads(grab("ept.json").read_text())
    selected = select(args.work, args.areas)
    if not selected:
        raise ValueError("No buildings found")
    (d / "subset.json").write_text(json.dumps(selected))
    files = jobs()
    print(len(files), "tiles", sum(files.values()), "samples", flush=True)
    with cf.ThreadPoolExecutor(4) as pool:
        list(pool.map(grab, [k + ".laz" for k in files]))
    byTile = collections.defaultdict(list)
    items = json.loads((d / "jobs.json").read_text())
    bounds = json.loads((d / "radar.json").read_text())
    for id, tiles in items.items():
        for key in tiles:
            byTile[key].append(id)
    go()
