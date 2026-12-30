# Road features

These eight files contain [OpenStreetMap](https://www.openstreetmap.org/copyright) data © OpenStreetMap contributors under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The `snapshot` field records the Overpass database timestamp. Each item links to its OSM node or way, whose current tags may have changed since that snapshot.

Run `node scripts/signs.mjs` from the app directory to refresh the eight files from Overpass. Set `OVERPASS_URL` to an alternative Overpass interpreter if needed. With a directory argument, the script reads saved raw Overpass responses named `geo-<route>.json`. It rejects incomplete or unattributed responses. Use a dedicated instance for heavy traffic.

The extractor checks the geometry of consecutive route points against ordered OSM road segments. It rejects ambiguous matches and direction mismatches, and reads ramp tags only from branches at the driven junction. The two-meter search corridor is for finding candidates. Proximity alone never assigns a feature.

- `at` and `until` are meters measured from departure. `point` is longitude then latitude. Directions have independent traces and records.
- `motorway_junction` identifies an exit location. Its number and destinations come from mapped junctions and connecting ramps. `taken` indicates whether a resolved branch is used. A missing value means the branch could not be resolved.
- `traffic_signals` and `stop` identify mapped controls. Signal timing and actual light state are unknown.
- `name` and `ref` represent street names and highway references. A sign drawn from those attributes is illustrative. Its physical placement, lettering and size have not been surveyed.
- `maxspeed` is a road attribute, valid only within the recorded span. It does not establish the location of a speed sign. `traffic_sign` is reserved for explicit direction-matched sign nodes. These eight snapshots have no such speed nodes.

- `road` spans join consecutive matched segments of the same way and direction. Width is in meters. The lane fields follow OSM forward and backward conventions, independent of the direction of the drive. One-way status includes the OSM motorway default. Missing measurements are omitted. Bridge, tunnel and surface tags describe the roadway and do not establish its elevation.
- Exit arrows appear only for an unambiguous turning side on the approach way. When the ramp has a mapped destination, an approach lane must also name that destination. Exit 4A eastbound on I-80 has a left lane marked Treasure Island. Exit 4B only has a mapped number and right turn, so the face leaves out the destination.
- Beyond 250 km or 6,500 coordinates, the server requests bounded sections around the car. Measurements in the reply retain their offset from the original departure point.

Run `node scripts/signs.mjs --sf` after refreshing the OpenCities sign extracts to rebuild the [San Francisco sign and block data](../../public/signs/cities/sources.html). The script filters for in-service street name blades and active street centerlines. It joins unique intersections where both names and nearby geometry agree. [SFMTA](https://data.sfgov.org/d/m48z-6ji4) and [San Francisco Public Works](https://data.sfgov.org/d/3psu-pn9h) publish their source datasets under the [PDDL](https://opendatacommons.org/licenses/pddl/1-0/). The derived data linked to OpenStreetMap nodes uses the ODbL.

Use this information for simulated sightseeing only. The data can be incomplete or out of date.
