"""Collect the public 3DEP observations underlying Breezewood's detailed models.

Coordinates in the local array are east, south, absolute height, return
classification and EPT level. Store raw data outside the application.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path

import laspy
import numpy as np
import requests

ROOT = "https://usgs-lidar-public.s3.us-west-2.amazonaws.com/PA_Northcentral_B1_2019"


def collect(work, fetch):
    cache = work / "laz"
    cache.mkdir(parents=True, exist_ok=True)

    def get(name):
        p = cache / name
        if p.is_file():
            return p
        if not fetch:
            raise FileNotFoundError(p)
        folder = (
            ""
            if name == "ept.json"
            else "ept-hierarchy/"
            if name.endswith(".json")
            else "ept-data/"
        )
        r = requests.get(f"{ROOT}/{folder}{name}", timeout=60)
        r.raise_for_status()
        if name.endswith(".json"):
            r.json()
        elif r.content[:4] != b"LASF":
            raise ValueError(name)
        p.write_bytes(r.content)
        return p

    raw = json.loads(get("ept.json").read_bytes())
    ox, oy, oz, ex, _, _ = raw["bounds"]
    c = math.cos(math.radians(39.9995))
    x = -78.237 * 111319.49079327358
    y = 6378137 * math.asinh(math.tan(math.radians(39.9995)))
    table = json.loads(get("0-0-0-0.json").read_bytes())
    jobs = []
    for depth in range(14):
        side = (ex - ox) / (2**depth)

        def cells(low, high, origin, width=side):
            return range(
                math.floor((low - origin) / width),
                math.floor((high - origin) / width) + 1,
            )

        for i in cells(x - 560 / c, x + 590 / c, ox):
            for j in cells(y - 330 / c, y + 320 / c, oy):
                for k in cells(280, 480, oz):
                    key = f"{depth}-{i}-{j}-{k}"
                    if table.get(key) == -1:
                        table.update(json.loads(get(key + ".json").read_bytes()))
                    if table.get(key, 0) > 0:
                        jobs.append(key)

    def read(key):
        a = laspy.read(get(key + ".laz"), laz_backend=laspy.LazBackend.Lazrs)
        if len(a.points) != table[key]:
            raise ValueError("Truncated laser tile " + key)
        q = np.column_stack(
            [
                (np.asarray(a.x) - x) * c,
                (y - np.asarray(a.y)) * c,
                np.asarray(a.z),
                np.asarray(a.classification),
                np.full(len(a.x), int(key.split("-")[0])),
            ]
        ).astype("f")
        return q[(np.abs(q[:, 0]) < 596) & (np.abs(q[:, 1]) < 340)]

    with ThreadPoolExecutor(4) as pool:
        points = np.concatenate(list(pool.map(read, jobs)))
    print(len(jobs), "tiles", len(points), "observations")
    np.save(work / "strip.npy", points)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("work", type=Path)
    parser.add_argument("--fetch", action="store_true")
    collect(**vars(parser.parse_args()))
