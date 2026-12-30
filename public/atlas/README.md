# Road atlas data

The compressed vector tiles are unmodified excerpts from [OpenFreeMap](https://openfreemap.org), © [OpenMapTiles](https://www.openmaptiles.org/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The underlying OpenStreetMap data is licensed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

The three excerpts cover Seattle and Snoqualmie, the Puget Sound and Mount Rainier, and the California coast from San Francisco to Monterey. The file `index.json` records the exact tileset version and inclusive bounds in `[zoom, xMin, yMin, xMax, yMax]` order. To refresh them from the project root run `node scripts/atlas.mjs`. Additional map views use the public OpenFreeMap service.
