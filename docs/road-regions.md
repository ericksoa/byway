# Road regions and highway scenery

On a 3D drive, open **Road details** with the elevation button. When an opposite carriageway is present, the panel links to the OpenStreetMap ways used for it. The pavement, lighting and simulated traffic depend on the available records along that part of the drive.

## Region lookup

[Byway’s local lookup](../src/regions.js) checks the road position against simplified public-domain boundaries. The U.S. Census Bureau publishes the [2024 state outlines](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) at **1:500,000**. [Natural Earth v5.1.1](https://github.com/nvkelso/natural-earth-vector/tree/v5.1.1) supplies the other [public-domain maps](https://www.naturalearthdata.com/about/terms-of-use/) at **1:10 million**, called `10m` in the file names.

| Geographic coverage | Source and output |
| --- | --- |
| United States | The [Census state archive](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip) supplies 50 states and the District of Columbia. Examples include `US-WA` and `US-DC`. |
| Canada | Natural Earth [Admin 1 states and provinces](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/) supplies ten provinces and three territories, including `CA-QC` and `CA-YT`. |
| Mexico | Admin 1 supplies 31 states and Mexico City. Byway maps the former `MX-DIF` code to `MX-CMX` and uses `MX` for an offshore unit without a state code. |
| Other countries and territories | [Admin 0 map units](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-details/) supplies two-letter codes from `ISO_A2_EH`. Puerto Rico and Guam retain `PR` and `GU`. Byway maps the U.S. Minor Outlying Islands to `UM`. |

The main index contains 7,259 polygons covering all 249 ISO 3166-1 assignments and Kosovo (`XK`). The additional Natural Earth code `XD` has no country welcome. A code can cover an uninhabited area, and a small island can lack a retained outline. Road connectivity, detailed local mapping, official sign inventories and drive footage have separate coverage limits.

The generator simplifies shared edges together. At the U.S. border it trims any overlap with the Census outline from Canada and Mexico. Where the more detailed boundary leaves a gap in the old U.S. polygon, the generator extends the neighboring region within 0.025° of the old shared border. It divides these three countries into 2° cells for fast lookup and reconciles shared edges after rounding. It retains each feature’s largest polygon and omits some small secondary polygons. The index stores differences between successive points in units of 0.0001°.

A point outside all outlines can match the nearest region within about 2.8 km. This helps with bridges and waterfront roads, but an overwater crossing may switch regions early or late. A generalized border can differ from a road sign or the surveyed boundary by hundreds of meters. Invalid coordinates and points far from land return no region. These maps are unsuitable for legal or navigation use.

## Arrival coverage

Outside the United States, Canada and Mexico, the optional [subdivision index](../public/signs/subdivisions.json.gz) adds 4,399 administrative areas in 207 countries and territories. The data use Natural Earth Admin 1, including provinces, prefectures, departments and some counties. Country lookup runs first so a neighboring country's subdivision cannot override it. Where an ISO subdivision code is missing or ambiguous, the [name table](../src/subdivision-names.json) uses the Natural Earth feature identifier with an N prefix. Run `uv run scripts/subdivisions.py` to regenerate both files.

The [arrival designs](../src/festivity.js) use original paper silhouettes, including papel picado for Mexico, maple leaves for Canada, cherry blossoms for Japan, poppies for California and firs for Oregon. Other regions can use pennants tinted with prominent colors from the [flag icons](../public/flags/README.md). These are decorative interpretations. Run `node scripts/welcome-art.mjs` to rebuild the shapes and palettes. The [welcome scripts](../server/welcome.mjs) supply location-specific jokes and short cast lines for other places. The API checks location names against the same local data before authorizing speech.

## What changes along the drive

[Route shields](route-shields.md), [distance boards](distance-signs.md), lamps, vehicle plates and [regional billboard illustrations](../public/campaigns/sources.html) use road locations. The route supplies the direction of travel and driving side. A mapped billboard identifies its structure. Byway selects illustrative artwork for that site.

[Crossing notices](../src/crossings.js) sample the traveled interval and check a short distance ahead to reduce repeated alerts near boundaries. A city welcome needs a [municipal polygon](../public/signs/cities/sources.html) and a matching catalog name. The rectangular scenery catalog and [GeoNames settlement points](distance-signs.md#estimated-city-distances) serve different purposes. A route can pass near a city without entering its municipality. The [cast’s comments](../server/welcome.mjs) are fictional.

The [landscape renderer](../src/landscape-regions.js) uses a separate 0.1-degree grid of climate classes. [Beck et al. (2023)](https://doi.org/10.1038/s41597-023-02549-6) published the [source data](https://doi.org/10.6084/m9.figshare.21789074.v2) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Byway extracted and compressed the 1991–2020 Köppen–Geiger classes. Grass color, plant selection and density are visual estimates. See the [vegetation credits](../public/vegetation/README.md) for the artwork.

## Divided highways

The router provides the path taken by the driver. To model the other side, Byway looks for a separate, oppositely directed [motorway](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dmotorway) or [trunk road](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dtrunk) in nearby [OpenStreetMap](https://www.openstreetmap.org/copyright) data. It respects [one-way direction](https://wiki.openstreetmap.org/wiki/Key:oneway), including reversed ways. The [importer](../server/corridor-roads.mjs) filters out tunnels, restricted lanes and reversible roads.

The [renderer](../src/carriageways.js) checks direction, separation, road classification, layer and available route references or names. It drops short or discontinuous matches and skips the dedicated bridge models. A missing or rejected match can leave the opposite side absent. Lane counts and widths may be estimated, grades are fitted to the nearby road and terrain, and vehicle motion is simulated. The results can be incomplete at interchanges and stacked decks.

The four bundled route inventories are in [data/roadside](../data/roadside/). Each `-corridor.json` includes a source date, way IDs and lamp nodes. Both directions use the same geographic inventory. Custom routes obtain nearby features in bounded requests through [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API). Map data © OpenStreetMap contributors, licensed under the [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

## Lighting

[Street lamp nodes](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dstreet_lamp) and the road’s [lighting tag](https://wiki.openstreetmap.org/wiki/Key:lit) take priority over regional estimates. Byway checks candidate sites against crossings and available shoulder space. A close match can supply the pole position. A more distant node can inform the height while the pole stays at a clear site. Heights are bounded to suit the fixture model. Explicitly unlit roads and tunnels skip these lamps. Where freeway lamp records are missing, the model considers an affirmative lighting tag or nearby development before adding lights.

| Example | Design reference and interpretation |
| --- | --- |
| California | [Caltrans Traffic Operations Manual, Chapter 205](https://dot.ca.gov/-/media/dot-media/programs/traffic-operations/documents/trafficops/202501-ch-205-part-1-roadway-lighting-a11y.pdf) describes 34 and 40 ft lighting heights, common 12 ft arms, 15 ft Type 30 ramp arms and nominal 3000 K light. Byway uses truss arms with different proportions on freeways and ramps. |
| Washington | [WSDOT Design Manual, Chapter 1040.11](https://wsdot.wa.gov/publications/manuals/fulltext/M22-01/1040.pdf) describes curved Type 1 davits with LED cobra heads. One starting configuration pairs a 40 ft pole with a 16 ft arm. Byway also uses that shape as an approximation in Oregon. |
| New York | NYC DOT documents the [octagonal pole with an 8 ft arm](https://www.nycstreetdesign.info/lighting/octagonal) and [30 ft curved davit](https://www.nycstreetdesign.info/lighting/davit-30-0). The simulated New York street profile uses a bracket arm. The broader northeastern freeway profile is an estimated davit. |
| Other areas | The renderer also has compact, bracket and general cobra-head designs. Similarities between neighboring regions reflect a limited set of models. |

Fixture appearance, light color and pole spacing are illustrative. For example, [San Francisco](https://www.sfpuc.gov/sites/default/files/documents/20230701Streetlight-Requirements.pdf) describes typical local spacing of 80 ft, while [Seattle](https://streetsillustrated.seattle.gov/design-standards/lighting/) describes alternating and paired layouts depending on street width. Actual installation records vary by block. The simulation cannot verify individual fixtures or reproduce an engineering lighting analysis.

## Vehicle plates

The [plate references](../public/vehicle/plates.html) link to regional authorities and explain the color schemes, proportions and front or rear mounting. Passing vehicles keep the design assigned near their entry into the simulation. Parked vehicles use the curb location. Mexico uses separate passenger-car series for Mexico City and each of the 31 states, based on [NOM-001-SCT-2-2016](https://platiica.economia.gob.mx/normalizacion/nom-001-sct-2-2016/). All serials are fictional. Additional regions use approximate dimensions and colors with neutral lettering. Unknown locations receive a neutral rear plate.

## Rebuilding the data

From the project root, run `uv run scripts/regions.py` to rebuild [region-boundaries.json](../src/region-boundaries.json). The [generator](../scripts/regions.py) checks the [Census state archive](https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_500k.zip), [Admin 1 archive](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip) and [Admin 0 map units archive](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_map_units.zip) against pinned digests before simplifying and encoding the polygons. Run `uv run scripts/climate.py` to rebuild the separate climate grid.

Run `node scripts/corridor-roads.mjs sf-oakland` to refresh a single route, or omit the route ID to refresh all four. The [refresh script](../scripts/corridor-roads.mjs) samples the routed path every 60 m and queries a 125 m corridor. It writes only a completed response with a source timestamp and qualifying roads. Use `OVERPASS_URL` to select a compatible provider. The bundled snapshots work without refreshing.
