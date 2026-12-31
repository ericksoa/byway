# Route-matched video

Each folder contains a silent MP4, its poster frame and a route manifest. Recorded views show the original trip, including its traffic and signs. The app draws map progress and can mix a separate tour narration. A recorded frame does not establish present-day conditions.

## San Francisco to I-280

The [comma2k19 dataset](https://huggingface.co/datasets/commaai/comma2k19) is © 2018 comma.ai under the [MIT license](sf-daly-city/LICENSE). See also [A Commute in Data](https://arxiv.org/abs/1812.05752). The video uses consecutive segments 4, 5 and 6 from the same trip in Chunk 1, beginning 2018-07-29 at 18:21:20 UTC. The [manifest](sf-daly-city/drive.json) identifies the archive paths. The three one-minute streams contain 1,200 frames each, with no dropped frames at the joins. They were joined, cropped vertically from 1164 × 874 to 1164 × 654, adjusted for contrast, gamma and saturation, and encoded in H.264 at 20 fps.

The recorded frame positions were converted from Earth-centered Cartesian coordinates to WGS84. OSRM routed through points sampled every five seconds, retaining the full street polyline. Each frame was projected to that line in travel order. The largest observed lateral offset was 6.1 m. The camera is in a real traffic lane and need not coincide with the road center. The stop at the intersection is part of the original recording.

## Blue Gray Trail

[US 33 in West Virginia 1](https://commons.wikimedia.org/wiki/File:US_33_in_West_Virginia_1-ftOd1hgDi5c.webm) by Andy Arthur, 20 October 2017. Commons lists [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The source file also identifies [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The one-minute H.264 excerpt is silent, 2560 × 1440 at 30 fps. The visible GPS readout provides 61 position fixes. OSRM mapped these along 1,395.9 m of eastbound US 33. The app interpolates between fixes. The source speed readout and the speed estimated along the mapped line may differ.

## Pelješac coast

[Driving through Kapetani 170309](https://commons.wikimedia.org/wiki/File:Driving_through_Kapetani_170309.webm) by Quahadi, 14 June 2024. The excerpt and poster remain licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The excerpt begins 21.1 seconds into the source and was transcoded without sound to 3840 × 2160 H.264 at 30 fps. The route follows the D414 toward Orebić. The starting point, curves and a roadside shop were used to estimate positions over time along an OSRM path. No per-frame GPS or camera calibration was supplied. Focus briefly softens about 22 seconds into the excerpt.

## Additional scenes

Set `BYWAY_CAMERA_DIR` to an absolute local directory and restart Byway. Acceptable layouts are one folder per clip, or one clip directly in the directory. Each clip needs a `drive.mp4` playable in the browser, `drive.json` and optionally `poster.jpg`. Keep the files in a dedicated directory. This library is served through the local app. [Export the camera](../../docs/export-drive.md) for a 3D render. A `byway.drive.v1` file labels the result as rendered. For original footage use `byway.capture.v1` and include the source date, attribution and a timestamped path as in the examples above. Use only footage you are authorized to present.

Selecting a library item loads its own route. New routes must fit completely inside the clip, in the same direction. Matching checks both ends, the vertices of both polylines, intermediate locations and local headings. Small offsets are tolerated. Nearby parallel roads may still be ambiguous. The interactive 3D option remains available. An exact solution for a new street needs its own registered imagery or scene.

Routes and map-derived metadata use [OSRM](https://project-osrm.org/) and data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Video rights are separate as noted above.

## Union Square · Powell Street

The [Union Square render](union-square/drive.mp4) is a silent 300 m Godot simulation. Its [manifest](union-square/drive.json) contains the 30 fps timeline, route and asset credits. The app adds the RoadLore cast at playback. Photography by Dietmar Rabich and Evan0512, [adapted under CC BY-SA 4.0](../../public/landmarks/credits.html). Maps © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [OpenCities](https://opencities.dev). Keep these credits with the video.
