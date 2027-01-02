"""Audit the two published redwood drives using only checked-in inputs.

Use --base with the pre-install revision to verify preservation after commit.
Counts use the union of selected z16 survey cells, including their margins.
They exclude neighboring cells that just share the same storage packet.
"""

import argparse
import base64
from collections import Counter, defaultdict
import gzip
import hashlib
import json
import math
from pathlib import Path
import subprocess

import numpy as np
import shapely as sh
from PIL import Image

from area import metric, outline, read_cells

ROADS = Path("data/corridors")
LAND = Path("public/geography")
INDEX = ROADS / "redwood-area.json"
DRIVES = ["redwood-highway", "redwood-avenue"]
MILE = 1609.344


def check(condition, message):
    if not condition:
        raise ValueError(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(file):
    return json.loads(file.read_bytes())


def git(*args):
    return subprocess.check_output(["git", *args])


def strips(wanted):
    area = read(INDEX)
    check(
        area["drives"] == DRIVES and area["metres"] == MILE,
        "Unexpected routes or radius",
    )
    check(
        area["cells"] == len(wanted) == sum(b - a + 1 for _, a, b in area["bands"]),
        "Missing or overlapping bands",
    )
    # Densify the edges of the published z16 footprint before projecting
    # to zone 10N. The polygonal arcs of a conventional buffer cut across
    # the circle. Enlarge the radius so even the chords cover a full mile.
    cover = metric(sh.segmentize(outline(INDEX), 0.001))
    radius = MILE / math.cos(math.pi / (4 * 256))
    result = {}
    for drive in DRIVES:
        line = metric(sh.LineString(read(ROADS / f"{drive}.json")["coordinates"]))
        zone = line.buffer(radius, quad_segs=256)
        missing = zone.difference(cover).area
        check(missing < 0.01, f"{drive} missing {missing:.3f} square metres")
        result[drive] = {
            "uncoveredM2": round(missing, 4),
            "testedKm2": round(zone.area / 1e6, 3),
        }
    return result


def superset(new, old):
    if isinstance(old, dict):
        return isinstance(new, dict) and all(
            k in new and superset(new[k], v) for k, v in old.items()
        )
    return old == new


def catalog(base, file, kind, selected, stats, adjacent=()):
    current = read(file)
    source = json.loads(git("show", f"{base}:{file}"))
    rows = {r["key"]: r for r in current["chunks"]}
    before = {r["key"]: r for r in source["chunks"]}
    check(len(rows) == len(current["chunks"]), f"Duplicate keys in {file}")
    check(before.keys() <= rows.keys(), f"Lost {kind} packet")
    if kind == "roads":
        check(set(source["routes"] + DRIVES) <= set(current["routes"]), "Missing route")
    stats[kind + "CatalogSHA256"] = digest(file.read_bytes())
    stats[kind + "PacketsHashed"] = len(rows)
    stats[kind + "PacketsAdded"] = len(rows) - len(before)
    for key, row in rows.items():
        file_path = file.parent / key / f"{kind}.json.gz"
        data = file_path.read_bytes()
        check(digest(data) == row["sha256"], f"Digest mismatch {file_path}")
        prior = before.get(key)
        if prior:
            check(
                all(lo <= old for lo, old in zip(row["bbox"][:2], prior["bbox"][:2]))
                and all(
                    hi >= old for hi, old in zip(row["bbox"][2:], prior["bbox"][2:])
                ),
                f"Shrunk {key}",
            )
            if prior == row:
                stats[kind + "PacketsUnchanged"] += 1
        if kind == "landscape" and key not in selected:
            check(prior == row, f"Unexpected change outside landscape area {key}")
            if key not in adjacent:
                continue
        if kind == "roads" and prior == row:
            continue
        packet = json.loads(gzip.decompress(data))
        check(packet["key"] == key, f"Wrong storage key {file_path}")
        old = None
        if prior and prior != row:
            raw = git("show", f"{base}:{file_path}")
            check(digest(raw) == prior["sha256"], f"Base hash mismatch {key}")
            old = json.loads(gzip.decompress(raw))
            check(
                packet["osm3s"]["timestamp_osm_base"]
                == old["osm3s"]["timestamp_osm_base"],
                f"Mixed snapshots {key}",
            )
            stats[kind + "PacketsMerged"] += 1
        if kind == "roads":
            elements = {(t["type"], t["id"]): t for t in packet["elements"]}
            check(
                len(elements) == row["count"] == len(packet["elements"]),
                f"Road count {key}",
            )
            for element in old["elements"] if old else []:
                idx = (element["type"], element["id"])
                check(
                    idx in elements and superset(elements[idx], element),
                    f"Lost road information {idx} in {key}",
                )
                stats["priorRoadElementsRetained"] += 1
                if elements[idx] != element:
                    stats["priorRoadElementsEnriched"] += 1
        else:
            check(len(packet["cells"]) == row["cells"], f"Landscape count {key}")
        yield packet, old


def imagery(wanted):
    tiles = read(LAND / "12/redwood-photos.json")
    photos = tiles["tiles"]
    check(
        set(photos) == {f"{x >> 3}/{y >> 3}" for x, y in wanted},
        "Unexpected photo coverage",
    )
    for key, meta in photos.items():
        x, y = map(int, key.split("/"))
        path = LAND / f"12/{x // 2}/{y // 2}/ground-{x % 2}{y % 2}.webp"
        payload = path.read_bytes()
        check(
            digest(payload) == meta["sha256"] and len(payload) == meta["bytes"],
            f"Photograph {key}",
        )
        with Image.open(path) as img:
            check(
                img.format == "WEBP" and img.size == (tiles["size"],) * 2,
                f"Photo dimensions {key}",
            )
            img.verify()
    return photos


def cell_id(cell):
    zoom, i, j = map(int, cell["key"].split("/"))
    check(zoom == 16, cell["key"])
    return i, j


def heights(cells, wanted):
    # Compare actual decoded decimetres, including diagonally shared corners.
    borders = {}
    seams = Counter()
    for pos, cell in cells:
        check(len(cell["ground"]) == 65**2, "Truncated grid " + cell["key"])
        grid = np.cumsum(cell["ground"], dtype=np.int32).reshape(65, 65)
        borders[pos] = (
            grid[:, 0].copy(),
            grid[:, -1].copy(),
            grid[0, :].copy(),
            grid[-1, :].copy(),
        )
    for (x, y), (_, east, _, south) in borders.items():
        for dx, slot, offset in [(-1, 1, 0), (1, 0, -1)]:
            pt = (x + dx, y + 1)
            if pt in borders and ((x, y) in wanted or pt in wanted):
                check(
                    south[offset] == borders[pt][slot][0],
                    f"Unmatched corner {(x, y)} / {pt}",
                )
                seams["diagonalCornerPairs"] += 1
        for pt, line, edge in [((x + 1, y), east, 0), ((x, y + 1), south, 2)]:
            if pt not in borders:
                continue
            k = (x, y) in wanted
            q = pt in wanted
            if not (q or k):
                continue
            delta = np.abs(line - borders[pt][edge])
            label = "drives" if q and k else "neighbor"
            seams[label + "Pairs"] += 1
            seams[label + "Samples"] += len(delta)
            if np.any(delta):
                seams[label + "Errors"] += int(np.count_nonzero(delta))
                seams[label + "MaxDecimetres"] = max(
                    seams[label + "MaxDecimetres"], int(delta.max())
                )
    return seams


def verify(revision):
    base = git("rev-parse", "--verify", revision + "^{commit}").decode().strip()
    wanted = read_cells(INDEX)
    keys = {f"12/{x >> 4}/{y >> 4}" for x, y in wanted}
    result = {"base": base, "coverage": strips(wanted)}
    stats = Counter()
    photos = imagery(wanted)
    stats["photos"] = len(photos)
    for packet, _ in catalog(base, ROADS / "index.json", "roads", keys, stats):
        for el in packet["elements"]:
            stats["changedPackets_" + el["type"]] += 1
    # Index actual offline runs, since having a route in the traffic
    # catalog does not prove it can be drawn from the neighboring cells.
    edges = {}
    for drive in DRIVES:
        coords = list(map(tuple, read(ROADS / f"{drive}.json")["coordinates"]))
        edges[drive] = set(zip(coords, coords[1:]))
    starts = set.union(*({a for a, b in path} for path in edges.values()))
    found = set()
    fringe = {
        (x + dx, y + dy) for x, y in wanted for dx in (-1, 0, 1) for dy in (-1, 0, 1)
    } - wanted
    adjacent = {f"12/{x >> 4}/{y >> 4}" for x, y in fringe}
    seen = set()
    ids = defaultdict(set)
    counts = Counter()
    communities = Counter()
    selected_packets = set()

    def survey():
        for data, old in catalog(
            base, LAND / "corridors.json", "landscape", keys, stats, adjacent
        ):
            key = data["key"]
            if key not in keys:
                for c in data["cells"]:
                    pos = cell_id(c)
                    if pos in fringe:
                        yield pos, c
                continue
            selected_packets.add(key)
            check(
                len(base64.b64decode(data["relief"], validate=True)) == 131072,
                f"Missing relief {key}",
            )
            check(data["water"]["key"] == key, f"Missing water {key}")
            rows = {cell_id(c): c for c in data["cells"]}
            check(len(rows) == len(data["cells"]), f"Duplicate cell in {key}")
            if old:
                for c in old["cells"]:
                    pos = cell_id(c)
                    check(pos in rows, "Dropped " + c["key"])
                    if pos not in wanted:
                        check(c == rows[pos], "Edited " + c["key"])
                        stats["priorCellsUnchanged"] += 1
                    else:
                        stats["priorCellsRefreshed"] += 1
            for pos, c in rows.items():
                x, y = pos
                check(key == f"12/{x >> 4}/{y >> 4}", f"Misplaced {pos}")
                yield pos, c
                if pos not in wanted:
                    stats["excludedNeighborCells"] += 1
                    continue
                seen.add(pos)
                photo = f"{x >> 3}/{y >> 3}"
                check(
                    data["imagery"]["13/" + photo] == photos[photo]["sourceSha256"],
                    f"Source mismatch {photo}",
                )
                for attr, size in [
                    ("cover", 4096),
                    ("habitat", 256),
                    ("canopyGrid", 4096),
                ]:
                    check(
                        len(base64.b64decode(c[attr], validate=True)) == size,
                        f"{attr} at {pos}",
                    )
                counts["cells"] += 1
                for ref, _, props in c["buildings"]:
                    counts["buildingRecords"] += 1
                    ids["buildings"].add(ref)
                    for tag in (
                        "height",
                        "levels",
                        "roofColor",
                        "roofSurvey",
                        "osmRelation",
                        "use",
                    ):
                        if props.get(tag):
                            ids["buildings_" + tag].add(ref)
                    if props.get("height") or props.get("levels"):
                        ids["buildings_heightOrLevels"].add(ref)
                for item in c["trees"]:
                    if len(item) == 4:
                        communities[item[3]] += 1
                        counts["canopyPeaks"] += 1
                    else:
                        counts["mappedTreeRecords"] += 1
                        ids["mappedTrees"].add(item[4])
                for field in ("parks", "parkItems", "woods", "barriers"):
                    for item in c.get(field, []):
                        ids[field].add(item[0])
                for field in ("businesses", "spans"):
                    for item in c.get(field, []):
                        counts[field + "Records"] += 1
                        ids[field].add(item["id"])
                for field in ("offlineRoads", "trails"):
                    runs = c[field] if field == "offlineRoads" else c.get(field, [])
                    if runs:
                        counts[field + "Cells"] += 1
                    for way, start, points, props in runs:
                        check(len(points) >= 2, f"Empty {field} in {pos}")
                        if field == "offlineRoads":
                            line = list(map(tuple, points))
                            for a, b in zip(line, line[1:]):
                                if a in starts:
                                    found.add((a, b))
                                if b in starts and not props.get("oneway"):
                                    found.add((b, a))
                        counts[field + "Runs"] += 1
                        ids[field + "Ways"].add(way)
                        ids[field + "Edges"].update(
                            (way, start + i) for i in range(len(points) - 1)
                        )

    seams = heights(survey(), wanted)
    check(
        seen == wanted and selected_packets == keys,
        f"Missing {len(wanted - seen)} selected cells",
    )
    for drive, path in edges.items():
        result["coverage"][drive]["routeEdges"] = len(path)
        result["coverage"][drive]["missingOfflineEdges"] = len(path - found)
    counts["terrainValues"] = len(seen) * 65**2
    counts["landscapePackets"] = len(keys)
    result.update(
        counts=counts,
        unique={k: len(v) for k, v in ids.items()},
        peaksByClass=communities,
        catalogs=stats,
        elevation=seams,
    )
    print(json.dumps(result, indent=2, sort_keys=True), flush=True)
    check(
        not seams["drivesErrors"] and not seams["neighborErrors"],
        "Inconsistent elevations",
    )
    for drive, path in edges.items():
        check(
            not path - found, f"Missing offline {drive} edges: {list(path - found)[:2]}"
        )
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--base", default="HEAD", help="Git revision before installing this corridor"
    )
    verify(parser.parse_args().base)
