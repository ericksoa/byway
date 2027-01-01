"""USGS 3DEP distant relief for the Monterey to San Luis Obispo survey.

Sample in Web Mercator. Encode standard Terrarium heights in 256 px
quadrants at z10 and their z9 parent for the two renderers.
"""

from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import rasterio
import requests
import argparse
import time
from urllib.parse import urlsplit
from PIL import Image
from pacific import DEM


def acquire(d, xy):
    i, j = xy
    m = 40075016.68557849 / 512
    bounds = [(i - 256) * m, (255 - j) * m, (i + 1 - 256) * m, (256 - j) * m]
    p = d / f"area-{i}-{j}.tif"
    if p.exists():
        return
    for n in range(4):
        try:
            q = dict(
                bbox=",".join(str(round(v, 5)) for v in bounds),
                bboxSR=3857,
                imageSR=3857,
                size="1024,1024" if xy == (83, 201) else "512,512",
                adjustAspectRatio="false",
                renderingRule='{"rasterFunction":"None"}',
                interpolation="RSP_BilinearInterpolation",
                format="tiff",
                pixelType="F32",
                f="json",
            )
            t = requests.get(DEM, params=q, timeout=75)
            t.raise_for_status()
            url = t.json()["href"]
            if urlsplit(url).netloc != urlsplit(DEM).netloc:
                raise ValueError("Unexpected relief host")
            r = requests.get(url, timeout=80)
            r.raise_for_status()
            with rasterio.MemoryFile(r.content) as mem, mem.open() as f:
                assert np.allclose(f.bounds, bounds, atol=0.01, rtol=0)
                z = f.read(1)
                print(i, j, z.shape, z.min(), z.max(), f.nodata, flush=True)
            p.write_bytes(r.content)
            return
        except Exception as e:
            print("retry", i, j, str(e)[:70], flush=True)
            time.sleep(2)


def publish(work, target, key):
    i, j = key
    dest = target / "9" / str(i) / str(j)
    dest.mkdir(parents=True, exist_ok=True)
    with rasterio.open(work / f"area-{i}-{j}.tif") as src:
        data = src.read(
            1, out_shape=(512, 512), resampling=rasterio.enums.Resampling.average
        )
    if not np.isfinite(data).all() or data.min() < -150 or data.max() > 3500:
        raise ValueError(key)

    def encode(filename, z):
        value = np.rint((z.astype("f8") + 32768.0) * 256).astype("u4")
        rgb = np.stack([value >> 16, value >> 8, value], axis=2).astype("u1")
        Image.fromarray(rgb).save(dest / filename)

    encode("relief.png", data.reshape(256, 2, 256, 2).mean(axis=(1, 3)))
    for y in (0, 1):
        for x in (0, 1):
            encode(
                f"relief-{x}{y}.png",
                data[256 * y : 256 * y + 256, 256 * x : 256 * x + 256],
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("work", type=Path)
    parser.add_argument("target", type=Path)
    parser.add_argument("--fetch", action="store_true")
    args = parser.parse_args()
    keys = [(i, j) for i in range(82, 85) for j in range(199, 203)]
    if args.fetch:
        with ThreadPoolExecutor(3) as t:
            list(t.map(lambda k: acquire(args.work, k), keys))
    for k in keys:
        publish(args.work, args.target, k)
