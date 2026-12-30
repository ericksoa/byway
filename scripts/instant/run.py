"""Reconstruct metric camera depth or dense PA-front Gaussians from the Byway comma2k19 clip."""

import argparse
import hashlib
import json
import math
import tempfile
from pathlib import Path

import cv2
import numpy as np
from scipy.spatial.transform import Rotation

from model import load
from prepare import CACHE, CLIP, COMMA, SEGMENTS, prepare

POSE_DIGESTS = {
    "positions": "24988d4ae3e95b97f8b60096e3984fb74dc4ab5fa2c02b46775b0ce318825970",
    "orientations": "4c034645c81e1d6e97e80af906ec92e6abbeef83090a60d3881d5ae019074f75",
    "times": "d518d9772826c4f5b5c5d51d0956484c66766dbcd65091ce19c90a399c02a0df",
}


class Clip:
    def __init__(self, cache):
        info = json.loads((CLIP / "drive.json").read_text())
        if info["segments"] != SEGMENTS or info["fps"] != 20 or len(info["frames"]) != 3601:
            raise ValueError("Expected the three original comma2k19 segments")
        with np.load(cache / "poses.npz", allow_pickle=False) as data:
            if str(data["revision"]) != COMMA or any(
                hashlib.sha256(data[k].tobytes()).hexdigest() != digest
                for k, digest in POSE_DIGESTS.items()
            ):
                raise ValueError("Unexpected pose data")
            self.positions = data["positions"]
            # comma uses WXYZ in forward/right/down order. Reorder columns for OpenCV.
            self.rotations = Rotation.from_quat(
                np.roll(data["orientations"], -1, axis=1)
            ).as_matrix()[:, :, [1, 2, 0]]
            timeline = np.array([f["timeS"] for f in info["frames"][:-1]])
            if np.max(np.abs(data["times"] - data["times"][0] - timeline)) > 0.025:
                raise ValueError("Capture clock differs by more than half a video frame")
        self.cap = cv2.VideoCapture(str(CLIP / "drive.mp4"))
        for key, expected in [
            (cv2.CAP_PROP_FRAME_COUNT, 3600),
            (cv2.CAP_PROP_FPS, 20),
            (cv2.CAP_PROP_FRAME_WIDTH, 1164),
            (cv2.CAP_PROP_FRAME_HEIGHT, 654),
        ]:
            if self.cap.get(key) != expected:
                raise ValueError("Unexpected capture dimensions or frame rate")

    def window(self, indices, h):
        first = int(indices[0])
        if first < 0 or indices[-1] >= len(self.positions):
            raise ValueError("Window extends beyond the clip")
        self.cap.set(cv2.CAP_PROP_POS_FRAMES, first)
        rgbs = []
        for i in range(first, int(indices[-1]) + 1):
            if not self.cap.grab():
                raise ValueError(f"Could not decode frame {i}")
            if i == indices[len(rgbs)]:
                ok, frame = self.cap.retrieve()
                if not ok:
                    raise ValueError(f"Missing frame {i}")
                rgbs.append(
                    cv2.resize(frame[:, :, ::-1], (h * 7 // 4, h), interpolation=cv2.INTER_AREA)
                )
        base = self.rotations[first].T
        pose = np.repeat(np.eye(4)[None], len(indices), axis=0)
        pose[:, :3, :3] = base @ self.rotations[indices]
        pose[:, :3, 3] = (self.positions[indices] - self.positions[first]) @ base.T
        return np.array(rgbs, dtype=np.float32) / 255, pose


def infer(model, config, device, rgb, pose, depth):
    import torch
    from einops import rearrange

    n, h, w, _ = rgb.shape
    camera = pose.copy()
    camera[:, :3, 3] *= config.scene_rescale

    def tensor(x):
        return torch.tensor(x[None], dtype=torch.float32, device=device)

    if depth:
        fov = np.tile([2 * math.atan(0.5 * 1164 / 910), 2 * math.atan(0.5 * 654 / 910)], (n, 1))
        enc = model.encoder
        x = enc.patch_embed_img(
            enc.rgb_normalize(rearrange(tensor(rgb), "B V H W C -> (B V) C H W"))
        )
        x = rearrange(x, "(B V) h w C -> B V h w C", B=1, V=n)
        tokens = enc.embed_camera(tensor(camera), tensor(fov))
        features, _ = enc.vit.get_intermediate_features(
            x, block_indices=enc.take_block_indices, global_cls_token=tokens.unsqueeze(2)
        )
        results = model.decoder.depth_head(
            [a[0] for a in features], output_shape=(h, w), chunk_size=2
        )
        return torch.exp(results[:, 0] - math.log(config.scene_rescale)).cpu().numpy()
    fx, fy = 910 * w / 1164, 910 * h / 654
    u, v = np.meshgrid(
        (np.arange(w) + 0.5 - 0.5 * w) / fx, (np.arange(h) + 0.5 - 349 * h / 654) / fy
    )
    rays = np.stack([u, v, np.ones_like(u)], axis=-1)
    rays /= np.linalg.norm(rays, axis=-1, keepdims=True)
    directions = np.einsum("nij,hwj->nhwi", pose[:, :3, :3], rays)
    origins = np.broadcast_to(pose[:, None, None, :3, 3], directions.shape)
    scale = np.broadcast_to(rays[..., 2:3], (n, h, w, 1))
    fov = np.tile([2 * math.atan(0.5 * w / fx), 2 * math.atan(0.5 * h / fy)], (n, 1))
    inputs = [
        tensor(i) for i in (rgb, camera, fov, np.concatenate([origins, directions], axis=-1), scale)
    ]
    output = model(*inputs, torch.zeros((1, n), device=device, dtype=torch.long))
    return {
        k: getattr(output, k)[0].cpu().numpy()
        for k in (
            "positions",
            "densities",
            "scales",
            "rotations",
            "rgb",
            "semantic_class",
            "affine_matrix",
        )
    }


def depth_sequence(args, clip, model, config):
    import torch

    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    # Four shared views. Keep the inner two predictions from each window.
    n = 14
    for k in range(0, 3600, 4 * (n - 4)):
        first = min(k, 3600 - 4 * n)
        indices = first + 4 * np.arange(n)
        paths = [out / f"{i // 4:04d}.png" for i in indices]
        if not all(p.is_file() for p in paths):
            z = infer(model, config, args.device, *clip.window(indices, 280), True)
            if not np.isfinite(z).all():
                raise ValueError("Invalid depth prediction")
            for i, (image, path) in enumerate(zip(z, paths, strict=True)):
                if first and i < 2 and path.exists():
                    continue
                temp = path.with_suffix(".tmp.png")
                if not cv2.imwrite(str(temp), np.uint16(np.clip(np.round(image * 256), 1, 65535))):
                    raise OSError(path)
                temp.replace(path)
            print(f"Depth through frame {indices[-1]}", flush=True)
            if args.device == "mps":
                torch.mps.empty_cache()
        if first == 3600 - 4 * n:
            break


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=CACHE)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("prepare").add_argument(
        "--archive", type=Path, help="Optional local Chunk_1.zip"
    )
    commands.add_parser("check")
    for mode in ("depth", "gaussians"):
        sub = commands.add_parser(mode)
        sub.add_argument("--device", choices=["cpu", "mps"], default="cpu")
        sub.add_argument("--threads", type=int, default=6)
        sub.add_argument("--out", type=Path, required=True)
    sub.add_argument("--views", type=int, default=18)
    sub.add_argument("--height", type=int, default=448)
    sub.add_argument("--first", type=int, default=363)
    sub.add_argument("--step", type=int, default=6)
    args = parser.parse_args()
    if args.command == "prepare":
        prepare(args.cache, args.archive)
        return
    import torch

    torch.set_num_threads(getattr(args, "threads", 1))
    device = getattr(args, "device", "cpu")
    if device == "mps" and not torch.backends.mps.is_available():
        parser.error("MPS unavailable. Use --device cpu.")
    clip = Clip(args.cache)
    with tempfile.TemporaryDirectory(prefix="byway-instant-") as temp:
        cfg, model = load(args.cache, Path(temp), device)
        print(
            f"Loaded {len(model.state_dict())} tensors on {device}. Verified 3600 frame poses.",
            flush=True,
        )
        if args.command == "check":
            clip.window(np.array([1199, 1200]), 280)
            return
        with torch.inference_mode():
            if args.command == "depth":
                depth_sequence(args, clip, model, cfg)
                return
            if (
                not 2 <= args.views <= 3600
                or args.step < 1
                or args.height <= 0
                or args.height % 56
                or args.out.suffix != ".npz"
            ):
                parser.error(
                    "Use at least two views, positive stride, height divisible by 56 and an NPZ path."
                )
            indices = args.first + args.step * np.arange(args.views)
            rgb, pose = clip.window(indices, args.height)
            items = infer(model, cfg, device, rgb, pose, False)
            if not all(np.isfinite(v).all() for v in items.values()):
                raise ValueError("Invalid Gaussian output")
            args.out.parent.mkdir(parents=True, exist_ok=True)
            np.savez(args.out, input=rgb, pose=pose, indices=indices, **items)


if __name__ == "__main__":
    main()
