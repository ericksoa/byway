# Why I-70 west points east in Breezewood

[Look east down Lincoln Highway](http://127.0.0.1:5173/?drive=breezewood&stop=the-strip&view=3d) or [look back from the other approach](http://127.0.0.1:5173/?drive=breezewood-east&stop=the-strip-westbound&view=3d). The interstate signs refer to the eventual destination. To reach Pittsburgh from the strip, a driver follows **I-70 west** alongside **US 30 east** for part of the trip. A driver coming from the Pennsylvania Turnpike toward Baltimore travels the opposite way across the same strip.

The two camera starts use a narrow 14° field of view. The camera stays on the mapped road. It looks along several blocks at once before returning to a normal driving view. The two directions follow different ramps.

| Drive | What to follow | Length | Directed map edges |
| --- | --- | ---: | ---: |
| [US 30 east to the Pennsylvania Turnpike](http://127.0.0.1:5173/?drive=breezewood&view=3d) | Start on Lincoln Highway. Pass the [Sheetz forecourt](http://127.0.0.1:5173/?drive=breezewood&stop=sheetz&view=3d), then the [Gateway Travel Plaza](http://127.0.0.1:5173/?drive=breezewood&stop=gateway-travel-plaza&view=3d). Turn onto the connector at 1,399.1 m. Take the Pittsburgh branch at 3,917.8 m. Join I-70 and I-76 westbound at 4,499.7 m. | 5,818.9 m | 165 |
| [I-70 east via Exit 161](http://127.0.0.1:5173/?drive=breezewood-east&stop=exit-161&view=3d) | Take [Exit 161](https://www.openstreetmap.org/node/201405687) at 1,165.2 m from the original start. Follow the loop and take the Breezewood branch at 4,230.1 m. Turn onto US 30 west at 4,784.8 m. Leave toward Baltimore and Washington at 5,292.2 m. | 6,362.5 m | 212 |

Distances run from each route’s first vertex. Travel times are estimates. The [road tests](../../server/breezewood-roads.test.mjs) follow the sign and road inventory without network access. They check every directed edge, continuity at shared nodes and all twelve starts. In particular, [restriction 5978269](https://www.openstreetmap.org/relation/5978269) rules out a left turn from way 397975238 into way 19409080 at node 2193788151. The US 30 west approach uses the earlier entrance if bound for the turnpike. The corresponding right turn from US 30 east remains legal. The road packets retain seven unconditional, single-node turn prohibitions. This check does not cover conditional, vehicle-specific or multi-way restrictions.

## Matching the overhead signs

We compared views on the two approaches and examined a cross-section of the [USGS 3DEP PA Northcentral B1 2019 laser survey](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/PA_Northcentral_B1_2019/ept.json). Coordinates use local metres east and south of 39.9995, −78.237. Two clusters of returns span the roadway about 120 m west and 96 m east of that origin. The [placement code](../../src/breezewood-guides.js) locates each along the appropriate OSM way. On each structure, the far panel faces the opposing driver. The positions, widths, clearances and colors are modeled estimates. Dates differ between images, and signs can change.

| Structure | US 30 east | US 30 west |
| --- | --- | --- |
| [West truss](https://www.openstreetmap.org/way/45574575) | At 1,056 m the [2019 photograph](https://commons.wikimedia.org/wiki/File:Breezewood_2019.jpg) shows an east US 30 and west I-70 panel with a down arrow. | At 5,257 m the [2015 photograph](https://commons.wikimedia.org/wiki/File:2015-12-14_11_19_59_View_east_along_the_non-freeway_portion_of_Interstate_70_and_west_along_U.S._Route_30_in_Breezewood,_Pennsylvania.jpg) shows Washington D.C. and Baltimore with left arrows and a yellow NEXT LEFT strip. Everett continues straight. |
| [East truss](https://www.openstreetmap.org/way/49582361) | At 1,272 m the [2015 photograph](https://commons.wikimedia.org/wiki/File:2015-12-14_11_19_25_View_west_along_the_non-freeway_portion_of_Interstate_70_and_east_along_U.S._Route_30_in_Breezewood,_Pennsylvania.jpg) shows a fork to Pittsburgh and Harrisburg via the toll road, with US 30 continuing ahead. | At 5,041 m the [2023 photograph](https://commons.wikimedia.org/wiki/File:I-70_EB-US_30_WB_past_PA_TPK.jpeg) shows two down arrows for I-70 east and one for US 30 west to Everett. |

The signs are redrawn from observations. The reference images are linked only. Other advance guides use mapped destinations and estimated positions. See also the [business pylons](breezewood-signs.md) and [buildings](breezewood-buildings.md).

## The wires above the signs

The [2015 approach](https://commons.wikimedia.org/wiki/File:2015-12-14_11_19_25_View_west_along_the_non-freeway_portion_of_Interstate_70_and_east_along_U.S._Route_30_in_Breezewood,_Pennsylvania.jpg) shows two cables crossing Lincoln Highway before the Pittsburgh panel. From the other direction, the [2023 view](https://commons.wikimedia.org/wiki/File:I-70_EB-US_30_WB_past_PA_TPK.jpeg) shows a bundle beside Sunoco and the [January 2024 rainy view](https://commons.wikimedia.org/wiki/File:Breezewood_Pennsylvania_As_Seen_From_Inside_a_Car.jpg) shows how it lines up with Mobil. Two nearby mapped minor lines ([one](https://www.openstreetmap.org/way/296955030), [two](https://www.openstreetmap.org/way/296955031)) are farther south. They cannot establish the position of the street cables.

The [pole data](../../data/districts/breezewood-wires.json) record metres east and south of 39.9995, −78.237, modeled height and a count of nearby high returns. We examined [2019 laser data](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/PA_Northcentral_B1_2019/ept.json) across the strip, estimating height above the median of the three nearest classified ground points. The last column counts non-ground returns above 6.75 m within 0.77 m of the candidate position. Thirteen of the fourteen supports have one to four such returns. The point 83 m east was interpolated to span a gap. The sparse evidence can include lamps, trees and adjacent structures. Pole identities, hardware, cable bands, sag and the precise crossing endpoints remain estimates. They are excluded from OpenStreetMap submissions.

The [renderer](../../src/breezewood-wires.js) uses real three-dimensional spans with a parabolic drop of up to 1.52 m, increasing with the square of the distance between attachments. It checks the low point against local ground and the driving surface, and suppresses adjacent spans if a pole conflicts with the route. The [clearance test](../../server/breezewood-wires.test.mjs) checks the emitted triangles against both directions of traffic, including the crossing. An offline browser replay sampled 63 camera positions across the two approaches after the wires were added.

## Opposing lanes

In a first playback, 14 positions on the Baltimore approach had no detailed opposite carriageway nearby. The centerlines of the two sides of I-70 spread apart to about 121 m, beyond the ordinary search distance. The wider search now requires opposing directions, compatible levels, the same motorway name, identical route references and mapped lane counts. Three further positions in the Pittsburgh direction had a multilane, one-way I-70 connector opposite them. The road inventory now retains those signed connectors and distinguishes them from ramps that merely name I-70 as a destination.

A repeat offline browser drive sampled 187 positions on the Pittsburgh drive and 205 on the Baltimore drive. All 392 checks passed at 32 m spacing or less. The nearby-road check looks within 120 m along the route. It cannot prove that every point has a corresponding lane. In particular, the separated bridges start and finish at different stations. We avoid pairing incompatible layers and keep the underlying secondary road geometry. The [tests](../../server/breezewood-roads.test.mjs) check the actual opposing way IDs and clearances at selected positions, including the widest part of the median.

## An existing structure the importer missed

Both pump canopies beside Sac’s already exist in OpenStreetMap. The [parent multipolygon](https://www.openstreetmap.org/relation/13196451) carries `building=roof` on behalf of its two untagged outer ways, [314618541](https://www.openstreetmap.org/way/314618541) and [167177330](https://www.openstreetmap.org/way/167177330). A tag filter on individual ways had missed them both. The [relation reader](../../scripts/corridor/building_relations.py) now checks parent building tags before selecting the individual ways. It preserves each way ID and records the parent as `osmRelation`. It skips holes, open fragments, overlapping or shared rings, and separately tagged members. Those cases need more than a simple outline.

This raised the area count from 92 to 94 stored outlines. Both additions are in cell `16/18525/24810`. We compared all three decoded landscape packets and verified that removing these two records reproduced the previous contents. The [dedicated station model](breezewood-buildings.md) takes priority by way ID. A generic roof elsewhere gets a slab and columns, leaving the space underneath open. The [test](../../server/breezewood-roads.test.mjs) checks both packed IDs and the geometry below each roof. No new OSM building is needed at this site.

## Two OpenStreetMap observations for local review

The [eastbound toll node](https://www.openstreetmap.org/node/6056247678) and [westbound toll node](https://www.openstreetmap.org/node/6056247679), both version 1 on January 2, 2027 UTC, list cash payment and exclude license plate payment. The [Pennsylvania Turnpike Commission](https://www.paturnpike.com/all-electronic-tolling) says the entire system switched to electronic collection using E-ZPass or Toll By Plate in 2020. Byway keeps the toll warning and leaves those historical payment fields out.

The Commission’s [December 29 announcement](https://www.paturnpike.com/media-center/news-and-media/details/2026/12/29/pa-turnpike-commission-ready-to-launch-open-road-tolling-statewide) scheduled open-road tolling west of Reading for January 3, 2027 at 12:01 a.m. and reconstruction through the end of 2028. Check the current collection points, remaining physical structures, barriers and payment tags in person before changing either object. The announcement alone cannot establish a demolition date at this plaza. No OpenStreetMap edits were submitted. See [contribution guidance](osm-contributions.md).

## Rebuild and verify

Road and building data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The [Geofabrik Pennsylvania extract](https://download.geofabrik.de/north-america/us/pennsylvania.html) has snapshot time 2026-12-31 21:24:20 UTC. The file used here had SHA-256 `ef73d265f51c433dc25a280bf7b8651ee343e77530c26366b91f6180f1ca23f6`. The [study area](../../data/corridors/breezewood-area.json) contains 155 complete zoom 16 cells touching a 1,761 m buffer around either centerline in UTM zone 17N. This covers one statute mile and at least 150 m of working room. The four road packets contain 295 records. The local geometry layer indexes 265 vehicle ways.

Use the normal Node setup plus Python with osmium, NumPy, Shapely 2.1, rasterio, SciPy, requests and Pillow. Set `PA_PBF` to a local copy of the extract. These commands stage the rebuild outside the repository. A new map revision may require rechecking changed way IDs, turns and camera stations before publishing.

```sh
work=$(mktemp -d)
base=scripts/corridor
area=data/corridors/breezewood-area.json
python3 -B "$base/extract.py" "$PA_PBF" "$work/land" --area "$area"
python3 -B "$base/breezewood-road-turns.py" "$PA_PBF" "$work/land"
node "$base/roads.mjs" "$work/land" "$work/stage" \
  data/corridors/breezewood.json data/corridors/breezewood-east.json
node "$base/breezewood-roads.mjs" "$work/stage/data/corridors"
node "$base/offline_roads.mjs" "$work/extra" --area "$area" "$work/stage"
python3 -B "$base/test_building_relations.py"
node --test server/breezewood-roads.test.mjs
```
