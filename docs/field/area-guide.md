# A moving area guide and a field check in Oregon

[Start downtown in Troutdale](http://127.0.0.1:5173/?from=45.54059,-122.38766&to=45.53767,-122.3779&view=3d) with Byway running. Press **G** to see the current road, area estimates and nearby food. Expand a listing for its source record. In the native Metal window the guide shows a short summary. The browser companion shows the details.

![Troutdale tract estimates and the source of a restaurant listing](area-guide/troutdale.jpg)

The estimates above cover Census tract 103.05 in Multnomah County. In the 2020–2024 American Community Survey its estimated population was 3,494 ±526. The interval describes sampling uncertainty. A city, a named neighborhood and a tract can have very different boundaries.

## Where those figures come from

- **U.S. and Puerto Rico.** The [Census Bureau’s ACS five-year estimates via Esri](https://www.arcgis.com/home/item.html?id=e6a8c068ebf248b185b221ebb350b1b4) provide tract population, age groups, median age, households, median household income, housing tenure, median monthly contract rent for homes paying cash rent and median value of owner-occupied homes. Byway reads the survey period from the live catalog, drops suppressed values and displays published 90% margins of error. The location is rounded to three decimals for these requests. This can select an adjacent tract near a boundary.
- **Other countries.** The local [GeoNames](https://www.geonames.org/) index supplies nearby candidates. Byway checks dated, referenced [Wikidata population statements](https://www.wikidata.org/wiki/Property:P1082), country, entity type and center location. The displayed figure covers a nearby city or municipality with a center within 10 km. The driver may be outside it. Some places have no qualifying record. Try [Hamilton, New Zealand](http://127.0.0.1:5173/?from=-37.75645,175.26685&to=-37.75436,175.27067&view=3d).
- **Food and drink.** Up to twelve listings within 800 m in a straight line come from [OpenStreetMap](https://www.openstreetmap.org/copyright) and [Overture Maps](https://docs.overturemaps.org/attribution/). The latter requires an address, an open status in the release and a confidence score of at least 0.9. Known closure signals suppress matching results. The two sources can disagree. Source dates identify a map snapshot or release. A separate mapped check date appears when available. Hours may be missing or outdated, and the simulation clock is independent of real opening times.
- **RoadLore.** Ask “What are the demographics here?”, “What’s the median rent?” or “Where can we eat nearby?” The Food and Economy cast can use a local fact at the projected playback location between scheduled stories. Each subject has a source and the cast skips recent repeats. Historical border simulations omit these current lookups.

The browser refreshes after roughly 200 m of travel, with a time limit on request frequency. It drops distant results after seeks. At high speeds the car can outpace the sources. Lookups run on the local Byway server. Esri and Overpass receive approximate coordinates, Overture receives map tile requests and Wikidata receives candidate city IDs. The server temporarily caches replies. Set `BYWAY_AREA_GUIDE=false` and restart to disable this feature. Other map layers and ordinary story lookups have separate settings.

## Correct the view

1. Start the [southbound road check](http://127.0.0.1:5173/?from=45.5130411,-122.3870796&to=45.5103012,-122.386573&view=3d). Select **Area guide → Correct scenery** in Interactive 3D. The car pauses. On Metal, press **Space** first and use the browser companion.
2. Select a section length. In the U.S., **Scan aerial for trees** can suggest placements from the color and texture of [USGS imagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer). The server requests the covering map tiles when previewing a correction. Image dates can be unknown. Shrubs, shadows and grass can cause errors.
3. For text instructions install [Ollama](https://ollama.com/download) and run `ollama pull qwen3:4b` once. Try “A tall hedge on the right and mixed trees on the left.” The local model interprets the note. **Preview changes** also checks for aerial evidence where available. Switch between the original and proposed scenery in the browser. Check placement from the opposite direction before relying on it.
4. **Save locally** writes the geographic features to `~/.byway/scenery` on the computer running Byway. The file contains precise geometry. Keep it private. The server discards the typed description and does not include the full route in the file. Metal picks up the changes on the next drive. **Undo** removes a nearby saved correction.

For a second opinion on a street photo and render, use the [optional local visual comparison](../photo-review.md). Check each finding by eye. In the Oregon review the model missed visible roadside features and misclassified two ground views as aerial. Its output never publishes changes.

## What changed in the simulation

![Matched earlier and current renders on South Troutdale Road, at Reynolds and at MHCC](area-guide/scenery.jpg)

The pairs above use matching cameras, vehicles and time of day. These are simulations. To reproduce the current views, use the [public drive checks](../../data/field-drives/README.md) on Apple Silicon.

```sh
npm run review:drives -- troutdale-south troutdale-north reynolds mhcc
```

- **South Troutdale Road.** The east path and rear fences belong on the left southbound and on the right northbound. A local report supplied the path and boundary description. The [road record](https://www.openstreetmap.org/way/196393332) alone did not establish them. The [reviewed survey](../../data/streets/troutdale.json) includes 12 mapped paths, nine estimated fence runs, one reported roadside path and 47 candidate trees from 68 image samples. Spacing, materials, exact outlines and tree species are estimates.
- **Reynolds High School.** Three photographed walls on [the school footprint](https://www.openstreetmap.org/way/80676489) show the entrance and Raider artwork. A passing lamp can obscure the lettering. [Image sources](../../public/geography/16/10485/23438/sources.json).
- **Mt. Hood Community College.** The [Yoshida Event Center footprint](https://www.openstreetmap.org/way/110161812) carries a photographed entrance and an estimated dome. The approach also checks the road surface around the tight turn. Parking areas and adjacent structures remain approximate. [Image source](../../public/geography/16/10486/23442/sources.json).

Campus photographs by Another Believer, via Wikimedia Commons, from 2022 at Reynolds and 2021 at MHCC. Byway crops, reprojects and relights the wall imagery. The photographs and adaptations retain [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Map geometry and derived map records © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. GeoNames data is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Wikidata structured data is CC0. See [additional map and artwork credits](../../README.md).

## Rebuild the street tiles

Use the [11 July 2022 USDA NAIP imagery via USGS](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/160856) specified by the survey. Its `imagery` record has the export URL, bounds, dimensions and SHA-256 digest. A refreshed export may differ. The compiler rejects a different image so a new vintage can be reviewed before reuse.

```sh
node scripts/street-survey.mjs data/streets/troutdale.json /path/to/reviewed-image.jpg /tmp/byway-survey
```

The [street index](../../public/geography/streets.json) lists four zoom-16 tiles. Each feature has one owner tile and its full bounds remain discoverable across tile edges. The compiler writes a new index and per-tile GeoJSON. Check the evidence and licensing in each tile before contributing it. Keep personal notes, individual journeys and private edits outside the public catalog.
