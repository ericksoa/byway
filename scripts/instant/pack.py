"""Package per-pixel PA-front Gaussians for the bounded Byway WebGL viewer.

All poses and Gaussian centers stay in the first camera's right/down/forward
frame. No synthetic features or textures are substituted for disocclusions.
"""

import argparse
import json
from pathlib import Path
import cv2
import numpy as np


def pack(path, output, threshold):
    scene = np.load(path)
    indices = scene["indices"]
    pose = scene["pose"]
    density = scene["densities"][..., 0]
    semantic = scene["semantic_class"]
    keep = (density > threshold) & (semantic != 1) & (semantic != 2)
    n, h, w = density.shape
    if n > 255 or n < 2:
        raise ValueError("Expected 2-255 cameras")
    # The car hood is present in each comma frame. The ego semantic mask
    # ends too low for the cropped lens, allowing some hood pixels into
    # the road class. Mask the source pixels before depth sorting.
    keep[:, int(0.802 * h) :] = False
    for i in range(n):
        # Reject disconnected islands of sky-border noise before projection.
        _, labels, stats, _ = cv2.connectedComponentsWithStats((semantic[i] != 2).astype(np.uint8))
        keep[i] &= stats[labels, cv2.CC_STAT_AREA] >= 55
    view, row, _ = np.nonzero(keep)
    centers = scene["positions"][keep]
    quaternion = scene["rotations"][keep]
    scales = scene["scales"][keep]
    alpha = density[keep]
    affine = scene["affine_matrix"][0]
    rgb = scene["rgb"][keep] @ affine[:, :3].T + affine[:, 3]
    source = scene["input"]
    # Use only the measured colors of sky-class pixels for the clear sky.
    skyColors = []
    for a, b in [(0, 0.10), (0.29, 0.48)]:
        pixels = source[:, int(a * h) : int(b * h)][semantic[:, int(a * h) : int(b * h)] == 2]
        if len(pixels):
            skyColors.append(np.median(pixels, axis=0).tolist())
    for image in source:
        low = cv2.GaussianBlur(image, (0, 0), 1.05)
        image += 1.07 * (image - low)
    original = source[keep]
    # Calibrate each splat against its own measured color and retain a
    # small fraction of the model ISP estimate to limit exposure variation.
    rgb = 0.12 * rgb + 0.88 * original
    sky = (
        np.median(scene["input"][semantic == 2], axis=0)
        if (semantic == 2).any()
        else [0.55, 0.64, 0.73]
    )
    assert np.isfinite(centers).all() and np.isfinite(rgb).all()
    lo, hi = centers.min(0), centers.max(0)
    width = np.maximum(hi - lo, 0.0001)
    # One normalized ushort position, followed by fourteen byte attributes.
    # Scale is logarithmic so small nearby primitives retain subpixel precision.
    dtype = np.dtype(
        [
            ("xyz", "<u2", 3),
            ("scale", "u1", 3),
            ("rotation", "u1", 4),
            ("rgba", "u1", 4),
            ("view", "u1"),
            ("class", "u1"),
            ("depth", "u1"),
        ]
    )
    data = np.empty(len(centers), dtype=dtype)
    data["xyz"] = np.round((centers - lo) / width * 65535)
    data["scale"] = np.round(np.clip((np.log2(np.maximum(1e-6, scales)) + 20) / 20, 0, 1) * 255)
    data["rotation"] = np.round(np.clip(127.5 * (quaternion + 1), 0, 255))
    data["rgba"][:, :3] = np.round(np.clip(rgb, 0, 1) * 255)
    # The released opacity is calibrated for accumulation over all the
    # model views. Remap it for a much smaller local set. Feather the hood
    # boundary into the preceding view instead of exposing a hard seam.
    edge = np.where(view == 0, 1.0, np.clip((0.802 - row / h) / 0.105, 0, 1))
    opacity = (0.66 + 0.34 * alpha**0.32) * edge * edge * (3 - 2 * edge)
    data["rgba"][:, 3] = np.round(np.clip(opacity, 0, 1) * 255)
    data["view"] = view
    data["class"] = semantic[keep]
    # Logarithmic camera Z. Bound the projected footprint as the
    # free camera strays from the corresponding observation.
    z = np.einsum("ij,ij->i", centers - pose[view, :3, 3], pose[view, :3, 2])
    data["depth"] = np.round(np.clip(np.log2(np.maximum(1, z)) / 9, 0, 1) * 255)
    # Sort along the principal driving direction. The preview camera has a
    # narrow steering range, so translation preserves this order.
    axis = pose[:, :3, 2].mean(0)
    order = np.argsort(centers @ axis)[::-1]
    output.mkdir(parents=True, exist_ok=True)
    data[order].tofile(output / "scene.bin")
    manifest = {
        "format": "byway.splats.v2",
        "count": len(data),
        "min": lo.tolist(),
        "extent": width.tolist(),
        "sky": list(map(float, sky)),
        "skyColors": skyColors,
        "modelWidth": w,
        "fx": 910,
        "fy": 910,
        "cx": 582,
        "cy": 349,
        "width": 1164,
        "height": 654,
        "fps": 20,
        "indices": indices.tolist(),
        "poses": pose.round(8).tolist(),
        "source": "sf-daly-city",
        "model": "NVIDIA InstantNuRec PA-front 1.1.0",
        "densityThreshold": threshold,
    }
    (output / "scene.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(len(data), lo, width, data.nbytes)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("input", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--threshold", type=float, default=0.0001)
    args = p.parse_args()
    pack(args.input, args.output, args.threshold)
