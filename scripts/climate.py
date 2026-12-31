# /// script
# requires-python = ">=3.10"
# dependencies = ["pillow==12.1.0"]
# ///
"""Recreate the offline climate grid with uv run scripts/climate.py.

Beck et al. (2023), doi:10.1038/s41597-023-02549-6, CC BY 4.0.
The corrected release is https://doi.org/10.6084/m9.figshare.21789074.v2
Only the 1991–2020, 0.1 degree climate-class raster is needed.
"""
import hashlib
import io
import itertools
import json
from pathlib import Path
import struct
from urllib.request import Request, urlopen
import zlib

from PIL import Image

# Fixed byte range of a single ZIP member in Figshare file 61012822.
# Abort if the archive layout or decompressed contents ever change.
url = "https://ndownloader.figshare.com/files/61012822"
with urlopen(Request(url, headers={"Range": "bytes=122626536-122812511"}), timeout=30) as response:
    if response.headers.get("Content-Range") != "bytes 122626536-122812511/130618411":
        raise ValueError("Expected a partial response from the pinned archive")
    member = response.read(185976)

size, _, name, extra = struct.unpack_from("<IIHH", member, 18)
if member[:4] != b"PK\x03\x04" or member[30:30+name] != b"1991_2020/koppen_geiger_0p1.tif":
    raise ValueError("Unexpected ZIP member")
offset = 30 + name + extra
raster = zlib.decompress(member[offset:offset+size], -15)
if hashlib.sha256(raster).hexdigest() != "59b749fe6711e72c720ff903044eb0efb4373524ee434740ed7384a0284c155b":
    raise ValueError("Unexpected climate grid")
grid = Image.open(io.BytesIO(raster))
if grid.mode != "P" or grid.size != (3600, 1800):
    raise ValueError("Expected 0.1 degree categorical grid")

# Two ASCII characters encode a class (five bits) and a repeat count (seven).
alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"


def encode(line):
    for value, group in itertools.groupby(line):
        total = sum(1 for _ in group)
        while total:
            length = min(total, 128)
            n = (value << 7) + length - 1
            yield alphabet[n >> 6] + alphabet[n & 63]
            total -= length


cells = grid.tobytes()
rows = ["".join(encode(cells[i:i+3600])) for i in range(0, len(cells), 3600)]
path = Path(__file__).resolve().parents[1] / "src" / "climate-grid.json"
path.write_text(json.dumps(rows, indent=2) + "\n")
print(path.name, path.stat().st_size, "bytes")
