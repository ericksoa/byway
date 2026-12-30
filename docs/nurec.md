# Render a Byway camera in NVIDIA NuRec

The client sends calibrated poses to a registered [NuRec 26.12](https://docs.nvidia.com/nurec/26.12/about-nurec/overview) scene over gRPC. It saves a seekable H.264 video, JPEG poster and matching route timeline in a new Byway camera library folder.

You need a reconstruction covering the same road, a spatial alignment and a shot that fits the scene's recording interval. An OSRM route supplies the camera path. The scene supplies the visible world. The program sends poses, times, camera parameters and a scene ID to the server. Route coordinates, registration files and scene assets stay on their respective machines.

## Set up the client

Use Python 3.13, Node.js 22.14 or later and FFmpeg with libx264 and ffprobe. From the Byway root, install the usual Node dependencies with `npm ci` if needed. Then run these commands.

```sh
python3.13 -m venv .cache/nurec-venv
source .cache/nurec-venv/bin/activate
python -m pip install -r scripts/nurec/requirements.txt
python -B scripts/nurec/prepare.py
python -B scripts/nurec/test_render.py -v
```

The setup script verifies and compiles four [official protocol definitions](https://github.com/NVIDIA/NuRec/tree/fc341905d9906262fccafb13cceac09ac37e8d74/nurec/grpc/protos) from the pinned NVIDIA release into `.cache/nurec`. To use an existing checkout of that revision, pass `--source /path/to/NuRec` to the setup script. The client can run on a CPU laptop.

The tests use a real loopback gRPC server with synthetic JPEGs, including an explicit test label. They check the exported calibration, axes, microsecond timing, registration, image pixels after encoding, and playback through Byway's HTTP byte-range endpoint. They also check invalid shots and interrupted output. They do not test NVIDIA GPU rendering, scene quality or real-world registration accuracy.

## Connect to a registered scene

On the GPU host follow NVIDIA's [software setup](https://docs.nvidia.com/nurec/26.12/setup/software) and [gRPC server guide](https://docs.nvidia.com/nurec/26.12/reference/grpc-api-guide) for the matching release. With their `nurec_dev` shell function and a compatible reconstruction under the mounted outputs directory, a server can register a scene at startup.

```sh
nurec_dev bazelisk run //:run -- serve-grpc \
  --artifact-glob "$NUREC_SRC/outputs/my-run/artifacts/last.usdz"
```

On the client, use the default loopback address or pass `--endpoint host:port`. Use a trusted local connection or tunnel for the default plaintext transport. Use `--tls` for a TLS endpoint and `--ca roots.pem` for private trust roots. The default per-call deadline is 120 seconds. Increase `--timeout` for cold scene loads.

```sh
python -B scripts/nurec/render.py --list
python -B scripts/nurec/render.py --inspect "$SCENE_ID"
```

Set `SCENE_ID` to one of the reported IDs. Inspection gives the first and last source timestamps, initial rig pose and available camera IDs. Use a server accepting JPEG color requests and a scene with a single rig trajectory. The client supplies its own ideal global-shutter pinhole camera.

## Align a short shot

Create a [drive export](export-drive.md) on the same road in the same direction. Match time and speed to the source rig. For example, this generates a five-second shot along Powell Street.

```sh
node scripts/export-drive.mjs --preset sf-oakland --offline \
  --start 210 --length 30 --speed 6 --fps 30 --out previews/powell
```

Write a local `scene.json`. The following **illustrative values** describe a synthetic transformation. They have no relationship to a registered NVIDIA scene. Replace the origin with the exact values in your exported `drive.json`, use your scene's ID, start timestamp in microseconds, source credit and measured correspondences. A source name is required. A public credit URL is optional.

```json
{
  "sceneId": "replace-with-registered-id",
  "title": "Powell Street",
  "source": { "name": "Scene owner", "url": "https://example.org/scene-credit" },
  "origin": { "latitude": 37.78858401649242, "longitude": -122.40849094581601, "altitudeM": 0 },
  "startUs": 1704000000000123,
  "controlPoints": [
    { "bywayM": [0, 30, 0], "sceneM": [100, 200, 0] },
    { "bywayM": [5, 30, 0], "sceneM": [105, 200, 0] },
    { "bywayM": [0, 31, -20], "sceneM": [100, 220, 1] }
  ]
}
```

- Pair the same landmarks in both frames. Byway coordinates are meters east, up and south of the export origin. Scene coordinates are meters in the **rig trajectory world** returned by the server. Use at least three non-collinear points, ideally spread across the street and along the route. The fit preserves scale and rejects a maximum residual above `maxControlErrorM`, default 0.5 m.
- If you already know the rigid transform, replace `controlPoints` with `"rotationXYZW": [0.7071067811865476, 0, 0, 0.7071067811865476]` and `"translationM": [100, 200, -30]` for this example. The client rotates positions and adds the translation. It separately converts the USD camera's negative-Z forward, positive-Y up axes to [NCore's OpenCV convention](https://github.com/NVIDIA/NuRec/blob/fc341905d9906262fccafb13cceac09ac37e8d74/skills/nurec-onboard/skills/build-ncore-converter/references/conventions.md).
- `startUs` places the first exported sample on the scene clock. The entire timeline must fit. Each camera center must be within `maxRigDistanceM` of the interpolated rig at that instant, default 10 m. A small residual and distance help detect mistakes. Visually verify landmarks and direction on a short render before requesting a longer shot.

## Check, render and play

```sh
python -B scripts/nurec/render.py --check \
  --drive previews/powell/drive.json --registration scene.json

export BYWAY_CAMERA_DIR="$PWD/previews/rendered"
python -B scripts/nurec/render.py --drive previews/powell/drive.json \
  --registration scene.json --out "$BYWAY_CAMERA_DIR/powell"
npm run dev
```

The check reads the registered trajectory and reports the fitted transform and maximum rig distance without rendering. The second command issues one [render_camera](https://docs.nvidia.com/nurec/26.12/reference/sensorsim) call per frame interval. Each global-shutter request samples an instant using identical sensor poses and the half-open interval from `t` to `t + 1` microsecond, per [NVIDIA's server implementation](https://github.com/NVIDIA/NuRec/blob/fc341905d9906262fccafb13cceac09ac37e8d74/nurec/grpc/serve.py#L701-L728). The final pose closes the clip timeline. A five-second shot at 30 Hz produces 150 images from 151 poses.

Choose a fresh output directory each time. Only after FFmpeg succeeds and ffprobe verifies frame count, dimensions and duration does the clip appear in the library. The output is silent so Byway can provide its own audio. Keep the scene credits and map attribution with the clip.
