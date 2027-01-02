# San Francisco to Old Town Eureka

Take the [Redwood Highway](http://127.0.0.1:5173/?drive=redwood-highway) to stay on US 101 all the way from Lombard Street to downtown Eureka. For the old road under the canopy, choose the [Avenue of the Giants drive](http://127.0.0.1:5173/?drive=redwood-avenue). Both drives start at the public intersection of Bay Street and Van Ness Avenue. They finish on F Street at Second Street in Old Town.

| Route | Distance | Directed map edges | Scenic starts |
| --- | ---: | ---: | ---: |
| [US 101](../../data/corridors/redwood-highway.json) | 433.583 km · 269.4 mi | 7,778 | 40 |
| [US 101 via CA 254](../../data/corridors/redwood-avenue.json) | 439.009 km · 272.8 mi | 8,228 | 48 |

## Where the road changes

1. Follow the short westbound span of Bay Street across the median to southbound Van Ness. Turn right onto Lombard Street after about 328 m. The [Golden Gate Bridge](http://127.0.0.1:5173/?drive=redwood-highway&stop=golden-gate-bridge) starts at 5.36 km. The [Bridge District](https://www.goldengate.org/bridge/tolls-payment/) collects the bridge toll southbound into San Francisco.
2. Pass the Marin Headlands, Petaluma, Santa Rosa and Healdsburg before climbing out of the Russian River valley toward Mendocino County. The [Willits Bypass](http://127.0.0.1:5173/?drive=redwood-highway&stop=willits-bypass) follows the mainline around town. Continue toward Laytonville, Leggett and [Richardson Grove](http://127.0.0.1:5173/?drive=redwood-highway&stop=richardson-grove-state-park), where US 101 itself passes through the trees.
3. At [Exit 645](https://www.openstreetmap.org/node/503871388), 335.88 km from the start, the scenic variant takes the northbound ramp. It follows 50.26 km of CA 254 through Phillipsville, Myers Flat, the [Humboldt Redwoods visitor center](http://127.0.0.1:5173/?drive=redwood-avenue&stop=humboldt-redwoods-visitor-center), the Founders Grove area and Redcrest. Jordan Road and its northbound ramp return the car to US 101. This adds 5.43 km overall. See [Humboldt Redwoods State Park](https://www.parks.ca.gov/?page_id=425).
4. Both drives continue through the Scotia and Rio Dell area, then past Fortuna toward Humboldt Bay. The last stretch of US 101 uses Broadway and Fifth Street. Turn left onto [F Street](https://www.openstreetmap.org/way/133173779) for the last 281 m.

A scenic start puts the camera on the road. A landmark may be to the side or behind the tree line. The route stays outside paid drive-through trees and private driveways. Estimated travel time uses mapped speed limits and a fallback speed where a tag is absent. Weather, traffic, repair delays and stops can all change the duration.

## Verification and limitations

The [route builder](../../scripts/corridor/redwood-route.py) reads the [Geofabrik Northern California extract](https://download.geofabrik.de/north-america/us/california/norcal.html) from December 31, 2026, 21:24:20 UTC. SHA-256 `5c7a97954196fe5e9efb850eb2aa4a9a5f319ca760e8d47ae634f5586e64d34d`. It allows only the two city approaches, US 101, and for the scenic drive the four connecting ramp ways and CA 254. Explicit business and former alignments are excluded. It checks direction, motorcar access, shared node IDs, simple turn restrictions and the via-way restrictions along the selected path. Every source coordinate survives. Neither route repeats a vertex. The [independent road test](../../server/redwood-route.test.mjs) compares each consecutive pair against the bundled way geometry, checks each scenic start and confirms both endpoints.

The map is a dated snapshot for simulation. At 10:19 p.m. Pacific on January 1, 2027, Caltrans reported northbound lane reductions near SR 271 and SR 254, plus alternating one-way traffic on CA 254 just north of Weott. Those temporary controls are outside the simulated geometry. Before traveling, check current [US 101](https://roads.dot.ca.gov/roadscell.php?roadnumber=101) and [CA 254](https://roads.dot.ca.gov/roadscell.php?roadnumber=254) reports. The simulator does not interpret temporary closures or every time-dependent lane restriction.

## How the bends are drawn

For the rendered pavement, consecutive mapped chords define an estimated common tangent through a shallow bend. A cubic Hermite offset is smoothly limited to 42 cm from the original chord and returns to zero at every mapped vertex. Turns over 36 degrees and collapsed edges retain their corners. The two-metre mesh adds intermediate sections on bends. Shoulder edges, striping, terrain clearance and the shared vehicle profile use the same alignment. The driver looks along a filtered lane path, with shorter sight lines for tight switchbacks. The map, signs, trip meter and navigation keep their source stationing.

To quantify the difference, we compared the straight-chord and interpolated models with the same road inventory and a flat local altitude. We measured the absolute change in plan-view heading at consecutive shoulder segments, and the absolute second difference of the driver's unwrapped heading at one-metre intervals. The numbers below are 99th percentiles. They describe geometry at the sampled stations. They do not measure survey accuracy, frame rate or vertical suspension.

| Stretch | Shoulder join before → after | Driver heading second difference before → after |
| --- | ---: | ---: |
| US 101, km 306–319 through Richardson Grove | 6.81° → 1.31° | 0.087 → 0.041°/m² |
| CA 254, scenic drive km 336.45–386.45 | 8.20° → 1.82° | 0.126 → 0.079°/m² |

The [curve tests](../../server/bend-interpolation.test.mjs) check both complete routes, unequal spacing, a crossing of the antimeridian, exact knots and matching steering when rebuilding nearby sections.

## Where the terrain drops under the road

USGS bare-earth elevations follow the ground under a bridge. At some crossings the ground is still steep past the mapped deck. The simulator now samples the same survey pixels on both banks even when an endpoint lies outside the camera's terrain grid. It estimates the approach grade from adjacent road elevations beyond the steep bank. For an isolated deep depression with a gentle slope between its edges, it can also interpolate the roadbed without asserting a bridge exists. These are estimates for simulation. The fit leaves surveyed decks, tagged inclines and the original terrain data intact.

The first pass flagged seven vertical changes. Replaying the same survey areas gave the following measurements. Each grade is the maximum absolute slope sampled every four metres over the preceding 100 m. A rebuild jump is the height difference at one station before and after reloading the surrounding map.

| US 101 station | Measurement | Before | After |
| --- | --- | ---: | ---: |
| 217.2 km, Willits Bypass | Rebuild jump | 1.026 m | < 0.001 m |
| 217.8 km, Willits Bypass | Rebuild jump | 0.273 m | < 0.001 m |
| 219.6 km, Willits Bypass | Rebuild jump | 0.443 m | 0.005 m |
| 244.2 km | Grade | 10.4% | 2.6% |
| 244.3 km | Grade | 10.3% | 2.6% |
| 305.0 km near Piercy | Grade | 10.4% | 6.1% |
| 313.7 km near Richardson Grove | Grade | 10.2% | 8.3% |

Five offline driver-view passes covered km 216–219.8, 223.38–223.77, 244–244.45, 304.75–305.16 and 313.45–313.90. Chrome on Apple M2 Pro via Metal recorded 152 samples, 89 screenshots and 38 scenery rebuilds. All sampled driver positions had pavement beneath them and terrain below the lane. The largest measured height change across a rebuild was 7 mm. The [route tests](../../server/redwood-route.test.mjs) repeat the survey checks with local map packets.

## Reproduce the routes

Run from the project root with Node and a Python environment containing osmium. Set `NORCAL_PBF` to a local copy of the dated extract. Newer extracts can change junction IDs, access, distances and camera stations.

```sh
work=$(mktemp -d)
python3 -B scripts/corridor/redwood-route.py "$NORCAL_PBF" "$work"
cmp "$work/redwood-highway.json" data/corridors/redwood-highway.json
cmp "$work/redwood-avenue.json" data/corridors/redwood-avenue.json
node --test server/redwood-route.test.mjs server/bend-interpolation.test.mjs
```

Route geometry and derived map information © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
