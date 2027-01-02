"""Check the published coverage against the boundaries and the source rasters."""

import argparse
from collections import Counter
import gzip
import hashlib
import json
from pathlib import Path

import shapely as sh
from shapely.geometry import shape
from area import metric, outline, read_cells


def read(path):
    return json.loads(path.read_bytes())


def verify(boundaries):
    routes = Path("data/corridors")
    public = Path("public/geography")
    file = routes / "central-coast-area.json"
    area = read(file)
    wanted = read_cells(file)
    cover = metric(outline(file))
    shapes = {
        name: metric(shape(read(boundaries / (name + ".geojson"))["geometry"]))
        for name in area["regions"]
    }
    # Recompute a finer buffer using one exact statute mile independently
    # of the working margin used to select the cells.
    shapes["mile"] = sh.union_all(
        [
            metric(sh.LineString(read(routes / (key + ".json"))["coordinates"])).buffer(
                1609.344, quad_segs=104
            )
            for key in area["drives"]
        ]
    )
    parks = read(boundaries / "parks.geojson")["features"]
    identified = set()
    for f in parks:
        name = f["properties"]["UNITNAME"]
        unit = metric(sh.make_valid(shape(f["geometry"])))
        if unit.intersects(shapes["mile"]):
            identified.add(name)
    if not identified.issubset(area["parks"]):
        raise ValueError(f"Unlisted park units {identified.difference(area['parks'])}")
    shapes["parks"] = sh.union_all(
        [
            metric(sh.make_valid(shape(f["geometry"])))
            for f in parks
            if f["properties"]["UNITNAME"] in area["parks"]
        ]
    )
    for key, geometry in shapes.items():
        missing = geometry.difference(cover).area
        print(key, round(missing, 3), "square metres uncovered")
        if missing > 0.01:
            raise ValueError(key)

    def check(directory, key, expected):
        data = (directory / key).read_bytes()
        if hashlib.sha256(data).hexdigest() != expected:
            raise ValueError(f"Digest mismatch for {key}")
        return data

    for base, index, kind in [
        (routes, "index.json", "roads"),
        (public, "corridors.json", "landscape"),
    ]:
        catalog = {row["key"]: row for row in read(base / index)["chunks"]}
        for key, row in catalog.items():
            check(base, key + "/" + kind + ".json.gz", row["sha256"])

    imagery = read(public / "12/coast-photos.json")["tiles"]
    for key, record in imagery.items():
        x, y = map(int, key.split("/"))
        check(
            public, f"12/{x // 2}/{y // 2}/ground-{x % 2}{y % 2}.webp", record["sha256"]
        )

    counts = Counter()
    bounds = {}
    for x, y in sorted({(x >> 4, y >> 4) for x, y in wanted}):
        data = json.loads(
            gzip.decompress((public / f"12/{x}/{y}/landscape.json.gz").read_bytes())
        )
        for cell in data["cells"]:
            _, i, j = map(int, cell["key"].split("/"))
            wanted.remove((i, j))
            photo = f"{i >> 3}/{j >> 3}"
            if data["imagery"]["13/" + photo] != imagery[photo]["sourceSha256"]:
                raise ValueError("Mismatched source photograph " + photo)
            counts["cells"] += 1
            counts["buildings"] += len(cell["buildings"])
            counts["trees"] += len(cell["trees"])
            counts["places"] += len(cell.get("businesses", []))
            counts["amenities"] += len(cell.get("parkItems", []))
            if len(cell["ground"]) != 65**2:
                raise ValueError("Truncated terrain " + cell["key"])
            z = 0
            for index, delta in enumerate(cell["ground"]):
                z += delta
                a, b = index % 65, index // 65
                if a in (0, 64) or b in (0, 64):
                    pt = (i * 64 + a, j * 64 + b)
                    if pt in bounds:
                        if bounds[pt] != z:
                            raise ValueError(f"Terrain crack at {pt}")
                        counts["shared elevations"] += 1
                    bounds[pt] = z
    if wanted:
        raise ValueError(f"{len(wanted)} missing cells")
    print(dict(counts))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("boundaries", type=Path)
    verify(parser.parse_args().boundaries)
