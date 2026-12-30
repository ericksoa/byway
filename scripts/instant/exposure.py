"""Estimate a smooth local light level from each camera frame.

This supplies lighting for the added car only. Roadview RGB stays in the
source movie. Use the same crop throughout a drive to make seeking stable.
"""
import argparse
from pathlib import Path
import json

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d


def estimate(video, fps):
    frames = cv2.VideoCapture(str(video))
    levels = []
    try:
        while frames.grab():
            ok, rgb = frames.retrieve()
            if not ok:
                raise ValueError("Failed to decode a camera frame")
            # Median pavement luminance is robust to dashed white lane paint.
            # A wider crop provides a second independent measure under trees.
            small = cv2.resize(rgb, (64, 36), interpolation=cv2.INTER_AREA)
            y = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            levels.append(.68 * np.median(y[24:30, 20:44]) + .32 * np.median(y[8:27, :]))
    finally:
        frames.release()
    if not levels or np.median(levels) < 1:
        raise ValueError("No usable light measurements")
    normalized = gaussian_filter1d(levels, fps * 0.13, mode="nearest") / np.median(levels)
    return np.clip(normalized ** 1.6, .16, 1.36).round(3).tolist()


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("clip", type=Path, help="A local camera directory")
    cli.add_argument("output", type=Path, help="Destination exposure.json")
    args = cli.parse_args()
    info = json.loads((args.clip / "drive.json").read_text())
    curve = estimate(args.clip / "drive.mp4", info["fps"])
    args.output.write_text(json.dumps(curve, separators=(",", ":")) + "\n")
    print(args.output, len(curve))
