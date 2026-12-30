"""Register InstantNuRec Z samples to the captured 20 Hz MP4 and pack depth atlases.

Requires Python 3, OpenCV and NumPy. The input PNGs are unsigned 16-bit camera Z
in metres times 256, starting at frame 0, then every fourth decoded video frame.
"""

import argparse
import os
import time
from pathlib import Path

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
os.environ["VECLIB_MAXIMUM_THREADS"] = "1"

import cv2 as cv
import numpy as np

TILE = (350, 200)
FPS = 20
STRIDE = 4
ROOT = Path(__file__).resolve().parents[2]
CLIP = "sf-daly-city"
X, Y = np.meshgrid(
    np.arange(TILE[0], dtype=np.float32), np.arange(TILE[1], dtype=np.float32)
)
KERNEL = cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5))


def depth_map(folder, index, wait):
    path = folder / f"{index:04d}.png"
    deadline = time.monotonic() + wait
    while True:
        # A concurrently generated map may have appeared before IEND was written.
        if path.is_file():
            raw = cv.imread(str(path), cv.IMREAD_UNCHANGED)
            if raw is not None:
                if raw.shape != (280, 490) or raw.dtype != np.uint16:
                    raise ValueError(f"{path}: expected a 490x280 16-bit PNG")
                inverse = cv.divide(1020.0 * 256, raw, dtype=cv.CV_32F)
                inverse[raw == 0] = 0
                return cv.resize(inverse, TILE, interpolation=cv.INTER_AREA)
        if time.monotonic() >= deadline:
            raise TimeoutError(f"Missing or unfinished depth file: {path}")
        time.sleep(0.5)


def sky_attenuation(bgr):
    """Find daylight sky from the frame edge, ignoring narrow wires and poles."""
    h = int(TILE[1] * 0.49)
    b, g, r = cv.split(bgr[:h])
    # Search for the light grey-blue background in this dashcam's daylight footage.
    candidate = (
        (b > 125) & (g > 109) & (b >= r * 1.045) & (b >= g * 0.98) & (r >= b * 0.53)
    ).astype(np.uint8)
    mask = cv.morphologyEx(candidate, cv.MORPH_CLOSE, KERNEL)
    mask = cv.morphologyEx(mask, cv.MORPH_OPEN, KERNEL)
    _, labels = cv.connectedComponents(mask)
    sky = np.zeros((TILE[1], TILE[0]), np.float32)
    ids = np.unique(labels[:2])
    sky[:h] = np.isin(labels, ids[ids != 0])
    return 1.0 - cv.GaussianBlur(sky, (5, 5), 0.92)


def read_frame(video, sky_fn=sky_attenuation):
    ok, rgb = video.read()
    if not ok:
        raise EOFError("Could not decode the complete camera clip")
    bgr = cv.resize(rgb, TILE, interpolation=cv.INTER_AREA)
    return cv.cvtColor(bgr, cv.COLOR_BGR2GRAY), sky_fn(bgr)


def reproject(flow, target, source, depth):
    # Inverse warping samples each target pixel once. It leaves no holes from
    # expanding motion, and does not assume motion is linear over four frames.
    displacement = flow.calc(target, source, None)
    u, v = X + displacement[:, :, 0], Y + displacement[:, :, 1]
    xy, phase = cv.convertMaps(u, v, cv.CV_16SC2)

    def warp(image):
        return cv.remap(
            image, xy, phase, cv.INTER_LINEAR, borderMode=cv.BORDER_REPLICATE
        )

    error = cv.blur(cv.absdiff(target, warp(source)), (3, 3)).astype(np.float32)
    weight = 1 / (1 + (error / 8) ** 2)
    # A disocclusion at the image edge should favor the other observation.
    weight[(u < 0) | (v < 0) | (u > TILE[0] - 1) | (v > TILE[1] - 1)] *= 0.015
    return warp(depth), weight


def interpolate(flow, group, a, b, stride=STRIDE):
    if b is not None:
        # Asphalt and lane paint move toward the car in RGB while their
        # camera-space range at a fixed pixel can stay nearly constant.
        # Keep small range changes stable. Trust flow fully at moving edges.
        change = np.clip(cv.absdiff(a, b) / 20.0, 0, 1)
        confidence = change * change * (3 - 2 * change)
    for i, (gray, keep) in enumerate(group[:stride]):
        if not i:
            result = a
        else:
            left, wl = reproject(flow, gray, group[0][0], a)
            if b is None:
                result = left
            else:
                right, wr = reproject(flow, gray, group[-1][0], b)
                wl *= stride - i
                wr *= i
                registered = (left * wl + right * wr) / (wl + wr)
                fixed = cv.addWeighted(a, 1 - i / stride, b, i / stride, 0)
                result = fixed + confidence * (registered - fixed)
        yield np.rint(np.clip(result * keep, 0, 255)).astype(np.uint8)


def generate(args, fps=FPS, stride=STRIDE, sky_fn=sky_attenuation):
    cv.setNumThreads(2)
    video = cv.VideoCapture(str(args.video), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 1])
    count = int(video.get(cv.CAP_PROP_FRAME_COUNT))
    if (
        not video.isOpened()
        or video.get(cv.CAP_PROP_FPS) != fps
        or fps % stride
        or fps % 5
    ):
        raise ValueError("Invalid video rate, sample stride or atlas grid")
    seconds = (count + fps - 1) // fps
    end = seconds if args.end is None else args.end
    if not (0 <= args.start < end <= seconds):
        raise ValueError(f"Choose 0 <= start < end <= {seconds}")
    args.output.mkdir(exist_ok=True, parents=True)
    if args.start:
        video.set(cv.CAP_PROP_POS_FRAMES, args.start * fps)
    flow = cv.DISOpticalFlow_create(cv.DISOPTICAL_FLOW_PRESET_MEDIUM)
    begin = time.monotonic()
    size = 0
    first = read_frame(video, sky_fn)
    a = depth_map(args.depths, args.start * fps // stride, args.wait)
    try:
        for second in range(args.start, end):
            atlas = np.empty((fps // 5 * TILE[1], 5 * TILE[0]), np.uint8)
            for frame in range(second * fps, min(count, (second + 1) * fps), stride):
                next_index = frame + stride
                group = [first] + [
                    read_frame(video, sky_fn)
                    for _ in range(min(stride, count - frame - 1))
                ]
                b = (
                    depth_map(args.depths, next_index // stride, args.wait)
                    if next_index < count
                    else None
                )
                for i, tile in enumerate(interpolate(flow, group, a, b, stride)):
                    row, col = divmod((frame + i) % fps, 5)
                    y, x = row * TILE[1], col * TILE[0]
                    atlas[y : y + TILE[1], x : x + TILE[0]] = tile
                first, a = group[-1], b
            # A partial final second still has a complete atlas for the GPU.
            for i in range(count - second * fps, fps):
                row, col = divmod(i, 5)
                y, x = row * TILE[1], col * TILE[0]
                atlas[y : y + TILE[1], x : x + TILE[0]] = tile
            path = args.output / f"{second:03d}.webp"
            ok, compressed = cv.imencode(
                ".webp", atlas, [cv.IMWRITE_WEBP_QUALITY, args.quality]
            )
            if not ok:
                raise OSError("OpenCV WebP encoding failed")
            part = path.with_suffix(".partial")
            part.write_bytes(compressed.tobytes())
            part.replace(path)
            size += compressed.nbytes
            done = second - args.start + 1
            if done == 1 or done % 10 == 0 or second == end - 1:
                print(
                    f"{path.name}  elapsed {time.monotonic() - begin:.1f}s  "
                    f"{size / 1e6:.2f} MB  projected {size * seconds / done / 1e6:.2f} MB",
                    flush=True,
                )
    finally:
        video.release()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("depths", type=Path)
    parser.add_argument(
        "--video", type=Path, default=ROOT / "data/camera" / CLIP / "drive.mp4"
    )
    parser.add_argument("--output", type=Path, default=ROOT / "public/neural" / CLIP)
    parser.add_argument("--start", type=int, default=0, help="First output second")
    parser.add_argument("--end", type=int, help="Exclusive last output second")
    parser.add_argument("--quality", type=int, default=96)
    parser.add_argument(
        "--wait", type=float, default=180, help="Seconds to wait for each input depth"
    )
    generate(parser.parse_args())
