"""Build chase-car transforms in the calibrated forward camera's frame.

Each row is [right m, down m, forward m, yaw rad, pitch rad, brake fraction].
The camera height above the road is an estimate. The measured camera path
determines both the lead car's position and its heading through corners.
"""

import argparse
import json
from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter1d

from prepare import CACHE, ROOT

OUTPUT = ROOT / "public/neural/sf-daly-city/trajectory.json"
FPS = 20
AHEAD = 9.5
HEIGHT = 1.35


def continuous_path(positions):
    # The source contains three independently fitted minute-long segments.
    # Only replace a discontinuous step at a known segment boundary. This
    # translates the next segment without altering any of its internal deltas.
    steps = np.diff(positions, axis=0)
    for seam in range(60 * FPS - 1, len(steps) - 1, 60 * FPS):
        expected = (steps[seam - 1] + steps[seam + 1]) * 0.5
        if np.linalg.norm(steps[seam] - expected) > 0.1:
            steps[seam] = expected
    return np.vstack([np.zeros(3), np.cumsum(steps, axis=0)])


def clearance(directory):
    """Estimate lead-vehicle clearance near the road horizon from PA-front depth."""
    import cv2
    from scipy.ndimage import minimum_filter1d
    gap = []
    for i in range(900):
        z = cv2.imread(str(directory / f"{i:04d}.png"), cv2.IMREAD_UNCHANGED)
        if z is None or z.shape != (280,490):
            raise ValueError(f"Missing depth map {i}")
        # Ground here is normally 20 m or more away. Foreground occluders
        # require shortening the offset by the nose length plus a safety gap.
        lead = np.percentile(z[126:155,222:269], 30) / 256
        gap.append(np.clip(lead - 3.35, 6.1, AHEAD))
    return gaussian_filter1d(np.interp(np.arange(3600), 4*np.arange(900),
        minimum_filter1d(gap, 5)), sigma=6,mode='nearest')


def trajectory(positions, rotations, limit=None):
    """Take camera-to-ECEF rotations with columns in right/down/forward order."""
    path = continuous_path(positions)
    station = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    # Arc length keeps the road offset well-defined while stationary. A
    # time-based lookahead would collapse the car onto the camera at stops.
    distances, indices = np.unique(station, return_index=True)
    if len(distances) < 2:
        raise ValueError("A stationary clip does not define a forward path")
    points = path[indices]
    tangent = points[-1] - np.array([
        np.interp(distances[-1] - 5, distances, column) for column in points.T
    ])
    # Continue the final observed tangent for the last few frames. Otherwise
    # clipping both queries at the endpoint creates a zero-length heading.
    extension = AHEAD + 3
    points = np.vstack([points, points[-1] + extension * tangent / np.linalg.norm(tangent)])
    distances = np.r_[distances, distances[-1] + extension]

    gap = AHEAD

    def ahead(extra):
        return np.column_stack([
            np.interp(station + gap + extra, distances, column) for column in points.T
        ])

    def local(vectors):
        return np.einsum("nij,ni->nj", rotations, vectors)

    # Keep the vehicle inside the capture frustum on tight bends. Shorten
    # the look-ahead distance along the measured path, never cut the corner.
    turn = np.abs(local(ahead(0) - path)[:, 0])
    gap = AHEAD - 2.35 * gaussian_filter1d(np.clip((turn-.88)/1.65, 0, 1), sigma=6)
    if limit is not None:
        gap = np.minimum(gap, limit)
    center = local(ahead(0) - path)
    center[:, 1] += HEIGHT
    x, down, z = local(ahead(2) - ahead(-2)).T
    yaw = np.unwrap(np.arctan2(x, z))
    pitch = np.unwrap(np.arctan2(-down, z))
    pose = gaussian_filter1d(
        np.column_stack([center, yaw, pitch]), sigma=1.35, axis=0, mode="nearest"
    )

    speed = gaussian_filter1d(np.gradient(station) * FPS, sigma=5, mode="nearest")
    deceleration = -np.gradient(speed) * FPS
    # A small dead band rejects coasting and sensor noise. Brake light level
    # is an estimate from longitudinal acceleration, not CAN pedal telemetry.
    # Bring the lights to full intensity at 1.25 m/s² of sustained braking.
    brake = np.clip(deceleration - 0.25, 0, 1)
    brake = brake * brake * (3 - 2 * brake)
    return np.column_stack([pose, brake])


def write(positions, rotations, depths):
    result = trajectory(positions, rotations, clearance(depths))
    if result.shape != (3600, 6) or not np.isfinite(result).all() or (result[:, 2] <= 0).any():
        raise ValueError("Invalid chase trajectory")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(result.round(6).tolist(), separators=(",", ":")) + "\n")
    print(f"Wrote {len(result)} chase poses to {OUTPUT}")
    return result


if __name__ == "__main__":
    from run import Clip

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=CACHE, help="Directory containing poses.npz")
    parser.add_argument("--depths", type=Path, default=CACHE / "depths")
    args = parser.parse_args()
    clip = Clip(args.cache)
    try:
        write(clip.positions, clip.rotations,args.depths)
    finally:
        clip.cap.release()
