# From the Troutdale arch to Vista House

[Drive the Historic Columbia River Highway](http://127.0.0.1:5173/?drive=columbia-gorge&view=3d&weather=clear) or [try the ice storm](http://127.0.0.1:5173/?drive=columbia-gorge&view=3d&weather=ice). The public drive starts just west of downtown Troutdale’s arch. It crosses the [Sandy River](https://www.openstreetmap.org/way/32075933), follows the wooded riverbank, climbs through [Springdale](springdale.md) and Corbett, and passes the junction for Portland Women’s Forum. At Crown Point the car leaves the through highway for the [access lane](https://www.openstreetmap.org/way/151181905), then makes one counterclockwise circuit of the [one-way loop](https://www.openstreetmap.org/way/145892558) around [Vista House](vista-house.md).

## What changed on the drive

The pairs below show Byway before the survey on the left and after it on the right. The browser camera, position, time of day and field of view match within each pair. Distances are from our starting point.

**3.840 km · Sandy River.** A district tile with roads but no terrain hid the lidar underneath it. The resulting road climbed 22 m too high. Filling the missing layer brought this point from 41.23 m to 19.17 m above sea level. On the river stretch from 3.672 to 4.140 km, the steepest sampled slope fell from 27.5% to 4.7%. Directional sidewalk tags also remove the city curb along the wooded bank.

![Sandy River road, city curb and bare slope on the left, tree-lined shoulder on the right](gorge/sandy.jpg)

**16.224 km · descent from the bluff.** The coarse terrain showed a sudden drop. The finer surface puts the road beside the rock face and lowers the sampled elevation from 266.48 m to 251.76 m.

![The old crest and the new cliffside descent](gorge/cliff.jpg)

**16.728 km · approach to Crown Point.** The mapped visitor entrance branches off before the [outer viaduct](https://www.openstreetmap.org/way/676155707). The detailed octagon now stands above the inner circle. The five sampled positions on the circle differ by 9.2 cm in elevation.

![The old block and the modeled Vista House on its arrival circle](gorge/crown-point.jpg)

## Road photographs and remaining gaps

Oregon DOT recorded these eastbound Highway 100 views on July 17, 2006. Each link opens the original reference. ODOT milepoints use a different origin from the Byway drive.

- [MP 1.540](https://dvl.odot.state.or.us/cf/dvl/images//VideoImages/2006/100___Historic%20Columbia%20River/Add/Device1/001540.jpg) shows the narrow paved edge, white stripe, rock face and shaded trees along the river.
- [MP 9.100](https://dvl.odot.state.or.us/cf/dvl/images//VideoImages/2006/100___Historic%20Columbia%20River/Add/Device1/009100.jpg) and [MP 9.250](https://dvl.odot.state.or.us/cf/dvl/images//VideoImages/2006/100___Historic%20Columbia%20River/Add/Device1/009250.jpg) show dark roadside protection on the left of the descending road. [MP 9.440](https://dvl.odot.state.or.us/cf/dvl/images//VideoImages/2006/100___Historic%20Columbia%20River/Add/Device1/009440.jpg) shows a white two-rail section. These separate stretches are still missing from the model. The extract lacks guardrail lines here, and the photographs alone do not establish current endpoints.
- [MP 9.630](https://dvl.odot.state.or.us/cf/dvl/images//VideoImages/2006/100___Historic%20Columbia%20River/Add/Device1/009630.jpg) shows the parapet and lamps on the outer highway. The inner visitor circle has its own stair, ramp and balustrade.

The [Corbett OpenCities submission thread](https://github.com/william-wei-zhu/opencities/issues/2108) explains the extent. Against the [existing US maps](https://github.com/william-wei-zhu/opencities/tree/18f5d02eb03ec347fbf52a9e76b52a794d2f8731/places/us), 382 of 609 sampled positions fell outside any map. The proposed Corbett square overlaps Troutdale and covers the gap to Crown Point.

### Corbett in OpenCities

The [five-stop tour](open-cities/corbett.jpg) visits Vista House, Corbett Country Market, Corbett High School, Springdale School and Historic Springdale Pub. These screenshots show a local build of the OpenCities viewer. Byway uses its own renderings and [storm effects](ice-storm.md).

## Survey and checks

The [route](../../data/corridors/columbia-gorge.json) uses [Valhalla](https://valhalla.github.io/valhalla/) and mapped visitor access. All 640 consecutive edges match the directed geometry of 38 road sections in the December 31, 2026 [Geofabrik Oregon extract](https://download.geofabrik.de/north-america/us/oregon.html). The route is 16,890.7 m long, including the final 107.8 m circle. Map geometry and tags © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

- Five pairs of zoom 12 packets carry 399 road and roadside records and 144 zoom 16 landscape cells. A district with its own surveyed ground keeps it. Missing ground is filled from the corridor. The same cells load on other trips nearby.
- Seven overlapping windows from Oregon DOGAMI’s [terrain](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/DIGITAL_TERRAIN_MODEL_MOSAIC/ImageServer) and [canopy height](https://gis.dogami.oregon.gov/arcgis/rest/services/lidar/CANOPY_HEIGHT_MODEL_MOSAIC/ImageServer) mosaics give approximately 1.1 m spacing. The compiler converts feet to metres and stores a 65 by 65 terrain grid for each cell. In the interpolation footprint of at-grade main roads, it blends in lidar sampled along the mapped centerline. Bridges and tunnels are excluded. All 15,600 paired samples on shared cell edges agree.
- The visitor apron is constrained to 224.94 m within 20.5 m of the octagon’s center, with a 2.5 m transition. The bare-earth measurements on the circle ranged from 224.82 to 224.99 m. This keeps the cliff out of the interpolation under the car.
- [USGS Imagery Only](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) and canopy peaks yield 18,404 estimated tree crowns, in addition to 16 mapped trees. Seventy-seven of 840 building footprints received an estimated height from consistent samples over the roof. These counts describe the packets before filtering for visibility and overlap. The raw imagery and lidar stay outside the repository.
- The clear-weather browser run checked 609 positions at most 28 m apart. All had mapped roads, a survey, aerial imagery and elevation. All 322 saved images decoded, and the seven six-second motion samples each had 144 frames and 12 distinct half-second samples. No automated flags or browser errors appeared. The photographs above identify differences those checks cannot catch.

## Repeat the checks

From the Byway checkout with the app dependencies, Chrome and FFmpeg installed, run the following. The road lookup uses the bundled packets. The renderer also requests base tiles.

```sh
work=$(mktemp -d)
node scripts/corridor/snapshot.mjs columbia-gorge "$work"
node --test server/gorge.test.mjs server/district-survey.test.mjs server/peninsula.test.mjs
node scripts/corridor-review.mjs --route "$work/route.json" --inventory "$work/inventory.json" \
  --out "$work/review" --step 28 --hour 13.4 --width 960 \
  --motion 80,1260,3690,5720,12320,14700,16615
```

To rebuild the Oregon packets in isolation, set `OREGON_PBF` to a local Oregon OSM extract. The Python environment needs osmium, shapely 2, numpy, scipy, rasterio, Pillow and requests. Remove `--fetch` when reusing a populated raster cache. The index files in this staging directory contain Oregon only. Preserve other regions when merging reviewed tiles.

```sh
route=data/corridors/columbia-gorge.json
python3 -B scripts/corridor/extract.py "$OREGON_PBF" "$work/cache" "$route"
node scripts/corridor/roads.mjs "$work/cache" "$work/staging" "$route"
python3 -B scripts/corridor/oregon.py "$work/cache" "$work/staging/public/geography" "$route" --fetch
```

Each landscape packet records the OSM source date, imagery hashes, lidar request URLs, returned extents and hashes. Two builds with the same cached inputs gave identical packet hashes. Live services and newer extracts may change.
