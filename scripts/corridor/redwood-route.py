"""Build the two through routes from a Geofabrik Northern California extract.

Only the mapped approaches, US 101 and optionally CA 254 are eligible.
Run from the project root. See docs/field/redwood-route.md.
"""

import argparse
from collections import defaultdict
import heapq
import json
import math
from pathlib import Path
import re
import osmium as osm

START = 260336116
END = 85689414
CITY = {
    85644947,
    85644955,
    85644921,
    1418441353,
    85644918,
    1418567117,
    417091894,
    133173779,
}
RAMPS = {10252976, 10257712, 10257718, 305169296}
# Markers use a measured station along the drive. A target, if given,
# is a camera direction only. All four wheels stay on the mapped way.
SOUTH = [
    (430, "Lombard Street"),
    (2600, "Presidio Parkway"),
    (5410, "Golden Gate Bridge"),
    (8320, "Marin Headlands"),
    (15860, "Richardson Bay"),
    (27410, "San Rafael"),
    (44110, "Novato"),
    (59120, "Petaluma"),
    (83900, "Santa Rosa"),
    (107500, "Healdsburg"),
    (134940, "Cloverdale"),
    (158860, "Hopland"),
    (180560, "Ukiah"),
    (214420, "Willits Bypass"),
    (240810, "Irvine Lodge Rest Area", "way/86798406"),
    (253320, "Laytonville"),
    (288860, "Leggett"),
    (291080, "Standish-Hickey", "way/829853244"),
    (299120, "South Fork Eel River"),
    (299550, "Confusion Hill approach", "way/1063234774"),
    (312220, "One-Log House", "node/7741691394", [-123.790085, 40.0097909]),
    (313020, "Richardson Grove State Park", "node/358773529"),
    (
        313410,
        "Richardson Grove visitor center",
        "way/965963678",
        [-123.791832, 40.0202641],
    ),
    (321510, "Benbow", "way/829771570"),
    (325000, "Garberville"),
    (335470, "Avenue of the Giants junction", "node/503871388"),
]
MAIN = [
    (340200, "Phillipsville"),
    (352590, "Myers Flat"),
    (360220, "Weott"),
    (364130, "Humboldt Redwoods"),
    (376960, "Pepperwood"),
    (380550, "North junction with CA 254"),
]
AVENUE = [
    (336520, "Avenue of the Giants"),
    (340230, "Phillipsville"),
    (349160, "Hidden Springs approach"),
    (356410, "Myers Flat", "node/5338873921"),
    (358030, "Williams Grove", "way/1271520006"),
    (359900, "Garden Club of America Grove", "way/1271521988"),
    (362665, "Humboldt Redwoods visitor center", "node/4098068259"),
    (365715, "Marin Garden Club Grove", "way/1271538395"),
    (369020, "Founders Grove approach", "node/1795255391"),
    (369585, "Dyerville Overlook", "way/1209175435"),
    (376110, "Redcrest"),
    (378565, "Immortal Tree", "node/5750640922", [-123.9678629, 40.4168713]),
    (382330, "Drury-Chaney grove", "node/5861066289"),
    (386360, "Jordan Road"),
]
NORTH = [
    (389740, "Scotia"),
    (391540, "Rio Dell"),
    (405360, "Fortuna"),
    (409540, "Fernbridge junction", "way/1533420000"),
    (421140, "Humboldt Bay"),
    (429490, "Fort Humboldt", "way/40173198"),
    (431850, "Eureka · Broadway"),
    (433370, "Old Town Eureka"),
]
OSM = "https://www.openstreetmap.org/"


def read(pbf):
    ways = {}
    rules = defaultdict(list)
    forbidden = set()
    fp = (
        osm.FileProcessor(pbf)
        .with_locations("sparse_mem_array")
        .with_filter(
            osm.filter.KeyFilter(
                "ref",
                "restriction",
                "restriction:motor_vehicle",
                "restriction:motorcar",
                "motorcar",
                "motor_vehicle",
                "access",
                "barrier",
                "highway",
            )
        )
    )
    for obj in fp:
        t = obj.tags
        if obj.is_relation():
            restriction = t.get(
                "restriction:motorcar",
                t.get("restriction:motor_vehicle", t.get("restriction")),
            )
            if (
                t.get("type") != "restriction"
                or not restriction
                or {"motorcar", "motor_vehicle", "vehicle"}.intersection(
                    t.get("except", "").split(";")
                )
            ):
                continue
            for member in obj.members:
                if member.role == "from" and member.type == "w" and member.ref in ways:
                    rules[member.ref].append(
                        (
                            obj.id,
                            restriction,
                            [(m.type, m.ref, m.role) for m in obj.members],
                        )
                    )
            continue
        access = t.get(
            "motorcar", t.get("motor_vehicle", t.get("vehicle", t.get("access", "yes")))
        )
        if obj.is_node():
            if access in ("private", "no") or t.get("barrier") in (
                "block",
                "bollard",
                "jersey_barrier",
                "bus_trap",
            ):
                forbidden.add(obj.id)
            continue
        if access not in ("yes", "designated", "permissive") or t.get("area") == "yes":
            continue
        if obj.id not in CITY | RAMPS and not {"US 101", "CA 254"}.intersection(
            t.get("ref", "").split(";")
        ):
            continue
        if t.get("highway") not in (
            "motorway",
            "motorway_link",
            "trunk",
            "primary",
            "secondary",
            "tertiary",
        ):
            continue
        nodes = [(n.ref, n.lon, n.lat) for n in obj.nodes if n.location.valid()]
        if len(nodes) == len(obj.nodes) and len(nodes) > 1:
            ways[obj.id] = (dict(t), nodes)
    return ways, rules, forbidden


def length(a, b):
    return 111195 * math.hypot(
        (a[0] - b[0]) * math.cos((a[1] + b[1]) * math.pi / 360), a[1] - b[1]
    )


def allowed(rules, way, node, following):
    if following == way:
        return True
    for _, kind, members in rules[way]:
        if ("n", node, "via") in members:
            to = ("w", following, "to") in members
            if (kind.startswith("no_") and to) or (kind.startswith("only_") and not to):
                return False
    return True


def solve(ways, rules, forbidden, avenue):
    edges = defaultdict(list)
    points = {}
    for k, (t, ns) in ways.items():
        scenic = "CA 254" in t.get("ref", "").split(";")
        if not avenue and (scenic or k in RAMPS):
            continue
        oneway = t.get(
            "oneway",
            "yes"
            if t["highway"] == "motorway" or t.get("junction") == "roundabout"
            else "",
        )
        for i, x, y in ns:
            points[i] = [x, y]
        for (i, *a), (j, *b) in zip(ns, ns[1:]):
            if i in forbidden or j in forbidden:
                continue
            cost = length(a, b) * (0.1 if scenic else 1)
            if oneway != "-1":
                edges[i].append((j, k, cost))
            if oneway not in ("true", "1", "yes"):
                edges[j].append((i, k, cost))
    queue = [(0, START, 0)]
    costs = {(START, 0): 0}
    pred = {}
    while queue:
        cost, i, k = heapq.heappop(queue)
        if i == END:
            break
        if cost != costs[i, k]:
            continue
        for j, n, w in edges[i]:
            if not allowed(rules, k, i, n) or cost + w >= costs.get((j, n), math.inf):
                continue
            costs[j, n] = cost + w
            pred[j, n] = (i, k)
            heapq.heappush(queue, (cost + w, j, n))
    else:
        raise ValueError("No connected route")
    path = []
    while i != START:
        path.append((i, k))
        i, k = pred[i, k]
    path.append((i, 0))
    path.reverse()
    if len({i for i, k in path}) != len(path):
        raise ValueError("Repeated vertex")
    # Check restricted multi-way movements on the complete ordered route.
    chain = []
    for i, k in path[1:]:
        if not chain or chain[-1] != k:
            chain.append(k)
    for i, k in enumerate(chain):
        for rid, kind, members in rules[k]:
            via = [q for t, q, r in members if t == "w" and r == "via"]
            if (
                not via
                or chain[i + 1 : i + 1 + len(via)] != via
                or i + 1 + len(via) >= len(chain)
            ):
                continue
            to = ("w", chain[i + 1 + len(via)], "to") in members
            if to == kind.startswith("no_"):
                raise ValueError(f"Disallowed movement at relation {rid}")
    if not {595194543, 452573312, 10272807}.issubset(chain) or (
        RAMPS.issubset(chain) != avenue
    ):
        raise ValueError("Required mainline or connector changed")
    return path, points


def build(path, points, ways, avenue, delta):
    coords = [points[i] for i, k in path]
    roads = []
    stations = [0]
    seconds = 0
    for idx, (_, k) in enumerate(path[1:]):
        t = ways[k][0]
        road = {
            "name": t.get("name")
            or ("US 101 north ramp" if k == 305169296 else "Avenue of the Giants ramp")
        }
        if t["highway"].startswith("motorway"):
            road["freeway"] = True
        if not roads or {a: v for a, v in roads[-1].items() if a != "at"} != road:
            roads.append(dict(at=round(stations[-1], 1), **road))
        span = length(coords[idx], coords[idx + 1])
        stations.append(stations[-1] + span)
        m = re.fullmatch(r"(\d+) mph", t.get("maxspeed", ""))
        speed = (
            int(m.group(1))
            if m
            else (30 if k in RAMPS or t["highway"] == "tertiary" else 40)
        )
        seconds += span / (speed * 0.44704)
    distance = round(stations[-1], 1)
    stations = [v * distance / stations[-1] for v in stations]

    def marker(at, name, source=None, target=None):
        from bisect import bisect_right

        j = bisect_right(stations, at)
        w = path[j][1]
        t = (at - stations[j - 1]) / (stations[j] - stations[j - 1])
        point = [
            round((1 - t) * u + t * v, 7) for u, v in zip(coords[j - 1], coords[j])
        ]
        entry = dict(
            at=at, name=name, point=point, way=w, source=OSM + (source or f"way/{w}")
        )
        if target:
            entry.update(lookAt=target, fovDegrees=46)
        return entry

    views = [marker(*row) for row in SOUTH + (AVENUE if avenue else MAIN)]
    views.extend(marker(round(at + delta, 1), *rest) for at, *rest in NORTH)

    def pin(i, name, detail):
        lon, lat = coords[i]
        return dict(name=name, lon=lon, lat=lat, detail=detail)

    return {
        "from": pin(
            0,
            "Bay & Van Ness, San Francisco",
            "Bay Street at Van Ness Avenue, San Francisco, California",
        ),
        "to": pin(
            -1, "Old Town Eureka, CA", "F Street at 2nd Street, Eureka, California"
        ),
        "distance": distance,
        "duration": round(seconds, 1),
        "roads": roads,
        "exits": [],
        "coordinates": coords,
        "drivingSides": [dict(at=0, side="right")],
        "attribution": [
            dict(name="© OpenStreetMap contributors", url=OSM + "copyright")
        ],
        "overlooks": views,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    args.destination.mkdir(parents=True, exist_ok=True)
    ways, rules, forbidden = read(args.pbf)
    first = 0
    for avenue, label in [(False, "redwood-highway"), (True, "redwood-avenue")]:
        path, points = solve(ways, rules, forbidden, avenue)
        total = sum(
            length(points[i], points[j]) for (i, _), (j, _) in zip(path, path[1:])
        )
        if not avenue:
            first = total
        data = build(path, points, ways, avenue, total - first)
        (args.destination / (label + ".json")).write_text(
            json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
        )
        print(
            label,
            len(path) - 1,
            "edges",
            data["distance"],
            "m",
            len(data["overlooks"]),
            "stops",
        )


if __name__ == "__main__":
    main()
