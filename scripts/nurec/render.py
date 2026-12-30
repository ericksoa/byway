"""Render Byway's forward camera through a registered NVIDIA NuRec 26.12 scene."""

import argparse
import bisect
import io
import json
import math
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

import grpc
from google.protobuf.json_format import ParseDict, ParseError
from PIL import Image

from prepare import STUBS, REVISION

if not (STUBS / "nurec/grpc/protos/sensorsim_pb2_grpc.py").is_file():
    raise SystemExit("Run python scripts/nurec/prepare.py to generate the NuRec bindings.")
sys.path.insert(0, str(STUBS))
from nurec.grpc.protos import common_pb2 as common, sensorsim_pb2 as sim, sensorsim_pb2_grpc as rpc  # noqa: E402


def require(condition, message):
    if not condition:
        raise ValueError(message)


def vector(v, size):
    require(
        isinstance(v, list)
        and len(v) == size
        and all(type(x) in (int, float) and math.isfinite(x) for x in v),
        f"Expected {size} finite coordinates",
    )
    if size == 4:
        require(abs(math.hypot(*v) - 1) < 1e-5, "Expected a unit XYZW quaternion")
    return v


def multiply(q, r):
    x, y, z, w = q
    a, b, c, d = r
    return (
        w * a + x * d + y * c - z * b,
        w * b + y * d + z * a - x * c,
        w * c + z * d + x * b - y * a,
        w * d - x * a - y * b - z * c,
    )


def rotate(q, p):
    x, y, z, w = q
    return multiply(multiply(q, (*p, 0)), (-x, -y, -z, w))[:3]


def fit_registration(reg):
    """Horn's absolute orientation solution. Fit one rigid rotation and translation, keeping meters."""
    import numpy as np

    require(
        "rotationXYZW" not in reg and "translationM" not in reg,
        "Use either control points or an explicit transform",
    )
    points = reg["controlPoints"]
    require(len(points) >= 3, "Provide at least three non-collinear control points")
    a, b = [
        np.array([vector(p[key], 3) for p in points], dtype=float) for key in ("bywayM", "sceneM")
    ]
    ac, bc = a - a.mean(axis=0), b - b.mean(axis=0)
    for vectors in (ac, bc):
        singular = np.linalg.svd(vectors, compute_uv=False)
        require(
            singular[1] > max(1e-6, singular[0] * 1e-5),
            "Control points are collinear or coincident",
        )
    h = ac.T @ bc
    cross = h - h.T
    k = np.zeros((4, 4))
    k[:3, :3] = h + h.T - np.trace(h) * np.eye(3)
    k[:3, 3] = k[3, :3] = [cross[1, 2], cross[2, 0], cross[0, 1]]
    k[3, 3] = np.trace(h)
    q = np.linalg.eigh(k)[1][:, -1].tolist()
    translation = b.mean(axis=0) - rotate(q, a.mean(axis=0))
    error = max(math.dist(translation + rotate(q, p), target) for p, target in zip(a, b))
    tolerance = reg.get("maxControlErrorM", 0.5)
    require(
        math.isfinite(tolerance) and error <= tolerance,
        f"Control point residual {error:.3f} m exceeds tolerance",
    )
    return dict(rotationXYZW=q, translationM=translation.tolist(), maxControlResidualM=error)


def sensor_pose(frame, registration):
    """world_from_Byway * Byway_from_USDcamera * USDcamera_from_OpenCV."""
    q = registration["rotationXYZW"]
    offset = rotate(q, vector(frame["position"], 3))
    tx, ty, tz = registration["translationM"]
    # NCore optical forward is +Z, up is -Y. Flip both around local X.
    a, b, c, d = multiply(multiply(q, vector(frame["quaternion"], 4)), (1, 0, 0, 0))
    return common.Pose(
        vec=common.Vec3(x=tx + offset[0], y=ty + offset[1], z=tz + offset[2]),
        quat=common.Quat(x=a, y=b, z=c, w=d),
    )


def intrinsics(drive):
    cam = drive["camera"]
    spec = ParseDict(drive["nurecCameraSpec"], sim.CameraSpec())
    w, h = spec.resolution_w, spec.resolution_h
    require(
        (w, h) == (cam["width"], cam["height"])
        and w * h <= 33554432
        and min(w, h) > 0
        and w % 2 == h % 2 == 0,
        "Use matching even frame dimensions up to 32 megapixels for H.264",
    )
    require(
        spec.shutter_type == sim.GLOBAL and spec.HasField("opencv_pinhole_param"),
        "Expected a global-shutter OpenCV pinhole camera",
    )
    params = spec.opencv_pinhole_param
    require(0 < cam["fovYDeg"] < 180, "Invalid vertical field of view")
    expected = h / (2 * math.tan(math.radians(cam["fovYDeg"]) / 2))
    for key, value, target in [
        ("fx", params.focal_length_x, expected),
        ("fy", params.focal_length_y, expected),
        ("cx", params.principal_point_x, w / 2),
        ("cy", params.principal_point_y, h / 2),
    ]:
        require(
            value > 0 and math.isclose(value, target) and math.isclose(value, cam[key]),
            f"Invalid camera {key}",
        )
    for data, count in [
        (params.radial_coeffs, 6),
        (params.tangential_coeffs, 2),
        (params.thin_prism_coeffs, 4),
    ]:
        require(list(data) == [0] * count, "Exported camera requires zero distortion")
    return spec


def rig_path(client, scene, timeout):
    paths = client.get_available_trajectories(
        sim.AvailableTrajectoriesRequest(scene_id=scene), timeout=timeout
    )
    require(len(paths.available_trajectories) == 1, "Expected one NuRec rig trajectory")
    poses = paths.available_trajectories[0].trajectory.poses
    times = [p.timestamp_us for p in poses]
    require(
        len(times) >= 2 and all(a < b for a, b in zip(times, times[1:])),
        "Expected increasing rig timestamps",
    )
    return times, poses


def validate(drive, reg, times, poses):
    require(
        drive["schema"] == "byway.drive.v1" and drive["origin"]["axes"] == ["east", "up", "south"],
        "Expected byway.drive.v1 in Byway world coordinates",
    )
    for name in ("latitude", "longitude", "altitudeM"):
        require(
            math.isclose(reg["origin"][name], drive["origin"][name], abs_tol=1e-9, rel_tol=0),
            f"Registration origin {name} differs from this clip",
        )
    vector(reg["translationM"], 3)
    vector(reg["rotationXYZW"], 4)
    source = reg["source"]
    require(isinstance(source["name"], str) and source["name"].strip(), "Provide the scene credit")
    if source.get("url"):
        url = urlsplit(source["url"])
        require(
            url.scheme in ("https", "http")
            and url.hostname
            and not url.username
            and not url.password,
            "Expected a public scene credit URL",
        )
    start = reg["startUs"]
    frames = drive["frames"]
    fps = drive["fps"]
    require(
        type(start) is int and len(frames) >= 2 and 1 <= fps <= 1000,
        "Check scene start, frame count and fps",
    )
    require(
        times[0] <= start and start + frames[-1]["timestampUs"] <= times[-1],
        "Drive exceeds registered scene time range",
    )
    limit = reg.get("maxRigDistanceM", 10)
    require(math.isfinite(limit) and limit > 0, "Expected a positive rig distance limit")
    peak = 0
    for i, f in enumerate(frames):
        require(
            f["frame"] == i
            and abs(f["timeS"] - i / fps) < 1e-7
            and abs(f["timestampUs"] - 1e6 * i / fps) <= 0.500001
            and type(f["timestampUs"]) is int,
            f"Invalid frame timing at {i}",
        )
        d = f["distanceM"]
        require(
            0 <= d <= drive["route"]["distanceM"] and (not i or d > frames[i - 1]["distanceM"]),
            f"Invalid distance at {i}",
        )
        stamp = start + f["timestampUs"]
        j = max(1, bisect.bisect_left(times, stamp))
        part = (stamp - times[j - 1]) / (times[j] - times[j - 1])
        a, b = poses[j - 1].pose.vec, poses[j].pose.vec
        rig = [getattr(a, k) * (1 - part) + getattr(b, k) * part for k in "xyz"]
        p = sensor_pose(f, reg).vec
        distance = math.dist((p.x, p.y, p.z), rig)
        require(
            distance <= limit,
            f"Frame {i} is {distance:.2f} m from the registered rig. Check scene, alignment and time offset.",
        )
        peak = max(peak, distance)
    return peak


def render_request(frame, reg, spec):
    pose = sensor_pose(frame, reg)
    stamp = reg["startUs"] + frame["timestampUs"]
    # NVIDIA's global shutter renders an instant using [t,t+1) microseconds.
    return sim.CameraRenderRequest(
        scene_id=reg["sceneId"],
        resolution_w=spec.resolution_w,
        resolution_h=spec.resolution_h,
        camera_intrinsics=spec,
        frame_start_us=stamp,
        frame_end_us=stamp + 1,
        sensor_pose=sim.PosePair(start_pose=pose, end_pose=pose),
        image_format=sim.JPEG,
        image_quality=96,
        render_products=[sim.CAMERA_RENDER_PRODUCT_COLOR],
    )


def decode(response, size):
    outputs = response.camera_render_outputs
    require(
        len(outputs) == 1 and outputs[0].render_product == sim.CAMERA_RENDER_PRODUCT_COLOR,
        "Missing NuRec color output",
    )
    result = outputs[0]
    require((result.image_width, result.image_height) == size, "Unexpected NuRec frame dimensions")
    with Image.open(io.BytesIO(result.image_bytes), formats=["JPEG"]) as image:
        require(image.size == size, "JPEG dimensions differ from the requested camera")
        return image.convert("RGB")


def encode(client, drive, reg, spec, folder, timeout):
    width, height = spec.resolution_w, spec.resolution_h
    output = folder / "drive.mp4"
    args = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        "-f",
        "rawvideo",
        "-pixel_format",
        "rgb24",
        "-video_size",
        f"{width}x{height}",
        "-framerate",
        str(drive["fps"]),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "16",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        "scale=out_color_matrix=bt709",
        "-colorspace",
        "bt709",
        "-movflags",
        "+faststart",
        str(output),
    ]
    with subprocess.Popen(args, stdin=subprocess.PIPE) as ffmpeg:
        try:
            # The last pose marks the end time, not an extra video frame.
            for f in drive["frames"][:-1]:
                request = render_request(f, reg, spec)
                image = decode(client.render_camera(request, timeout=timeout), (width, height))
                if f["frame"] == 0:
                    image.save(folder / "poster.jpg", quality=94)
                ffmpeg.stdin.write(image.tobytes())
            ffmpeg.stdin.close()
            require(ffmpeg.wait() == 0, "FFmpeg failed to encode drive.mp4")
        except BaseException:
            ffmpeg.kill()
            raise
    probe = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_frames,duration,width,height",
            "-of",
            "json",
            str(output),
        ]
    )
    stream = json.loads(probe)["streams"][0]
    require(
        int(stream["nb_frames"]) == len(drive["frames"]) - 1
        and abs(float(stream["duration"]) - drive["frames"][-1]["timeS"]) < 0.5 / drive["fps"]
        and (stream["width"], stream["height"]) == (width, height),
        "Encoded video timing or dimensions differ from camera track",
    )


def run(client, args):
    scenes = client.get_available_scenes(common.Empty(), timeout=args.timeout).scene_ids
    if args.list:
        print(json.dumps(list(scenes)))
        return
    if args.inspect:
        require(args.inspect in scenes, "Scene is not registered on this NuRec server")
        times, poses = rig_path(client, args.inspect, args.timeout)
        cams = client.get_available_cameras(
            sim.AvailableCamerasRequest(scene_id=args.inspect), timeout=args.timeout
        )
        p = poses[0].pose
        print(
            json.dumps(
                dict(
                    sceneId=args.inspect,
                    startUs=times[0],
                    endUs=times[-1],
                    firstRigPosition=[p.vec.x, p.vec.y, p.vec.z],
                    firstRigQuaternion=[p.quat.x, p.quat.y, p.quat.z, p.quat.w],
                    cameras=[c.logical_id for c in cams.available_cameras],
                ),
                indent=2,
            )
        )
        return
    drive = json.loads(args.drive.read_text())
    reg = json.loads(args.registration.read_text())
    scene = reg["sceneId"]
    require(scene in scenes, "Scene is not registered on this NuRec server")
    spec = intrinsics(drive)
    if "controlPoints" in reg:
        fit = fit_registration(reg)
        print(json.dumps(fit))
        reg.update(fit)
    peak = validate(drive, reg, *rig_path(client, scene, args.timeout))
    print(f"Verified {len(drive['frames'])} poses. Maximum distance from rig {peak:.2f} m.")
    if args.check:
        return
    out = args.out
    require(
        re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}", out.name),
        "Use a valid Byway clip ID for the output directory",
    )
    require(not out.exists(), "Choose a new clip directory to preserve existing footage")
    drive["kind"] = "rendered"
    drive["title"] = reg.get("title", f"{drive['frames'][0]['road']} · NuRec")
    source = reg["source"]
    drive["sources"].append({"name": source["name"], "url": source.get("url", "")})
    drive["sourceUrl"] = source.get("url", "")
    drive["attribution"] = " · ".join(s["name"] for s in drive["sources"])
    drive["render"] = {
        "sceneId": scene,
        "registration": {
            key: reg[key]
            for key in ("startUs", "translationM", "rotationXYZW", "maxControlResidualM")
            if key in reg
        },
        "protocolRevision": REVISION,
        "maxObservedRigDistanceM": peak,
    }
    manifest = json.dumps(drive, allow_nan=False).encode("utf-8")
    require(
        len(manifest) <= 64 * 1024**2,
        "Clip metadata exceeds Byway's 64 MiB limit. Export a shorter shot.",
    )
    out.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=out.parent, prefix=".byway-") as tmp:
        folder = Path(tmp)
        encode(client, drive, reg, spec, folder, args.timeout)
        (folder / "drive.json").write_bytes(manifest)
        folder.rename(out)
    print(f"Byway camera clip written to {out}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--endpoint", default="localhost:8080")
    parser.add_argument("--tls", action="store_true")
    parser.add_argument("--ca", type=Path, help="PEM trust roots for a TLS endpoint")
    parser.add_argument("--timeout", type=float, default=120, help="Per-RPC deadline in seconds")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--list", action="store_true", help="List registered scene IDs")
    mode.add_argument(
        "--inspect", metavar="SCENE", help="Show trajectory bounds and available cameras"
    )
    mode.add_argument(
        "--check", action="store_true", help="Validate against the rig without rendering"
    )
    parser.add_argument("--registration", type=Path)
    parser.add_argument("--drive", type=Path)
    parser.add_argument("--out", type=Path)
    args = parser.parse_args()
    if not (
        args.list or args.inspect or (args.drive and args.registration and (args.check or args.out))
    ):
        parser.error("rendering requires --drive, --registration and --out")
    if not math.isfinite(args.timeout) or args.timeout <= 0:
        parser.error("expected positive timeout")
    options = [("grpc.max_receive_message_length", 64 * 1024**2)]
    if args.tls or args.ca:
        channel = grpc.secure_channel(
            args.endpoint,
            grpc.ssl_channel_credentials(args.ca.read_bytes() if args.ca else None),
            options,
        )
    else:
        channel = grpc.insecure_channel(args.endpoint, options)
    with channel:
        run(rpc.SensorsimServiceStub(channel), args)


if __name__ == "__main__":
    try:
        main()
    except grpc.RpcError as exc:
        raise SystemExit(f"NuRec RPC failed ({exc.code().name}): {exc.details()}") from None
    except (
        ValueError,
        ParseError,
        TypeError,
        KeyError,
        OSError,
        subprocess.CalledProcessError,
    ) as exc:
        raise SystemExit(f"NuRec render failed: {exc}") from None
