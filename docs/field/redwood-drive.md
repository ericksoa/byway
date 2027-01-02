# San Francisco to Eureka through the redwoods

[Follow US 101 north](http://127.0.0.1:5173/?drive=redwood-highway) for the continuous highway drive, including Richardson Grove. [Take the Avenue of the Giants](http://127.0.0.1:5173/?drive=redwood-avenue) for another 50.26 km under the trees on CA 254 in place of the parallel highway. The excursion adds 5.43 km to the trip. Both end at Second and F in Old Town Eureka. These are simulations based on a dated road network. Consult [Caltrans](https://quickmap.dot.ca.gov/) for actual access.

![Eight driver views from the Golden Gate Bridge to the Carson Block, including the separate CA 254 excursion](redwood-drive.jpg)

## Places to try

| Start on the mapped road | What to look for |
| --- | --- |
| [Golden Gate Bridge](http://127.0.0.1:5173/?drive=redwood-highway&stop=golden-gate-bridge) | Lane paint, the movable median and the two towers line up on the dedicated deck. |
| [Leggett](http://127.0.0.1:5173/?drive=redwood-highway&stop=laytonville) | Start in Laytonville to approach the SR 1 and Drive Thru Tree Road panel from the south. Starting at the Leggett marker skips this panel. |
| [Richardson Grove](http://127.0.0.1:5173/?drive=redwood-highway&stop=richardson-grove-state-park) | US 101 runs between redwoods. Observe the break in guardrails, exposed roots and changing light. |
| [Marin Garden Club Grove](http://127.0.0.1:5173/?drive=redwood-avenue&stop=marin-garden-club-grove) | Continue north on the old road for a tight sequence of bends. |
| [Founders Grove](http://127.0.0.1:5173/?drive=redwood-avenue&stop=founders-grove-approach) | Tall clear stems and ferns near the road on the CA 254 alternate. |
| [Old Town](http://127.0.0.1:5173/?drive=redwood-highway&stop=old-town-eureka) | Look right for Carson Block at Third, then left for Many Hands Gallery and the gazebo. |

Use **Start at** for the 40 highway starts or 48 starts on the scenic variant. The two lists overlap. Both presets have the same endpoints. Byway carries the chosen itinerary through map display, road and sign requests, and Metal playback.

### A private approach

The public drives start at Bay and Van Ness. On a computer with a compatible local approach, **Start at** also offers **Home**. The query option `depart=home` selects it directly. On other computers omit this option.

Store a locally verified approach in `~/.config/byway/departure.json` with owner-only read and write access. It takes a `coordinates` array of longitude, latitude pairs along one street, plus optional `street` and `duration` in seconds. End exactly at the public route’s first coordinate. Check the snap, direction, turns and public access independently. The loader checks geometry and the join, then recomputes distances, stops and sign locations. A clipped road segment needs a unique directed match to acquire road tags. Keep source addresses and personal itineraries outside the checkout. Only use the public start for distributed route files, review imagery and films.

## Coverage and limits

The [survey](../../data/corridors/redwood-area.json) covers a statute mile to **each** side of both alignments. The [independent audit](../../scripts/corridor/verify_redwood.py) projects each line to UTM zone 10N, buffers it by 1,609.344 m with a small outward correction for polygon chords, and subtracts the actual cells. Both differences measured 0.0 m². Every one of the 7,778 highway edges and 8,228 scenic edges is present in the offline roads. The [directed route checks](redwood-route.md) independently test legal travel direction.

Counts below cover the union of 7,464 selected cells, including their margins. They exclude 149 older neighboring cells stored in shared files. The counts describe the map database. Visibility changes with distance, occlusion, trunk and building clearance, the renderer and the available source data.

| Layer | Data in the drive area |
| --- | --- |
| Buildings | 188,781 unique outlines. 122,643 have roof colors and 16,623 have height or level information. Most elevations and facades are inferred. |
| Businesses | 3,651 named places. A map listing cannot establish current occupancy or the appearance of a shop sign. |
| Roads and paths | 38,108 vehicle ways, 276,623 vehicle edges, 13,314 trail ways and 81,202 trail edges. The road build collected 563 simple turn restrictions. |
| Forest | 8,018 mapped tree records and 1,486,888 estimated canopy peaks. A peak need not represent a single trunk. See [vegetation and stand classifications](redwood-forest.md). |
| Landscape | 4,044 park features, 2,529 park items, 252 woodland features, 907 barriers and 25 spans in the landscape layer. |
| Surface | 31,535,400 elevation samples including shared edges, 241 filtered aerial textures and 22 distant terrain groups. |

The [building comparison](eureka-old-town.md) documents the photographs, dimensions and withheld control points used for the Old Town models. The [sign audit](redwood-signs.md) covers branch directions, signed and unsigned exits, photo references and simulated advance and mileage boards. The road data provides 117 northbound exit decisions on the highway and 109 via CA 254. Caltrans entries match 111 and 103 respectively. The three photographic sites are historical references. Current physical placement and lettering elsewhere remain unconfirmed.

## Repeat drive and corrections

![Three matching native camera comparisons showing the corrected curb, bridge stripe and complete overpass](redwood-changes.jpg)

- **Lombard Street.** The [SFMTA safety project and crossing photograph](https://www.sfmta.com/projects/lombard-street-safety-project) show curbside activity and pedestrian crossings along the approach to Doyle Drive. The [verge list](../../data/corridors/marin-field.json) now covers both directions of the urban trunk segment. In Eureka, [mapped city blocks](../../data/districts/eureka-verges.json) on Broadway and Fifth also use city curbs. These classifications remove generated highway barriers. They are not a surveyed barrier inventory.
- **Golden Gate.** The route centerlines drift relative to the [modeled bridge](../../public/bridge/golden-gate.md). Align the rendered cross sections and driving lane to the deck, taper into both approaches and keep paint clear of the movable median. This deck fit is separate from the general [bend interpolation](redwood-route.md). The road map and trip clock retain their original vertices.
- **Santa Rosa.** [SR 12](https://www.openstreetmap.org/way/31706224) continues across the opposing lanes on a [second mapped bridge segment](https://www.openstreetmap.org/way/840553238). A simplified display road had obscured the join in native playback. The model now uses surveyed bridge records separately and follows unambiguous connected segments on the same level. Check both abutments and piers in [the regression tests](../../server/overpasses.test.mjs).
- **Terrain.** Three height jumps on rebuild and four steep grade alerts were resolved by sampling beyond the near terrain grid and fitting the approaches. See [measurements at the seven stations](redwood-route.md). The boundary between retained SF and Marin terrain and the newer 3DEP surface needed 786 perimeter sample corrections. The audit checked 897,975 shared edge values within the new area, 845 against its neighbors and 13,347 diagonal corners. Every comparison agreed. Repeating the alignment changed zero values.

The first and repeat browser sweeps sampled every 100 m, including interval endpoints. The direct route contributed 4,343 samples including repeated boundaries. The 509 additional samples ran from 335.8 to 386.6 km on the alternate, spanning the entire divergence. Both sweeps used the offline inventory, 640 × 360 camera, graphics stage 4 and 14.7 hours. Chrome used Metal on an M2 Pro. All 4,852 repeat samples had road tags, a survey, aerial coverage and elevation. The repeat saved 3,082 views and 32 short clips. These are spaced observations. We did not watch every frame of a real-time trip.

The repeat retained 34 opposite-road warnings, down from 50. The 26 Golden Gate samples use a single custom deck carrying both directions. The eight Eureka samples on Fifth have a separate return on Fourth a block away. The checks remain active. Additional close passes and native renders checked the later deck, curb, overpass and Old Town changes.

We launched the highway from a local approach and drove through the first 61 m in the native window. A second live run traveled 340 m on CA 254, crossing a 300 m scenery boundary. Both started at 1× and acknowledged 3×. These short runs do not establish sustained 3× performance for the whole drive.

The [RoadLore review tool](../../.agents/skills/byway-roadlore/scripts/review.mjs) matched all 117 mainline decisions to final sign projections with saved views, plus the exit at the alternate's divergence. Three extra projections were the through panel in Marin, the standalone Leggett guide and the Gobbi Street sign visible before the next interval. Projection verifies camera framing at a sample. It does not prove legibility, completeness of the underlying map, or a real sign at that location.

## Evidence to review upstream

| Object | Next independent observation | Current disposition |
| --- | --- | --- |
| [Carson Block](https://www.openstreetmap.org/way/1232266716) and [corner projection](https://www.openstreetmap.org/way/1232266717) | Obtain a current second-angle photograph with ground control or open lidar for the turret and roof. | Candidate for an original OpenCities landmark. The single-photo proportions are unsuitable for writing OSM heights. |
| [Many Hands Gallery](https://www.openstreetmap.org/way/238372120) and [next building](https://www.openstreetmap.org/way/238372125) | Check the shop extent and signs at street level, including the date. | Preserve the two existing footprints. Keep the storefront artwork local to Byway. |
| [Old Town Gazebo](https://www.openstreetmap.org/node/4763161019) | Survey the pavilion footprint and check the covered fountain against the current node. | Retain the node. No inferred roof footprint proposed for upload. |
| [Richardson Grove](https://www.openstreetmap.org/way/965697081) | Compare present trunks against independent georeferenced observations. | Estimated stems based on project plans and canopy peaks stay in the simulation. |

Check current upstream versions, rights, duplicates and local requirements before editing. [OSM contribution notes](osm-contributions.md) and the [Byway RoadLore workflow](../../.agents/skills/byway-roadlore/SKILL.md) distinguish the map projects. This release publishes the survey and review candidates in Byway. It makes no upstream map edits.

## Reproduce the survey

The geometry uses the [Geofabrik Northern California extract](https://download.geofabrik.de/north-america/us/california/norcal.html) at 2026-12-31 21:24:20 UTC. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Public-domain inputs include [USGS 3DEP elevation](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer) and [USDA / USGS National Map orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer). See the [forest sources and licenses](redwood-forest.md) for WRI, Meta, CDFW, LANDFIRE and forest structure credits.

Use Node 22.14 or newer, the project dependencies and a Python environment with osmium, Shapely 2, pyproj, NumPy, SciPy, rasterio, requests and Pillow. Run the [route checks](redwood-route.md) first. Set `NORCAL_PBF` to the dated extract. Keep source downloads in a separate working directory with adequate free space. Service responses may change. For an audit of the checked-in packets alone, run the last Python command in the block.

```sh
work=$(mktemp -d)
base=scripts/corridor
main=data/corridors/redwood-highway.json
scenic=data/corridors/redwood-avenue.json
python3 "$base/redwood-land.py" area "$work"
cmp "$work/area.json" data/corridors/redwood-area.json
python3 "$base/extract.py" "$NORCAL_PBF" "$work/land" --area "$work/area.json"
python3 "$base/breezewood-road-turns.py" "$NORCAL_PBF" "$work/land"
node "$base/roads.mjs" "$work/land" "$work/stage" "$main" "$scenic"
node "$base/offline_roads.mjs" "$work/extra" --area "$work/area.json" "$work/stage"
python3 "$base/amenities.py" "$work/area.json" "$work/amenities.json" "$NORCAL_PBF"
python3 "$base/redwood-land.py" water "$work" --pbf "$NORCAL_PBF"
python3 "$base/redwood-land.py" rasters "$work" --fetch
python3 "$base/photographs.py" "$work/land" "$work/pack" --region redwood
python3 "$base/pacific.py" "$work/land" "$work/terrain" "$main" "$scenic" --area "$work/area.json"
python3 "$base/redwood-land.py" vegetation "$work"
python3 "$base/north_forest.py" "$work/land/north" "$main" "$scenic"
python3 "$base/coast_forest.py" "$work/land" "$work/terrain" "$work/trees" --national-only --redwood
python3 "$base/offline_pack.py" "$work/land" "$work/trees" "$work/extra" "$work/pack" --details "$work/amenities.json" --colors
node "$base/redwood-install.mjs" "$work"
python3 scripts/corridor/verify_redwood.py --base fe98c674c17f7836602f66faa415c22d6f9892b3
```

The installer merges the public catalogs and writes the changed geography files in the checkout. Review changes in a clean working tree. The comparison revision predates this corridor. A shallow clone needs that revision for the preservation checks.
