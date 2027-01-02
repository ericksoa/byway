# Monterey to Montaña de Oro and San Luis Obispo

This report records the original three drives. The [expanded survey](carmel-survey.md) adds two drives, two stops in town and wider coverage. Use its rebuild instructions for the current geography.

Choose a drive, then use **Start at** to begin at a named stop. The car stays on the mapped road. For a stop with a camera target, the driver looks toward the subject before turning back to the road. Press **C** to change cameras or drag to look around. Most views below open on the local Byway server.

[![Three connected routes](central-coast-routes.png)](central-coast-roads.md)

## Where the trees change

| Route | What to look for |
| --- | --- |
| [17-Mile Drive](http://127.0.0.1:5173/?drive=pebble-beach) | Taller, irregular Monterey pine crowns inland give way to low, wind-shaped cypresses around [the Lone Cypress](http://127.0.0.1:5173/?drive=pebble-beach&stop=the-lone-cypress). The distance includes the approaches from Monterey and into Carmel. Pebble Beach has a visitor gate. |
| [Carmel-by-the-Sea](http://127.0.0.1:5173/?drive=carmel) | Watch for the hanging pretzel outside [Carmel Bakery](http://127.0.0.1:5173/?drive=carmel&stop=carmel-bakery), the beach path and the three cypress trunks beside the [Walker House](http://127.0.0.1:5173/?drive=carmel&stop=della-walker-house). |
| [Highway 1 south](http://127.0.0.1:5173/?drive=highway-1-south) | Open slopes at [Bixby Creek](http://127.0.0.1:5173/?drive=highway-1-south&stop=bixby-creek-bridge) lead into sheltered woodland and redwood groves along the Big Sur River. Beyond the exposed bluffs and coastal grassland, the route visits [Los Osos](http://127.0.0.1:5173/?drive=highway-1-south&stop=los-osos) and takes Pecho Valley Road through the eucalyptus belt. Look low in the brush near [Spooner Ranch House](http://127.0.0.1:5173/?drive=highway-1-south&stop=spooner-ranch-house) before continuing to [San Luis Obispo](http://127.0.0.1:5173/?drive=highway-1-south&stop=san-luis-obispo). |

| [Del Monte Forest](monterey-peninsula.md) | [Lone Cypress](coast/20170.1.jpg) | [Ocean Avenue](coast/262.jpg) |
| --- | --- | --- |
| ![Pines along 17-Mile Drive](coast/6350.jpg) | ![Cypress above the water](coast/20170.1.jpg) | ![Carmel's shops](coast/262.jpg) |
| [Walker House](coast/2174.jpg) | [Bixby Creek Bridge](big-sur.md) | [Big Sur Valley](coast/42680.jpg) |
| ![Cypresses and the stone house](coast/2174.jpg) | ![The open arch bridge](coast/23800.jpg) | ![Forest on one side and a road cut on the other](coast/42680.jpg) |
| [Big Sur River](coast/45000.jpg) | [Santa Lucia Range](coast/84400.jpg) | [Piedras Blancas](coast/138000.jpg) |
| ![Mixed shade near the river](coast/45000.jpg) | ![The road descending along a bluff](coast/84400.jpg) | ![Low coastal vegetation](coast/138000.jpg) |
| [Pecho Valley Road](coast/206725.jpg) | [Montaña de Oro](los-osos.md) | [San Luis Obispo](coast/233090.9.jpg) |
| ![Eucalyptus grove](coast/206725.jpg) | ![Raccoon beside the ranch](coast/209105.jpg) | ![Returning to town](coast/233090.9.jpg) |

These are simulated views rendered in Godot on Metal. The short field reel cuts between twelve sections at 30 frames per second and uses synthesized engine, tire, wind and coastal ambience. The 27 starts are for sightseeing in the simulator. The [road survey](central-coast-roads.md) documents access, source dates, the park detour and where to check real closures. The beach access at Spooner’s Cove is outside the drive.

## What was measured

- We matched all 7,657 consecutive road edges to the direction of travel in the underlying map. The three drives cover 271.53 km. They share 42 landscape packets with 1,788 neighborhood cells. There are 14,872 building records. The [Monterey Peninsula](monterey-peninsula.md), [Bixby Creek Bridge](big-sur.md) and [Spooner Ranch House](los-osos.md) studies document individual reconstructions.
- The tree layer keeps 789 mapped trees and estimates 156,568 additional crown centers from the height raster. Individual peaks leave holes in dense groves. The renderer also samples canopy cover and upper-quartile height in roughly 7.7 m squares, requiring at least 30 of 64 pixels to support a tree canopy. This helps distinguish continuous stands from isolated trees, shrubs and clearings.
- The [vegetation field guide](coastal-vegetation.md) compares galleries, aerial photography and vegetation polygons. Regional mapping takes precedence over the national vegetation class. A class describes a community. Individual species remain estimates. Elevation, road clearance and the distribution of crowns constrain the placement of detailed trunks and understory. Trunk geometry, wind, colors and understory are interpretations. Source dates differ. Fire damage, seasonal color and current conditions can differ substantially.
- Local data include side roads, shoreline polygons, regional relief, 109 filtered orthophoto tiles and both levels of distant relief. These let the scene survive an unavailable tile service. Live data can still add buildings, points of interest and other detail. The local field survey leaves the camera on the carriageway even where a scenic viewpoint lies across a parking area.

## Replay and review

A browser pass with requests outside the local server blocked checked 2,860 positions at intervals up to 100 m and recorded 22 short motion clips. Each sampled position had roads, a rendered deck, elevation and aerial imagery. This is a sample of the drive. It does not verify every sightline. We separately checked all 192,316 paired terrain samples along shared cell edges. A later pass filled gaps under continuous tree cover, replaced a spurious distant summit near Piedras Blancas and checked individual sections again.

To review one stretch, start from a checkout with Chrome, Node and FFmpeg available. The output directory can be outside the checkout.

```sh
work=$(mktemp -d)
node scripts/corridor/snapshot.mjs highway-1-south "$work"
node scripts/corridor-review.mjs --offline --route "$work/route.json" \
  --inventory "$work/inventory.json" --out "$work/review" --step 40 \
  --start 42500 --end 43150 --motion 42680 --hour 14.1 --width 832
```

[OpenCities contribution candidates](central-coast-contributions.md) are listed separately. The larger corridor survey uses a different format from an OpenCities place.

## Data and licenses

- Map and derived road and building geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), via Geofabrik. See the [road inputs](central-coast-roads.md) and [OpenCities credits](../../public/cities/ATTRIBUTION.md).
- [High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/), Meta and World Resources Institute, 2024. Source imagery for canopy height maps © 2016 Maxar. Accessed January 1, 2027. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Byway extracted peaks, cover and height estimates from the v6 canopy model and combined them with classified vegetation. No source imagery from this model is included.
- California Department of Fish and Wildlife, VegCAMP [ds3193](https://www.arcgis.com/home/item.html?id=fef31602ebd94416bdf4b25a2e1bc65d) and [ds2945](https://www.arcgis.com/home/item.html?id=63e2205a44c247918a72c5fb9e84e24a), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Byway sampled the mapped communities and grouped the labels into visual forms. The fallback uses [LANDFIRE 2024 Existing Vegetation Type](https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2024/LF2024_EVT_CONUS/ImageServer) and its [class dictionary](https://landfire.gov/sites/default/files/CSV/2024/LF2024_EVT.csv).
- [USGS 3DEP](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer) bare earth was resampled onto shared terrain and skyline grids. [USDA / USGS National Map orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) was filtered to about 2.8 m per pixel. See the [imagery inventory](../../public/geography/12/coast-photos.json), [tree artwork](../../public/vegetation/README.md), [vehicle credits](../../public/vehicle/credits.html), [campaign art](../../public/campaigns/credits.json), [road materials](../../public/surface/PBR.md) and [skies](../../public/surface/skies.md).

## Rebuild the landscape

Use the merged road survey from the [road instructions](central-coast-roads.md) and install NumPy, SciPy, Shapely 2, rasterio, requests and Pillow. Keep the caches separate from the checkout. The commands use the current public endpoints, so compare source dates and hashes before adopting a refresh. The road and water compilers read the installed packet catalog.

```sh
base=scripts/corridor
coast=data/corridors
survey="$work/survey"
python3 -B "$base/pacific.py" "$survey" "$work/terrain" \
  "$coast/pebble-beach.json" "$coast/carmel.json" "$coast/highway-1-south.json" --fetch
python3 -B "$base/plant_sources.py" "$survey" "$work/terrain"
python3 -B "$base/vegcamp.py" "$survey/veg"
python3 -B "$base/coast_forest.py" "$survey" "$work/terrain" "$work/trees"
node "$base/offline_roads.mjs" "$work/extra"
python3 -B "$base/offline_water.py" "$NORCAL_PBF" "$SOCAL_PBF" "$work/extra" \
  "$coast/pebble-beach.json" "$coast/carmel.json" "$coast/highway-1-south.json"
python3 -B "$base/offline_pack.py" "$survey" "$work/trees" "$work/extra" "$work/packed" --fetch
python3 -B "$base/photographs.py" "$survey" "$work/packed"
python3 -B "$base/relief.py" "$survey" "$work/packed" --fetch
```
