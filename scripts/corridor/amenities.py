"""Collect mapped public paths, park amenities and named public establishments.

These are geographic observations for rendering only. Public paths never
enter the driving graph. Only retain the identifying fields we display.
"""

import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import re

import osmium as osm
import shapely as sh
from area import read_cells, outline
from landscape import tile, ll


def public(tags):
    return (
        tags.get("access") not in ("private", "no", "permit", "military")
        and tags.get("indoor") != "yes"
        and tags.get("disused") != "yes"
        and tags.get("abandoned") != "yes"
        and tags.get("location") != "underground"
        and tags.get("level", "0") in ("0", "0.0")
    )


def named(key, point, t):
    name = t.get("name", "").strip()
    if not name or len(name) > 105 or re.search(r"[<>@\x00-\x1f]", name):
        return
    shop = t.get("shop")
    category = None
    if shop in {
        "bakery",
        "butcher",
        "books",
        "clothes",
        "deli",
        "florist",
        "convenience",
        "gift",
        "supermarket",
        "bicycle",
        "sports",
        "seafood",
        "shoes",
        "ice_cream",
        "jewelry",
        "art",
        "pastry",
        "coffee",
        "general",
        "confectionery",
        "furniture",
        "boutique",
        "wine",
        "hardware",
        "greengrocer",
    }:
        category = shop
    for field, options in [
        (
            "amenity",
            (
                "pub",
                "cafe",
                "restaurant",
                "ice_cream",
                "fast_food",
                "bar",
                "library",
                "arts_centre",
                "museum",
                "community_centre",
                "theatre",
                "cinema",
                "marketplace",
                "townhall",
                "post_office",
                "fuel",
            ),
        ),
        (
            "tourism",
            (
                "museum",
                "gallery",
                "hotel",
                "motel",
                "hostel",
                "guest_house",
                "aquarium",
                "zoo",
            ),
        ),
    ]:
        if t.get(field) in options:
            category = t[field]
    if category:
        return dict(id=key, point=point, name=name, category=category)


def build(pbfs, area, target):
    keys = read_cells(area)
    bounds = outline(area)
    w, s, e, n = bounds.bounds
    sh.prepare(bounds)
    seen = set()
    cells = defaultdict(lambda: defaultdict(list))
    sizes = Counter()
    dates = set()
    for pbf in pbfs:
        source = (
            osm.FileProcessor(pbf, osm.osm.NODE | osm.osm.WAY)
            .with_locations("sparse_mem_array")
            .with_filter(
                osm.filter.KeyFilter(
                    "tourism",
                    "amenity",
                    "leisure",
                    "highway",
                    "shop",
                    "natural",
                    "landuse",
                )
            )
        )
        dates.add(source.header.get("osmosis_replication_timestamp"))
        for o in source:
            if o.is_node():
                if not w <= o.lon <= e or not s <= o.lat <= n:
                    continue
                cell = tuple(map(int, tile(o.lon, o.lat)))
                if cell not in keys or ("n", o.id) in seen:
                    continue
                t = o.tags
                if not public(t):
                    continue
                key = f"n{o.id}"
                seen.add(("n", o.id))
                point = [o.lon, o.lat]
                place = named(key, point, t)
                if place:
                    cells[cell]["businesses"].append(place)
                    sizes["businesses"] += 1
                kind = None
                if t.get("leisure") == "picnic_table":
                    kind = "picnic_table"
                elif t.get("amenity") in ("bench", "waste_basket", "drinking_water"):
                    kind = t["amenity"]
                if kind:
                    cells[cell]["parkItems"].append([key, point, kind])
                    sizes[kind] += 1
                continue
            if len(o.nodes) < 2 or not o.nodes[0].location.valid():
                continue
            p = o.nodes[0]
            if (
                not (w - 0.08 < p.lon < e + 0.08 and s - 0.08 < p.lat < n + 0.08)
                or ("w", o.id) in seen
            ):
                continue
            t = o.tags
            if not public(t):
                continue
            path = (
                t.get("highway")
                in ("footway", "path", "pedestrian", "cycleway", "steps", "bridleway")
                and t.get("area") != "yes"
                and t.get("footway") not in ("sidewalk", "crossing")
                and t.get("tunnel") not in ("yes", "building_passage")
                and t.get("bridge") != "yes"
            )
            park = t.get("leisure") in (
                "park",
                "garden",
                "playground",
                "pitch",
                "dog_park",
                "golf_course",
            ) or t.get("landuse") in ("grass", "recreation_ground")
            wood = t.get("natural") == "wood" or t.get("landuse") == "forest"
            if not (path or park or wood or t.get("name")):
                continue
            pts = [(v.lon, v.lat) for v in o.nodes if v.location.valid()]
            if len(pts) != len(o.nodes) or not bounds.intersects(sh.LineString(pts)):
                continue
            k = f"w{o.id}"
            seen.add(("w", o.id))
            if path:
                unsealed = t.get("surface") in (
                    "sand",
                    "fine_gravel",
                    "unpaved",
                    "gravel",
                    "ground",
                    "earth",
                    "grass",
                    "dirt",
                    "compacted",
                    "woodchips",
                ) or (
                    not t.get("surface") and t.get("highway") in ("path", "bridleway")
                )
                default = 1.32 if unsealed else 2.2
                width = t.get("width", "")
                width = (
                    float(width)
                    if re.fullmatch(r"[0-9]+(?:\.[0-9]+)?", width)
                    else default
                )
                width = width if 0.6 < width < 5 else default
                # Index unmodified source edges. Keep the way number and
                # index together so adjoining cells can reconnect a path.
                for idx, (a, b) in enumerate(zip(pts, pts[1:])):
                    u, v = tile(*a)
                    x, y = tile(*b)
                    cell = (int((u + x) / 2), int((v + y) / 2))
                    if cell in keys:
                        dst = cells[cell]["trails"]
                        if (
                            dst
                            and dst[-1][0] == o.id
                            and dst[-1][1] + len(dst[-1][2]) - 1 == idx
                        ):
                            dst[-1][2].append(b)
                        else:
                            dst.append(
                                [
                                    o.id,
                                    idx,
                                    [a, b],
                                    dict(
                                        path=True, width=round(width, 2), dirt=unsealed
                                    ),
                                ]
                            )
                sizes["paths"] += 1
            if len(pts) < 4 or pts[0] != pts[-1]:
                continue
            footprint = sh.Polygon(pts)
            if not footprint.is_valid:
                continue
            site = footprint.representative_point()
            cell = tuple(map(int, tile(site.x, site.y)))
            if cell in keys:
                place = named(k, [round(site.x, 7), round(site.y, 7)], t)
                if place and "building" in t:
                    cells[cell]["businesses"].append(place)
                    sizes["businesses"] += 1
            if not (park or wood):
                continue
            left, bottom, right, top = footprint.bounds
            a, b = map(int, tile(left, top))
            c, d = map(int, tile(right, bottom))
            for i in range(a, c + 1):
                for j in range(b, d + 1):
                    if (i, j) not in keys:
                        continue
                    clip = footprint.intersection(sh.box(*ll(i, j + 1), *ll(i + 1, j)))
                    for p in sh.get_parts(clip):
                        if p.geom_type != "Polygon" or p.is_empty or p.interiors:
                            continue
                        ring = [
                            [round(x, 7), round(y, 7)]
                            for x, y in p.exterior.coords[:-1]
                        ]
                        if len(ring) > 2:
                            kind = "woods" if wood else "parks"
                            cells[i, j][kind].append([k, ring])
                            sizes[kind] += 1
    if len(dates) != 1 or None in dates:
        raise ValueError("Different or missing source dates")
    target.write_text(
        json.dumps(
            dict(
                date=dates.pop(),
                counts=sizes,
                cells={f"16/{i}/{j}": row for (i, j), row in cells.items()},
            ),
            separators=(",", ":"),
            ensure_ascii=False,
        )
    )
    print(sizes)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("area", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("pbfs", nargs="+", type=Path)
    build(**vars(parser.parse_args()))
