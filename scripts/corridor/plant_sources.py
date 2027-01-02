"""Retrieve public source windows for the Central Coast vegetation compiler.

Run after pacific.py. Only the BigTIFF scan lines crossing surveyed cells
are stored, at their original sparse offsets. Do not treat this working
file as coverage elsewhere. Inputs and intermediates stay outside Git.
"""

import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit
import gzip
import json
import struct
import time

import numpy as np
import requests

from coast_forest import quad

BASE = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/"
EVT = "https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2024/LF2024_EVT_CONUS/ImageServer"
LEGEND = "https://landfire.gov/sites/default/files/CSV/2024/LF2024_EVT.csv"


def vegetation(work, bounds=None, *, resolution="600,600"):
    if not (work / "evt.csv").exists():
        r = requests.get(LEGEND, timeout=45)
        r.raise_for_status()
        if not r.text.startswith("VALUE,EVT_NAME,"):
            raise ValueError("Missing EVT legend")
        (work / "evt.csv").write_bytes(r.content)
    if (work / "evt.tif").exists():
        return
    q = requests.get(
        EVT + "/exportImage",
        params=dict(
            f="json",
            bbox=bounds or "-122.02,35.20,-120.6,36.68",
            bboxSR=4326,
            imageSR=4326,
            size=resolution if bounds else "4600,5850",
            pixelType="S16",
            format="tiff",
            adjustAspectRatio="false",
            renderingRule='{"rasterFunction":"None"}',
            interpolation="RSP_NearestNeighbor",
        ),
        timeout=140,
    )
    q.raise_for_status()
    url = q.json()["href"]
    if urlsplit(url).netloc != urlsplit(EVT).netloc:
        raise ValueError("Unexpected LANDFIRE host")
    data = requests.get(url, timeout=140)
    data.raise_for_status()
    (work / "evt.tif").write_bytes(data.content)


def fetch(url, a, b, etag=None):
    headers = {"Range": f"bytes={a}-{b - 1}", "Accept-Encoding": "identity"}
    if etag:
        headers["If-Match"] = etag
    for i in range(4):
        try:
            with requests.get(url, headers=headers, timeout=90, stream=True) as q:
                if q.status_code != 206 or not q.headers["Content-Range"].startswith(
                    f"bytes {a}-{b - 1}/"
                ):
                    raise ValueError(f"Invalid range response {q.status_code}")
                buf = q.content
                if len(buf) != b - a or (etag and q.headers["ETag"] != etag):
                    raise ValueError("Truncated or changed raster")
                return buf, q.headers["ETag"]
        except (ValueError, requests.RequestException):
            if i == 3:
                raise
            time.sleep(1 + i * 2)


def canopy(work, group):
    (a, b), rows = group
    key = quad(a, b)
    target = work / (key + ".tif")
    done = target.with_suffix(".rows")
    if done.exists() and target.exists() and target.with_suffix(".etag").exists():
        if rows.issubset(json.loads(done.read_text())):
            return
    url = BASE + key + ".tif"
    buf, etag = fetch(url, 0, 2**20 + 4096)
    count = struct.unpack_from("<Q", buf, 16)[0]
    if count > 24 or buf[:4] != b"II+\0":
        raise ValueError("Unexpected BigTIFF")
    fields = {
        struct.unpack_from("<H", buf, 24 + i * 20)[0]: struct.unpack_from(
            "<Q", buf, 36 + i * 20
        )[0]
        for i in range(count)
    }
    if fields[256] != 65536 or fields[257] != 65536 or fields[278] != 1:
        raise ValueError("Unexpected height grid")
    offset = np.frombuffer(buf, "<u8", count=65536, offset=fields[273])
    size = np.frombuffer(buf, "<u8", count=65536, offset=fields[279])
    spans = []
    for i in sorted(rows):
        start = int(offset[i * 512])
        stop = int(offset[(i + 1) * 512 - 1] + size[(i + 1) * 512 - 1])
        if not (0 < start < stop < 2**34):
            raise ValueError("Invalid row index")
        if spans and spans[-1][1] == start and stop - spans[-1][0] < 17 * 1024**2:
            spans[-1][1] = stop
        else:
            spans.append([start, stop])
    tmp = target.with_suffix(".part")
    with tmp.open("wb") as f:
        f.write(buf)
        f.truncate(int(offset[-1] + size[-1]))
        for start, stop in spans:
            f.seek(start)
            f.write(fetch(url, start, stop, etag)[0])
    tmp.replace(target)
    target.with_suffix(".etag").write_text(etag)
    done.write_text(json.dumps(sorted(rows)))


def retrieve(work, source, bounds=None):
    groups = defaultdict(set)
    for meta in json.loads((source / "corridors.json").read_text())["chunks"]:
        data = gzip.decompress(
            (source / meta["key"] / "landscape.json.gz").read_bytes()
        )
        for cell in json.loads(data)["cells"]:
            _, x, y = map(int, cell["key"].split("/"))
            groups[x // 128, y // 128].add(y % 128)
    vegetation(work, bounds)
    with ThreadPoolExecutor(3) as pool:
        list(pool.map(lambda item: canopy(work, item), groups.items()))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("source", type=Path)
    parser.add_argument(
        "--bounds",
        help="Optional local LANDFIRE window in WGS84, west,south,east,north",
    )
    retrieve(**vars(parser.parse_args()))
