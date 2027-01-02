"""Join public road and water cutouts to the verified landscape packets.

Embed a coarse relief tile for the sloping ground beyond the street-level
survey. Matching XYZ pixel centers allow the normal elevation sampler to use
the same grid even when the public tile service is unavailable.
"""

import argparse
import base64
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
from scipy import ndimage
import rasterio

from landscape import dem, ll


def relief(work, key, fetch):
    zoom, x, y = map(int, key.split("/"))
    if zoom != 12:
        raise ValueError(key)
    tile = work / f"ridge-{x}-{y}.tif"
    if tile.exists():
        data = json.loads(tile.with_suffix(".meta").read_text())
        if hashlib.sha256(tile.read_bytes()).hexdigest() != data["sha256"]:
            raise ValueError("Invalid skyline data for " + key)
        with rasterio.open(tile) as r:
            if r.shape != (256, 256) or r.crs.to_epsg() != 3857:
                raise ValueError(key)
            z = r.read(1)
    else:
        offsets = (np.arange(256) + 0.5) / 16
        lon, lat = ll(*np.meshgrid(16 * x + offsets, 16 * y + offsets))
        z = np.zeros_like(lon)
        for w in np.unique(np.floor(lon).astype(int)):
            for n in np.unique(np.ceil(lat).astype(int)):
                hit = (np.floor(lon) == w) & (np.ceil(lat) == n)
                if not hit.any():
                    continue
                raster = dem(work, f"n{n:02d}w{abs(w):03d}", fetch)
                u, v = ~raster.transform * (lon[hit], lat[hit])
                i, j = int(u.min()) - 1, int(v.min()) - 1
                data = raster.read(
                    1, window=((j, int(v.max()) + 2), (i, int(u.max()) + 2))
                )
                z[hit] = ndimage.map_coordinates(
                    data, [v - j - 0.5, u - i - 0.5], order=1
                )
    z = np.where(np.isfinite(z) & (z > -80) & (z < 3200), z, 0)
    h = np.rint(z * 10).astype("<i2")
    return base64.b64encode(
        np.diff(h.ravel(), prepend=np.int16(0)).astype("<i2").tobytes()
    ).decode()


def pack(work, source, extra, target, fetch, details=None, roofs=None, colors=False):
    if colors:
        from roof_fit import color
    places = json.loads(details.read_text()) if details else None
    profiles = json.loads(roofs.read_text()) if roofs else {}
    atlas = json.loads((source / "corridors.json").read_text())
    for meta in atlas["chunks"]:
        key = meta["key"]
        data = (source / key / "landscape.json.gz").read_bytes()
        if hashlib.sha256(data).hexdigest() != meta["sha256"]:
            raise ValueError(key)
        packet = json.loads(gzip.decompress(data))
        roads = json.loads((extra / key / "roads.json").read_text())
        for cell in packet["cells"]:
            cell["offlineRoads"] = roads[cell["key"]]
            if places:
                if packet["osm3s"]["timestamp_osm_base"] != places["date"]:
                    raise ValueError("Mixed survey dates")
                for k, v in places["cells"].get(cell["key"], {}).items():
                    if k not in ("trails", "parks", "woods", "businesses", "parkItems"):
                        raise ValueError("Unknown field layer")
                    cell[k] = v
            for ref, ring, props in cell["buildings"]:
                profile = profiles.get(ref)
                if (
                    profile
                    and profile["anchor"] == ring[0]
                    and profile["vertices"] == len(ring)
                ):
                    props["roofSurvey"] = profile
                elif colors and not props.get("roofColor"):
                    tone = color(work, ring)
                    if tone:
                        props["roofColor"] = tone
        packet["water"] = json.loads((extra / key / "water.json").read_text())
        packet["relief"] = relief(work, key, fetch)
        data = gzip.compress(
            json.dumps(packet, separators=(",", ":"), allow_nan=False).encode(),
            compresslevel=6,
            mtime=0,
        )
        meta["sha256"] = hashlib.sha256(data).hexdigest()
        path = target / key / "landscape.json.gz"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    (target / "corridors.json").write_text(json.dumps(atlas, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("work", "source", "extra", "target"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--details", type=Path)
    parser.add_argument("--roofs", type=Path)
    parser.add_argument(
        "--colors", action="store_true", help="Check roof color across the full area"
    )
    pack(**vars(parser.parse_args()))
