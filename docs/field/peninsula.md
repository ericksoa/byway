# Union Square to San José and back

Open [US 101 South](http://127.0.0.1:5173/?drive=us-101-south) in Byway. Swap the endpoints in the planner to take [I-280 North](http://127.0.0.1:5173/?drive=i-280-north). The two legs have independent ramps, grades, travel times and one-way streets. They keep the live audio guide and the camera controls. A drive with extra stops still uses the router.

| Leg | Public endpoints | Distance | Mapped exit records | Directed road match |
| --- | --- | ---: | ---: | ---: |
| US 101 south, then CA 87 | Union Square to Plaza de César Chávez | 78,987.3 m | 48 | 78,953.1 m |
| I-280 north | Plaza de César Chávez to Union Square | 92,096.4 m | 43 | 92,086.0 m |

These counts cover the entire routes, including the city approaches. Some exits are unnumbered. Road matches require consecutive vertices on an unambiguous OpenStreetMap way in the correct direction. A routing waypoint inside a single edge is accepted only if it lies on that edge and the neighboring edges confirm the same way and direction. The few unmatched metres at the endpoints use the route geometry.

## What changed on the road

The images below pair the original view on the left with the updated view on the right. Each pair uses the same route station, weather settings and camera mode. They are **simulator frames**. The [19 reference views](peninsula/observations.md) link to the actual street photography. The [observation records](peninsula/observations.json) also keep the capture times, viewing directions, licenses and available map IDs.

**South San Francisco, 16.08 km.** The map showed a 2.5 m block on the opposite side of the freeway. Two views from the other carriageway show a multi-story glass office with copper fins. The map records eight levels. Byway uses a 32 m estimate until a roof height can be measured.

![Before and after on the approach to the office near Grand Avenue](peninsula/office.jpg)

**Redwood City area, 44.80 km.** A nominal lane width had left too little space to draw oncoming traffic on some closely spaced carriageways. Byway now fits both estimated widths where the two one-way roads have compatible tags and layer, with at least 2.95 m per lane. It preserves the mapped centerlines and lane counts. A two-metre audit recovered about 1.52 km on US 101 without losing an existing match. Roads on separate bridge levels stay separate.

![Opposing traffic and the noise barrier across the median](peninsula/median.jpg)

**Wolfe Road, 12.88 km northbound.** The deck is tied to two crossing road records at different levels. Width, height, the positions of the concrete supports and the approaches are estimates. The clearance test includes both directions of freeway travel and merging pavement.

![Wolfe Road above I-280](peninsula/wolfe.jpg)

**Sand Hill Road, 35.08 km.** The upper slabs use mapped bridge endpoints. The flared supports follow the form visible in the [July 2026 photograph](https://panoramax.xyz/#focus=pic&pic=7d85eb11-985c-4cbc-af06-b363c8856324). The current method handles nearly straight, single-level road bridges across mapped surface motorways. Curved and stacked connectors still need separate geometry.

![The approach to Sand Hill Road](peninsula/sandhill.jpg)

**Mission Bay, 88.88 km.** Two photographed elevations show the glazing visible from the elevated freeway. Adjacent multi-part buildings retain their original upper volumes.

![Glass and vertical fins on the return to San Francisco](peninsula/mission.jpg)

## Field checks and contribution queue

The initial browser pass sampled all 171.0837 km at intervals of at most 40 m. The two routes had 4,280 positions and 2,609 saved views. Three map changes caused height steps over 35 cm. One was 11.86 m as the drive entered the Redwood City map. The revised selector keeps more mapped area in front of the driver at overlapping boundaries. USGS terrain also provides a shared elevation reference between the city and regional scenes.

For the repeat pass, each sample checks the active lane mesh by casting a ray beneath the driver and comparing it with the terrain triangle at the same point. The test also compares both projections at a map change. Short motion recordings use the ordinary simulation clock. This checks the sampled lane and the camera position. It cannot certify every shoulder, line of sight, overpass, exit legend or intervening video frame. A sign in the viewing frustum can still be hidden by a vehicle.

The repeat pass retained 2,606 views. All 4,280 positions had road surface beneath the driver and none had terrain above that surface. The largest height step at a rebuild was 6.2 cm. Both route endpoints at arrival lacked a directed tag, and every interior sample matched a way. All 85 numbered exits in the extracted inventory had a corresponding sign panel in the camera frustum at some point. The loop still flagged 44 samples on US 101 and 51 on I-280 with no matched opposing section within 120 m. This is a review count. A split in grade, a wide median or missing lane data can all produce the same flag.

The two galleries link 1,180 simulated views to nearby photo candidates, including 774 with roughly the same heading. The 19 reference views above received a separate visual check. The public contribution queue keeps confirmed discrepancies separate from requests for new coverage.

| Location | Evidence and next action |
| --- | --- |
| South San Francisco | [OpenCities #2082](https://github.com/william-wei-zhu/opencities/issues/2082) requests a height review of [way 1280436519](https://www.openstreetmap.org/way/1280436519) on the Daly City map. Use a newer survey or plans to resolve the roof elevation. |
| Cupertino | [OpenCities #2083](https://github.com/william-wei-zhu/opencities/issues/2083) suggests a new place. All 128 samples inside the municipal boundary fell outside the existing city maps. The issue includes Tantau and Wolfe overpass photographs. |
| Los Altos Hills | Queued locally. All 165 samples fell outside the catalog. Compare [northbound I-280](https://www.openstreetmap.org/way/4786652) over El Monte Road with [the approach](https://panoramax.xyz/#focus=pic&pic=3706e9b1-8ce8-4fdd-8160-54b957358aa3) and [the deck](https://panoramax.xyz/#focus=pic&pic=cf015b2e-1814-42ab-a44a-f90c8416edcf). Check both [bridge](https://www.openstreetmap.org/way/1198953511) [outlines](https://www.openstreetmap.org/way/1198953512) before proposing an addition. |
| San José and Mountain View | Follow the existing [San José](https://github.com/william-wei-zhu/opencities/issues/1839) and [Mountain View](https://github.com/william-wei-zhu/opencities/issues/1840) requests. Recheck the approaches once those maps land. |
| Burlingame and Belmont | Seek an unobstructed view of the IT’S-IT factory and inspect the red barrier, exit board and taper near 36.13 km. The available photos leave parts of the walls hidden. |
| San Francisco | Keep the separate upper volumes of Gladstone Institutes and the Mission Bay garage. A low base alone can give a misleading height. |

The municipal counts use [Census TIGERweb](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4) incorporated places 0617610 and 0643294 and the [upstream map extents](https://github.com/william-wei-zhu/opencities/tree/2734ecde40cb88c72768970d17bc6e63ee3c2795/places/us) checked on January 1, 2027. An OpenCities coverage gap can still have detailed regional data in Byway.

## Repeat the drive

Use Node 22, the project dependencies, Chrome and ffmpeg. The stored inputs are public routes. Keep private drives and local edits outside the repository.

```sh
for id in us-101-south i-280-north
do
  out="previews/field/$id"
  node scripts/corridor/snapshot.mjs "$id" "$out"
  node scripts/corridor-review.mjs --route "$out/route.json" --inventory "$out/inventory.json" \
    --step 40 --motion 3000,16000,35000 --out "$out/review"
done
```

Open the review’s `index.html` to step through the saved views. The runner accepts other Byway route files with their own inventory. It uses the browser driver camera with fixed road data and independent urban and regional map loads. Chrome can still contact public tile services. It skips personal street edits and optional live detail. Godot Metal exports use the same road inventory with separate lighting and material shaders.

For photography, save [Panoramax search](https://api.panoramax.xyz/api/search) FeatureCollections covering the public area, keeping the original provider, license, capture time and azimuth. Then run the following command with the local search results.

```sh
node scripts/corridor/photos.mjs previews/field/us-101-south/review /path/to/search/*.json
```

This adds photo links to the gallery and writes `photo-links.json` and `review-queue.json`. A candidate must be within 55 m of a saved frame and aligned within 32 degrees of either travel direction. Same-heading views take priority. The queue groups findings by kilometre and records stretches without photos. A nearby image might be on a frontage road. Check the angle, footprint, level and capture date manually. Review upstream issues, existing separate building parts and changes since the pinned snapshot. Only submit a change or request when the evidence supports it. Use the [photo importer](../../public/geography/README.md) for approved Byway walls and [the contribution guide](open-cities/README.md) for OpenCities.

## Sources, reuse and rebuilding

- [OSRM](https://project-osrm.org/) provided the two independent full-resolution route traces. The southbound via point was −122.406031, 37.759086. Northbound used −122.124069, 37.364415 then −122.405089, 37.582952 then −122.4640278, 37.710368. These are routing constraints in longitude, latitude order.
- © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [Geofabrik Northern California](https://download.geofabrik.de/north-america/us/california/norcal.html), December 31, 2026 at 21:24:20 UTC. Map data and derived databases are available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [road files](../../data/corridors/index.json) store 25,718 records. Matching runs on the actual direction of travel, including for custom trips inside the strip.
- [OpenCities](https://opencities.dev) supplies city data. The [catalog](../../public/cities/catalog.json), [sources](../../public/cities/sources.json) and [attribution](../../public/cities/ATTRIBUTION.md) document the pinned release. The Redwood City and San Mateo maps include local business and postbox records.
- The [geography index](../../public/geography/corridors.json) covers 1,244 zoom-16 cells in 24 zoom-12 files. It includes 32,255 building outlines, 450 boundaries, 76 candidate deck segments, 4,826 mapped trees and 192,859 estimated tree crowns. Counts describe stored records. Rendering filters overlaps, distance, road clearance and visibility.
- [USGS 3DEP](https://www.usgs.gov/3d-elevation-program) one-third arc-second tiles n38w122 and n38w123 supply interpolated ground. The canopy and ground cover estimates use spectral contrast and texture from 64 [USGS Imagery Only](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) windows, USDA and USGS. Canopy centers and sizes are estimates. Raw imagery stays local. Each packet retains source image hashes.
- Six July 2026 Panoramax images by LowestPotential and adaptations are [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See the source, capture date and attribution for the [Genesis tower](../../public/geography/16/10486/25356/sources.json), [glass office](../../public/geography/16/10484/25358/sources.json), [Crown Building](../../public/geography/16/10491/25372/sources.json) and [Mission Bay](../../public/geography/16/10486/25332/sources.json). The [Hiller Aviation Museum image](../../public/geography/16/10512/25391/sources.json) is by Elwood P. Dowd, CC0. Byway cropped, reprojected and relit these photographs. The museum lettering is on the building and can be obscured from the driving lane.
- See [Troutdale and the Gran Torino](torino.md), [ground materials](../../public/surface/PBR.md), [sky](../../public/surface/skies.md), [vehicles](../../public/vehicle/credits.html), [campaigns](../../public/campaigns/credits.json) and [additional map credits](../../README.md). Simulated ads and traffic do not establish what was present on a particular date.

To regenerate the road and landscape files, use a disposable output directory, a local Northern California PBF and Python with osmium, Shapely 2, SciPy, NumPy, Pillow, rasterio and requests installed. Live imagery can change. Omit `--fetch` once the input rasters are cached.

```sh
work="$HOME/byway-public-survey"
mkdir -p "$work"
set -- data/corridors/us-101-south.json data/corridors/i-280-north.json
python scripts/corridor/extract.py "$work/norcal.osm.pbf" "$work" "$@"
node scripts/corridor/roads.mjs "$work" "$work/result" "$@"
python scripts/corridor/landscape.py "$work" "$work/result/public/geography" "$@" --fetch
```

Compare the output hashes, review the same approaches, then commit the road and landscape data together for each geographic tile. Keep the indexes with the application update.
