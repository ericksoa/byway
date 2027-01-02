"""Stage Pennsylvania inland hydrography, local elevations and skyline."""

import argparse
from pathlib import Path
import json
import math
import numpy as np
from shapely.geometry import mapping
from concurrent.futures import ThreadPoolExecutor
import offline_water
import relief
from area import outline

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("pbf", "area", "work", "extra", "output"):
        parser.add_argument(name, type=Path)
    parser.add_argument("routes", type=Path, nargs="+")
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    area = outline(args.area)
    (args.work / "window.geojson").write_text(
        json.dumps({"type": "Feature", "geometry": mapping(area)})
    )
    keys = [(i, j) for i in (144, 145) for j in (193, 194)]
    if args.fetch:
        with ThreadPoolExecutor(3) as pool:
            list(pool.map(lambda k: relief.acquire(args.work, k), keys))
    for key in keys:
        relief.publish(args.work, args.output, key)
    offline_water.METERS = np.array([111320 * math.cos(math.radians(40)), 111320])
    offline_water.ORIGIN = np.array([-78.24, 40])
    offline_water.build(
        [args.pbf], args.extra, args.routes, True, area.buffer(0.12).bounds
    )
