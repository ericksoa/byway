# Road features

These six files contain [OpenStreetMap](https://www.openstreetmap.org/copyright) data © OpenStreetMap contributors under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The `snapshot` field records the Overpass database timestamp. Each item links to its OSM node or way, whose current tags may have changed since that snapshot.

Run `node scripts/signs.mjs` from the app directory to refresh the six files from Overpass. Set `OVERPASS_URL` to an alternative Overpass interpreter if needed. With a directory argument, the script reads saved raw Overpass responses named `geo-<route>.json`. It rejects incomplete or unattributed responses. Use a dedicated instance for heavy traffic.

The extractor checks the geometry of consecutive route points against ordered OSM road segments. It rejects ambiguous matches and direction mismatches, and reads ramp tags only from branches at the driven junction. The two-meter search corridor is for finding candidates. Proximity alone never assigns a feature.

- `at` and `until` are meters measured from departure. `point` is longitude then latitude. Directions have independent traces and records.
- `motorway_junction` identifies an exit location. Its number and destinations come from mapped junctions and connecting ramps. `taken` indicates whether a resolved branch is used. A missing value means the branch could not be resolved.
- `traffic_signals` and `stop` identify mapped controls. Signal timing and actual light state are unknown.
- `name` and `ref` represent street names and highway references. A sign drawn from those attributes is illustrative. Its physical placement, lettering and size have not been surveyed.
- `maxspeed` is a road attribute, valid only within the recorded span. It does not establish the location of a speed sign. `traffic_sign` is reserved for explicit direction-matched sign nodes. These six snapshots have no such speed nodes.

Use this information for simulated sightseeing only. The data can be incomplete or out of date.
