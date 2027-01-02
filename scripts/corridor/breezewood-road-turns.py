"""Preserve simple OSM turn prohibitions on the incoming road in a staged extract."""

import argparse
from collections import defaultdict
import json
from pathlib import Path

import osmium as osm


def collect(pbf, work):
    source = json.loads((work / "source.json").read_bytes())
    ways = {}
    with (work / "roads.ndjson").open() as f:
        for line in f:
            row = json.loads(line)
            if row["type"] == "way":
                ways[row["id"]] = row["nodes"]
    records = osm.FileProcessor(pbf, osm.osm.RELATION).with_filter(
        osm.filter.TagFilter(("type", "restriction"))
    )
    if (
        records.header.get("osmosis_replication_timestamp")
        != source["timestamp_osm_base"]
    ):
        raise ValueError("Both inputs must use the same OSM snapshot")
    turns = defaultdict(list)
    for relation in records:
        t = dict(relation.tags)
        if t.get("restriction") not in (
            "no_left_turn",
            "no_right_turn",
            "no_straight_on",
        ):
            continue
        if "except" in t or any(key.startswith("restriction:") for key in t):
            continue
        members = {(m.type, m.role): m.ref for m in relation.members}
        if len(relation.members) != 3 or ("n", "via") not in members:
            continue
        before, after = members.get(("w", "from")), members.get(("w", "to"))
        via = members[("n", "via")]
        # A turn through the middle of a way can be direction-dependent.
        if before not in ways or after not in ways:
            continue
        if any(via not in (ways[k][0], ways[k][-1]) for k in (before, after)):
            continue
        turns[before].append(dict(via=via, to=after, relation=relation.id))
    with (work / "roads.ndjson").open() as f, (work / "roads.turns").open("w") as out:
        for line in f:
            row = json.loads(line)
            if row["type"] == "way" and row["id"] in turns:
                row["prohibitedTurns"] = turns[row["id"]]
                line = json.dumps(row, separators=(",", ":")) + "\n"
            out.write(line)
    (work / "roads.turns").replace(work / "roads.ndjson")
    print(sum(map(len, turns.values())), "turn restrictions")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", type=Path)
    parser.add_argument("work", type=Path)
    collect(**vars(parser.parse_args()))
