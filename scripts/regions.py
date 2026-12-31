# /// script
# requires-python = ">=3.10"
# dependencies = ["pyshp==2.3.1", "shapely==2.1.2"]
# ///
"""Rebuild the compact, public-domain Census and Natural Earth driving-region index.

Run uv run scripts/regions.py. Each ring stores differences of coordinates
in units of 0.0001 degrees, with six-bit continuation codes.
"""

import json
import sys
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen

import shapefile
import shapely as geo
from shapely.geometry import box, shape

alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
natural = "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_"
inputs = {
    "states": (
        natural + "10m_admin_1_states_provinces.zip",
        "efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05",
    ),
    "units": (
        natural + "10m_admin_0_map_units.zip",
        "45bebe2aaf8bf42b9daf4428594925bcb11eabd32fe9dc6e0acf681438053eb5",
    ),
    "us_state": (
        "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip",
        "3e81cbb6cf5f60d9b01ef3e730afa14d61ce5f784252a0b33a696135e71447bc",
    ),
}


def records(folder, name):
    url, digest = inputs[name]
    path = folder / (name + ".zip")
    if not path.exists():
        with urlopen(url, timeout=90) as response:
            path.write_bytes(response.read())
    if sha256(path.read_bytes()).hexdigest() != digest:
        raise ValueError(f"Review the new source version of {name} before importing")
    with shapefile.Reader(str(path)) as db:
        yield from db.iterShapeRecords()


def number(i):
    n = 2 * i if i >= 0 else -2 * i - 1
    digits = ""
    while n >= 32:
        digits += alphabet[(n % 32) + 32]
        n >>= 5
    return digits + alphabet[n]


def encode(ring):
    x = y = 0
    parts = []
    for lon, lat in list(ring.coords)[:-1]:
        u, v = round(lon * 10000), round(lat * 10000)
        if (u, v) != (x, y):
            parts.extend([number(u - x), number(v - y)])
            x, y = u, v
    return "".join(parts)


def components(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        yield geometry
    elif hasattr(geometry, "geoms"):
        for item in geometry.geoms:
            yield from components(item)


def row(key, p):
    return [
        key,
        *[round(a * 10000) for a in p.bounds],
        encode(p.exterior),
        *[encode(r) for r in p.interiors],
    ]


def regions(shapes, tolerance):
    # Simplify each shared boundary only once. Quantize to the same grid as
    # the runtime index before computing any shared land or water edges.
    simplified = geo.coverage_simplify(list(shapes.values()), tolerance)
    return dict(zip(shapes, geo.set_precision(simplified, 0.0001)))


def north_america(folder):
    # Census state codes 01–56 include DC. Keep the territories in the
    # world map layer under their own country codes.
    states = regions(
        {
            "US-" + r.record.STUSPS: shape(r.shape.__geo_interface__)
            for r in records(folder, "us_state")
            if int(r.record.STATEFP) <= 56
        },
        0.00025,
    )
    if len(states) != 51:
        raise ValueError("Expected 50 states and the District of Columbia")
    neighbors = regions(
        {
            r.record.iso_3166_2.replace("MX-DIF", "MX-CMX").replace(
                "MX-X01~", "MX"
            ): shape(r.shape.__geo_interface__)
            for r in records(folder, "states")
            if r.record.iso_a2 in ("US", "CA", "MX")
        },
        0.008,
    )
    census = geo.coverage_union_all(list(states.values()))
    previous = geo.coverage_union_all(
        [g for k, g in neighbors.items() if k.startswith("US-")]
    )
    gaps = previous.difference(census)
    for key, poly in neighbors.items():
        if key.startswith("US-"):
            continue
        # A coarser line can put a highway in both countries or leave a
        # sliver on neither side. Match the Census edge in both cases.
        if not geo.intersects(poly, previous) and not geo.intersects(poly, census):
            states[key] = poly
            continue
        shared = poly.boundary.intersection(previous.boundary)
        if not shared.is_empty:
            strip = geo.line_merge(shared).buffer(0.025, quad_segs=2)
            extension = strip.intersection(gaps)
            poly = poly.union(extension)
            gaps = gaps.difference(extension)
        states[key] = poly.difference(census)
    return states


def north_american_cells(folder):
    cells = {}
    for key, geometry in north_america(folder).items():
        parts = list(components(geometry))
        largest = max(parts, key=lambda p: p.area)
        for p in parts:
            if p.area < 0.00001 and p is not largest:
                continue
            # Limit per-position work on detailed shorelines. Clip on the
            # 2-degree cell boundaries already used by the browser lookup.
            west, south, east, north = p.bounds
            for x in range(int(west // 2) * 2, int(east // 2) * 2 + 1, 2):
                for y in range(int(south // 2) * 2, int(north // 2) * 2 + 1, 2):
                    for piece in components(
                        geo.intersection(p, box(x, y, x + 2, y + 2), grid_size=0.0001)
                    ):
                        cells.setdefault((x, y), []).append((key, piece))
    return cells.values()


def polygons(folder):
    # Rounding vertices and clipping at cell edges can introduce thin
    # overlaps. Rebuild each multi-region cell from shared linework.
    for items in north_american_cells(folder):
        if len({key for key, _ in items}) == 1:
            for key, piece in items:
                yield row(key, piece)
            continue
        geoms = [piece for key, piece in items]
        tree = geo.STRtree(geoms)
        shared = geo.union_all(geo.boundary(geoms), grid_size=0.0001)
        by_region = {}
        for face in geo.get_parts(geo.polygonize([shared])):
            ids = tree.query(face.representative_point(), predicate="covered_by")
            if ids.size:
                key = items[min(ids)][0]  # Census entries are first
                by_region.setdefault(key, []).append(face)
        for key, faces in by_region.items():
            for piece in components(geo.coverage_union_all(faces)):
                yield row(key, piece)
    for r in records(folder, "units"):
        key = "UM" if r.record.ADM0_A3 == "UMI" else r.record.ISO_A2_EH
        if len(key) != 2 or key in ("US", "CA", "MX"):
            continue
        geometry = shape(r.shape.__geo_interface__)
        parts = list(components(geometry))
        largest = max(parts, key=lambda p: p.area)
        for p in parts:
            if p.area >= 0.00035 or p is largest:
                yield row(key, p.simplify(0.012, preserve_topology=True))


with TemporaryDirectory() as tmp:
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tmp)
    rows = sorted(polygons(folder))
    out = Path(__file__).resolve().parents[1] / "src" / "region-boundaries.json"
    out.write_text(
        "[\n" + ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows) + "\n]\n"
    )
    print(len(rows), "polygons,", out.stat().st_size, "bytes")
