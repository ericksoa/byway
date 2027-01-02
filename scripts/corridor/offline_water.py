"""Build offline water polygons for California's Monterey to San Luis Obispo route.

Run after offline_roads.mjs, before offline_pack.py. Supply the two matching
Geofabrik extracts (north, then south), the offline road packet directory and
the three route JSON files. All geometry is derived from local inputs.
"""

import argparse
import json
import math
from pathlib import Path

import numpy as np
import osmium as osm
import shapely as sh

# A single metric frame across the extracts keeps buffers and shared edges
# continuous. It is local to the central California coast.
METERS = np.array([111320 * math.cos(math.radians(36)), 111320])
ORIGIN = np.array([-121, 36])


def xy(points):
    return (np.asarray(points) - ORIGIN) * METERS


def polygon_parts(shape):
    if shape.is_empty:
        return
    if shape.geom_type == "Polygon":
        if shape.area >= 1:
            yield shape
    elif hasattr(shape, "geoms"):
        for part in shape.geoms:
            yield from polygon_parts(part)


def coords(line):
    return np.round(np.asarray(line.coords[:-1]) / METERS + ORIGIN, 7).tolist()


def extent(key):
    z, x, y = map(int, key.split("/"))

    def lat(row):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * row / (2**z)))))

    def lon(col):
        return col * 360 / (2**z) - 180

    return sh.box(*xy([[lon(x), lat(y + 1)], [lon(x + 1), lat(y)]]).flat)


def regional_line(way, window):
    if len(way.nodes) < 2:
        return None
    start = way.nodes[0]
    if not start.location.valid() or not (
        window[0] < start.lon < window[2] and window[1] < start.lat < window[3]
    ):
        return None
    points = [(p.lon, p.lat) for p in way.nodes if p.location.valid()]
    return points if len(points) > 1 else None


def extract(pbf, ways, relations, members, window):
    source = (
        osm.FileProcessor(pbf, osm.osm.NODE | osm.osm.WAY | osm.osm.RELATION)
        .with_locations("sparse_mem_array")
        .with_filter(osm.filter.EntityFilter(osm.osm.WAY | osm.osm.RELATION))
        .with_filter(osm.filter.KeyFilter("natural", "waterway", "water", "landuse"))
    )
    date = source.header.get("osmosis_replication_timestamp")
    if not date:
        raise ValueError(f"Missing OSM timestamp for {pbf}")
    needed = set()
    for obj in source:
        tags = obj.tags
        coast = tags.get("natural") == "coastline"
        water = (
            tags.get("natural") == "water"
            or tags.get("waterway") in ("riverbank", "dock")
            or tags.get("landuse") in ("reservoir", "basin")
        )
        if not coast and not water:
            continue
        if obj.is_relation():
            if tags.get("type") == "multipolygon":
                parts = [(m.ref, m.role) for m in obj.members if m.type == "w"]
                relations[obj.id] = parts
                needed.update(k for k, _ in parts)
        elif (line := regional_line(obj, window)) is not None:
            ways[obj.id] = (coast, line)

    # A lake boundary often carries no water tag of its own. Collect the
    # referenced ways in a second pass without retaining every road or parcel.
    source = (
        osm.FileProcessor(pbf, osm.osm.NODE | osm.osm.WAY)
        .with_locations("sparse_mem_array")
        .with_filter(osm.filter.EntityFilter(osm.osm.WAY))
        .with_filter(osm.filter.IdFilter(needed))
    )
    for way in source:
        if (line := regional_line(way, window)) is not None:
            members[way.id] = line
    return date


def polygons(pbfs, inland_bounds=None, coastal_bounds=None):
    window = inland_bounds or coastal_bounds or (-122.5, 34.95, -120.1, 36.91)
    ways, relations, members = {}, {}, {}
    dates = {extract(pbf, ways, relations, members, window) for pbf in pbfs}
    if len(dates) != 1:
        raise ValueError("Use OSM extracts from the same snapshot")
    if inland_bounds:
        sea = sh.Polygon()
    else:
        # Coastline ways keep the land on their left. Join across the state
        # extract seam first. Close only the open mainland line offshore.
        shore = sh.line_merge(
            sh.MultiLineString([xy(line) for coast, line in ways.values() if coast]),
            directed=True,
        )
        mainland = [r for r in sh.get_parts(shore) if not r.is_ring]
        if len(mainland) != 1:
            raise ValueError(
                f"Expected one open mainland coastline, found {len(mainland)}"
            )
        line = mainland[0]
        north, south = line.coords[0], line.coords[-1]
        if north[1] < 0.68 * METERS[1] or south[1] > -0.83 * METERS[1]:
            raise ValueError("Coastline does not reach beyond the route")
        west = -1.93 * METERS[0]
        sea = sh.make_valid(
            sh.Polygon([*line.coords, (west, south[1]), (west, north[1])])
        )
        islands = [
            sh.make_valid(sh.Polygon(r)) for r in sh.get_parts(shore) if r.is_ring
        ]
        sea = sea.difference(sh.union_all(islands)).simplify(0.75)

    inland, used = [], set()
    for parts in relations.values():
        if not parts or not all(k in members for k, _ in parts):
            continue
        edges = [
            sh.LineString(xy(members[k]))
            for k, role in parts
            if role in ("", "outer", "inner")
        ]
        shape = sh.build_area(sh.MultiLineString(edges))
        if not shape.is_empty:
            inland.append(shape)
            used.update(k for k, _ in parts)
    for key, (coast, points) in ways.items():
        if (
            not coast
            and key not in used
            and len(points) >= 4
            and points[0] == points[-1]
        ):
            inland.append(sh.make_valid(sh.Polygon(xy(points))))
    lakes = (
        sh.union_all([g for p in inland for g in polygon_parts(p)])
        .simplify(0.65)
        .difference(sea)
    )
    return sea, lakes, dates.pop()


def build(pbfs, target, routes, area_survey=False, inland_bounds=None, coastal_bounds=None):
    files = sorted(target.glob("12/*/*/roads.json"))
    if not files:
        raise ValueError("Build matching offline road packets first")
    sea, lakes, date = polygons(pbfs, inland_bounds, coastal_bounds)
    area = sh.union_all(
        [extent(f.parent.relative_to(target).as_posix()) for f in files]
    )
    reach = sh.union_all(
        [
            sh.LineString(xy(json.loads(f.read_text())["coordinates"]))
            .simplify(1)
            .buffer(1300)
            for f in routes
        ]
    )
    if area_survey:
        reach = area
    sh.prepare(reach)
    lakes = sh.union_all([p for p in polygon_parts(lakes) if reach.intersects(p)])

    # Reserve at-grade pavement and a small shoulder where source outlines
    # disagree. Water must still pass under bridges and over tunnels.
    wet = sh.union_all([sea, lakes]).intersection(area)
    sh.prepare(wet)
    shoulders = []
    for f in files:
        for rows in json.loads(f.read_text()).values():
            for _, _, points, tags in rows:
                if (
                    len(points) < 2
                    or tags.get("brunnel")
                    or tags.get("bridge")
                    or tags.get("tunnel")
                ):
                    continue
                line = sh.LineString(xy(points))
                width = tags.get("width", 6) / 2 + 2
                if sh.dwithin(wet, line, width):
                    shoulders.append(line.buffer(width, quad_segs=3))
    pavement = sh.union_all(shoulders)
    sea = sea.difference(pavement)
    lakes = lakes.difference(pavement)

    for f in files:
        key = f.parent.relative_to(target).as_posix()
        bounds = extent(key)
        packet = dict(key=key, sea=[], inland=[], islands=[], osmBase=date)
        # Select within 1.3 km, retaining the whole selected outline to the
        # tile edge. Cutting at the search radius would draw a false shore.
        for tag, shape in [("sea", sea), ("inland", lakes)]:
            for poly in polygon_parts(shape.intersection(bounds)):
                if poly.area < 2 or not reach.intersects(poly):
                    continue
                points = coords(poly.exterior)
                if len(points) < 3:
                    continue
                packet[tag].append(points)
                for ring in poly.interiors:
                    if len(ring.coords) >= 4:
                        packet["islands"].append(coords(ring))
        f.with_name("water.json").write_text(
            json.dumps(packet, separators=(",", ":"), allow_nan=False) + "\n"
        )
    print(
        f"{len(files)} water packets from {date}, {len(shoulders)} pavement conflicts resolved"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("north", type=Path)
    parser.add_argument("south", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("routes", type=Path, nargs="+")
    parser.add_argument("--area-survey", action="store_true")
    args = parser.parse_args()
    build([args.north, args.south], args.target, args.routes, args.area_survey)
