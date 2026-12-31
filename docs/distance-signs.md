# Distance boards and city estimates

Open **Road details** in the browser to inspect a nearby distance board. Byway links a recorded board to its source and an estimate to the relevant [GeoNames](https://www.geonames.org/) entry. An exit advance shows the distance to the junction. A city distance board lists one or more places farther along the road.

## Recorded distances

[The bundled register](../data/roadside/distance-signs.json) contains **69 mapped boards and 187 distance lines**. These readings are in miles. Each record links to the inventory entry, road geometry or sign relations used to build it. The dates and physical condition of the signs vary. Number, placement, dimensions and wording can differ from the roadside today.

Each `point` is longitude and latitude. The `heading` is the local direction of travel in degrees clockwise from true north. Byway matches a record to a nearby route segment only when the route reference and travel direction agree. The [matcher](../server/route-cities.mjs) uses a 40 m search limit and an angular tolerance of about 34 degrees.

The [roadside importer](../server/roadside.mjs) can also supply live OpenStreetMap records. The [renderer](../src/distance-boards.js) pairs one to three destination names with their explicitly tagged distances and units. A single destination needs a recognized distance-board tag. Mismatched name and distance counts are excluded from this interpretation.

### Oregon

The [ODOT TransGIS Signs layer](https://gis.odot.state.or.us/arcgis1006/rest/services/transgis/catalog/MapServer/116) supplied sign coordinates, route numbers, milepoints, directions and legends. The register contains 60 northbound and southbound Pacific Highway (I-5) distance panels. Each URL queries ODOT by sign shared key. For example, [9118822](https://gis.odot.state.or.us/arcgis1006/rest/services/transgis/catalog/MapServer/116/query?where=SHARED_KEY%3D9118822&outFields=SHARED_KEY%2CHWYNAME%2CHWYNUMB%2CMP%2CLEGEND%2CLAT%2CLONGTD%2CLRM_KEY&returnGeometry=false&f=pjson) lists Ashland 15, Medford 28 and Portland 300 near milepoint 1.24.

The extract uses the main-line `00100I00` and `00100D00` linear references. Each record was matched to the nearer corresponding directed route from [OSRM](https://project-osrm.org/). Each match was within 19 m of the road centerline. The selection excludes duplicate, contradictory or ambiguous entries, including conflicting spellings, exit sequences, unlocated signs and shield-only legends. Names use title case, and inventory separators become rows.

ODOT factual source © Oregon Department of Transportation, Geographic Information Services Unit, consulted December 31, 2026. Byway includes selected factual readings with links to the authority. No agency artwork, map image or sign photo is distributed. The [catalog](https://gis.odot.state.or.us/arcgis1006/rest/services/transgis/catalog/MapServer) identifies its rights holder. Byway does not claim a license to republish the agency database.

### California and Washington

© [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Map records and derived geographic data under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The OSM-derived records in the machine-readable register are available on those terms. The Oregon records have the separate source notice above. The survey links were checked on December 31, 2026.

- [US 2 in Washington](https://www.openstreetmap.org/node/11919016989) and [CA 1](https://www.openstreetmap.org/node/14507746889) use tagged D2-3 signs. Their sign-face orientation was checked against road geometry. The register uses the bearing of the road in the direction that sees the sign.
- Seven California boards use matching directional destination-sign relations. Their entries share a sign or approach node and a one-way highway. Distances are listed in ascending order. Where a relation lacks a pole location, its highway anchor marks the station. Examples include [I-15 at the Barstow 45 board](https://www.openstreetmap.org/relation/1360978) and [I-10 at the Indio 32 board](https://www.openstreetmap.org/relation/1463137).
- The renderer estimates size, lettering, support geometry and shoulder offset. Inventory dates and conditions vary. Unverified turn panels and distances inferred solely from a photograph's camera position were excluded.

## Estimated city distances

Byway uses the [GeoNames geographical database](https://www.geonames.org/about.html), © GeoNames contributors, under the [Creative Commons Attribution 4.0 International license](https://creativecommons.org/licenses/by/4.0/). Source files and field definitions are available in the [GeoNames Gazetteer export](https://download.geonames.org/export/dump/readme.txt). These estimates are Byway’s adaptation. GeoNames does not verify the simulated signs or endorse Byway.

The [worldwide city index](../data/route-cities.json) contains **31,761 settlement records** in this snapshot. The [importer](../scripts/route-cities.py) filters the [cities15000 archive](https://download.geonames.org/export/dump/cities15000.zip) for populated places, capitals and administrative seats. It keeps the GeoNames ID, display name, longitude, latitude and population, rounds coordinates to five decimal places and sorts by ID. Where available, selected alternate names supply local scripts or the name Ciudad de México. The release changes over time. Rebuild with `python3 scripts/route-cities.py` or pass a saved archive as the first argument to reproduce that snapshot.

For drives at least 2.5 km long, the matcher samples the road in intervals of up to 500 m. It projects each candidate settlement onto the nearest sampled route segment and rejects distant places using a population-based radius capped at 9 km. The simulated board shows the remaining distance **along this route to the closest approach to the city point**. It omits the side trip into town. It says nothing about a verified exit, city limit or official mileage reference.

The renderer selects up to three places ahead on a motorway or trunk road and rounds distances to whole miles or kilometers using the [sign location’s regional convention](route-shields.md#international-coverage). It avoids bridges, tunnels and placements close to existing distance panels. An estimated board links to the corresponding GeoNames entries. A city can be skipped on a bypass, at a route-name change, on a short drive or where another sign takes precedence.
