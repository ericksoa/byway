# Monterey to San Luis Obispo

This report records the original three drives. The [expanded survey](carmel-survey.md) adds two drives, two stops in town and wider coverage. Use its rebuild instructions for the current geography.

Three Byway drives connect at Ocean Avenue and Junipero Street in Carmel-by-the-Sea. The map traces the same coordinates the car follows. Each panel has its own scale.

![17-Mile Drive from Monterey, the Carmel loop, and the Highway 1 route to Montaña de Oro and downtown San Luis Obispo](central-coast-routes.png)

| Open the drive locally                                                            |     Length | Mapped edges | Camera stops |
| --------------------------------------------------------------------------------- | ---------: | -----------: | -----------: |
| [Monterey and 17-Mile Drive](http://127.0.0.1:5173/?drive=pebble-beach&view=3d)   |  30.827 km |        1,823 |            7 |
| [Carmel-by-the-Sea](http://127.0.0.1:5173/?drive=carmel&view=3d)                  |   5.902 km |          371 |            4 |
| [Highway 1 through Big Sur](http://127.0.0.1:5173/?drive=highway-1-south&view=3d) | 234.799 km |        5,463 |           16 |

## How the roads connect

**Monterey and Pebble Beach.** The first drive shares the Monterey place pin with the earlier San Francisco drive. It starts on West Franklin at the next mapped eastbound node, about 20 m beyond the old route’s endpoint. After Munras Avenue it takes the Pacific Grove and Pebble Beach exit to the [Highway 1 Gate](https://www.openstreetmap.org/node/2805500918). The [resort’s visitor map](https://www.pebblebeach.com/content/uploads/ResortMapWebsite-F11-13-18-FOR-OUTPUT-compressed.pdf) supplies the order of the stops. The car takes the upper forest roads past Shepherd’s Knoll and Huckleberry Hill, descends to Spanish Bay, follows the coast past Point Joe and Bird Rock, and rounds Pescadero Point. It stays on the main visitor drive past the Lodge and Ford Meadow, returns through the Highway 1 Gate, and follows Highway 1 south to Ocean Avenue. The distance in the table includes both town approaches.

At 20.170 km, the [Lone Cypress viewpoint](https://www.openstreetmap.org/node/14411245302) sits beside the [parking area](https://www.openstreetmap.org/way/893064363). The [mapped tree](https://www.openstreetmap.org/node/1925901335) identifies the site. The camera targets the crown above the [laser-fitted cliff seat](monterey-peninsula.md). The drive stays on the mapped carriageway because the parking polygon supplies no separate drivable centerline.

**Carmel.** The westbound Ocean Avenue carriageway passes Carmel Bakery and continues to Carmel Beach. Scenic Road follows the water south through [the one-way stretch below 8th Avenue](https://www.openstreetmap.org/way/244898135) and [the longer loop around Carmel Point](https://www.openstreetmap.org/way/10467676). Carmelo Street, 16th Avenue, Monte Verde Street, Santa Lucia Avenue and Rio Road bring the car back to Junipero. The eastbound departure and westbound arrival use distinct vertices at the same intersection.

**Big Sur and the Central Coast.** The third drive stays on 190 consecutive CA 1 road sections for 193.204 km between Ocean Avenue and the [South Bay Boulevard exit](https://www.openstreetmap.org/way/10537521). The Bixby camera stop is 87.8 m before the [north end of the bridge](https://www.openstreetmap.org/way/120270844). South of Morro Bay the route takes South Bay Boulevard, Los Osos Valley Road and Pecho Valley Road. Two short visitor roads, [10545170](https://www.openstreetmap.org/way/10545170) and [122392549](https://www.openstreetmap.org/way/122392549), turn the car around near [Spooner Ranch House](https://www.openstreetmap.org/way/122390931). It returns through Los Osos and follows West Foothill Boulevard and Chorro Street to Monterey Street in San Luis Obispo.

## Access and closures checked January 1, 2027

- [Pebble Beach Resorts](https://www.pebblebeach.com/17-mile-drive/) listed $12.50 per vehicle for regular visitor admission, sunrise to sunset, with motorcycles prohibited. An older price attached to the mapped toll booth was excluded. The private road appears in Byway as a gated visitor drive.
- [Caltrans’ Highway 1 report](https://roads.dot.ca.gov/roadscell.php?roadnumber=1) at 2:51 p.m. Pacific listed one-way control at Rocky Creek and on the Regents Point to Fernwood stretch. A Point Sur entry still showed a December 31 end time. There was no through closure listed between Carmel and Morro Bay. The simulator does not reproduce active flaggers or delays.
- [California State Parks](https://www.parks.ca.gov/?page_id=592) posted a high-surf closure at Spooner’s Cove. The route stays off the [beach parking aisle](https://www.openstreetmap.org/way/907160746) and out of the campground. The visitor road by the ranch house remains part of the simulation.

These observations date the simulation. Check the linked agencies before an actual trip. Camera stops indicate locations to inspect from the simulator. They do not establish that roadside parking is permitted.

## Verification and reproduction

The road data are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. [Geofabrik Northern California](https://download.geofabrik.de/north-america/us/california/norcal.html) and [Southern California](https://download.geofabrik.de/north-america/us/california/socal.html) shared the December 31, 2026 21:24:20 UTC snapshot. We selected the route on a directed car graph, checked access and mapped turn restrictions, and retained every source vertex. Traversal times are estimates from speed tags and road class. The new routes share exact coordinates at both joins.

The merged survey contained 6,350 road and roadside source records and 15,782 landscape records after removing four road duplicates and one landscape duplicate at the extract boundary. The published road layer contains 1,905 nodes and 2,771 ways in 42 geographic packets. The [route tests](../../server/central-coast.test.mjs) verify every consecutive point against the mapped way, check one-way travel, toll and access evidence, rule out immediate reversals, and load the sign and roadside windows with network access disabled.

To check the bundled data from the Byway checkout, run the following.

```sh
node --test server/central-coast.test.mjs server/peninsula.test.mjs
work=$(mktemp -d)
for id in pebble-beach carmel highway-1-south
do
  node scripts/corridor/snapshot.mjs "$id" "$work/$id"
done
```

To rebuild the regional packets, use the same dated extracts in `NORCAL_PBF` and `SOCAL_PBF` and a Python environment with osmium and Shapely 2. The merge rejects differing source dates and conflicting records. The staging index only lists the three drives. Preserve the rest of the catalog when incorporating the results.

```sh
coast=data/corridors
python3 -B scripts/corridor/extract.py "$NORCAL_PBF" "$work/north" \
  "$coast/pebble-beach.json" "$coast/carmel.json" "$coast/highway-1-south.json"
python3 -B scripts/corridor/extract.py "$SOCAL_PBF" "$work/south" "$coast/highway-1-south.json"
python3 -B scripts/corridor/merge.py "$work/survey" "$work/north" "$work/south"
node scripts/corridor/roads.mjs "$work/survey" "$work/staging" \
  "$coast/pebble-beach.json" "$coast/carmel.json" "$coast/highway-1-south.json"
```
