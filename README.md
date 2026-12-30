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

**Explore drives** includes four curated trips, each with a separate return route. The road traces, sign records, stories and 66 audio clips for these trips are bundled.

| Trip | Destination | Highlights |
| --- | --- | --- |
| Across the Bay | San Francisco → Oakland | Street-level shops, both decks of the Bay Bridge, Yerba Buena Island |
| Cascade Foothills | Seattle → Snoqualmie Falls | Pioneer Square, Lake Washington, Issaquah |
| Pacific Coast Highway | San Francisco → Monterey | Pacifica, Pigeon Point, Santa Cruz |
| Road to Paradise | Seattle → Mount Rainier | Puyallup, Longmire, Jackson Visitor Center |

For a custom drive, enter place names, street addresses, landmarks or latitude and longitude. You can also choose **Use my location** in either field. **Pick on map** lets you pan, zoom, search the world, and drop a start and destination pin. When the closest drivable street is more than 20 m from a custom pin, the planner shows the offset. Select a local catalog suggestion, choose Search for possible matches, or submit a name directly to use the top match. Click the atlas to zoom and pan. A connected drivable route and an internet connection are required for new trips. The planner's time is a routing estimate. Simulation time varies with speed, curves and playback rate.

![Driving along Powell Street in San Francisco](docs/drive.jpg)

## On the road

- The clock opens time controls. Choose dawn, noon, sunset, night or a specific time. The sun follows an equinox path at the car’s latitude. Choose a fixed time, a real-time clock, or a day every 2, 10 or 30 minutes of playback at 1×. The clock pauses with the car. The default is a 30-minute day starting at 4:45 pm solar time.
- Click the elevation indicator for grade, coordinates, mapped lane count where available, and a link to the road in OpenStreetMap. Click the name above the map to see nearby businesses, addresses, hours and source records.
- Space pauses or resumes. The arrow keys move two percent along the route. Use the scrubber to seek precisely. The speed button cycles through 1× to 60×.
- C switches between driver, chase and aerial cameras. M toggles sound. Escape ends the drive.
- Select a chapter to read its transcript and sources or jump to another chapter. Use the circular arrow to replay it. Choose History, Food, Economy or Off under Audio guide.
- Select a sign in the upper right to inspect its data and see which parts are estimated.
- The record button saves the 3D view with map credits, ambience and recorded narration in MP4 or WebM. Click it again to download. The map and player controls stay out of the frame. Recordings buffer in browser memory, so shorter clips work best. Both local and ElevenLabs narration feed the same recorder.

![Driving west on the upper deck](docs/upper-deck.jpg)

![Bay Bridge after nightfall](docs/night.jpg)

## Narration

The default guide uses a stock Kokoro voice for the featured trips. See [voice credits and rebuild instructions](public/guide/README.md) and [chapter text and sources](data/stories.json). Custom routes use nearby English Wikipedia extracts and local [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) narration. The first custom chapter downloads and verifies about 92 MB of model files. Run `npm run voice:prepare` to do that ahead of time. The local engine uses the same Michael voice as the bundled clips. Short phrases are cached on this computer. There is no browser or OS speech fallback. When audio fails, the chapter transcript remains available. Article selection favors the chosen topic, and coverage varies. A chapter's source opens the full article. Wikipedia material is adapted under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit those articles when sharing a custom guide.

For your own authorized ElevenLabs voice, copy `.env.example` to `.env`, set `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID`, restart the server and select **Settings → Narrator → ElevenLabs**. This sends chapter text to ElevenLabs and uses account credits. If ElevenLabs fails, you will see a notice before Kokoro takes over. The server keeps the key private and caches synthesized clips in `.cache/` by text and voice. Neither file is tracked. No personal voice samples are included.

## Data coverage and limits

- Map: [OpenCities](https://opencities.dev), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). The [348-place catalog](public/cities/catalog.json) pins [the source revision](https://github.com/william-wei-zhu/opencities/tree/ff94e7d4a9fc7b6e3d74c744cf20e0ba331206af). Seattle, Bellevue, San Francisco, Oakland, Daly City and Santa Cruz are bundled. Other maps load from GitHub on demand. [Place-specific sources](public/cities/sources.json) include USGS 3DEP, USDA NAIP and local tree inventories. See [data license](public/cities/DATA-LICENSE.md), [attribution](public/cities/ATTRIBUTION.md) and the in-app credits and downloads.
- The atlas uses [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org/) and OpenStreetMap. [Nominatim](https://nominatim.org) handles explicit searches. [OSRM](https://project-osrm.org) returns street paths. [Overpass](https://overpass-api.de/) matches consecutive route coordinates to actual road segments, with direction, lanes, surface, width, speed, bridge and tunnel information where recorded. On routes over 250 km or 6,500 points the app requests bounded sections as the car moves. The Seattle sign inventory and OpenCities intersection names can still load independently. [City sign sources](public/signs/cities/sources.html) and [road features](data/signs) retain provenance. A mapped speed attribute alone never creates a physical speed sign.
- Seattle inventory plates use recorded faces and coordinates where direction and road geometry match. San Francisco street signs use SFMTA inventory and Public Works block ranges where matched. Other signs can reconstruct mapped streets and exits with estimated layouts and positions. US signs draw on the [Federal Highway Administration MUTCD, Part 2](https://mutcd.fhwa.dot.gov/kno_11th_Editionr1.htm). Signal phases, traffic, lane widths and roadside details are illustrative. Use Byway for sightseeing only.
- Road geometry preserves the full returned OSRM polyline. The mesh subdivides segments while keeping every bend. Lane offsets and camera pitch follow the road profile. No synthetic link is drawn between disconnected endpoints. Mapped OpenCities bridge decks are matched by proximity and alignment. Where structural elevation is unavailable, the road profile interpolates between bridge and tunnel approaches. The [Bay Bridge model](public/bridge/README.md) adds surveyed support locations and engineering-based grade estimates for two overlapping decks. Other bridges rely on available map data. Missing widths, lane counts and heights use estimates.
- Beyond catalog coverage, the app streams nearby OpenFreeMap building, business, road and land-cover features and [Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Ground textures include [USDA and USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) and [EOxCloudless by EOX IT Services GmbH](https://maps.eox.at), modified Copernicus Sentinel data 2016, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It resamples the imagery onto the live terrain mesh. Remote layers load asynchronously. Coverage, resolution and freshness vary. The route can continue with reduced detail if any of these layers is unavailable.
- The [business data](public/businesses/sources.html) contains 13,498 named places and 48,226 address-only records in the six bundled areas. A shop is attached to a specific building using OSM IDs or unambiguous geometric matches. A building address is marked separately from an address confirmed for a business. [Street furniture](public/furniture/sources.html) covers mapped benches, bins, hydrants, planters and postboxes. Locations and opening hours can change.
- The moving view is a simulation. Entrances, finishes, lettering, sky, traffic and signal timing are illustrative. Complex interchanges and gaps between data sources can still produce clipping, elevation seams or repeated materials. The planner uses scenic artwork and a rendered view of the bridge. Tree textures and the facade and storefront texture sheets are generated artwork. See [sky photography](public/surface/skies.md), [PBR materials](public/surface/PBR.md) and [water shader license](public/surface/ripples.md).
- Custom trips send searches, coordinates or route geometry to public map and knowledge services. The services are shared and may throttle or reject requests. This is a single-user local app. For greater traffic, configure suitable providers and review their usage policies. The server supports overrides in [the example environment file](.env.example).

## Motion and architecture

The asphalt retains the full route polyline. The driver travels along an interpolated lane path with gradual changes in lateral position, width, heading and grade. A worker prepares upcoming terrain, streets and facades while the current neighborhood stays visible. The renderer uploads new buffers over several frames. Seeking, switching coverage areas, very fast playback or browsers without worker canvas support can still involve synchronous reconstruction.

Footprints are checked against the road width and height along the route. Buried records are removed from the scene. The renderer trims conflicting footprints and keeps shops only on surviving wall segments. The audit found six conflicting footprints and no remaining overlaps in 504 sampled local map windows. The audit checks bundled coverage and cannot certify every map.

Where supplied, buildings use the original roof, colors, window types and taper profiles. Missing details are estimates, including the window interiors, trim, balconies, lighting and some small residential roofs. Street placards use the crossing's [municipality](public/signs/cities/sources.html) independently of the active 3D scene. In San Francisco the street blade uses dark lettering on white. Only matched block ranges get a number tab. Highway guides use their own conventions.

[Compare old and new views](docs/drive-comparison/index.html) by opening the file locally. The longest observed frame across three 406-meter sample runs fell from 166.7 to 33.3 ms. The old 22-meter benchmark below measures steady rendering only. Both tests use a 1280 × 720 Chrome viewport on an M2 Pro. Results depend on hardware, route and network cache.

```sh
npm run test:clearance
npm run test:drive
npm run test:drive -- "Tokyo Station, Japan" "Tokyo Tower, Japan"
```

The last command exercises live map providers for a custom trip. Use two connected places at least 406 meters apart and set `OUTPUT` to save results in another directory.

## Rendering and verification

**Cinematic** uses shadow-tested volumetric scattering, physically based materials, planar reflections, atmospheric perspective and depth-dependent lens blur. **Deep focus** keeps the first four effects. **Performance** skips those effects while preserving route and elevation data. The graphics choice applies to the next drive.

Open [the earlier five-pass comparison viewer](docs/rendering/index.html) locally to view the earlier lighting and material study, captured before the motion and architecture update. The [benchmark](scripts/compare.mjs) runs in Chrome and records 1280 × 720 frames and timing samples. The benchmark loads the selected neighborhood, elevation grid and aerial imagery before timing. Each step includes the preceding changes.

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
