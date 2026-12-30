# San Francisco–Oakland Bay Bridge

Map: [OpenCities](https://opencities.dev), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), data under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

The [OpenCities connector](https://github.com/william-wei-zhu/opencities/tree/ff94e7d4a9fc7b6e3d74c744cf20e0ba331206af/examples/bay) provides mapped road centerlines, bridge supports, tunnel portals and approximate grades. Its builders drew on the [Historic American Engineering Record](https://www.loc.gov/pictures/item/ca1352/) and [Caltrans and Bay Area Toll Authority drawings](https://files.mtc.ca.gov/pdf/UpdatedFinal-QAQC-Rpt-2011Nov-v1.pdf). The [Metropolitan Transportation Commission](https://mtc.ca.gov/operations/programs-projects/bridges/san-francisco-oakland-bay-bridge) describes the suspension spans, tunnel, eastern skyway and five lanes in each direction.

[USGS 3DEP](https://www.usgs.gov/3d-elevation-program) supplies terrain heights, with [USDA NAIP via USGS](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) imagery for the island and shoreline. Both resources are public domain. See [the source list](sources.json).

Byway uses the mapped traffic direction and station along each centerline to choose a deck. The modeled western levels are roughly 10.5 meters apart. The simulation adjusts the height where the upper roadway curves away from the lower one on Yerba Buena Island. It also moves hangers toward deck edges and cuts openings beneath the hill. Bracing, fixtures, simulated lighting, tunnel lining and material finishes are visual approximations. These elevations and clearances are unsuitable for navigation or engineering.

Run `node scripts/bridge.mjs` from the project root to regenerate `data/bay-bridge.json` and the shoreline texture from the pinned map revision. The derived data remains available under the Open Database License.
