# Arriving in Old Town Eureka

Both [Redwood Highway drives](redwood-route.md) turn off Fifth onto F Street. Look to the right approaching Third for the red Carson Block. At Second, Many Hands Gallery appears on the left. Beyond the shop, the Old Town Gazebo rises above the brick plaza. The distances below start at the public intersection on the direct US 101 itinerary.

![Matched driver views approaching Third, crossing Third, then approaching Second](eureka-old-town.jpg)

## What changed

The [Old Town model](../../src/eureka-old-town.js) follows the local map projection in metres, east along positive X and south along positive Z. Each facade has its own horizontal axis, with depth measured out toward the street. Bases follow the local ground at the facade corner. The following references informed the geometry. The photographs remain at their sources.

- **Carson Block**. [Way 1232266716](https://www.openstreetmap.org/way/1232266716) and its [small end projection](https://www.openstreetmap.org/way/1232266717), both version 1, provide the three-storey footprint. The restored facade appears in [Sarah Stierch’s view across Third and F](https://commons.wikimedia.org/wiki/File:Old_Town_Eureka_-_December_2021_-_Sarah_Stierch.jpg) on December 5, 2021, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [2016 view by Raquelcmenanno](https://commons.wikimedia.org/wiki/File:MarleeMansfield-CarsonBlockBuilding.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), shows the projecting paired windows, panelled spandrels, cornice and curved turrets. We shortened the painted spans to allow for the three projecting corners.
- **Many Hands Gallery**. [Way 238372120](https://www.openstreetmap.org/way/238372120) and [adjoining way 238372125](https://www.openstreetmap.org/way/238372125), both version 3, form the shared elevation. [Sarah Stierch’s December 4, 2021 photograph](https://commons.wikimedia.org/wiki/File:Many_Hands_Gallery_-_December_2021_-_Sarah_Stierch.jpg), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shows the projecting corner window, ochre finish, gable and small signs in the transoms. The letter shapes and window displays are Byway artwork. The name appears only at the gallery end of the building.
- **Old Town Gazebo**. [Node 4763161019](https://www.openstreetmap.org/node/4763161019), version 2, marks the covered fountain. The USGS [National Map orthoimage](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) for the intersection confirms the paved area northwest of Second and F. [Hakkun’s December 20, 2012 view](https://commons.wikimedia.org/wiki/File:Christmas_Gazebo,_Eureka_-_panoramio.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), shows the flared roof and apron. [Robert Ashworth’s October 3, 2015 close-up](<https://commons.wikimedia.org/wiki/File:Plaza_in_Eureka_(21742786688).jpg>), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), shows the brick slope and iron railing. The pavilion size, column and lamp spacing are estimates. The fountain water and seasonal decorations are omitted.

Map and derived geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). See [route provenance](redwood-route.md) for the Northern California extract.

## Photo check and limits

We approximated the Carson corner as perpendicular 34 m and 42.8 m faces. With an assumed eye height of 1.6 m, a pinhole fit to six points on the 960 × 720 corner photograph gave a horizontal field of view of 68.7°, a camera about 14.5 m west and 14.7 m south in the building frame, and a 1.032 vertical scale. The reference points were the near corner at grade, the three cap centres and two outer turret bases. Five other points were reserved for inspection, comprising the near turret base and upper trim, plus the centre bands on all three turrets. Their median reprojection error was 6.3 pixels, with a 90th percentile of 16.7 pixels. The largest mismatch was at the near turret base. This comparison checks photographic proportions. Perspective, lens distortion and the depth of the curved windows limit the height estimate. The other structures have no calibrated height measurements. These shapes should stay in the simulation layer.

## Replay

Chrome 159 with ANGLE Metal on an Apple M2 Pro rendered 25 offline samples at 12 m intervals from km 433.294 to 433.582. We compared 14 saved frames per pass at 960 × 540 with the clock at 11.4 hours. We checked a 144-frame moving clip from km 433.464 through 433.536 at 24 fps. The initial sample on one-way Fifth retained an `opposite-unmatched` warning in both runs. All 24 F Street samples had clear road checks. Neighboring facades still use the general building renderer. The [placement tests](../../server/eureka-old-town.test.mjs) check low vertices against both itineraries and check that a newer survey, a reserved footprint or an occupied plaza takes priority.

```sh
work=$(mktemp -d)
node scripts/corridor/snapshot.mjs redwood-highway "$work"
node scripts/corridor-review.mjs --offline --route "$work/route.json" \
  --inventory "$work/inventory.json" --out "$work/eureka" --start 433294 \
  --end 433582 --step 12 --width 960 --hour 11.4 --motion 433464
node --test server/eureka-old-town.test.mjs
```
