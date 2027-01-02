# Byway

Take the RoadLore cast for a drive. Deez Nuts follows the food, Amanda Hugginkiss reads the landscape, and Harold Paratestes knows how the freight gets through. Chris Peacock joins the trip from Queens. Byway follows the mapped roads while the cast tells stories.

**Ask Codex or another coding agent**

> Set up Byway from https://github.com/ericksoa/byway and open it with the RoadLore cast.

The original recordings work without a key. To [cast your own crew](#cast-your-own-crew), open **Audio guide → Cast voices**. Follow the ElevenLabs link, then paste your key in Byway. Keep the key out of chat.

[Watch the narrated preview](https://github.com/ericksoa/byway/releases/download/roadlore-1/Byway-RoadLore.mp4) · [Download the seven-drive scenery pack](https://github.com/ericksoa/byway/releases/download/roadlore-1/Byway-Metal-Drives.zip) · [Run locally](#start-a-drive)

On a running installation, try [Union Square with the full cast](http://127.0.0.1:5173/?drive=union-square) or [Golden Gate Bridge to the eight turns on Lombard](http://127.0.0.1:5173/?drive=golden-lombard). Press **Q** to [ask RoadLore](#ask-roadlore) about the view. [Native setup and performance](docs/native-metal.md) covers the Apple Silicon version.

[Drive the January ice storm](http://127.0.0.1:5173/?drive=columbia-gorge&weather=ice) from Troutdale to Vista House in the white ’74 Gran Torino. Press **C** for the windshield view. **Settings → Weather** brings freezing rain and a 20 mph east wind to any simulated drive. [Film notes](docs/field/ice-storm.md) · [Highway survey](docs/field/columbia-gorge.md)

[Drive US 101 to Eureka](http://127.0.0.1:5173/?drive=redwood-highway) from San Francisco, or [take the Avenue of the Giants](http://127.0.0.1:5173/?drive=redwood-avenue). Start in [Richardson Grove](http://127.0.0.1:5173/?drive=redwood-highway&stop=richardson-grove-state-park) for the highway through the trees. [See the drive, sign sources and before-and-after views](docs/field/redwood-drive.md).

For contributors, [the Byway RoadLore skill](.agents/skills/byway-roadlore/SKILL.md) covers original comedy missions, drive reviews, photographic measurements, local signs and upstream map contributions. Try asking Codex to “use $byway-roadlore to check the next five miles north of Leggett, then pitch a mission around a sign we can see from the car.”

[Drive Breezewood after dark](http://127.0.0.1:5173/?drive=breezewood&stop=the-strip&hour=20&view=3d) or [arrive from Exit 161](http://127.0.0.1:5173/?drive=breezewood-east&stop=the-strip-westbound&hour=20&view=3d). Follow the illuminated Lincoln Highway signs through the stretch where I-70 east shares pavement with US 30 west. The [field report](docs/field/breezewood.md) compares the two approaches, the roofs and the mapping contributions.

On the California coast, try [17-Mile Drive](http://127.0.0.1:5173/?drive=pebble-beach), [Carmel-by-the-Sea](http://127.0.0.1:5173/?drive=carmel), [Carmel Valley](http://127.0.0.1:5173/?drive=carmel-valley), [Point Lobos](http://127.0.0.1:5173/?drive=point-lobos) or [Highway 1 through Big Sur to Los Osos and San Luis Obispo](http://127.0.0.1:5173/?drive=highway-1-south). Choose from **39 scenic starts**. Point Lobos is a simulation of visitor access. Check the park’s current status before going.

[Explore the field atlas](http://127.0.0.1:5173/survey/coast/index.html) to inspect a roof or [compare Carmel Mission with the photograph](http://127.0.0.1:5173/survey/coast/index.html?compare=mission). The [survey report](docs/field/carmel-survey.md) describes the evidence, the modeling process and the [OpenStreetMap review](docs/field/osm-contributions.md).

![The turn from Geary onto Powell Street](docs/powell-street.jpg)

The [Union Square render](data/camera/union-square/drive.json) follows a continuous 300 m section of the Oakland drive. The app adds the selected audio guide during playback. The stored video has no voice track. The opening camera looks at the Dewey Monument and returns to the road as it approaches the St. Francis Hotel. See [mapped plaza details and photo permissions](public/landmarks/credits.html). Hotel and storefront imagery adapted from photographs by Dietmar Rabich and Evan0512 under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Open scenery

- [CC0 street models](public/furniture/sources.html) include benches, bins, hydrants and planters. Byway places them using mapped positions, checks the road and sidewalk surfaces and skips unsafe placements. The catalog lists furniture data in 99 places. Coverage and model fidelity vary.
- [Tree and roadside vegetation](public/vegetation/README.md) combines four additional Poly Haven broadleaf forms with scanned grass and shrub silhouettes. [Surface scans](public/architecture/README.md) include weathered granite for the plaza.
- [Street railways](public/tracks/sources.html) follow 545 OpenStreetMap ways in parts of San Francisco, Seattle, Toronto, Melbourne and Lisbon. The strips follow the local track gauge and lie on the asphalt triangles. Only cable tramways receive a center slot. Run `node scripts/railways.mjs` to refresh the five regional inventories.

![Mount Rainier National Park near Longmire](docs/longmire.jpg)

## In the native window

![Native drive on Geary Street with Godot and Metal](docs/metal-hud.jpg)

Map data from [OpenCities](https://opencities.dev) and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Touring car adapted from [Car Concept](public/vehicle/credits.html) by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

## Start a drive

Use Node 22.14 or newer and a browser with WebGL 2 and graphics acceleration. Run these commands from the project directory.

```sh
npm ci
npm run build
npm start
```

On an Apple Silicon Mac with Chrome, run `npm run native:install` and optionally `npm run native:prewarm` before starting the server. The planner then defaults to [San Francisco to Oakland on Metal](http://127.0.0.1:5173/?drive=sf-oakland&view=metal). Choose **Start drive** and leave the browser tab open for audio.

Open [Byway](http://127.0.0.1:5173). For live development use `npm run dev` instead. The Node server handles routing and narration and binds to the loopback interface. A static file host alone cannot run the app.

## Describe a drive

Choose **Describe a drive**, type a request in English and press **Preview drive**. The map numbers the stops. Select **View itinerary** to check the order, distances and sources before choosing **Start drive**. **From & to** restores the two-point planner.

For **Local AI**, [install Ollama](https://ollama.com/download), start it and run `ollama pull qwen3:4b` once (about 2.5 GB). The planner requests structured output from Ollama on this computer. You can set `BYWAY_PLANNER_MODEL` to another installed model with structured output support. Without the model, **Basic matching** handles simple trips and tours. A timed neighborhood request needs the model. The two-point form works independently.

| Try typing | What to expect |
| --- | --- |
| Drive around Portland, Oregon and tell me about the history, going to all the notable places. | A loop past a selection of local landmarks. RoadLore cues stories as the car approaches places with matching articles. |
| I have ten minutes. Take a spin through the Queen Anne neighborhood in Seattle and talk about local industry. | An out-and-back loop on local streets with the economy guide. |
| Take me on a food tour of Montréal with 5 stops. | A loop that favors food and drink destinations. |
| Drive from Seattle to Tacoma via Renton and tell us about the economy. | A road trip with a named stop and the economy guide. You can name up to six intermediate stops. |
| Take me on a drive through the Russia/Ukraine border. | A historical simulation on E105 from [January 2021 OpenStreetMap geometry](data/border-archive.json). Scenery is illustrative. The simulation gives no information about current travel in the conflict zone. |

The model identifies the origin, area, named stops, time and narration topic. For sightseeing, it ranks candidates from OpenStreetMap and English Wikipedia. The planner checks the returned IDs and finds connected roads near three to eight distinct sights. Some stops may be several blocks away or out of sight. [Natural Earth](https://www.naturalearthdata.com/) supplies potential border roads. Check the preview for historical and generalized atlas routes. A mapped crossing does not establish access or safety.

**Neighborhood loops** can start at a named location or numbered street address. Give a town and region to distinguish similarly named streets. You can ask to circle a cul-de-sac first when the street has a mapped turning circle. The car follows a curved path with an estimated radius where measurements are unavailable. The planner looks for connected streets within the mapped neighborhood, using a radius when boundaries are unavailable. OSRM verifies the route. Where a start or maneuver cannot be matched, try another nearby starting point.

Request 3 to 60 minutes, or use the 15-minute default for a neighborhood. Byway adjusts the cruising speed against turns, mapped controls and speed limits. The preview reports simulated time at 1×. Playback settings, pauses, loading and late map updates can change elapsed time. Local story coverage varies. [The public story collection](data/local-stories.json) links each exchange to its sources. Where coverage is sparse, the cast also uses nearby map observations and general stories.

The local server keeps up to 32 previewed plans in memory. **Reopen this preview** works on the same device until the plan expires or Byway restarts. Common numbered addresses and coordinate pairs are replaced by placeholders for intent inference. The planner resolves them locally before map lookup. Map and routing services can receive place or street names, addresses, route coordinates and names of nearby places. Leave unrelated personal details out of the request. The itinerary links to its sources, including any excerpts adapted from Wikipedia contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Choose a road view

On a browser-only installation the default is Union Square. The longer San Francisco recording starts on Randolph Street in San Francisco and reaches I-280 in Daly City. Choose **Start drive** to watch the whole three-minute route. Use **C** to switch between chase, depth and driver views. Drag on the road to make small viewpoint changes. Pause to hold the view and press **R** to recenter.

| Drive | Original camera frames | Position source |
| --- | --- | --- |
| [San Francisco to I-280](http://127.0.0.1:5173/?drive=sf-daly-city) | 3,600 at 1164 × 654 | Recorded comma2k19 positions and orientations |
| [Blue Gray Trail](http://127.0.0.1:5173/?drive=blue-gray-trail) | 1,800 at 2560 × 1440 | 61 GPS readouts on US 33 and measured lane markings |
| [Pelješac coast](http://127.0.0.1:5173/?drive=peljesac) | 944 at 3840 × 2160 | Estimated from landmarks and lane positions along the D414 |

The **Road view** menu shows modes available for each route. To add high-bitrate rendered drives, extract the [scenery pack](https://github.com/ericksoa/byway/releases/download/roadlore-1/Byway-Metal-Drives.zip), set `BYWAY_CAMERA_DIR` to its absolute folder path and restart Byway.

- **Godot · Metal** renders the route in a separate native window. Choose driver or chase camera, surface condition, resolution and solar clock before launch. Click the speed button to cycle through 1×, 2×, 3× and 0.5×. The up and down arrow keys and the browser’s Playback menu offer quarter-speed steps. Press Space to pause, C to change camera or Escape to close. See [controls and coverage](docs/native-metal.md).

- **NVIDIA InstantNuRec** projects the original road imagery onto a changing surface using model-estimated depth. The chase camera adds a simulated car with a measured or fitted trajectory, brake lights, reflections and a tire contact shadow. This mode renders at 1920 × 1080. It retains the source weather, traffic and signs. Depth is estimated at five frames per second and aligned with the intervening images using optical flow. Edges can stretch during camera shifts. The car can appear close to recorded traffic. Drive speed follows the source recording.
- **Recorded drive** shows the [original camera footage](data/camera/README.md) at its native resolution. Use this for an unmodified viewpoint and original sign details.
- **Interactive 3D** uses map geometry with adjustable cameras, clock and pavement. Browser drives without a matching capture use this renderer. Buildings, parking, pedestrians, materials and lane layouts vary with map quality. [Curb parking](data/parking/README.md) uses OpenStreetMap tags or local parking inventories, with estimated vehicle occupancy. Bay windows, parapets, rooftop equipment, staircases and other details are inferred when the sources lack them.

### Move through a reconstructed street

**Explore drives** includes two short, fully 3D Gaussian scenes on 19th Avenue. Open the [rail corridor](http://127.0.0.1:5173/?drive=sf-daly-city-gs363) or [storefronts](http://127.0.0.1:5173/?drive=sf-daly-city-gs105). Drag while paused to inspect nearby vehicles and buildings from different camera positions. Press **C** to change zoom. Each scene uses about three million reconstructed Gaussians and runs without video playback. The camera stays close to the observed path. Thin wires, sky edges, moving objects and surfaces behind parked vehicles may be incomplete.

![The rail corridor viewed in the browser from 3D Gaussians](docs/neural-scan.jpg)

Source images © 2018 comma.ai, [MIT license](data/camera/sf-daly-city/LICENSE). Learn how to [rebuild the geometry with InstantNuRec](docs/instant.md), [export an OpenUSD camera](docs/export-drive.md), or [render a registered scene through NVIDIA NuRec](docs/nurec.md). The included assets were computed on Apple Metal and rendered in WebGL. The remote rendering client is optional. Set `BYWAY_CAMERA_DIR` to a local folder of time-aligned renders to add them to the library.

Take [US 101 south to San José](http://127.0.0.1:5173/?drive=us-101-south) from Union Square. Swap the endpoints to come back on [I-280 north to San Francisco](http://127.0.0.1:5173/?drive=i-280-north). Both are under **Explore drives**. The [Peninsula field notes](docs/field/peninsula.md) include the photo matches, measurements, map requests and steps to repeat a drive.

Take the [Marin Headlands loop](http://127.0.0.1:5173/?drive=us-101-marin) across the Golden Gate Bridge, through the Baker–Barry Tunnel and down Conzelman Road. The [field report](docs/field/marin.md) covers the drive, photographs, telemetry and OpenCities request.

Try the chase camera in [downtown Troutdale](http://127.0.0.1:5173/?from=45.5407547,-122.3893556&to=45.5407365,-122.3853519&view=3d). [The white Gran Torino](docs/field/torino.md) is a local surprise. See the [Sweetbriar drive](docs/field/sweetbriar.md) and [street sign comparisons](docs/field/oregon-signs.md) for Troutdale, Gresham and Portland.

The [Golden Gate to Lombard route](data/episodes/future/README.md) is a one-way scenic drive. **Explore drives** also includes four bundled trips, each with a separate return route. The road traces, sign records, stories and 66 audio clips for these trips are bundled.

| Trip | Destination | Highlights |
| --- | --- | --- |
| Across the Bay | San Francisco → Oakland | Street-level shops, both decks of the Bay Bridge, Yerba Buena Island |
| Cascade Foothills | Seattle → Snoqualmie Falls | Pioneer Square, Lake Washington, Issaquah |
| Pacific Coast Highway | San Francisco → Monterey | Pacifica, Pigeon Point, Santa Cruz |
| Road to Paradise | Seattle → Mount Rainier | Puyallup, Longmire, Jackson Visitor Center |

For a custom drive, enter place names, street addresses, landmarks or latitude and longitude. You can also choose **Use my location** in either field. **Pick on map** lets you pan, zoom, search the world, and drop a start and destination pin. When the closest drivable street is more than 20 m from a custom pin, the planner shows the offset. Select a local catalog suggestion, choose Search for possible matches, or submit a name directly to use the top match. Click the atlas to zoom and pan. A connected drivable route and an internet connection are required for new trips. The planner's time is a routing estimate. Simulation time varies with speed, curves and playback rate.

## Scenery on custom routes

[Try University Avenue in Palo Alto](http://127.0.0.1:5173/?from=37.444921,-122.162595&to=37.449063,-122.158512&view=3d) or enter any two addresses connected by public roads. **Interactive 3D** and **Godot · Metal** prepare the scenery as you travel. The example uses two coordinate pins and the same routing service as other custom trips. URLs containing pins are visible in browser history.

Select the colored strip above **Start drive** to inspect coverage from origin to destination. Green marks the portions within the OpenCities catalog and amber marks regional mapping. Byway samples the road at intervals of about 20 m, up to 5,000 samples. Coverage is an estimate of the underlying map. In the browser, use the elevation button to see what loaded nearby. The Mac player reports each section in its browser tab. Counts include the surrounding area, even features outside your field of view. Partial coverage means at least one data window was missing or truncated.

- [Overture Maps](https://docs.overturemaps.org/attribution/) supplements building attributes and businesses. Byway preserves detailed city models and fills missing footprints in general map areas. Listings need a high confidence score, an address, a mapped open status and a matching footprint. RoadLore checks the feature ID and location again before speaking. An address identifies a listing. A business may have moved and most signs and entrances are reconstructed.
- [Neighborhoods](docs/field/neighborhoods.md) use mapped building types, land use and businesses. For footprints without a type, Byway estimates the use from neighboring buildings, shared walls, lot layout and street context. Roofs, gardens, driveways and unphotographed walls are illustrative. Local map coverage varies.
- Side streets, alleys, footpaths and cycleways can fill gaps in city models. The renderer clips long segments to the local scene and opens curbs at mapped junctions. Missing tiles, visibility limits and grade errors can still hide streets.
- [WRI and Meta canopy maps](https://registry.opendata.aws/dataforgood-fb-forests/) add estimated tree locations and heights in areas that lack a tree inventory. Byway checks for occupied ground and road clearance. The satellite observations can predate current development. Species and exact trunk positions are estimates.
- **Network use** varies by location. The server reads portions of public map archives and canopy rasters and keeps a bounded cache in memory. Requests reveal the area of the road to those hosts. An initial canopy lookup can transfer several megabytes. Dense metropolitan areas may need tens of megabytes of additional map data. Use `BYWAY_OVERTURE=false` or `BYWAY_CANOPY=false` in your local environment to disable either source. The map stays usable if an optional provider fails. `BYWAY_OVERTURE_RELEASE` pins an edition. Otherwise Byway consults the Overture release catalog and can fall back to the tested 2026-12-16.0 edition.
- **Optional Cyclomedia photography** requires a [Panorama Rendering API](https://developer.cyclomedia.com/our-apis/panorama-rendering-api/) account with rights to display facade textures. Set the Cyclomedia variables in [.env.example](.env.example) in your private `.env`, then restart. Select **Interactive 3D**, open the scenery strip and enable photography for that drive. This sends eligible wall coordinates and height to Cyclomedia and can incur charges. The default limit is 24 distinct wall attempts per server launch, each with up to two provider requests. The adapter retains results in memory for up to 15 minutes. Missing coverage, rejected angles or mismatched dimensions leave modeled surfaces in place. The setting starts off, resets after the drive and disables in-app recording while active. Licensed images stay out of native exports and the public repository.

### Additional map credits

© OpenStreetMap contributors, [Overture Maps Foundation](https://docs.overturemaps.org/attribution/). [Buildings](https://docs.overturemaps.org/guides/buildings/) are under ODbL 1.0. [Places](https://docs.overturemaps.org/guides/places/) include CDLA Permissive 2.0, Apache 2.0 and CC0 records. Copyright 2024 Foursquare Labs, Inc. All rights reserved. Available under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0). Foursquare data was transformed to the Overture schema.

[High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/) by Meta and World Resources Institute, 2024. Source imagery for CHM © 2016 Maxar. Byway adapts canopy peaks to simulated trees under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Licensed street photography, when enabled, © Cyclomedia. Check applicable attribution and sharing terms before distributing recordings.

## Find a restaurant

Try **Explore drives → Pike Place storefronts**. This short online route runs from Mee Sum Pastry to Turkish Delight in Seattle. Select the business name above the map to see nearby places. When a matched storefront faces the car within 32 m, **View storefront in 3D** pauses the drive and focuses on its sign. **Return to road** restores the camera. You can also search either endpoint field for a photographed business or its address.

![Maíz on Pike Place, with its hanging sign and display windows](docs/restaurant.jpg)

The business panel distinguishes three kinds of evidence. Try [University Avenue in Palo Alto](http://127.0.0.1:5173/?from=37.444921,-122.162595&to=37.449063,-122.158512&view=metal). In driver view, look right near 340 University Avenue. The photographed entrance uses the matching Overture business ID, name and address. A missing match leaves the standard scenery in place.

- **Photographed exterior** uses a dated [Wikimedia Commons photograph](public/storefronts/credits.html). The OpenStreetMap or Overture object, name and address must match. Byway corrects the perspective of selected parts of the image and places them on the building and, where available, a projecting sign. The local map pack covers four exteriors in Seattle and three in San Francisco. The streamed map catalog adds the Apple entrance in Palo Alto and the two-sided projecting sign of Hotel Stanford in Manhattan. The photographs date from 2012 through 2024. The date, author, license, original and map record appear in the panel. Positions, widths, lighting and sign supports are estimates.
- **Brand mark** uses a [verified logo](public/brands/README.md). The local set covers 172 OpenStreetMap nodes and 15 brand identities. Custom drives also check live restaurant, cafe, bakery and other food business nodes for these same Wikidata brand IDs. A chain logo identifies the brand. The lettering and mounting at that branch may differ.
- **Reconstructed storefront** uses the mapped business name and an illustrative design. A restaurant’s name alone never selects a logo or another location’s photograph.

The simulated shopfronts have separate raised frames, recessed entrances and glass. The renderer projects the background room, merchandise and ceiling lights at different depths as the camera moves. These interiors are illustrative. People and objects in the photographed facades stay fixed in their source photographs.

[Apple Palo Alto](https://commons.wikimedia.org/wiki/File:Apple_Palo_Alto_2_2022-03-25.jpeg) by Fastily and [Hotel Stanford](https://commons.wikimedia.org/wiki/File:Hotel_Stanford_(south_facade),_43_West_32nd_Street,_Koreatown,_Midtown_Manhattan_02.jpg) by Deans Charbal are adapted under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The [streamed photo catalog](public/storefronts/online.json) records the projections and original links. Run `node scripts/storefronts.mjs --online` to refresh these two photographs.

The camera button or **Nearby street photos** opens a separate, paused [Panoramax](https://panoramax.xyz) view. It sends the selected coordinates to Panoramax only on request. Drag to turn, scroll to zoom and use HD where available. Check the distance and capture date. A photograph within 170 m can show another street. It stays outside the 3D recording.

In the screenshot above, the [Maíz](https://commons.wikimedia.org/wiki/File:Ma%C3%ADz,_Seattle_(2022)_-_01.jpg) and [Turkish Delight](https://commons.wikimedia.org/wiki/File:Seattle,_Washington,_October_2022_-_088_(cropped).jpg) images are by Another Believer. The [Starbucks photograph](https://commons.wikimedia.org/wiki/File:Starbucks_Seattle_PikePlace_1912.jpg) is by SilentDeath. The adaptations retain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See [full storefront credits](public/storefronts/index.json) for individual sources and licenses. When sharing clips, keep credits and the applicable licenses with them.

![Pinecrest Diner at 401 Geary Street, using Simon Cobb’s CC0 photograph from 2018](docs/pinecrest.jpg)

## Explore the area as you drive

Start a [downtown Troutdale drive](http://127.0.0.1:5173/?from=45.54059,-122.38766&to=45.53767,-122.3779&view=3d) and press **G** or select **Area guide**. Expand **Age groups & housing** for local estimates or select a food listing to see its sources, address and any listed hours. The map pin opens the guide on small screens. On Metal, **G** toggles a summary and the full guide stays in the browser.

Ask RoadLore “What restaurants are around now?” or “How many people live here?” The Food and Economy guides can also work these facts into the drive. U.S. estimates include the survey years and tract. Elsewhere, a dated nearby city count may be available. A listing cannot confirm whether a restaurant is open. Set `BYWAY_AREA_GUIDE=false` to turn off these lookups.

Try [South Troutdale Road](http://127.0.0.1:5173/?from=45.5130411,-122.3870796&to=45.5103012,-122.386573&view=3d). Choose **Area guide → Correct scenery** to check an aerial image for trees or describe a missing path, fence, hedge or row of trees. Preview the result, save it on this computer or undo a saved change. [See the field comparison, source notes and setup](docs/field/area-guide.md).

## Browser drive controls

- The clock opens time controls. Choose dawn, noon, sunset, night or a specific time. The sun follows an equinox path at the car’s latitude. Choose a fixed time, a real-time clock, or a day every 2, 10 or 30 minutes of playback at 1×. The clock pauses with the car. The default is a 30-minute day starting at 4:45 pm solar time.
- Click the elevation indicator for grade, coordinates, mapped lane count where available, and a link to the road in OpenStreetMap. Click the name above the map to see nearby businesses, addresses, hours and source records.
- Space pauses or resumes. The arrow keys move two percent along the route. Use the scrubber to seek precisely. Interactive 3D offers 1×, 2×, 3×, 5×, 10×, 30× and 60× on the speed button.
- In Interactive 3D, C switches between chase, hood, driver and aerial cameras. Drag to look around, pause to hold an angle and press R to center it. The chase and hood views use the [Car Concept model and textures](public/vehicle/credits.html) by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). M toggles sound. Escape closes an open conversation first, then ends the drive on a second press.
- Select a chapter to read its transcript and sources or jump to another chapter. Use the circular arrow to replay it. Choose History, Food, Economy or Off under Audio guide.
- Select a sign in the upper right to inspect its data and see which parts are estimated.
- The record button saves the 3D view with map credits, ambience and recorded narration in MP4 or WebM. Click it again to download. The map and player controls stay out of the frame. Recordings buffer in browser memory, so shorter clips work best. Both local and ElevenLabs narration feed the same recorder.

![The 3D approach to exits 8A and 8B on I-80](docs/ultra-highway.jpg)

The [roadside inventory](data/roadside/README.md) includes 300 observations across eight drive directions. The Oakland approach has 12 mapped panels on three gantries. Recorded destinations and distances take priority. Where the map identifies a junction but lacks a sign, Byway can calculate advance distances along a continuous freeway. The sign panel explains the source. Lane restrictions require directional lane evidence. The road surface uses tire tracks, patches, weathered stripes and cracks. Crossing paint requires mapped markings. The [road extracts](data/signs/README.md) include 219 marked crossings and 143 possible branches. The renderer omits branches with insufficient clearance or elevation evidence.

The [exit records](data/signs/README.md) cover 197 decisions in eight drive directions. Each has a final guide, including splits close to tunnels and neighboring exits. On custom routes, OSRM provides the driver's selected exits and OpenFreeMap can fill in junction numbers. Byway checks additional ramps and sign faces against OpenStreetMap. Unmapped exits can be missing. Inspect a sign to check its evidence. [Highway shields and international conventions](docs/route-shields.md) cover all 249 ISO country and territory assignments plus Kosovo, with regional approximations where exact designs are unavailable.

[Distance boards](docs/distance-signs.md) include 69 recorded signs, among them the northbound I-5 board reading **Ashland 15 · Medford 28 · Portland 300**. Estimates elsewhere use the road distance to a city's closest approach along the drive. **Road details** distinguishes the sources. Geographic names and coordinates adapted from [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[Highway scenery](docs/road-regions.md) follows nearby mapped opposing carriageways where they can be matched safely. Road width changes ease through a taper. Light fixtures, vehicle plates and vegetation vary by location. Six ad designs use sourced photography and brand marks. Another 16 [illustrations](public/campaigns/sources.html) include technology campaigns in the Bay Area, Amtrak and Broadway in the Northeast, and Mexican and Pacific Northwest brands. Mapped billboard structures do not establish which ad ran there. The campaigns are simulations without implied endorsement.

![The hood camera on the road to Mount Rainier](docs/ultra-forest.jpg)

![Bay Bridge after nightfall](docs/night.jpg)

## Drive reviews

- [Divide the next photography review into independent map tiles](docs/field/open-cities/README.md). Inspect Sugarpine Drive-In, the Maritime Museum and additional waterfront examples in paired driver views.

- [Explore Troutdale and Russian Hill](docs/field/districts.md) with 146 district tiles, 49 new photographic wall sections, local sign and street data, and terrain derived from lidar. Try [the Troutdale gateway](http://127.0.0.1:5173/?from=45.5406265,-122.3922411&to=45.5407365,-122.3853519&view=3d) or [Bay and Polk](http://127.0.0.1:5173/?from=37.8043599,-122.4234834&to=37.8015452,-122.4229169&view=3d). Photos show the capture date. Signs and doors can have changed.

- [Inspect a photographed wall in 3D](http://127.0.0.1:5173/facade.html?wall=tabor-opera-house) in a running installation. Switch between the flat image, modeled façade and clay, then orbit or move the light. See the [paired driving views](docs/field/architecture/README.md) for the street context.

- [Compare street-level changes](docs/field/street-life.md) at matched camera positions across four cities.

- [Read the illustrated field notes](docs/field/README.md) for matched views of median walking paths, hillside roofs, freeway rails and the SFO curb.

- [Inspect the second San Francisco drive](docs/sf-drive/retest.html) beside the original at the same road distances. The review includes 30 paired views and the remaining visible defects.
- [Replay twenty-one field sections](data/field-drives/README.md) with `npm run review:drives`. Calgary, Alfredton, Hamilton and Leicester test the transition from housing to shops across four countries.
- [Review buildings that need photographs](docs/building-survey.md) and inspect [accepted imagery and its terms](public/geography/README.md). The survey and renderer share zoom-16 tile keys. Unverified photo links stay in the queue until a reviewer matches the wall and its license.

- Open the [road sign atlas](http://127.0.0.1:5173/sign-study/index.html) to compare 20 examples, or use the [local gallery](public/sign-study/index.html). Each entry links to a source. Read about [freeway sign artwork and limits](docs/freeway-signs.md).
- Open the [San Francisco review](docs/sf-drive/index.html) from a checkout to inspect ten findings from Union Square to the Bay Bridge. Evidence frames are bundled. The full 83-second recording is local to the capture machine at `previews/review/sf-drive.mp4`. Playback is optional. Decisions stay in browser storage until exported. No changes or jobs are triggered by this review.
- The [Metal playback guide](docs/native-metal.md#playback-checks) describes the larger 3× buffer and the measured runs.

## Border welcomes

Try [San Ysidro into Tijuana](http://127.0.0.1:5173/?from=32.5421417,-117.0352174&to=32.5405721,-117.0333643&view=metal), [California into Oregon](http://127.0.0.1:5173/?from=42.0050676,-122.6150723&to=42.0241130,-122.6054998&view=3d) or [the Bay Bridge to Oakland](http://127.0.0.1:5173/?drive=sf-oakland&view=3d). Keep **RoadLore cast** selected. Deez, Amanda and Harold each have a bundled welcome on one of these drives. The cast pauses a story for a quick joke, sometimes with strong language, and resumes where it left off. Questions take priority. Mute the sound or switch the audio guide off for a silent banner. New lines can use the same live voice settings and credits as stories.

The browser and browser-launched Metal player show a flag and an animated decoration. City greetings are smaller than state or provincial greetings. A country takes precedence when boundaries coincide. Starting inside a place or seeking past it skips the greeting. **Settings → Distance units → Follow the road** changes units as you drive. Manual choices override the dashboard units.

[Boundary coverage](docs/road-regions.md) includes 251 municipal outlines. Other locations can still have a state or country welcome. Locations are approximate, especially near water. The artwork is stylized. Most places use pennants in the local flag colors, with individual designs for selected places.

## Ask RoadLore

The guide expands common English road abbreviations for speech. For example, “NE Halsey St” becomes “Northeast Halsey Street.” Ordinary business introductions use the place and street. Ask for the address to hear the street number when available.

Start the [Union Square drive](http://127.0.0.1:5173/?drive=union-square) and press **Q** as the Dewey Monument comes into view. Try “Who designed it?” or choose a suggested follow-up. The guide pauses to let the crew answer. The car keeps moving unless you pause it with **Space**.

| Browser control | Action |
| --- | --- |
| **Q** or **What’s that?** | Ask about the sight named on the button. |
| **?** or **Type a question** | Choose a visible place or type up to 500 characters in English. Press **Enter** to send. |
| **V** or **Ask by voice** | Start the microphone after setup. Pause for one second to send, or press **V** again to finish. Recording stops at 15 seconds. |
| **Escape** or **Close conversation** | Cancel the question and clear the follow-up context. |

Byway remembers the view when you start typing or speaking. **In view when you asked** identifies a visible subject. **Nearby** uses location alone. **Following up** refers to a previous answer for up to five minutes. You can address a cast member by name or ask about a particular side of the road. Read the answer and sources even when muted, or select **Replay answer** after a spoken reply.

Interactive 3D and [Godot on Metal](docs/native-metal.md) check the camera’s view of mapped landmarks, storefronts and cable car tracks against scene depth. The bundled Union Square film uses manually checked timings. Other footage and reconstructions can lack visible targets. Try asking by name or about the neighborhood. Coverage varies, and a business listing cannot confirm current hours. The crew can decline when the view or evidence is unclear.

### Optional microphone setup

On an Apple Silicon Mac with Homebrew and Chrome, run these commands in the project directory.

```sh
brew install whisper-cpp
npm run voice:listen
```

Setup verifies the 141 MiB English Whisper base model in `.cache/whisper`. Reload the planner and allow microphone access when you first use **V**. Byway transcribes audio locally in memory with `/opt/homebrew/bin/whisper-cli`. Drive recordings can include the spoken answer. The microphone audio stays out of the recording. **Q** and **?** work without microphone access.

### Sources, privacy and credits

The crew draws on [14 featured sites](data/sights.json), OpenStreetMap records and nearby Wikipedia passages. Typed questions, microphone audio and question transcripts stay on this computer. For less common questions, local [Ollama](https://ollama.com/) can select a supplied passage. Run `ollama pull nemotron-mini` and leave Ollama running, or set `BYWAY_ASK_MODEL` to another installed local model. Byway contacts Ollama at `127.0.0.1:11434` and accepts only a source index. A slow or unavailable model can leave a question unanswered.

Nearby lookups can send approximate coordinates to Wikipedia or an OpenStreetMap object ID to Overpass. The optional `BYWAY_BRAIN_*` settings apply only to guide commentary. Bundled and cached answers use no credits. A new answer can use ElevenLabs credits only with all four live cast voices configured, **RoadLore cast** active, the guide on and sound unmuted. ElevenLabs receives the answer text. See [voice setup](#narration) for the local Kokoro option.

## Narration

**RoadLore cast** is the default. Tap **Audio guide** to meet the crew and choose a narrator. History, Food and Economy guide the choice of nearby topics. The opening exchanges mix all three perspectives. The active speaker appears in the browser and native window. Click their name in the browser for the transcript and sources, replay a line, skip a story, or choose **Tell me more**.

Byway includes [172 character clips](public/crew/README.md) performed with ElevenLabs, covering 20 scripted conversations, 15 independent stories, 36 Ask RoadLore responses and three border welcomes. Playback advances when a line finishes. The player prepares the next voices ahead of time using the route, playback rate and remaining distance. A seek clears pending audio. With no nearby sources the crew draws on general stories. On very long disconnected trips the reserve can repeat after it is exhausted. Network or voice generation delays can still cause pauses.

**Live stories** use nearby English Wikipedia articles. Byway sends approximate coordinates to Wikipedia, filters for location and topic, and avoids recently used subjects. The server tries local [Ollama](https://ollama.com/) with `nemotron-mini:latest` for character commentary on sourced passages. To enable it, install Ollama, run `ollama pull nemotron-mini` and leave the service running. Alternatively, set `BYWAY_BRAIN_URL`, `BYWAY_BRAIN_MODEL` and an optional `BYWAY_BRAIN_KEY` for a compatible chat endpoint. That endpoint receives character direction and public excerpts. A generated reaction can be mistaken. The guide keeps the source passage when the model is missing, times out, or the response fails validation. Credit [Wikipedia contributors](https://en.wikipedia.org/) and the linked articles under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) when sharing adaptations.

**Voice setup** is optional. The default conversations work directly from the checkout. Without a configured online voice, new speech uses distinct local Kokoro voices. The first use downloads and verifies about 92 MB of model files. Run `npm run voice:prepare` in advance. Byway never invokes system speech. Choose **Settings → Narrator** for the solo guide, including an authorized personal voice.

### Cast your own crew

1. Open **Audio guide → Cast voices** before starting your drive. Choose **[Get an ElevenLabs API key](https://elevenlabs.io/app/developers/api-keys)**. Allow **Voices** read access and **Text to Speech**. You can set a spending limit in ElevenLabs.
2. Paste the key into the password field in your local Byway app. Choose **Find my voices**. Byway suggests a voice for each role from your account. Use **Listen** to hear available samples.
3. Choose **Use these voices** to hear your cast on the next drive. Byway sends dialogue to ElevenLabs and uses credits for each uncached take, including fresh performances of bundled lines. The selected voices also apply to answers and border greetings. Audio is cached locally.

The key stays in the local server’s memory for this tab and goes only to ElevenLabs. **Disconnect ElevenLabs** or reload the tab to return to the original cast. An active session expires after 90 minutes of inactivity. The characters, dialogue and delivery settings come with Byway. The available voices depend on your account and plan.

For a persistent server configuration that keeps the bundled performances, use [the example environment file](.env.example). Set the four character voice IDs for new stories or a separate `ELEVENLABS_VOICE_ID` for solo chapters. Keep your private configuration and recordings out of Git. [Chapter text and sources](data/stories.json) · [Solo voice credits](public/guide/README.md).

## Data coverage and limits

- Map: [OpenCities](https://opencities.dev), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). The [348-place catalog](public/cities/catalog.json) pins [the source revision](https://github.com/william-wei-zhu/opencities/tree/ff94e7d4a9fc7b6e3d74c744cf20e0ba331206af). Seattle, Bellevue, San Francisco, Oakland, Daly City, San Mateo, Redwood City and Santa Cruz are bundled. Other maps load from GitHub on demand. [Place-specific sources](public/cities/sources.json) include USGS 3DEP, USDA NAIP and local tree inventories. See [data license](public/cities/DATA-LICENSE.md), [attribution](public/cities/ATTRIBUTION.md) and the in-app credits and downloads.
- The atlas uses [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://openmaptiles.org/) and OpenStreetMap. [Nominatim](https://nominatim.org) handles explicit searches. [OSRM](https://project-osrm.org) returns street paths. [Overpass](https://overpass-api.de/) matches consecutive route coordinates to actual road segments, with direction, lanes, surface, width, speed, bridge and tunnel information where recorded. On routes over 47 km or 6,500 points the app requests bounded sections as the car moves. The Seattle sign inventory and OpenCities intersection names can still load independently. [City sign sources](public/signs/cities/sources.html) and [road features](data/signs) retain provenance. A mapped speed attribute alone never creates a physical speed sign.
- Seattle inventory plates use recorded faces and coordinates where direction and road geometry match. San Francisco street signs use SFMTA inventory and Public Works block ranges where matched. Other signs can reconstruct mapped streets and exits with estimated layouts and positions. US signs draw on the [Federal Highway Administration MUTCD, Part 2](https://mutcd.fhwa.dot.gov/kno_11th_Editionr1.htm). Signal phases, traffic, lane widths and roadside details are illustrative. Use Byway for sightseeing only.
- Road geometry preserves the full returned OSRM polyline. The mesh subdivides segments while keeping every bend. Lane offsets and camera pitch follow the road profile. No synthetic link is drawn between disconnected endpoints. Mapped OpenCities bridge decks are matched by proximity and alignment. Where structural elevation is unavailable, the road profile interpolates between bridge and tunnel approaches. The [Bay Bridge model](public/bridge/README.md) adds surveyed support locations and engineering-based grade estimates for two overlapping decks. Other bridges rely on available map data. Missing widths, lane counts and heights use estimates.
- Beyond catalog coverage, the app streams nearby OpenFreeMap building, business, road and land-cover features and [Mapzen Terrain Tiles](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Ground textures include [USDA and USGS The National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) and [EOxCloudless by EOX IT Services GmbH](https://maps.eox.at), modified Copernicus Sentinel data 2016, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). It resamples the imagery onto the live terrain mesh. Remote layers load asynchronously. Coverage, resolution and freshness vary. The route can continue with reduced detail if any of these layers is unavailable.
- The [business data](public/businesses/sources.html) contains 16,041 named places and 58,161 address-only records in the eight bundled areas. A shop is attached to a specific building using OSM IDs or unambiguous geometric matches. A building address is marked separately from an address confirmed for a business. [Street furniture](public/furniture/sources.html) covers mapped benches, bins, hydrants, planters and postboxes. Locations and opening hours can change.
- In Japan, Byway looks up [308 textured PLATEAU building datasets](public/survey/sources.html). It requests nearby survey meshes on demand and checks for clearance before replacing corresponding building footprints. Coverage varies within each survey. These buildings may predate current tenants.
- The moving view is a simulation. Most entrances, finishes, lettering, sky, traffic, pedestrians and signal timing are illustrative. Complex interchanges and gaps between data sources can still produce clipping, elevation seams or repeated materials. The planner uses scenic artwork and a rendered view of the bridge. The [vegetation](public/vegetation/README.md) combines Poly Haven photography with estimated geometry and a simplified distant canopy. The fallback facade and storefront texture sheets are generated artwork. See [sky photography](public/surface/skies.md), [PBR materials](public/surface/PBR.md) and [water shader license](public/surface/ripples.md).
- Custom trips send searches, coordinates or route geometry to public map and knowledge services. The services are shared and may throttle or reject requests. This is a single-user local app. For greater traffic, configure suitable providers and review their usage policies. The server supports overrides in [the example environment file](.env.example).

## Motion and architecture

The asphalt retains the full route polyline. The driver travels along an interpolated lane path with gradual changes in lateral position, width, heading and grade. A worker prepares upcoming terrain, streets and facades while the current neighborhood stays visible. The renderer uploads new buffers over several frames. Seeking, switching coverage areas, very fast playback or browsers without worker canvas support can still involve synchronous reconstruction.

Footprints are checked against the road width and height along the route. Buried records are removed from the scene. The renderer trims conflicting footprints and keeps shops only on surviving wall segments. The audit found six conflicting footprints and no remaining overlaps in 504 sampled local map windows. The audit checks bundled coverage and cannot certify every map.

Where supplied, buildings use the original roof, colors, window types and taper profiles. Missing details are estimates, including the window interiors, trim, balconies, lighting and some small residential roofs. Street placards use the crossing's [municipality](public/signs/cities/sources.html) independently of the active 3D scene. In San Francisco the street blade uses dark lettering on white. Only matched block ranges get a number tab. Highway guides use their own conventions.

The [Ultra chase-camera test](docs/ultra-performance.json) rendered the first 406 m of each of three drives in Chrome on an Apple M2 Pro. It used a 1280 × 720 window with a 2112 × 1188 drawing buffer and measured 58.7–59.84 fps. The longest frame was 83.3 ms during a neighborhood change. These are short, warmed samples with no video encoding. They do not measure 4K performance.

The [previous drive sample](docs/drive-sample.json) covers the first 406 m of three routes at 1280 × 720 in Chrome. It averaged 59.5–59.8 fps, with a longest frame of 50 ms. The test advances 1.127 m per frame after loading. It includes neighborhood changes and excludes startup, online downloads and recording. It cannot predict a full drive on other hardware. The [earlier motion comparison](docs/drive-comparison/index.html) and the lighting study below reflect earlier versions.

```sh
npm run test:clearance
npm run test:drive
GRAPHICS=6 CAMERA=1 OUTPUT=previews/ultra npm run test:drive
npm run test:drive -- "Tokyo Station, Japan" "Tokyo Tower, Japan"
```

The last command exercises live map providers for a custom trip. Use two connected places at least 406 meters apart and set `OUTPUT` to save results in another directory.

## Rendering and verification

In the browser renderer, **Ultra** is the default for new installations. It supersamples lower resolution displays, with a 4K pixel budget, four-sample antialiasing where supported and a 4096-pixel shadow map. Reflective materials sample the local street and sky. **Damp** and **After rain** use depth-tested screen-space road reflections in the higher graphics settings. Reflections can disappear when a source leaves the frame. Choose **Dry** to see uncoated asphalt. Close buildings use [scanned finishes and room panoramas](public/architecture/README.md). Grades and clipping depend on the available terrain and building data. Far hills use lower-resolution Mapzen elevations.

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
