# Two district drives

With Byway running, [drive east into downtown Troutdale](http://127.0.0.1:5173/?from=45.5406265,-122.3922411&to=45.5407365,-122.3853519&view=3d) or [climb Polk Street from Bay](http://127.0.0.1:5173/?from=37.8043599,-122.4234834&to=37.8015452,-122.4229169&view=3d). Choose a camera and start the drive. Press **G** to see the area guide. The same observations apply to other routes through these streets in the browser and on Metal.

## Troutdale

![The earlier west approach and the reconstructed gateway in Byway](districts/troutdale.jpg)

The positions of the gateway piers come from the 2024 Oregon Statewide Imagery Program. The metal ribs, fish, lanterns and raised lettering follow [the front](https://commons.wikimedia.org/wiki/File:Oregon_(August_20,_2022)_-_195.jpg) and [the reverse](https://commons.wikimedia.org/wiki/File:Oregon_(August_20,_2022)_-_199.jpg) photographed by Another Believer. Span, height and details are estimates. See [the structure record](../../public/geography/16/10487/23435/gateway.json) and [downtown canopy and parking observations](../../data/districts/troutdale-center.json).

Across the downtown blocks 26 licensed photos cover 29 wall sections on 11 buildings. Several adjoining storefronts share a single mapped footprint. The photos retain signs from their capture dates. A directory entry for Taste of Village conflicts with the disused restaurant tag on [way 368808843](https://www.openstreetmap.org/way/368808843). The old sign remains in the photo and older listings are excluded from current dining suggestions.

[Sweetbriar Road](http://127.0.0.1:5173/?from=45.5103012,-122.386573&to=45.5103314,-122.3809542&view=3d) shows the residential treatment. The renderer varies entries, side windows, garages and planting, slopes driveways to meet the road and uses a scanned Northwest roofing material. Houses are approximations built from footprints, known building attributes and surroundings. The earlier [Troutdale Road and campus observations](area-guide.md) still apply.

## Russian Hill and its edges

![Earlier and updated views of the hill from Polk Street](districts/bay-polk.jpg)

Begin at the [Bay and Polk intersection](https://www.openstreetmap.org/node/65296833). Turn west toward [Galileo Academy](http://127.0.0.1:5173/?from=37.8043599,-122.4234834&to=37.8041423,-122.4252015&view=3d), north toward [Ghirardelli Square](http://127.0.0.1:5173/?from=37.8043599,-122.4234834&to=37.8062322,-122.4238616&view=3d), or east toward [Francisco Park](http://127.0.0.1:5173/?from=37.8043599,-122.4234834&to=37.8048014,-122.4201941&view=3d). The layer includes 15 park boundaries, 160 paths and 37 retaining-wall alignments. Their widths and exposed heights can be estimated. Public street-tree positions take precedence over nearby estimated canopy peaks.

![Driver view on Union near Hyde, with the cleaners and sushi awning recovered on the uphill lot](districts/union-hyde.jpg)

Sixteen photos supply 20 wall sections on 16 buildings, including Ghirardelli, the school and shops around Union, Hyde and Polk. A steep grade buried the short storefront at [Union and Hyde](http://127.0.0.1:5173/?from=37.7989861,-122.4207091&to=37.7994118,-122.417433&view=3d). The renderer checks the height above the photographed frontage before road clearance. Narrow attached buildings use a separate model with stacked bays and grade-aware entries. Unphotographed walls, interiors and adjoining buildings are estimates.

## What the review measures

| Main review | Troutdale | Russian Hill |
| --- | ---: | ---: |
| Distinct named streets | 299 | 69 |
| OSM ways | 717 | 297 |
| Physical road sections | 1,070 | 399 |
| Unique centerline distance | 105.31 km | 25.09 km |
| Simulator runs | 330 | 105 |
| Rendered camera positions | 5,869 | 1,543 |
| Saved driver views | 2,035 | 585 |
| District tiles | 126 | 20 |
| Footprint records including a short fringe | 5,977 | 2,772 |
| Heights from map tags | 4,724 | 2,185 |
| Additional heights estimated from surface samples | 895 | 473 |
| Aerial roof color estimates | 4,363 | 2,767 |
| Candidate trees before deduplication and clearance | 12,829 | 3,740 |
| Named place records before matching | 219 | 508 |

The road check clips OpenStreetMap centerlines to the Census city boundary for Troutdale and a [Planning Neighborhoods outline](https://github.com/codeforamerica/click_that_hood/blob/fb1c363b3624a256d42f00788fca96d9faf43a45/public/data/san-francisco.geojson) for Russian Hill. Neighborhood boundaries are approximate. A two-way centerline counts once. Junctions come from shared nodes. Access tags, barriers and turn restrictions limit the reviewed paths. Private approaches, driveways, parking aisles, conditional access, construction and non-motor paths are outside the main review.

The separate unnamed service lane check covers 45.74 km in Troutdale and 0.53 km in Russian Hill. Real access to those segments is unconfirmed. The check is a simulation only.

Chrome used Apple M2 Pro graphics through Metal at 960 × 540. Road samples are at most 30 m apart, with saved views at most 72 m apart and at least one for every eligible section. The browser reused its renderer between routes. All 7,412 main samples linked to map and elevation data with finite heights. Those checks do not verify every slope, sign or doorway. The paired Godot views use the same route, road distance, field of view and solar hour. Elevation, camera pitch, buildings and street activity can differ. The comparison isolates scenery changes using fixed route inventories. The regular app additionally reads the district road controls.

### Reproduce the checks

Use [the input collector](district-inputs.md) for public source snapshots. These commands sample the current checkout. The second pass begins at Bay and Polk. The review uses Chrome and can read external map tiles. Add `--plan` to inspect just the road graph, `--cold` to reload individual runs or `--uncertain` for the separate service lane review. Use a fresh output folder. Add `--motion 0:0` to record a six-second clip with ffmpeg.

```sh
node scripts/network-review.mjs --input "$work" --area troutdale --step 30 --spacing 72 --output previews/check-oregon
node scripts/network-review.mjs --input "$work" --area russian-hill --step 30 --spacing 72 --output previews/check-sf
```

Open each output's `index.html` locally. Select a road to see its actual rendered samples and map IDs. The [district index](../../public/geography/districts.json) and [road index](../../public/geography/traffic.json) include file hashes. Tiled traffic controls keep the original IDs, geometry, access and direction attributes used by the existing sign matcher. On routes beyond these areas, Byway can request additional live records. Map dates and licensing vary by source.

### Credits

The [source guide](district-inputs.md) covers imagery, lidar, tree inventories and boundary records. Map data and resulting map databases © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Overture Maps Places, 2026-12-16.0, includes Foursquare under [Apache 2.0](../../public/geography/Apache-2.0.txt), AllThePlaces under [CC0](https://creativecommons.org/publicdomain/zero/1.0/), and BrightQuery, DAC, Meta, Microsoft and Uberall under [CDLA Permissive 2.0](../../public/geography/CDLA-Permissive-2.0.txt). Byway selected, reprojected and combined records with mapped buildings. See [Overture attribution](https://docs.overturemaps.org/attribution/).

Photos are cropped, rectified, fitted to walls and relit. Each adaptation retains its source terms. The gateway model draws on Another Believer's photographs under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The raised letters use [DM Serif Display](../../data/districts/DM-Serif-LICENSE.txt). See the full photo records for [west Troutdale](../../public/geography/16/10487/23435/sources.json), [downtown](../../public/geography/16/10488/23435/sources.json), [the depot](../../public/geography/16/10488/23434/sources.json), [North Point](../../public/geography/16/10481/25323/sources.json), [Bay](../../public/geography/16/10481/25324/sources.json), [Polk and Union](../../public/geography/16/10481/25325/sources.json) and [Hyde](../../public/geography/16/10482/25325/sources.json). See [architectural textures](../../public/architecture/README.md), [vehicle art](../../public/campaigns/credits.json) and [other map credits](../../README.md).
