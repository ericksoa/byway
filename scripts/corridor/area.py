"""Select whole z16 survey cells touching public routes or study areas.

Route distances use UTM zone 10N. Boundary inputs select cells only and
are not written to the geography database. Bands in the published index
are [tile y, first x, last x] with both ends included.
"""

import argparse
from collections import defaultdict
import json
from pathlib import Path

import numpy as np
from rasterio.warp import transform
import shapely as sh
from shapely.geometry import shape

from landscape import ll


def convert(g, source, target):
    def project(points):
        return np.column_stack(transform(source, target, *points.T))

    return sh.transform(g, project)


def metric(g):
    return convert(g, 4326, 32610)


def cells(g):
    def tile(points):
        x, y = points.T
        return np.column_stack(
            (
                (x + 180) * 65536 / 360,
                (1 - np.arcsinh(np.tan(np.radians(y))) / np.pi) * 32768,
            )
        )

    footprint = sh.transform(convert(g, 32610, 4326), tile)
    sh.prepare(footprint)
    w, n, e, s = map(int, footprint.bounds)
    x, y = np.meshgrid(np.arange(w, e + 1), np.arange(n, s + 1))
    selected = sh.intersects(footprint, sh.box(x, y, x + 1, y + 1))
    return set(zip(x[selected].tolist(), y[selected].tolist()))


def bands(keys):
    rows = []
    for x, y in sorted(keys, key=lambda pt: (pt[1], pt[0])):
        if not rows or rows[-1][0] != y or rows[-1][2] + 1 != x:
            rows.append([y, x, x])
        else:
            rows[-1][2] = x
    return rows


def read_cells(file):
    selection = json.loads(file.read_text())
    if selection["zoom"] != 16:
        raise ValueError("Expected z16 survey cells")
    return {
        (x, y) for y, left, right in selection["bands"] for x in range(left, right + 1)
    }


def outline(file):
    rectangles = []
    for y, left, right in bands(read_cells(file)):
        w, n = ll(left, y)
        e, s = ll(right + 1, y + 1)
        rectangles.append(sh.box(w, s, e, n))
    return sh.union_all(rectangles)


def choose(routes, areas, parks, output):
    # Conservative rounding and 15 m of extra working space at outer
    # edges protect the full statute mile through curved road bends.
    roads = [
        metric(sh.LineString(json.loads(path.read_text())["coordinates"]))
        for path in routes
    ]
    corridor = sh.union_all([line.buffer(1610, quad_segs=48) for line in roads])
    zone = [metric(shape(json.loads(f.read_text())["geometry"])) for f in areas]
    units = defaultdict(list)
    for feature in json.loads(parks.read_text())["features"]:
        name = feature["properties"]["UNITNAME"]
        units[name].append(metric(sh.make_valid(shape(feature["geometry"]))))
    whole = {name: sh.union_all(parts) for name, parts in units.items()}
    selected = {name: unit for name, unit in whole.items() if corridor.intersects(unit)}
    total = sh.union_all([corridor, *zone, *selected.values()])
    keys = cells(total.buffer(15))
    report = dict(
        zoom=16,
        metres=1609.344,
        drives=[f.stem for f in routes],
        regions=[f.stem for f in areas],
        parks=sorted(selected),
        unionKm2=round(total.area / 1e6, 3),
        routeBufferKm2=round(corridor.area / 1e6, 3),
        cells=len(keys),
        bands=bands(keys),
    )
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
    print(
        len(keys),
        "cells",
        len(selected),
        "park labels",
        report["unionKm2"],
        "square kilometres",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--routes", nargs="+", type=Path, required=True)
    parser.add_argument("--areas", nargs="+", type=Path, required=True)
    parser.add_argument("--parks", type=Path, required=True)
    choose(**vars(parser.parse_args()))
