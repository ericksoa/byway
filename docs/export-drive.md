# Export a drive camera for OpenUSD and NVIDIA NuRec

Byway writes an animated OpenUSD camera in `drive.usda` and the route, calibration, timestamps and source information in `drive.json`. The exporter runs on the CPU. An RTX renderer needs a registered scene with geometry or a compatible reconstruction for that stretch of road. No images, traffic, trained checkpoint or captured sensor readings are included.

## Try a 25-second shot

From the Byway project directory, use the regular Node dependencies installed by `npm ci`. This example starts on the Bay Bridge approach and uses only bundled data.

```sh
node scripts/export-drive.mjs --preset sf-oakland --offline \
  --start 2070 --length 300 --fps 30 --speed 12 --out previews/approach
usdchecker previews/approach/drive.usda
```

The optional second command requires OpenUSD tools. The shot contains 751 camera samples at 30 Hz, including both endpoints. The other presets are `sf-monterey`, `seattle-snoqualmie` and `seattle-rainier`. Append `-reverse` to any preset ID for the separately routed return trip.

For an arbitrary drive, pass place names or quoted latitude and longitude pairs to the same route planner used in the app.

```sh
node scripts/export-drive.mjs --from '47.6095,-122.3419' --to '47.6205,-122.3493' \
  --length 115 --width 1920 --height 1080 --fps 24 --out previews/pike
```

- `--start` is the distance from the original departure in meters, default 0. `--length` defaults to 250 meters. Use `--length all` for the remainder. The last sample stops at the destination if the route is shorter.
- `--speed` is the target speed in meters per second, default 12. Byway rounds duration up to whole frame intervals so both endpoints land on frames. `speedMps` records the resulting constant speed. `--fps` defaults to 30. Split exports larger than 500,000 intervals into shorter shots.
- `--width` and `--height` default to 1920 and 1080. The vertical field of view matches the forward driving camera, 60 degrees in landscape and 79 in portrait.
- `--out` defaults to `previews/drive-export`. Reusing a directory replaces its two drive files. Both files can reveal location and travel information.

## Place the camera in a scene

1. Open or reference `drive.usda` in a USD stage. The camera prim is `/Byway/Camera`. Time codes run from zero to the last frame index. Set the renderer's resolution from `camera.width` and `camera.height`.
2. Align the `/Byway` parent with the destination scene using surveyed control points or a known scene transform. The clip's geographic origin is its first route centerline point. The camera starts at the modeled lane offset and 1.64 meters above the pavement. Byway uses meters with X east, Y up and Z south. The optical axis is local negative Z with positive Y up.
3. Check the beginning, middle and end against mapped landmarks before rendering. Each shot uses a single local equirectangular projection. Multiply longitude difference in degrees by 111320 times the cosine of the origin latitude for X. Multiply latitude difference by -111320 for Z. This approximation accumulates scale error on long trips. Each shot has its own origin.
4. In JSON, `position` and `quaternion` describe the camera-to-world transform. The quaternion order is XYZW. USD stores the real component first. `timeS` and `timestampUs` start at zero. `distanceM` is absolute station along the full route, from `startM` to `endM`. `route.coordinates` uses longitude then latitude. `route.roads[].at` is measured in meters. Heading is clockwise from north, pitch is positive up, and grade is rise divided by run.

## Integrate a reconstructed scene

For NVIDIA's [NuRec camera specification](https://docs.nvidia.com/nurec/26.12/reference/sensorsim.md), `nurecCameraSpec` supplies a global-shutter OpenCV pinhole model with zero distortion. The matching `fx`, `fy`, `cx` and `cy` are in pixels. This is a modeled camera. Use the actual lens calibration when matching a physical sensor.

For the [NuRec gRPC API](https://docs.nvidia.com/nurec/26.12/reference/grpc-api-guide.md), convert each pose to the reconstruction's coordinate frame and sensor convention first. OpenCV optical coordinates use X right, Y down and Z forward. Conversion to the USD camera's local basis flips Y and Z. The [NuRec client](nurec.md) applies the scene time offset and sends matching start and end poses over a one-microsecond interval for each global-shutter sample. The final sample closes the shot timeline. Scene selection, registration and rendering belong to the receiving application. A camera layer alone cannot produce a [NuRec reconstruction](https://docs.nvidia.com/nurec/about-nurec/overview).

## Data and accuracy

The exporter uses OSRM geometry, matched OpenStreetMap ways, Byway lane and grade modeling, bundled OpenCities terrain and mapped bridge decks. The Bay Bridge connector includes [engineering-based grade estimates](../public/bridge/README.md). Named live searches may contact Nominatim. Custom routes use OSRM and a bounded Overpass lookup at the shot start. Missing road tags use Byway's estimated dimensions, including outside that lookup window. Omit `--offline` to allow terrain samples outside the bundled grids from Mapzen Terrarium tiles hosted on AWS. Decoding uses the sharp package distributed with Byway's existing dependencies. Check `warnings`, `elevationSource` and `wayId` before use. Missing terrain falls back to zero meters. Elevations are suitable for simulation only.

Keep visible credit for [OpenCities](https://opencities.dev) and © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Retain the sources in the JSON and any additional credits required by the destination scene.
