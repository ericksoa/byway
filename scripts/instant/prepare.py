"""Fetch the pinned public model, source and selected comma2k19 camera poses."""

import hashlib
import io
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CLIP = ROOT / "data/camera/sf-daly-city"
CACHE = ROOT / ".cache/instant"
SOURCE = "20a36788e437148951678f644e2fbc5ef70f35ae"
WEIGHTS = "73536a971c00ff9d505c93815c90ef31414c21da"
COMMA = "4bff77c7254c654c28d4c2726186b4e825adccee"
ZIP_SIZE = 8731252405
ZIP_URL = f"https://huggingface.co/datasets/commaai/comma2k19/resolve/{COMMA}/raw_data/Chunk_1.zip"
SEGMENTS = [f"Chunk_1/b0c9d2329ad1606b|2018-07-29--11-17-20/{i}/" for i in (4, 5, 6)]
ASSETS = {
    "source.tgz": (
        f"https://codeload.github.com/NVIDIA/instant-nurec/tar.gz/{SOURCE}",
        "4f36a588e275cecd2a54a6d4fa831d4c93cbe0bb0dc9a86def2ac37d574b43cc",
    ),
    "front.pth": (
        f"https://huggingface.co/nvidia/instant-nurec/resolve/{WEIGHTS}/pth/instant_nurec_pa_front_1.1.0.pth",
        "a3b707342cc12d910383f14c8bad4445dcaf42623ce2044394cf53693dfea94b",
    ),
}
CURL = ["curl", "-fsSL", "--retry", "2", "--connect-timeout", "20", "--proto", "=https"]


def verify(path):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != ASSETS[path.name][1]:
            raise ValueError(
                f"Unexpected contents of {path}. Remove the partial download and prepare again."
            )


class RangeZip(io.RawIOBase):
    """Only read the ZIP directory and the nine trajectory entries, never the videos."""

    def __init__(self):
        self.offset = 0
        self.start = 0
        self.chunk = b""

    def tell(self):
        return self.offset

    def seek(self, n, whence=0):
        self.offset = (0, self.offset, ZIP_SIZE)[whence] + n
        return self.offset

    def read(self, n=-1):
        remaining = ZIP_SIZE - self.offset
        n = remaining if n < 0 else min(remaining, n)
        if n <= 0:
            return b""
        if n > 8 * 1024 * 1024:
            raise ValueError("Unexpected ZIP range")
        if self.offset < self.start or self.offset + n > self.start + len(self.chunk):
            self.start = self.offset
            count = min(remaining, max(65536, n))
            self.chunk = subprocess.check_output(
                [
                    *CURL,
                    "--range",
                    f"{self.start}-{self.start + count - 1}",
                    "--max-filesize",
                    str(max(24000, count)),
                    "--max-time",
                    "75",
                    ZIP_URL,
                ]
            )
            if len(self.chunk) != count:
                raise ValueError("Dataset host did not honor byte range")
        index = self.offset - self.start
        self.offset += n
        return self.chunk[index : index + n]


def prepare(cache, archive=None):
    cache.mkdir(parents=True, exist_ok=True)
    for name, (url, _) in ASSETS.items():
        target = cache / name
        if not target.exists():
            with tempfile.TemporaryDirectory(dir=cache) as folder:
                tmp = Path(folder) / name
                subprocess.run([*CURL, url, "-o", str(tmp)], check=True)
                verify(tmp)
                tmp.rename(target)
        else:
            verify(target)
    target = cache / "poses.npz"
    if target.exists():
        return
    output = {}
    with zipfile.ZipFile(archive or RangeZip()) as z:
        for key in ("positions", "orientations", "times"):
            arrays = []
            for segment in SEGMENTS:
                name = segment + "global_pose/frame_" + key
                if z.getinfo(name).file_size > 65536:
                    raise ValueError("Unexpected camera metadata size")
                # zipfile verifies the CRC of each member before it is used.
                arrays.append(np.load(io.BytesIO(z.read(name)), allow_pickle=False))
            output[key] = np.concatenate(arrays)
    with tempfile.NamedTemporaryFile(dir=cache, delete=False) as f:
        np.savez(f, revision=COMMA, **output)
    os.replace(f.name, target)
