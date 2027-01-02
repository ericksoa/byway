# Reading the redwood forest from the road

The [US 101 drive](redwood-route.md) enters [Richardson Grove](http://127.0.0.1:5173/?drive=redwood-highway&stop=richardson-grove-state-park) on the highway itself. For a longer run under the trees choose [CA 254](http://127.0.0.1:5173/?drive=redwood-avenue&stop=humboldt-redwoods-visitor-center). Watch how the length of clear trunk, thickness at ground level, height of the foliage and light reaching the ferns change between stands.

## What the map supports

The combined drive survey contains **1,486,888 estimated canopy peaks** across 7,464 map cells. A peak can belong to a cluster of trees or one of several tops on the same tree. The camera sees a small subset, after the simulator accounts for local tree inventories, road and building clearance, and gaps in the forest. The values below describe the landscape files before those adjustments.

| Mapped setting                              | Estimated peaks | Median height | Highest estimate |
| ------------------------------------------- | --------------: | ------------: | ---------------: |
| Large complex redwood stands                |          30,348 |          37 m |             58 m |
| Second-growth redwood stands                |         185,035 |          26 m |             60 m |
| Redwood without a structural classification |         144,690 |          25 m |             58 m |
| Other conifers                              |         599,789 |          19 m |             56 m |
| Oak and mixed hardwood                      |         110,495 |          14 m |             47 m |

The height model can miss exceptionally tall trees, and dense crowns can hide lower branches and smaller trees. The renderer accepts peaks up to 100 m in the two structurally classified redwood settings. It does not raise the heights to that ceiling. The source distinguishes stands at a much coarser scale than the spacing of the trunks. Individual tree age, species, crown shape, buttresses, branch positions and ferns are visual interpretations.

### Richardson Grove

The [Caltrans September 2013 supplement](https://dot.ca.gov/-/media/dot-media/district-1/documents/richardson-grove-improvement/rg-sup-to-fea-sept-2013-dor.pdf) describes 116 redwood trees with root zones affected by proposed work. The study used a diameter threshold of 30 inches at 54 inches above ground. Some descriptions include multiple stems. The median diameter was 88.5 inches. The 5th and 95th percentiles were 36.25 and 158.25 inches. These figures set a size range for large trees in the simulation.

The [roadside model](../../src/richardson-grove.js) uses 77 approximate measurements of spacing and diameter from Attachment A, sheets 3–10. The 100-foot station intervals and local road direction give a distance and a side of the highway for each candidate. We rounded the offsets to metres and aligned station 85 with the southern end of the Richardson Grove Undercrossing on [way 965697081](https://www.openstreetmap.org/way/965697081). The line in the study represents proposed work. Its alignment differs from the mapped road.

Byway follows the bends back from the crossing and allows extra setback for roots. A candidate must have a redwood canopy peak of at least 22 m within 15 m. An explicitly mapped trunk within 6 m takes priority. With the installed data, 46 candidates remained before checking pavement and building masks. A crown can support several nearby stems. These are approximate positions for rendering only. Do not upload them to OpenStreetMap as observations.

### Driver checks

We inspected the driver view in an offline browser at 56 m intervals with stills every 112 m and at the end of each section. Distances use the public route start. They change when a connecting leg is added.

| Drive                |      Kilometres | Visual check                                                                                                  |
| -------------------- | --------------: | ------------------------------------------------------------------------------------------------------------- |
| Both routes          | 313.074–313.522 | The larger trunks in the curves follow the changing road direction. The undergrowth stops at the paved verge. |
| Avenue of the Giants | 368.860–369.140 | The approach near Founders Grove has tall clear stems with pronounced root flare and visible fern layers.     |
| Avenue of the Giants | 386.200–386.530 | The trees approaching Jordan Road vary in diameter and crown height.                                          |

The [offline regression checks](../../server/redwood-forest.test.mjs) count 30 peaks in large complex stands and one in second growth within 85 m of km 369.020. Farther along at km 382.330 the counts are two and 28. The tests also check terrain contact, clearance, the fern atlas and preservation of mapped trees.

## Data, credit and processing

- [Meta and World Resources Institute, High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/), 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source imagery for canopy height maps © 2016 Maxar. Byway derived peak and cover estimates from version 6. [LANDFIRE 2024 Existing Vegetation Type](https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2024/LF2024_EVT_CONUS/ImageServer) supplies the national vegetation classes.
- California Department of Fish and Wildlife, VegCAMP, [Vegetation – Northern California Coast, ds3196](https://www.arcgis.com/home/item.html?id=03d04ff5047442c0a66afb1ce51061a1), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The classification uses 2022 aerial photography and field data. Byway grouped the vegetation associations and sampled the polygons at the centres of the habitat grid cells.
- Save the Redwoods League and California Wildfire & Forest Resilience Task Force, Distribution of Redwood Structure Classes, 2012 vintage, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), via [PropagationNation, December 2026](https://www.arcgis.com/home/item.html?id=08ac649ce6184e2ba74270a22b359f0f). The display layer generalizes large complex stands at 90 m and second growth at 150 m. Byway used the forest structure field only. It can refine a regional redwood stand or a conifer stand where the regional map has a gap. Local pasture, hardwood, town and river classifications take priority.
- Road and map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The model draws on the [Caltrans Richardson Grove project](https://dot.ca.gov/caltrans-near-me/district-1/d1-projects/d1-richardson-grove-improvement-project). The engineering drawings and reference photographs remain at their sources.
- California State Parks photographs provided visual references for [Richardson Grove](https://www.parks.ca.gov/?page_id=422), including [bark and burls](https://www.parks.ca.gov/pages/422/images/090-P96876.JPG) and [trunk spacing](https://www.parks.ca.gov/pages/422/images/090-P96877.JPG), and [Humboldt Redwoods](https://www.parks.ca.gov/?page_id=425), including [root flare](https://www.parks.ca.gov/pages/425/images/090-P89324A.jpg) and [forest floor](https://www.parks.ca.gov/pages/425/images/090-P89330A.jpg). The model uses [existing tree artwork](../../public/vegetation/README.md), including Poly Haven Fern 02.

## Rebuild the vegetation layer

Use a working directory outside the checkout containing the two-route terrain packets in `terrain/`. The source collectors use NumPy, SciPy, requests, Shapely 2 and rasterio. Keep the raw service responses and source imagery outside the repository. The public endpoints may change over time.

```sh
base=scripts/corridor
python3 "$base/redwood-land.py" area "$work"
python3 "$base/redwood-land.py" vegetation "$work"
python3 "$base/north_forest.py" "$work/land/north" \
  data/corridors/redwood-highway.json data/corridors/redwood-avenue.json
python3 "$base/coast_forest.py" "$work/land" "$work/terrain" "$work/trees" \
  --national-only --redwood
python3 "$base/test_north_forest.py"
node --test server/redwood-forest.test.mjs server/coast-plants.test.mjs
```

`--national-only` skips the Central Coast polygon files. `--redwood` overlays the Northern California sources. The collector queries near the road in overlapping sections starting north of 38.7° N, with a 465 m search radius. The build used 55 query windows per source and retained 4,917 unique CDFW features and 265 structure features. Off-road coverage farther out in the one-mile survey relies on the national sources where the local queries stop.
