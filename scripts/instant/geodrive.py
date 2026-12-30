"""Estimate road-relative poses and run InstantNuRec on geotagged dashcam footage.

The nominal lens centre is the frame centre. The --cx and --cy arguments
are the road's forward vanishing point in the original image, so an off-axis
capture can be viewed along the road. Focal length is in native image pixels.
"""

import argparse
import json
import math
import tempfile
from pathlib import Path

import cv2 as cv
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation

from model import load
from prepare import CACHE, ROOT


def poses(meta, times, args):
    fixes = meta["frames"]
    t = np.array([f["timeS"] for f in fixes])
    lon = np.unwrap(np.radians([f["longitude"] for f in fixes]))
    lat = np.radians([f["latitude"] for f in fixes])
    if np.any(np.diff(t) <= 0) or t[0] > times[0] or t[-1] < times[-1] - 0.001:
        raise ValueError("The capture needs ordered fixes covering every video frame")
    # Local east, down, north basis. Elevation is optional. Never substitute
    # an invented terrain profile when only latitude and longitude are known.
    down = np.zeros_like(t)
    if all("altitudeM" in f for f in fixes):
        down = np.array([fixes[0]["altitudeM"] - f["altitudeM"] for f in fixes])
    east = (lon - lon[0]) * np.cos(lat.mean()) * 6371000
    north = (lat - lat[0]) * 6371000
    spline = CubicSpline(t, np.column_stack((east, down, north)), bc_type="natural")
    positions = spline(times)
    dx, dy, dz = gaussian_filter1d(
        spline(times, 1), meta["fps"] * 0.45, axis=0, mode="nearest"
    ).T
    moving = np.hypot(dx, dz) > 0.3
    if not moving.any():
        raise ValueError("The track has no moving positions")
    heading = np.interp(
        times, times[moving], np.unwrap(np.arctan2(dx[moving], dz[moving]))
    )
    pitch = np.arctan2(-dy, np.maximum(0.5, np.hypot(dx, dz)))
    road = Rotation.from_euler("YX", np.column_stack((heading, pitch))).as_matrix()
    width, height = meta["camera"]["width"], meta["camera"]["height"]
    beta = math.atan2(args.cy - height / 2, args.focal)
    alpha = math.atan2((width / 2 - args.cx) * math.cos(beta), args.focal)
    mount = Rotation.from_euler("YX", [alpha, beta]).as_matrix()
    return positions, road, road @ mount


def camera(meta, path):
    cap = cv.VideoCapture(str(path), cv.CAP_FFMPEG, [cv.CAP_PROP_N_THREADS, 2])
    n = round(cap.get(cv.CAP_PROP_FRAME_COUNT))
    if (
        not cap.isOpened()
        or n <= 0
        or abs(cap.get(cv.CAP_PROP_FPS) - meta["fps"]) > 0.001
        or cap.get(cv.CAP_PROP_FRAME_WIDTH) != meta["camera"]["width"]
        or cap.get(cv.CAP_PROP_FRAME_HEIGHT) != meta["camera"]["height"]
    ):
        raise ValueError("Capture manifest and footage disagree")
    return cap, n


def depth_sequence(args, meta, n, positions, rotations):
    import torch
    from einops import rearrange

    stride = meta["fps"] // 5
    out = args.depths
    out.mkdir(exist_ok=True, parents=True)
    torch.set_num_threads(2)
    cap, _ = camera(meta, args.video)
    camera_meta = meta["camera"]
    fov = [
        2 * math.atan(0.5 * camera_meta[axis] / args.focal)
        for axis in ("width", "height")
    ]
    sampled = np.arange(0, n, stride)
    views = min(14, len(sampled))
    if views <= 4:
        raise ValueError("Not enough frames for multi-view inference")
    images = np.empty((len(sampled), 280, 490, 3), np.uint8)
    try:
        for i in range(n):
            if not cap.grab():
                raise EOFError(i)
            if i % stride == 0:
                image = cv.resize(
                    cap.retrieve()[1], (490, 280), interpolation=cv.INTER_AREA
                )
                images[i // stride] = image[:, :, ::-1]
    finally:
        cap.release()
    with (
        tempfile.TemporaryDirectory(prefix="byway-geo-") as folder,
        torch.inference_mode(),
    ):
        cfg, model = load(args.cache, Path(folder), args.device)
        enc = model.encoder

        def tensor(value):
            return torch.as_tensor(value, dtype=torch.float32, device=args.device)

        fields = tensor(np.tile(fov, (1, views, 1)))
        for start in range(0, len(sampled), views - 4):
            first = min(start, len(sampled) - views)
            indices = sampled[first : first + views]
            base = rotations[indices[0]].T
            transform = np.repeat(np.eye(4)[None], views, axis=0)
            transform[:, :3, :3] = base @ rotations[indices]
            transform[:, :3, 3] = (
                (positions[indices] - positions[indices[0]])
                @ base.T
                * cfg.scene_rescale
            )
            pixels = tensor(images[first : first + views]) / 255
            tokens = enc.patch_embed_img(
                enc.rgb_normalize(rearrange(pixels, "v h w c -> v c h w"))
            )
            rays = enc.embed_camera(tensor(transform[None]), fields)
            features, _ = enc.vit.get_intermediate_features(
                tokens[None],
                block_indices=enc.take_block_indices,
                global_cls_token=rays.unsqueeze(2),
            )
            depth = model.decoder.depth_head(
                [a[0] for a in features], output_shape=(280, 490), chunk_size=2
            )
            z = torch.exp(depth[:, 0] - math.log(cfg.scene_rescale)).cpu().numpy()
            if not np.isfinite(z).all():
                raise ValueError("Invalid depth prediction")
            for i, image in enumerate(z):
                if first and i < 2:
                    continue
                path = out / f"{first + i:04d}.png"
                temporary = path.with_suffix(".tmp.png")
                if not cv.imwrite(
                    str(temporary), np.uint16(np.clip(np.rint(image * 256), 1, 65535))
                ):
                    raise OSError(path)
                temporary.replace(path)
            print(
                f"InstantNuRec {args.video.parent.name}: {first + views}/{len(sampled)}",
                flush=True,
            )
            del pixels, tokens, features, rays, depth
            if args.device == "mps":
                torch.mps.empty_cache()
            if first + views == len(sampled):
                break


def sky_mask(frame, horizon):
    """Connected cloud or blue-sky regions change with the decoded image."""
    h = min(frame.shape[0], round(frame.shape[0] * horizon))
    b, g, r = cv.split(frame[:h].astype(np.float32))
    blue = (b > 60) & (b > g + 9) & (b > r * 1.13)
    clouds = (b > 151) & (b > r * 0.95) & (b > g * 0.95) & (g > 116)
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (5, 5))
    mask = cv.morphologyEx((blue | clouds).astype(np.uint8), cv.MORPH_CLOSE, kernel)
    mask = cv.morphologyEx(mask, cv.MORPH_OPEN, kernel)
    _, labels = cv.connectedComponents(mask)
    ids = np.unique(labels[:3])
    sky = np.zeros(frame.shape[:2], np.float32)
    sky[:h] = np.isin(labels, ids[ids != 0])
    return 1.0 - cv.GaussianBlur(sky, (5, 5), 0.85)


def atlases(args, meta):
    from interpolate import generate

    args.start, args.end, args.quality, args.wait = 0, None, 96, 180
    horizon = args.cy / meta["camera"]["height"]
    generate(args, meta["fps"], meta["fps"] // 5, lambda im: sky_mask(im, horizon))


def lane_sample(image, center, y, span):
    """Look for a pair of lane stripes near the projected front axle."""
    row = image[round(y) - 3 : round(y) + 4].mean(axis=0)
    if len(row) == 0:
        return None
    # High-pass across the roadway. The red and green channels respond
    # to yellow as well as white lines. Work in relative contrast in shade.
    light = 0.4 * row[:, 2] + 0.6 * row[:, 1]
    edge = gaussian_filter1d(light, 1) - gaussian_filter1d(light, span * 0.085)
    score = edge / (18 + light)
    x = np.arange(len(score))
    peaks = []
    for side in (-1, 1):
        offset = (x - center) / span - side * 0.5
        weight = score * np.exp(-5 * offset**2)
        k = weight.argmax()
        if weight[k] < 0.053 or abs(offset[k]) > 0.40:
            return None
        peaks.append(k)
    ratio = (peaks[1] - peaks[0]) / span
    if 0.70 < ratio < 1.34:
        return np.mean(peaks), ratio


def chase(args, meta, n, positions, road):
    from scipy.ndimage import median_filter

    fps = meta["fps"]
    path = gaussian_filter1d(positions, 0.24 * fps, axis=0, mode="nearest")
    # Extend along the last measured heading instead of stopping the vehicle
    # against the video boundary. Distances are arc length along the fixes.
    station = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    distances, idx = np.unique(station, return_index=True)
    extension = args.gap + 3
    distances = np.r_[distances, distances[-1] + extension]
    pts = np.vstack([path[idx], path[-1] + road[-1, :, 2] * extension])

    def ahead(extra):
        return np.column_stack(
            [
                np.interp(station + args.gap + extra, distances, column)
                for column in pts.T
            ]
        )

    def local(v):
        return np.einsum("nij,ni->nj", road, v)

    x, down, z = local(ahead(0) - path).T
    down += args.height
    dx, dy, dz = local(ahead(2) - ahead(-2)).T
    yaw = np.unwrap(np.arctan2(dx, dz))
    pitch = np.arctan2(-dy, dz)
    picks = args.lane_picks or meta.get("neural", {}).get("lanePixels", [])
    cap, _ = camera(meta, args.video)
    scale = 720 / meta["camera"]["width"]
    h = round(meta["camera"]["height"] * scale)
    corrections = []
    try:
        for k in range(0 if picks else n):
            if not cap.grab():
                raise EOFError(k)
            if k % (fps // 5):
                continue
            image = cv.resize(cap.retrieve()[1], (720, h), interpolation=cv.INTER_AREA)
            focus = args.focal * scale / z[k]
            center = args.cx * scale + x[k] * focus
            y = args.cy * scale + down[k] * focus
            if y < 5 or y > h - 5:
                continue
            pair = lane_sample(image, center, y, args.lane_width * focus)
            if pair is not None:
                mid, ratio = pair
                corrections.append(
                    (k, (mid - center) / focus, (1 - ratio) * args.height)
                )
    finally:
        cap.release()

    if corrections:
        # Refuse unsupported lane jumps and decay to the GPS estimate during
        # long gaps, e.g. missing paint, strong glare or an oncoming vehicle.
        frames, lateral, vertical = np.array(corrections).T
        timeline = np.arange(n)
        after = np.searchsorted(frames, timeline)
        ages = np.minimum(
            np.abs(timeline - frames[np.maximum(0, after - 1)]),
            np.abs(timeline - frames[np.minimum(len(frames) - 1, after)]),
        )
        weight = np.clip(1.5 - ages / fps, 0, 1)

        def filtered(offset, limit):
            samples = median_filter(offset, size=3, mode="nearest")
            raw = np.interp(timeline, frames, np.clip(samples, -limit, limit))
            return gaussian_filter1d(raw * weight, sigma=0.23 * fps, mode="nearest")

        x += filtered(lateral, 0.84)
        y_correction = filtered(vertical, 0.18)
        down += y_correction
        pitch -= y_correction / z

    if picks:
        # On a roughly georegistered clip an operator can mark the lane
        # midpoint at the requested following distance. Preserve the arc
        # length and native projection. Vary the road pitch through crests.
        moments, u, v = np.array(picks, dtype=float).T
        timeline = np.clip(np.arange(n) / fps, moments[0], moments[-1])

        def offset(pixel, principal):
            curve = PchipInterpolator(moments, pixel)(timeline)
            return (curve - principal) / args.focal

        side_ray, down_ray = offset(u, args.cx), offset(v, args.cy)
        chord = np.hypot(x, z)
        z = chord / np.sqrt(1 + side_ray**2)
        x, down = z * side_ray, z * down_ray
        pitch = np.arctan2(args.height - down, z)
        yaw = np.arctan(side_ray) + 0.45 * yaw

    speed = gaussian_filter1d(np.gradient(station) * fps, fps * 0.5)
    brake = np.clip(-np.gradient(speed) * fps - 0.3, 0, 1)
    values = np.column_stack([x, down, z, yaw, pitch, brake * brake * (3 - 2 * brake)])
    result = gaussian_filter1d(values, sigma=fps * 0.12, axis=0, mode="nearest")
    if not np.isfinite(result).all() or np.min(result[:, 2]) <= 0:
        raise ValueError("Invalid forward trajectory")
    args.output.mkdir(exist_ok=True, parents=True)
    (args.output / "trajectory.json").write_text(
        json.dumps(result.round(6).tolist(), separators=(",", ":")) + "\n"
    )
    meta["neural"] = {
        "format": "byway.depth.v1",
        "width": 350,
        "height": 200,
        "frames": n,
        "sheets": math.ceil(n / fps),
        "fps": fps,
        "cx": args.cx,
        "cy": args.cy,
        "focal": args.focal,
        "inverseScale": 4,
    }
    meta["neural"].update(
        gapM=args.gap, heightM=args.height, laneWidthM=args.lane_width
    )
    if picks:
        meta["neural"]["lanePixels"] = picks
    args.manifest.write_text(
        json.dumps(meta, separators=(",", ":"), ensure_ascii=False) + "\n"
    )
    method = (
        f"{len(picks)} manual anchors"
        if picks
        else f"{len(corrections)} stripe detections"
    )
    print(f"{n} chase poses with {method}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--cache", type=Path, default=CACHE)
    parser.add_argument("--depths", type=Path)
    parser.add_argument("--device", choices=["cpu", "mps", "cuda"], default="cpu")
    parser.add_argument("--focal", type=float)
    parser.add_argument("--cx", type=float)
    parser.add_argument("--cy", type=float)
    parser.add_argument(
        "--lane-picks",
        type=json.loads,
        help="Optional JSON [timeS, x, y] rows in native pixels",
    )
    parser.add_argument("--gap", type=float)
    parser.add_argument("--lane-width", type=float)
    parser.add_argument("--height", type=float)
    parser.add_argument(
        "--stage", choices=["depth", "atlas", "trajectory", "all"], default="all"
    )
    args = parser.parse_args()
    cv.setNumThreads(2)
    meta = json.loads(args.manifest.read_text())
    if meta["schema"] != "byway.capture.v1" or meta["fps"] % 5:
        parser.error(
            "Expected a georeferenced byway.capture.v1 manifest at a multiple of 5 fps"
        )
    previous = meta.get("neural", {})
    for field, name, default in [
        ("focal", "focal", None),
        ("cx", "cx", None),
        ("cy", "cy", None),
        ("height", "heightM", 1.75),
        ("gap", "gapM", 11.8),
        ("lane_width", "laneWidthM", 3.45),
    ]:
        if getattr(args, field) is None:
            setattr(args, field, previous.get(name, default))
        if getattr(args, field) is None:
            parser.error(
                f"Missing --{field} and no matching calibration in the manifest"
            )
    if args.focal <= 0 or args.height <= 0 or args.gap <= 3 or args.lane_width <= 0:
        parser.error("Use a positive focal length and mounting height")
    args.video = args.manifest.parent / "drive.mp4"
    args.depths = args.depths or args.cache / (args.video.parent.name + "-depths")
    args.output = ROOT / "public/neural" / args.video.parent.name
    cap, n = camera(meta, args.video)
    cap.release()
    positions, road, rotations = poses(meta, np.arange(n) / meta["fps"], args)
    if args.stage in ("all", "depth"):
        depth_sequence(args, meta, n, positions, rotations)
    if args.stage in ("all", "atlas"):
        atlases(args, meta)
    if args.stage in ("all", "trajectory"):
        chase(args, meta, n, positions, road)


if __name__ == "__main__":
    main()
