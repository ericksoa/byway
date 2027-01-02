"""Read untagged outer ways that inherit their building tags from a relation."""

from collections import Counter

import osmium as osm
import shapely as sh


def simple_buildings(pbf, boundary):
    # This packet format stores one simple ring per feature. Reject holes,
    # split rings and ambiguous membership instead of filling courtyards
    # or inventing joins. Preserve the stable way IDs of disjoint roofs.
    relations = {}
    claims = Counter()
    source = (
        osm.FileProcessor(pbf, osm.osm.RELATION)
        .with_filter(osm.filter.TagFilter(("type", "multipolygon")))
        .with_filter(osm.filter.KeyFilter("building"))
    )
    for relation in source:
        members = [
            m.ref for m in relation.members if m.type == "w" and m.role == "outer"
        ]
        claims.update(members)
        if not members or len(members) != len(relation.members):
            continue
        tags = relation.tags
        if tags["building"] in ("no", "construction", "ruins", "bridge"):
            continue
        if tags.get("location") == "underground":
            continue
        relations[relation.id] = (
            members,
            {
                key: tags[key]
                for key in ("building", "building:levels", "height")
                if key in tags
            },
        )
    ids = {
        member
        for members, _ in relations.values()
        for member in members
        if claims[member] == 1
    }
    if not ids:
        return
    ways = (
        osm.FileProcessor(pbf, osm.osm.NODE | osm.osm.WAY)
        .with_locations("sparse_mem_array")
        .with_filter(osm.filter.EntityFilter(osm.osm.WAY))
        .with_filter(osm.filter.IdFilter(ids))
    )
    rings = {}
    for way in ways:
        if way.tags or len(way.nodes) < 4 or not way.is_closed():
            continue
        if all(n.location.valid() for n in way.nodes):
            rings[way.id] = [(n.lon, n.lat) for n in way.nodes]
    for rid, (members, tags) in relations.items():
        if not all(mid in rings for mid in members):
            continue
        parts = [sh.Polygon(rings[mid]) for mid in members]
        if not sh.MultiPolygon(parts).is_valid:
            continue
        for mid, shape in zip(members, parts):
            if boundary.intersects(shape):
                yield ["w" + str(mid), rings[mid], {**tags, "osmRelation": rid}]
