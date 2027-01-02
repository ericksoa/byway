# From the coast to Carmel Valley

[Open the field atlas](http://127.0.0.1:5173/survey/coast/index.html?area=all) with Byway running. Switch between **Earlier** and **Expanded** to see where the survey grew. Choose a scenic start to drive there. In [Roof fits](http://127.0.0.1:5173/survey/coast/index.html?layer=roofs), hover over or tap an amber outline to see its estimated height, the number of laser returns used to check it and the median difference. Zooming out groups estimates by cell.

## What changed in the view

[Compare the photographs and the 3D models](http://127.0.0.1:5173/survey/coast/index.html?compare=mission). Move the divider to check the roofline, arches and sightlines. The comparison uses an inspection camera placed near the photographer. **Drive here** starts the car on the mapped road, where the view can be different.

| Photo | Byway inspection camera |
| --- | --- |
| [![Carmel Mission, Burkhard Mücke](../../public/survey/coast/checks/mission-reference.jpg)](carmel-district.md) | [![Byway Mission model](../../public/survey/coast/checks/mission-inspection.jpg)](http://127.0.0.1:5173/?drive=carmel-valley&stop=carmel-mission&view=3d) |

Photo by [Burkhard Mücke, 2015](https://commons.wikimedia.org/wiki/File:Pfarrkirche_der_Mission_San_Carlos_Borromeo_de_Carmelo_in_Carmel-by-the-Sea.JPG), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The [civic landmark study](carmel-district.md) credits the individual photographs and shows all three driver views.

| Stop | Evidence and revision | What still needs checking |
| --- | --- | --- |
| [Carmel Mission](carmel-district.md) | A laser section showed where a museum wing had blocked the courtyard in the first model. The revised roof leaves the entrance visible. | The high cross projects about 63 pixels too low in the 960-pixel comparison. |
| [Harrison Memorial Library](http://127.0.0.1:5173/survey/coast/index.html?compare=library) | Photos locate the tall blue arches and stair. A laser section distinguishes the main gable from the lower wing. | The modeled sill sits about 20 pixels too low. Planting and stair alignment are approximate. |
| [Devendorf Park](http://127.0.0.1:5173/survey/coast/index.html?compare=park) | Mapped walks, measured canopy heights and lawn photographs replace the generic grove. | Foliage partly hides the flag. The comparison is visual only. |
| [Carmel Valley Branch Library](carmel-valley.md) | The Friends’ 2020 and 2024 photos changed the fascia, stone courses and hanging sign. Modeled roof triangles differed from 2,610 returns by 9.5 cm at the median. | The comparison uses the survey that shaped the roof. Nearby shops and the apron need closer views. |
| [Whalers Cabin](point-lobos.md) | Photos locate the six- and twelve-pane windows. Fitting the ridge against 172 returns gave a median absolute difference of 6.8 cm. | The drive approaches from the other gable. The position of each trunk is estimated. The fee booth is mapped but lacks a custom model. |

The [camera test](../../server/photo-alignment.test.mjs) checks that 21 local points remain within 8 cm of a rendered surface. It projects them through the [saved cameras](carmel-district/cameras.json) and compares the image coordinates. Points excluded from camera calibration had a root-mean-square error of 15.7 pixels at the library and 31.3 at the Mission. Both reference images are 960 pixels wide. These photos also informed the designs, so a different view can expose new errors.

## Where to drive

The five drives have **39 named starts**. The original [17-Mile Drive, Carmel loop and Highway 1](central-coast.md) connect at Ocean Avenue and Junipero Street. Two added stops on the loop look at the park and library. The [26.8 km Valley drive](http://127.0.0.1:5173/?drive=carmel-valley) leaves that junction and visits the Mission via its one-way customer parking aisle. The [1.06 km Point Lobos drive](http://127.0.0.1:5173/?drive=point-lobos) simulates a visitor entering the reserve. [State Parks](https://www.parks.ca.gov/?page_id=571) reported a weather closure on January 1, 2027. Check current access before traveling.

The 43-second local film cuts between 15 rendered stretches on Metal, with synthesized wind, road and surf sounds. It shows the January 1 reconstruction before the final color pass on the surrounding roofs. The [earlier route notes](central-coast-roads.md) describe the Pebble Beach gate and the detour through Los Osos to Spooner’s Cove.

## How far the data reach

The [selection](../../data/corridors/central-coast-area.json) follows the three original centerlines for one statute mile on either side, including each endpoint. It also includes the full city, the county’s Carmel Valley Master Plan area, Carmel Valley Village and the full mapped extent of 39 intersecting State Parks unit and subunit labels. The labels include overlapping reserves. They do not represent 39 separate parks. The [boundary comparison](carmel-valley.md#which-boundaries-count) explains why the plan alone would miss about 28% of the village.

Selection uses UTM zone 10N. Rounding the buffer up to 1,610 m gives a union of about **943.5 km²**. We added a 15 m working margin before selecting whole zoom 16 cells. A second calculation with a finer, exact 1,609.344 m buffer found zero uncovered area for the drives, the three local areas or the selected parks. Fetching the four boundary layers again reproduced the same cell list.

| Inventory | [Earlier survey](https://github.com/ericksoa/byway/tree/5f62278150506de4ebc0264a9d4955ee9f52ae96) | Expanded survey |
| --- | ---: | ---: |
| Landscape cells | 1,788 | 4,686 |
| Building footprints | 14,872 | 64,840 |
| Individually mapped trees | 789 | 3,111 |
| Estimated canopy peaks | 156,568 | 464,652 |
| Filtered aerial images | 109 | 161 |

The complete cells extend beyond the selection. The additional local layers include 7,158 vehicle ways, 5,921 trail ways, 1,323 named establishments and public places, and 1,179 benches, bins, drinking water points and picnic tables. Paths add visible geometry only. The car does not route over them. Custom trips through the area use these same cells. Finding an arbitrary new route can still require an online routing service.

| Boundary | Earlier footprints | Current footprints in the extract | Accepted height profiles |
| --- | ---: | ---: | ---: |
| Carmel-by-the-Sea | 2,047 | 3,902 of 3,902 | 1,218 |
| Carmel Valley Master Plan | 22 | 6,226 of 6,226 | 2,537 |
| Carmel Valley Village | 0 | 2,648 of 2,648 | 1,100 |

The areas overlap. Together they contain **10,177 distinct mapped building outlines**. These counts cover closed building ways in the extract. Missing map records, complex relations, new construction and small details can still be absent. Most facades remain procedural.

## From imagery to geometry

1. Match each building to its mapped outline. Use [USGS aerial imagery](../../public/geography/12/coast-photos.json) for surface color and the location of vegetation. Shrink each roof mask by 1.25 source pixels and reject patches that include too much vegetation, deep shade or strong highlights. Compare alternating 3 by 3 pixel patches of the same photograph. Both groups need at least nine usable pixels and median colors within 12 levels on every channel. **31,486** roofs passed the color check across the full area. A color estimate alone conveys no height information.
2. Within the three Carmel areas, [gather](../../scripts/corridor/carmel_lidar.py) 2018 USGS points around each outline and estimate ground level separately. The 2,875 source tiles contained about 145 million returns. [Fit](../../scripts/corridor/roof_fit.py) ridge profiles along the two principal directions using single returns from the finest selected level. Keep a gable only when one direction fits distinctly better. Use a robust height alone if pitch remains uncertain.
3. Check each result against at least 16 returns left out of fitting. Reject a median absolute difference above 42 cm or an upper quartile above 85 cm. **3,771 profiles** passed, including 916 gables and 383 nearly level roofs. Across the accepted roofs, 215,100 returns were held out. The median of the per-roof median absolute differences was **25 cm**. The checks come from different levels of the same flight. They measure consistency with that survey, and cannot establish current building heights.
4. Preserve explicit mapped heights and test roof geometry on the actual slopes. Of 857 gables that used the house renderer, 850 preserved their fitted rise within 1 cm. Seven steep lots required a lower rise for clearance. Some other building types use the height alone. The terrain blend can still show a faint contour on distant browser slopes.
5. Render and check the drive. The five routes matched 8,811 directed edges in the local map. With external requests blocked, the review sampled 3,406 positions and saved 2,002 views and 28 moving clips. Six side streets added 76 samples. The first Lincoln Street frame exposed a rounding gap at the start of the mesh. The [regression](../../server/bend-apron.test.mjs) checks pavement under the driver and the absence of pavement 1 cm behind that endpoint. After the final roof color pass, we repeated the six streets and 2.36 km of Carmel. All 146 repeat samples passed. Across the complete geography 556,369 shared terrain elevations matched. Sampling cannot detect every obstruction.

## Map contributions and source rights

[Review the OpenStreetMap evidence](osm-contributions.md). The simulator’s estimated roofs, windows, vegetation, procedural scenery and comparison photographs stay out of map edits. A candidate needs a compatible independent source, a current object check and appropriate local review. No edit was submitted.

- Map features and derived data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The [northern](https://download.geofabrik.de/north-america/us/california/norcal.html) and [southern](https://download.geofabrik.de/north-america/us/california/socal.html) Geofabrik extracts share the December 31, 2026 21:24:20 UTC snapshot.
- [US Census TIGERweb and Monterey County](carmel-valley.md#which-boundaries-count) and [California State Parks GIS](https://www.parks.ca.gov/?page_id=29682) [ParkBoundaries](https://www.arcgis.com/home/item.html?id=0fea4fa1db734794bdb3b5410bb3eed9) selected the survey area on January 1, 2027. The raw selection polygons stay outside this repository.
- Map services and data available from U.S. Geological Survey, National Geospatial Program. [USGS 3DEP](https://registry.opendata.aws/usgs-lidar/) includes the public-domain [California FEMA 2018 point cloud](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/CA_FEMA_Z4_B1_2018/ept.json). The [National Map](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) provides USDA and USGS public-domain contiguous US orthoimagery. Capture dates vary.
- [Vegetation and material credits](central-coast.md#data-and-licenses) cover the derived WRI and Meta high-resolution canopy layer, California Department of Fish and Wildlife VegCAMP communities (both CC BY 4.0), LANDFIRE 2024, artwork and surface textures. See the [field guide](coastal-vegetation.md) for how cover changes along the drive. Species, exact trunk positions and seasonal appearance are interpretations.
- [Town](carmel-district.md), [Valley](carmel-valley.md) and [Point Lobos](point-lobos.md) identify authors, rights and limits for each photographic study. Photographs retain their own licenses. The Valley library photos are linked at the source.

## Repeat the survey

Use the project’s Node setup and a Python environment with NumPy, SciPy, Shapely 2.1, rasterio, requests, Pillow with WebP, osmium and laspy with lazrs. Keep large downloads and all intermediate data outside the checkout. To verify the installed data, run these commands at the repository root.

```sh
work=$(mktemp -d)
base=scripts/corridor
coast=data/corridors
python3 -B "$base/coast_boundaries.py" "$work/bounds"
python3 -B "$base/verify_coast.py" "$work/bounds"
node --test server/{coast-area,photo-alignment,carmel-district,carmel-valley,point-lobos,bend-apron}.test.mjs
node "$base/snapshot.mjs" carmel-valley "$work/valley"
node scripts/corridor-review.mjs --offline --route "$work/valley/route.json" \
  --inventory "$work/valley/inventory.json" --out "$work/review" \
  --start 21000 --end 21400 --motion 21190 --step 35 --hour 14.1 --width 832
```

To rebuild, set `NORCAL_PBF` and `SOCAL_PBF` to same-date local extracts and continue in Bash or Zsh. The online sources can change between runs. Compare dates, counts and hashes before adopting a refresh.

```sh
areas=("$work/bounds/"{carmel,carmel-valley,carmel-valley-village}.geojson)
original=("$coast/"{pebble-beach,carmel,highway-1-south}.json)
routes=("${original[@]}" "$coast/carmel-valley.json")
area="$work/area.json"
survey="$work/survey"
python3 -B "$base/area.py" "$area" --routes "${original[@]}" \
  --areas "${areas[@]}" --parks "$work/bounds/parks.geojson"
python3 -B "$base/extract.py" "$NORCAL_PBF" "$work/north" --area "$area" --visit "$coast/carmel-valley.json"
python3 -B "$base/extract.py" "$SOCAL_PBF" "$work/south" --area "$area"
python3 -B "$base/merge.py" "$survey" "$work/north" "$work/south"
node "$base/roads.mjs" "$survey" "$work/stage" "${routes[@]}" "$coast/point-lobos.json"
node "$base/offline_roads.mjs" "$work/extra" --area "$area" "$work/stage"
python3 -B "$base/offline_water.py" "$NORCAL_PBF" "$SOCAL_PBF" "$work/extra" "${routes[@]}" --area-survey
python3 -B "$base/amenities.py" "$area" "$work/places.json" "$NORCAL_PBF" "$SOCAL_PBF"
python3 -B "$base/pacific.py" "$survey" "$work/terrain" "${routes[@]}" --area "$area" --fetch
python3 -B "$base/plant_sources.py" "$survey" "$work/terrain"
python3 -B "$base/vegcamp.py" "$survey/veg"
python3 -B "$base/coast_forest.py" "$survey" "$work/terrain" "$work/trees"
python3 -B "$base/carmel_lidar.py" "$survey" "$work/cloud" "${areas[@]}" --fetch
python3 -B "$base/roof_fit.py" "$survey" "$work/cloud" "$work/roofs.json"
python3 -B "$base/offline_pack.py" "$survey" "$work/trees" "$work/extra" "$work/packed" \
  --fetch --details "$work/places.json" --roofs "$work/roofs.json" --colors
python3 -B "$base/photographs.py" "$survey" "$work/packed"
```

The staged road packets live under `stage/data/corridors` and the landscapes under `packed`. Merge each catalog by geographic key, preserving unrelated regions, existing coverage and routes. Check shared edges, the source dates and the old cells before replacing a packet. The older survey also cached imagery in neighboring cells and the [distant relief](central-coast.md#rebuild-the-landscape). Retain those where unchanged. Rebuild the local atlas with `node scripts/corridor/field-atlas.mjs` in a checkout containing the earlier revision, then repeat the verification above.
