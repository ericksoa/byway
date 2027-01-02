"""Select public OSM road, barrier and building records around supplied public drives."""

from pathlib import Path
import json
import argparse

import osmium as osm
import shapely as sh

from building_relations import simple_buildings


def main(pbf, work, *routes, area=None, visit=None):
    visitor = json.loads(visit.read_text())["visitorAccess"]["way"] if visit else None
    work.mkdir(exist_ok=True, parents=True)
    if area:
        from area import outline

        bounds = outline(area)
    else:
        lines = [
            sh.LineString(json.loads(path.read_text())["coordinates"])
            for path in routes
        ]
        bounds = sh.union_all(lines).buffer(0.00205, quad_segs=4)
    sh.prepare(bounds)
    w, s, e, n = bounds.bounds
    fp = osm.FileProcessor(pbf, osm.osm.NODE | osm.osm.WAY).with_locations(
        "sparse_mem_array"
    )
    keys = "building highway traffic_sign junction:ref exit_to traffic_sign:forward traffic_sign:backward maxspeed advertising man_made lamp_type railway information crossing amenity emergency barrier shop natural"
    fp = fp.with_filter(osm.filter.KeyFilter(*keys.split()))
    meta = dict(
        copyright="© OpenStreetMap contributors, https://www.openstreetmap.org/copyright ODbL 1.0",
        timestamp_osm_base=fp.header.get("osmosis_replication_timestamp"),
    )
    if not meta["timestamp_osm_base"]:
        raise ValueError("Missing source date")
    (work / "source.json").write_text(json.dumps(meta))

    with (
        (work / "roads.ndjson").open("w") as roads,
        (work / "details.ndjson").open("w") as details,
    ):

        def emit(f, entry):
            print(json.dumps(entry, separators=(",", ":")), file=f)

        # An untagged outer way is invisible to the ordinary key filter.
        # The relation scan finishes before the main location index loads.
        for building in simple_buildings(pbf, bounds):
            emit(details, building)

        for o in fp:
            if o.is_node():
                if not (
                    w <= o.lon <= e
                    and s <= o.lat <= n
                    and sh.contains_xy(bounds, o.lon, o.lat)
                ):
                    continue
                if o.tags.get("natural") == "tree":
                    emit(
                        details,
                        [
                            "n" + str(o.id),
                            [o.lon, o.lat],
                            {"height": o.tags.get("height")},
                        ],
                    )
                else:
                    emit(
                        roads,
                        dict(
                            type="node",
                            id=o.id,
                            tags=dict(o.tags),
                            lon=o.lon,
                            lat=o.lat,
                        ),
                    )
                continue
            if len(o.nodes) < 2:
                continue
            p = o.nodes[0]
            if not p.location.valid() or not (
                w - 0.1 < p.lon < e + 0.1 and s - 0.1 < p.lat < n + 0.1
            ):
                continue
            t = o.tags
            road = t.get("highway")
            detail = t.get("building") or t.get("barrier") in (
                "wall",
                "retaining_wall",
                "fence",
                "hedge",
            )
            if not detail and not (
                road
                or "traffic_sign" in t
                or "advertising" in t
                or t.get("man_made") == "gantry"
            ):
                continue
            if (
                road
                in (
                    "footway",
                    "steps",
                    "track",
                    "path",
                    "cycleway",
                    "pedestrian",
                    "bridleway",
                    "construction",
                    "proposed",
                )
                and t.get("footway") != "crossing"
            ):
                continue
            if t.get("location") == "underground" or t.get("building") in (
                "no",
                "construction",
                "ruins",
                "bridge",
            ):
                continue
            if t.get("building") == "roof" and (
                not area or len(o.nodes) < 4 or o.nodes[0].ref != o.nodes[-1].ref
            ):
                continue
            points = [(v.lon, v.lat) for v in o.nodes if v.location.valid()]
            if len(points) != len(o.nodes) or not bounds.intersects(
                sh.LineString(points)
            ):
                continue
            if detail:
                props = {
                    k: t[k]
                    for k in (
                        "height",
                        "building",
                        "building:levels",
                        "barrier",
                        "wall",
                        "material",
                        "fence_type",
                    )
                    if k in t
                }
                emit(details, ["w" + str(o.id), points, props])
            elif (
                (
                    t.get("area") != "yes"
                    or road in ("rest_area", "services", "service_area")
                )
                and t.get("access") not in ("private", "no")
                and t.get("motor_vehicle") not in ("private", "no")
                and t.get("service") != "driveway"
                and (t.get("service") != "parking_aisle" or o.id == visitor)
            ):
                emit(
                    roads,
                    dict(
                        type="way",
                        id=o.id,
                        tags=dict(t),
                        nodes=[v.ref for v in o.nodes],
                        geometry=[dict(lon=x, lat=y) for x, y in points],
                    ),
                )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("pbf", type=Path)
    parser.add_argument("work", type=Path)
    parser.add_argument("routes", nargs="*", type=Path)
    parser.add_argument("--area", type=Path)
    parser.add_argument(
        "--visit",
        type=Path,
        help="Explicit visitor stop with a reviewed customer parking aisle",
    )
    args = parser.parse_args()
    if not args.area and not args.routes:
        parser.error("Supply routes or a study area")
    main(args.pbf, args.work, *args.routes, area=args.area, visit=args.visit)
