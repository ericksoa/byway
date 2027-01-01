# /// script
# requires-python = ">=3.10"
# dependencies = ["pyshp==2.3.1", "shapely==2.1.2"]
# ///
"""uv run scripts/border-drives.py [download directory]

Select short, continuous road lines across shared land boundaries. Natural
Earth is a generalized public-domain atlas. These lines are search seeds
and historical illustrations, never evidence of a passable border.
"""

from collections import defaultdict
from hashlib import sha256
import json
from math import cos, radians
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import shapefile
import shapely as geo
from shapely.affinity import scale
from shapely.geometry import shape
from shapely.ops import substring

BASE = "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_"
SOURCES = {
    "units": (
        "admin_0_map_units",
        "45bebe2aaf8bf42b9daf4428594925bcb11eabd32fe9dc6e0acf681438053eb5",
    ),
    "boundaries": (
        "admin_0_boundary_lines_land",
        "16ead035f539c8b6c23650c5845d86ad3556553e7456bdf9b4730210f26aacbe",
    ),
    "roads": (
        "roads",
        "880b235383a1e1ccf33f4ea6f82b6755a2ffbce07e3974e412b43e88fe954ae9",
    ),
}
CLASSES = ("Major Highway", "Secondary Highway", "Road", "Unknown")


def records(folder, name):
    filename, digest = SOURCES[name]
    path = folder / (name + ".zip")
    if not path.exists():
        with urlopen(BASE + filename + ".zip", timeout=90) as response:
            path.write_bytes(response.read())
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Review the new source version of {name} before importing")
    with shapefile.Reader(str(path)) as db:
        yield from db.iterShapeRecords()


def sections(line, boundary, a, b, land):
    # Keep vertices on both sides from one original road feature. Never
    # connect independent endpoints with a straight line across the border.
    for point in geo.get_parts(line.intersection(boundary)):
        if (
            point.geom_type != "Point"
            or not land.query(point, predicate="dwithin", distance=1e-5).size
        ):
            continue
        k = cos(radians(point.y))
        local = scale(line, xfact=k, origin=point)
        d = local.project(point)
        span = 0.072  # approx. 8 km in each direction
        clipped = substring(local, max(0, d - span), min(local.length, d + span))
        if min(d, local.length - d) < 0.007 or clipped.length < 0.035:
            continue
        road = scale(clipped, xfact=1 / k, origin=point)
        if road.intersection(boundary).geom_type != "Point":
            continue
        if b.contains(road.boundary.geoms[0]):
            road = geo.reverse(road)
        if not (
            a.contains(road.boundary.geoms[0]) and b.contains(road.boundary.geoms[1])
        ):
            continue
        yield road, clipped.length


def build(folder):
    parts = defaultdict(list)
    for unit in records(folder, "units"):
        code = unit.record.ISO_A2_EH
        if len(code) == 2 and code != "XD":
            parts[code].append(shape(unit.shape.__geo_interface__))
    names = sorted(parts)
    countries = [geo.union_all(parts[key]) for key in names]
    geo.prepare(countries)
    adjacent = geo.STRtree(countries)
    # Exclude disputed borders, lines of control and water-only joins.
    land = geo.STRtree(
        [
            shape(r.shape.__geo_interface__)
            for r in records(folder, "boundaries")
            if r.record.FEATURECLA == "International boundary (verify)"
            and r.record.TYPE == "Land"
        ]
    )
    roads, metadata = [], []
    for item in records(folder, "roads"):
        r = item.record
        if r.featurecla != "Road" or r.type not in CLASSES or r.ignore or r.question:
            continue
        for part in geo.get_parts(shape(item.shape.__geo_interface__)):
            roads.append(part)
            metadata.append(r)
    tree = geo.STRtree(roads)
    out = {}
    for i, a in enumerate(countries):
        for j in adjacent.query(a, predicate="intersects"):
            if i >= j:
                continue
            b = countries[j]
            boundary = a.boundary.intersection(b.boundary)
            if not boundary.length:
                continue
            choices = []
            for ix in tree.query(boundary, predicate="intersects"):
                r = metadata[ix]
                for road, length in sections(roads[ix], boundary, a, b, land):
                    points = [[round(x, 5), round(y, 5)] for x, y in road.coords]
                    ref = r.label or r.routeraw
                    if ref.startswith("_"):
                        ref = ""
                    score = (
                        CLASSES.index(r.type),
                        not ref,
                        -round(length, 3),
                        -len(points),
                        r.oid,
                    )
                    choices.append((score, {"row": r.oid, "ref": ref, "line": points}))
            if choices:
                out[names[i] + names[j]] = [
                    v for _, v in sorted(choices, key=lambda x: x[0])[:3]
                ]
    return out


with TemporaryDirectory() as tmp:
    catalog = build(Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tmp))
    output = Path(__file__).resolve().parents[1] / "data" / "border-drives.json"
    output.write_text(
        "{\n"
        + ",\n".join(
            f'"{k}":' + json.dumps(catalog[k], separators=(",", ":"))
            for k in sorted(catalog)
        )
        + "\n}\n"
    )
    print(len(catalog), "pairs,", output.stat().st_size, "bytes")
