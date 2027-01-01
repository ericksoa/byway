# Sweetbriar in a white ’74 Gran Torino

![Byway’s four-door Ford in Sweetbriar](oregon/sedan.jpg)

The short film follows public streets in Sweetbriar, Troutdale, Oregon. It cuts between the neighborhood, the park, the elementary school approach and Troutdale Road. The car recalls a high-school memory. The buildings and road layout use more recent maps and photographs. The school grounds sequence is a simulation.

[Drive east on SE 40th Street](http://127.0.0.1:5173/?from=45.5130411,-122.3870796&to=45.5135123,-122.380535&view=3d) and select Chase to see the [four-door sedan](torino.md). Ford’s 1974 specifications give the Gran Torino a 118-inch wheelbase and 217.6-inch overall length. The white paint and door count come from the owner’s description. The interior, wheel covers, trim and Oregon BYWAY plate are interpretations.

![The approach to Sweetbriar Elementary](oregon/school.jpg)

The [school and park study](sweetbriar-school.md) documents the entrance lettering, round surrounds, recessed glazing, tiered roofline and park marker. The [Oregon sign study](oregon-signs.md) compares three cities using dated street photography and local records.

![Sweetbriar Park from Evans Avenue](oregon/park.jpg)

## What the aerial photographs add

The [survey](../../public/geography/roofs.json) covers 580 residential footprints in eight tiles. It includes 570 roof-color estimates, 182 candidate paved approaches and 87 ridge orientations and rises. A house can have more than one observation. The renderer checks the footprint and street orientation before using an approach. Door design, siding, window placement and obscured parts of a house remain estimates.

![Houses and driveways along 40th](oregon/curve.jpg)

The [compiler](../../scripts/sweetbriar-roofs.py) works from the [district input cache](district-inputs.md), Oregon’s [2024 Statewide Imagery Program](https://imagery.oregonexplorer.info/arcgis/rest/services/OSIP_2024/OSIP_2024_WM/ImageServer) and [DOGAMI lidar](https://www.oregon.gov/dogami/lidar/Pages/index.aspx). It checks the inside of each outline, compares the two possible ridge directions against height samples and tests for continuous, neutral-colored pavement leading to a nearby street. Results are estimates. No raw house photography is included in the tile files. To repeat, create an empty image cache and run the following with the Python dependencies from the district guide.

```sh
python scripts/sweetbriar-roofs.py "$HOME/byway-district-cache" "$HOME/byway-ortho" "$HOME/byway-output" --fetch
```

Compare the hashes and review any changes before importing tiles. The live renderer uses simple local geometry when a tile is missing.

## Film credits

The movie uses ten 3D tracking shots from Byway’s [native camera](../../native/film_camera.gd) and one aerial insert. The camera follows the player transform. The park pass omits an oncoming simulated vehicle that would have blocked the shot. The speaker names identify the fictional RoadLore cast. Dialogue was voiced with ElevenLabs. The KGON anecdote is a personal recollection. The engine, tires, traffic and indicator sounds are synthesized.

The aerial insert is a cropped and annotated [USDA Farm Service Agency NAIP photograph](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer) from July 11, 2022 via USGS, The National Map. Yellow lines show mapped walking paths. Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [OpenCities attribution](../../public/cities/ATTRIBUTION.md), [district sources](districts.md#credits), [vehicle art](../../public/vehicle/credits.html), [scanned materials](../../public/architecture/README.md), [sky](../../public/surface/skies.md), [road materials](../../public/surface/PBR.md) and [campaigns](../../public/campaigns/credits.json).
