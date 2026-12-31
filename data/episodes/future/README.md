# Golden Gate to Lombard

The featured [southbound drive](http://127.0.0.1:5173/?drive=golden-lombard) uses 8,507 m of OSRM road geometry. It follows US 101 south across the [Golden Gate Bridge](../../../public/bridge/golden-gate.md), through the Presidio tunnels and onto Lombard Street. The directions include a via point on the one-way brick street so the routing engine follows all eight bends. Reverse routes must use different streets.

- [Route](route.json) · [OSRM](https://project-osrm.org/), © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
- [Signals, lanes, surfaces and roadside evidence](inventory.json) · OpenStreetMap extracts with source links. Sampled December 30, 2026.
- [The crooked section](https://www.openstreetmap.org/way/402111597) between Hyde and Leavenworth uses a 5.75 m road width and a simulated 2.2 m/s speed cap. The brickwork and flower beds are illustrative. [The following block](https://www.openstreetmap.org/way/1346452166) ends at Jones. The virtual endpoint is the midpoint of the block. It depicts a cinematic stop. The map prohibits parking on the eastbound side.

To export a scene manually, pass `--route-file data/episodes/future/route.json --inventory data/episodes/future/inventory.json` to `npm run native:scene --`. Use `--start 8200 --length 307 --speed 5.4 --fps 24` for the descent. The native planner automatically includes a final pull-over for this one-way tour.
