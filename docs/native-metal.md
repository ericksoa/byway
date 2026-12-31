# Native driving on Apple Silicon

[Watch the narrated San Francisco drive](metal-san-francisco.mp4). The 27.7-second shot runs continuously from Geary Street onto Powell Street at 1920 × 1080. It uses an accelerated sunset and the bundled Kokoro history guide.

![Geary Street with the native driving controls](metal-hud.jpg)

## Start from the planner

Install Node 22.14 or later for arm64 and Google Chrome. Run the following in the repository directory.

```sh
npm ci
npm run native:install
npm run native:prewarm
npm run build
npm start
```

The installer downloads [Godot 4.8 stable](https://github.com/godotengine/godot-builds/releases/tag/4.8-stable), verifies the pinned SHA-256 digest and extracts it to the local project cache. An absolute `BYWAY_GODOT` executable path can select a separate installation. The optional prewarm command prepares the first 1.8 km of the San Francisco to Oakland drive. Run `npm run native:prewarm -- --sections 12` to prepare the full 3.6 km opening cache. Preparing a new route can take tens of seconds. Keep the browser tab open for the guide and road ambience.

Open [San Francisco to Oakland](http://127.0.0.1:5173/?drive=sf-oakland&view=metal), choose **Godot · Metal** under **Road view** and press **Start drive**. A native window opens. The car follows the route automatically. Any connected route from the planner can use this mode. A recorded clip or a Gaussian reconstruction keeps its own trajectory and viewer. Choose [Interactive 3D](http://127.0.0.1:5173/?drive=sf-oakland&view=3d) to stay in the browser.

| Control | Action |
| --- | --- |
| Space | Pause or resume |
| Q or **What’s that?** | Ask RoadLore about the sight named on the button. Keep the planner tab open. |
| C | Switch between driver and chase cameras |
| L | In driver view, look toward a mapped landmark within 175 m. Surrounding buildings can obscure the view. |
| Drag, then release | Look around and ease back to center |
| R | Recenter immediately |
| Left and right | Seek two seconds within the current section |
| Click the speed button | Cycle through 1×, 2×, 3× and 0.5× |
| Up and down, or the browser’s Playback menu | Change speed in 0.25× steps from 0.25× to 3× |
| Escape or End drive in the browser | Close the drive |

### Ask RoadLore on Metal

Point the camera toward a landmark, shop sign or cable car track. The upper-right button shows the leading mapped subject that passes the camera’s depth check. Press **Q** in the native window. The guide pauses for the answer and the car continues driving. Press **Space** to hold the view. Buildings can hide a subject, and some stretches have no mapped targets.

Switch to the planner tab for sources, replay and follow-ups. In that tab, press **?** to type or **V** to speak after [local microphone setup](../README.md#optional-microphone-setup). Pause to send or press **V** again. The limit is 15 seconds. The browser handles microphone access and plays the reply. See [Ask RoadLore](../README.md#ask-roadlore) for coverage, privacy and voice costs.

### Playback

Move the pointer to reveal the bottom controls. The selected multiplier stays visible above the speedometer whenever it differs from 1×. You can change it while paused. The car’s speedometer shows the vehicle’s road speed, so a car traveling at 27 mph still reads 27 mph when you watch at double speed. The drive clock, traffic, and sun advance faster. Speech plays at its usual pace. Downloads and preparing the next section can still cause a wait at higher rates.

The on-screen clock accumulates simulated drive time across 300 m sections. The browser shows progress along the full route and plays narration according to actual road distance. Select History, Food, Economy or Off before launch. The cast prepares new topics while you listen. Replay, more and skip controls are in the browser. Configure an authorized ElevenLabs voice in the local environment and select it in Settings to use that provider. The default uses the RoadLore cast. The native HUD follows speaker changes. The standalone command below launches a silent window.

```sh
npm run native -- --from "San Francisco, CA" --to "Oakland, CA" --hour 16.45 --cycle 48
npm run native -- --from "35.681236, 139.767125" --to "35.65858, 139.74543" --camera driver
```

## Custom trips

[Drive two pins on University Avenue](http://127.0.0.1:5173/?from=37.444921,-122.162595&to=37.449063,-122.158512&view=metal) or choose any connected endpoints. The desktop player keeps one export session alive for the drive. One exporter serves the entire trip, including presets. It reuses the browser, maps, terrain, textures, signs and roadside lookups. If the worker stops, the server can retry with the standalone exporter. The session ends at the destination or on cancellation.

The planner reports [scenery coverage](../README.md#scenery-on-custom-routes). The player tab shows the active section’s nearby map counts. These are inventory counts. The renderer also checks road clearance, distance and visibility. Private routes stay out of the persistent section cache. The optional Cyclomedia viewer is browser-only.

## Rendering and coverage

Chrome prepares mapped geometry, texture files, traffic and camera positions in a local coordinate system. Godot renders the meshes directly with Forward+ on Metal. The native renderer uses scanned asphalt and stone, material normals, reflective glass, interior parallax, moving vegetation, shadows, screen-space reflections and indirect lighting, volumetric fog and temporal antialiasing. A changing equinox sun follows latitude. Street lamps use the positions of the modeled light fixtures. Headlights illuminate the road in both camera views.

The planner and native scene builder resolve the endpoints with the same OSRM provider. Native sections share one route. The car follows a smoothed lane path, slows before bends and respects numeric mapped speed limits. Stop signs and selected signals produce braking and brief waits. Signal phases are simulated. They do not reflect live signal timing. The planner reports how much road is ready ahead. At 1× the native player targets four 300 m sections ahead, at 2× eight and at 3× twelve. These are disk targets. The renderer decodes at most two future scenes at fast playback. Content-matched textures can be shared while either scene needs them. A separate 2 GiB replay cache retains up to the first 12 sections of each canonical bundled route for seven days. Least recently used entries can expire sooner. Custom addresses remain outside the replay cache.

The browser and native exporter retain up to six recent or approaching detail windows. Fast drives fetch the next two windows of scenery and terrain ahead of time. A failed speculative lookup can retry when it reaches the foreground. Slow connections or costly sections can still exhaust the reserve. Geometry, traffic and lighting can change visibly where sections meet.

### Playback checks

On an Apple M2 Pro, a 3× test on a [custom US 101 airport approach](http://127.0.0.1:5173/?from=37.6397648,-122.4056668&to=37.62746,-122.40131&view=metal) logged three buffering episodes totaling about 20.9 seconds by 1.60 km on the preceding build. Repeated tests after these changes reached 1.91 km and 2.23 km without a reported buffering state. A separate run starting 7.60 km into SF–Oakland covered another 4.82 km and reached 12 exported sections ahead. It reported no buffering. The tests polled local player status approximately every 100 ms, with native reports every 200 ms. They exclude initial loading. Network and system conditions differed between runs. These observations cannot rule out frame hitches or predict other routes.

The models reconstruct whatever the source data describes. Real-world accuracy varies by place. Distant skylines, industrial lots, inferred facades and pedestrians can look simplified. The app uses tagged businesses and available storefront photos. Most lettering and mounting geometry are reconstructed. Advertising artwork is illustrative. The buildings and traffic in this demo are a simulation. See the [map, signage and asset sources](../README.md#data-coverage-and-limits).

| Browser Ultra | Godot Forward+ on Metal |
| --- | --- |
| ![Browser chase camera at 18 m](browser-geary.jpg) | ![Native chase camera at 18 m](../public/metal-sf.jpg) |

Both views follow the same San Francisco route at approximately 18 m in damp afternoon conditions. The cameras and traffic planners differ. The native camera excludes a van that loses clearance in the upcoming turn.

![Powell Street at night](metal-night.jpg)
![Mapped I-80 destinations from the driver camera](metal-highway.jpg)
![Illustrative advertising in San Francisco](metal-billboards.jpg)
![Driver camera near Mount Rainier](metal-rainier.jpg)

## Measurements

On an Apple M2 Pro, Godot reported Metal 4.0, Forward+ and Apple8. These two offscreen runs used a moving chase camera, the HUD, a 48× clock, damp pavement and 600 displayed frames after warmup in the first San Francisco section. They exclude section loading and video encoding. The two highest settings use the same lighting features.

| Resolution | Average fps | 95th percentile frame time | Longest frame |
| --- | ---: | ---: | ---: |
| 1920 × 1080 | 39.3 | 31.2 ms | 84.5 ms |
| 1600 × 900 | 49.8 | 25.9 ms | 43.5 ms |

The 30 fps film uses an independent simulation clock. Capturing each frame can take longer than displaying it. No remote renderer is required.

## Reproduce a shot

The following exports one section, benchmarks it and captures a film. Film encoding requires FFmpeg and FFprobe with libx264 support. Use a new output directory for each clip.

```sh
npm run native:scene -- --preset sf-oakland --out .cache/native --start 0 --length 300 --speed 12 --hour 16.45
.cache/godot/Godot.app/Contents/MacOS/Godot --position -6000,-6000 --rendering-driver metal --audio-driver Dummy --path native -- --scene="$PWD/.cache/native" --hour=16.45 --cycle=48 --damp=.8 --benchmark=600 --width=1920 --height=1080
npm run native:film -- --scene .cache/native --out previews/metal/union-square --camera chase --hour 16.45 --cycle 400 --damp .8 --title "Union Square at dusk"
BYWAY_CAMERA_DIR="$PWD/previews/metal" npm start
```

For a film that opens on a landmark, add `--camera driver --landmark "Dewey Monument · Union Square"` in place of the chase camera. Use the exact name of a nearby landmark mesh from the exported scene. The camera returns to the road over the first six seconds. The [Union Square example](../data/camera/union-square/drive.json) uses a speed cap of 11 m/s, hour 14.45, fixed time and dampness 0.6.

A single export covers up to 320 m. Use `--from` and `--to` or `--route-file` in place of `--preset` for another route. Interactive playback automatically advances through successive exports. The film tool writes a silent MP4, poster, per-frame geographic timeline and source information for **Explore drives**. The example in this repository also includes a separately mixed guide chapter and road noise.

## Credits

- Godot Engine contributors, Juan Linietsky and Ariel Manzur, [MIT license](../native/GODOT-LICENSE.txt). The engine downloads separately.
- Greg Zaal and Jarod Guest, [Kloppenheim 06 Pure Sky](https://polyhaven.com/a/kloppenheim_06_puresky) and [Kloofendal 38d Partly Cloudy Pure Sky](https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky), [Poly Haven CC0](https://polyhaven.com/license).
- [Surface scans](../public/surface/PBR.md), [facades and room panoramas](../public/architecture/README.md) and [Mapzen terrain](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- [Car Concept](../public/vehicle/credits.html) by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, based on a design by Unity Fan, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Modified paint, lights, trim and animation. See [van artwork](../native/vehicles/LIVERY.md) and [campaign credits](../public/campaigns/credits.json).
- [OpenCities](https://opencities.dev), [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [OSRM](https://project-osrm.org/), [local survey credits](../public/cities/credits.html) and [storefront sources](../public/storefronts/credits.html). The San Francisco clip includes adapted photography credited in the MP4 and the storefront sources. Retain the corresponding licenses when redistributing.
