# Byway

Pick two places, follow the road in 3D and hear stories as you pass through. Byway runs locally in a browser. The car follows a route automatically, so you can focus on the road, listen to a chapter or change the camera.

![Planner with a route across Lake Washington](docs/planner.jpg)

## Start a drive

Use Node 22.14 or newer and a browser with WebGL 2 and graphics acceleration. Run these commands from the project directory.

```sh
npm ci
npm run build
npm start
```

Open [Byway](http://127.0.0.1:5173). For live development use `npm run dev` instead. The Node server handles routing and narration and binds to the loopback interface. A static file host alone cannot run the app.

**Explore drives** includes three curated trips, each with a separate return route. The route, main atlas excerpts, sign records, stories and 51 audio clips for these trips are bundled.

| Trip | Destination | Highlights |
| --- | --- | --- |
| Cascade Foothills | Seattle → Snoqualmie Falls | Pioneer Square, Lake Washington, Issaquah |
| Pacific Coast Highway | San Francisco → Monterey | Pacifica, Pigeon Point, Santa Cruz |
| Road to Paradise | Seattle → Mount Rainier | Puyallup, Longmire, Jackson Visitor Center |

For a custom drive, enter place names, addresses or latitude and longitude. Select a local catalog suggestion, choose Search for possible matches, or submit a name directly to use the top match. Click the atlas to zoom and pan. A connected drivable route and an internet connection are required for new trips. The planner's time is a routing estimate. Simulation time varies with speed, curves and playback rate.

![Driving along Geary Street in San Francisco](docs/drive.jpg)

## On the road

- Space pauses or resumes. The arrow keys move two percent along the route. Use the scrubber to seek precisely. The speed button cycles through 1× to 60×.
- C switches between driver, chase and aerial cameras. M toggles sound. Escape ends the drive.
- Select a chapter to read its transcript and sources or jump to another chapter. Use the circular arrow to replay it. Choose History, Food, Economy or Off under Audio guide.
- Select a sign in the upper right to inspect its data and see which parts are estimated.
- The record button saves the 3D view with map credits, ambience and recorded narration in MP4 or WebM. Click it again to download. The map and player controls stay out of the frame. Recordings buffer in browser memory, so shorter clips work best. Device speech cannot be captured through Web Audio.

## Narration

The default guide uses a stock Kokoro voice for the featured trips. See [voice credits and rebuild instructions](public/guide/README.md) and [chapter text and sources](data/stories.json). Custom routes use nearby English Wikipedia extracts with device speech. Article selection favors the chosen topic, and coverage varies. A chapter's source opens the full article. Wikipedia material is adapted under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit those articles when sharing a custom guide.

For your own authorized ElevenLabs voice, copy `.env.example` to `.env`, set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`, restart the server and select **Settings → Narrator → ElevenLabs**. This sends chapter text to ElevenLabs and uses account credits. The server keeps the key private and caches synthesized clips in `.cache/` by text and voice. Neither file is tracked. No personal voice samples are included.

## Data coverage and limits

- Map: [OpenCities](https://opencities.dev), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). The [348-place catalog](public/cities/catalog.json) pins [the source revision](https://github.com/william-wei-zhu/opencities/tree/ff94e7d4a9fc7b6e3d74c744cf20e0ba331206af). Seattle, Bellevue, San Francisco, Daly City and Santa Cruz are bundled. Other maps load from GitHub on demand. [Place-specific sources](public/cities/sources.json) include USGS 3DEP, USDA NAIP and local tree inventories. See [data license](public/cities/DATA-LICENSE.md), [attribution](public/cities/ATTRIBUTION.md) and the in-app credits and downloads.
- The atlas uses [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org/) and OpenStreetMap. [Nominatim](https://nominatim.org) handles explicit searches. [OSRM](https://project-osrm.org) returns street paths. [Overpass](https://overpass-api.de/) supplies optional road features on custom routes up to 250 km and 6,500 coordinates. The Seattle sign inventory and OpenCities intersection names can still load independently. [City sign sources](public/signs/cities/sources.html) and [road features](data/signs) retain provenance. A mapped speed attribute alone never creates a physical speed sign.
- Seattle inventory plates use recorded faces and coordinates where direction and road geometry match. Other signs can reconstruct mapped streets and exits with estimated layouts and positions. US signs draw on the [Federal Highway Administration MUTCD, Part 2](https://mutcd.fhwa.dot.gov/kno_11th_Editionr1.htm). Signal phases, traffic, lane widths and roadside details are illustrative. Use Byway for sightseeing only.
- The moving view is a rendered interpretation. Building footprints and landmarks come from mapped places. Grades, tunnels and stacked roads are simplified. Outside mapped areas, terrain and vegetation are procedural. Expect occasional clipping, repeated textures and scene changes at coverage boundaries. Scenic planner covers, tree textures and storefront and facade atlases are generated artwork. Sky courtesy of [Belfast Sunset Pure Sky](https://polyhaven.com/a/belfast_sunset_puresky). See [PBR material credits](public/surface/PBR.md) and [water shader license](public/surface/ripples.md).
- Custom trips send searches, coordinates or route geometry to public map and knowledge services. The services are shared and may throttle or reject requests. This is a single-user local app. For greater traffic, configure suitable providers and review their usage policies. The server supports overrides in [the example environment file](.env.example).

## Rendering and verification

**Cinematic** uses shadow-tested volumetric scattering, physically based materials, planar reflections, atmospheric perspective and depth-dependent lens blur. **Deep focus** keeps the first four effects. **Performance** uses the original renderer. The graphics choice applies to the next drive.

Open [the comparison viewer](docs/rendering/index.html) locally to drag between screenshots of the same three road positions. The [benchmark](scripts/compare.mjs) runs in Chrome and records 1280 × 720 frames and timing samples. Each step includes the preceding changes.

| Stage | Seattle | Forest | Coast |
| --- | ---: | ---: | ---: |
| 0 · Baseline | 60 fps | 60 fps | 60 fps |
| 1 · Light shafts | 60 fps | 60 fps | 60 fps |
| 2 · Surface materials | 60 fps | 60 fps | 60 fps |
| 3 · Planar water | 60 fps | 60 fps | 60 fps |
| 4 · Atmospheric perspective | 60 fps | 60 fps | 60 fps |
| 5 · Cinematic lens | 60 fps | 60 fps | 60 fps |

Measured on an Apple M2 Pro with Chrome using Metal. The browser capped these short, warmed 2.2-second moving samples at 60 Hz. They exclude startup, city downloads, lengthy drives, recording and high-density displays. The raw files in [docs/rendering](docs/rendering) include 95th-percentile frame intervals. Re-run any stage by passing a number from 0 through 5. Use a fresh output directory to preserve the original comparison.

```sh
npm test
OUTPUT=/tmp/byway-results npm run compare -- 5
```
