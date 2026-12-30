"""Loopback interoperability test using the generated 26.12 gRPC server and an artificial JPEG source."""

import io
import json
import math
import os
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import grpc
from PIL import Image, ImageDraw

from render import common, sim, rpc

ROOT = Path(__file__).resolve().parents[2]
START = 1_704_000_000_000_123
SCENE = "synthetic-checker"


def world_point(frame):
    # Independent known transform from X east, Y up, Z south to ENU.
    x, y, z = frame["position"]
    return [x + 100, 200 - z, y - 30]


class SyntheticScene(rpc.SensorsimServiceServicer):
    def __init__(self, drive):
        self.frames = drive["frames"]
        self.requests = []
        self.corrupt = False

    def get_available_scenes(self, request, context):
        return common.AvailableScenesReturn(scene_ids=[SCENE])

    def get_available_cameras(self, request, context):
        resp = sim.AvailableCamerasReturn()
        resp.available_cameras.add(logical_id="front")
        return resp

    def get_available_trajectories(self, request, context):
        if request.scene_id != SCENE:
            context.abort(grpc.StatusCode.NOT_FOUND, "Unknown synthetic scene")
        response = sim.AvailableTrajectoriesReturn()
        path = response.available_trajectories.add().trajectory
        for f in self.frames[::2]:
            sample = path.poses.add(timestamp_us=START + f["timestampUs"])
            x, y, z = world_point(f)
            sample.pose.vec.CopyFrom(common.Vec3(x=x, y=y, z=z))
            sample.pose.quat.w = 1
        return response

    def render_camera(self, request, context):
        self.requests.append(request)
        i = (request.frame_start_us - START) // 125000
        image = Image.new("RGB", (160, 96), (30 + i * 26, 40, 200 - i * 21))
        ImageDraw.Draw(image).text((8, 8), f"SYNTHETIC TEST {i}", fill="white")
        buf = io.BytesIO()
        image.save(buf, format="JPEG", quality=96)
        result = sim.CameraRenderReturn()
        result.camera_render_outputs.add(
            image_bytes=b"bad" if self.corrupt else buf.getvalue(),
            image_width=160,
            image_height=96,
            render_product=sim.CAMERA_RENDER_PRODUCT_COLOR,
        )
        return result


class WireTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        subprocess.run(
            [
                "node",
                "scripts/export-drive.mjs",
                "--preset",
                "sf-oakland",
                "--offline",
                "--start",
                "210",
                "--length",
                "6",
                "--speed",
                "6",
                "--fps",
                "8",
                "--width",
                "160",
                "--height",
                "96",
                "--out",
                str(self.root),
            ],
            cwd=ROOT,
            check=True,
            capture_output=True,
        )
        self.drive = json.loads((self.root / "drive.json").read_text())
        self.reg = {
            "sceneId": SCENE,
            "origin": self.drive["origin"],
            "startUs": START,
            "rotationXYZW": [math.sqrt(0.5), 0, 0, math.sqrt(0.5)],
            "translationM": [100, 200, -30],
            "maxRigDistanceM": 0.15,
            "title": "Synthetic integration test",
            "source": {"name": "Synthetic test scene", "url": "https://example.org/synthetic"},
        }
        self.out = self.root / "library" / "test-clip"
        self.scene = SyntheticScene(self.drive)
        pool = ThreadPoolExecutor(max_workers=2)
        self.addCleanup(pool.shutdown)
        server = grpc.server(pool)
        rpc.add_SensorsimServiceServicer_to_server(self.scene, server)
        port = server.add_insecure_port("127.0.0.1:0")
        self.endpoint = f"127.0.0.1:{port}"
        server.start()
        self.addCleanup(lambda: server.stop(0).wait())

    def cli(self, *extra, error=None):
        (self.root / "scene.json").write_text(json.dumps(self.reg))
        (self.root / "drive.json").write_text(json.dumps(self.drive))
        cmd = [
            sys.executable,
            "-B",
            "scripts/nurec/render.py",
            "--drive",
            str(self.root / "drive.json"),
            "--registration",
            str(self.root / "scene.json"),
            "--out",
            str(self.out),
            "--endpoint",
            self.endpoint,
            *extra,
        ]
        result = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True, timeout=30)
        if error:
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(error, result.stderr)
            self.assertFalse(self.out.exists())
        else:
            self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout

    def test_render(self):
        self.assertEqual(json.loads(self.cli("--list")), [SCENE])
        self.assertEqual(json.loads(self.cli("--inspect", SCENE))["endUs"], START + 1000000)
        self.cli("--check")
        self.assertEqual(len(self.scene.requests), 0)
        self.cli()
        self.assertEqual(len(self.scene.requests), 8)
        for i, r in enumerate(self.scene.requests):
            frame = self.drive["frames"][i]
            self.assertEqual(r.scene_id, SCENE)
            self.assertEqual(r.frame_start_us, START + 125000 * i)
            self.assertEqual(r.frame_end_us, r.frame_start_us + 1)
            self.assertEqual(r.sensor_pose.start_pose, r.sensor_pose.end_pose)
            self.assertEqual((r.resolution_w, r.resolution_h), (160, 96))
            self.assertEqual(r.camera_intrinsics.shutter_type, sim.GLOBAL)
            params = r.camera_intrinsics.opencv_pinhole_param
            self.assertEqual((params.principal_point_x, params.principal_point_y), (80, 48))
            self.assertAlmostEqual(params.focal_length_x, 48 * math.sqrt(3))
            self.assertEqual(r.image_format, sim.JPEG)
            self.assertEqual(list(r.render_products), [sim.CAMERA_RENDER_PRODUCT_COLOR])
            pose = r.sensor_pose.start_pose
            self.assertLess(
                math.dist([pose.vec.x, pose.vec.y, pose.vec.z], world_point(frame)), 1e-4
            )
            q = pose.quat
            x, y, z, w = q.x, q.y, q.z, q.w
            # Rotation matrix column 3 is the OpenCV +Z camera ray in world space.
            ray = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]
            heading, pitch = map(math.radians, (frame["headingDeg"], frame["pitchDeg"]))
            expected = [
                math.sin(heading) * math.cos(pitch),
                math.cos(heading) * math.cos(pitch),
                math.sin(pitch),
            ]
            self.assertLess(math.dist(ray, expected), 1e-5)
            right = [1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)]
            self.assertLess(math.dist(right, [math.cos(heading), -math.sin(heading), 0]), 1e-5)
        raw = subprocess.check_output(
            [
                "ffmpeg",
                "-v",
                "error",
                "-i",
                str(self.out / "drive.mp4"),
                "-pix_fmt",
                "rgb24",
                "-f",
                "rawvideo",
                "pipe:1",
            ]
        )
        size = 160 * 96 * 3
        self.assertEqual(len(raw), 8 * size)
        for i in range(8):
            pixel = raw[(i + 1) * size - 3 : (i + 1) * size]
            self.assertLess(math.dist(pixel, (30 + i * 26, 40, 200 - i * 21)), 10)
        with Image.open(self.out / "poster.jpg") as poster:
            self.assertEqual(poster.size, (160, 96))
        # Check the actual local library and seekable HTTP response as well.
        script = """
        import assert from 'node:assert/strict'
        import { createServer } from 'node:http'
        import { serveCamera } from './server/camera-library.mjs'
        const server=createServer(serveCamera)
        await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
        try{
          const base='http://127.0.0.1:'+server.address().port+'/api/camera/test-clip/'
          const clip=await (await fetch(base+'route')).json()
          assert.equal(clip.camera.kind,'rendered')
          assert.equal(clip.camera.title,'Synthetic integration test')
          assert.equal(clip.duration,1)
          assert.equal(clip.distance,6)
          const video=await fetch(base+'video',{headers:{Range:'bytes=4-7'}})
          assert.equal(video.status,206)
          assert.equal(await video.text(),'ftyp')
        }finally{server.close()}
        """
        subprocess.run(
            ["node", "--input-type=module", "-e", script],
            cwd=ROOT,
            check=True,
            env={**os.environ, "BYWAY_CAMERA_DIR": str(self.out.parent)},
            timeout=15,
        )

    def test_invalid_shot(self):
        self.reg["startUs"] += 1
        self.cli(error="time range")
        self.reg["startUs"] = START
        self.reg["translationM"][1] += 100
        self.cli(error="from the registered rig")
        self.reg["translationM"][1] -= 100
        self.drive["camera"]["fx"] += 1
        self.cli(error="Invalid camera fx")
        self.assertFalse(self.scene.requests)

    def test_fitted_scene(self):
        self.reg.pop("rotationXYZW")
        self.reg.pop("translationM")
        xyz = [[0, 0, 0], [2, 0, 0], [0, 0, 4], [0, 3, 0]]
        pairs = self.reg["controlPoints"] = [
            {"bywayM": p, "sceneM": world_point({"position": p})} for p in xyz
        ]
        self.cli()
        fit = json.loads((self.out / "drive.json").read_text())["render"]["registration"]
        self.assertLess(fit["maxControlResidualM"], 1e-7)
        self.assertLess(math.dist(fit["translationM"], [100, 200, -30]), 1e-7)
        self.out = self.out.parent / "rejected"
        pairs[0]["sceneM"][0] += 5
        self.cli(error="residual")
        self.reg["controlPoints"] = [pairs[0]] * 3
        self.cli(error="collinear")
        self.assertEqual(len(self.scene.requests), 8)

    def test_corrupt_frame_does_not_publish(self):
        self.scene.corrupt = True
        self.cli(error="cannot identify image")
        self.assertEqual(list(self.out.parent.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
