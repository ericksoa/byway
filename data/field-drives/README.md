# Regional drive review

Run `npm run review:drives` from the repository root on an Apple Silicon Mac with Chrome, the project dependencies and Godot installed (`npm run native:install`). The script exports twenty-one scenes with `scripts/native-scene.mjs`, then renders eight driver-view stills per scene through Godot Forward+ on Metal. It uses the thirteen public routes and inventories in this folder plus the SF–Oakland and Seattle–Rainier presets. It reads no saved trips or recordings. The exporter may still request public map tiles, terrain and scenery.

The default output is a new folder under ignored `previews/field-drives/`. To compare a later build, choose a fresh directory with `OUTPUT=/tmp/byway-review-02 npm run review:drives`. Existing scene directories cause the command to stop so old images cannot enter the new review. Run `npm run review:drives -- ballarat` to check just one route, or use `npm run review:drives -- sf-oakland-1300` to select a single window.

| Scene           | Start from departure | What to compare                                           |
| --------------- | -------------------: | --------------------------------------------------------- |
| Troutdale south |                  0 m | Walk and rear fences on the left, tree cover on both sides |
| Troutdale north |                  0 m | Same fence and path on the right, approaching 40th Street |
| Reynolds        |                  0 m | School name, covered entry and brick gym walls |
| MHCC            |                  0 m | Entrance drive, asphalt at the bend, dome and Yoshida sign |
| Ballarat        |                  0 m | Her Majesty’s Theatre and the south end of Lydiard Street |
| Ballarat        |                290 m | Lydiard Street facades and left-hand traffic              |
| Chartres        |                  0 m | Le Khedive and Babylone on Avenue Jehan de Beauce         |
| Chartres        |                310 m | Place des Épars, benches and bicycle parking              |
| Chartres        |                630 m | Theatre approach, curb ends and side streets              |
| Puebla          |                270 m | Calle 4 Oriente paving and museum walls                   |
| Leadville       |                170 m | Historic Harrison Avenue storefronts                      |
| Leadville       |                505 m | Seventh Street parking, hotel and shops                   |
| Calgary         |                 23 m | Brantford Crescent NW houses and Northmount Drive shops   |
| Alfredton       |                  6 m | Munro Street gardens and the turn onto Arthur Street      |
| Hamilton        |                 14 m | Wymer Terrace, Herbert Road and Queenwood Village         |
| Leicester       |                 97 m | St Leonards Road terraces and Clarendon Park Road shops   |
| Queen Anne      |                  0 m | Northbound Seattle warning signs                          |
| SF–Oakland      |                905 m | Heineman Building and the narrow projecting bay           |
| SF–Oakland      |              1,300 m | First Street transit center portal and glazing            |
| SF–Oakland      |              1,975 m | Elevated highway, divider and merge                       |
| Seattle–Rainier |             21,520 m | SR-167 freeway approach and lane continuity               |

Compare the same numbered JPEGs in each `<area>-<start>-shot/` folder. Captures use 1600 × 900, 30 poses per second, 12 m/s cruise, solar hour 12.8, no day cycle and 0.13 dampness. Each shot uses a fixed distance along the route. The script interpolates its time between exported poses and uses the first arrival during a stop. Section length is 300 m or the remaining route length, whichever is shorter.

Each `-sheet.jpg` labels the samples with route metres and scene seconds. `summary.json` records renderer, coordinates, shot times, mapped context, street objects, simulated parking and building assets matched to exported mesh materials. The `photoWalls` list identifies each detailed wall matched to a batched material. Several walls can share one photograph. A material can be behind the camera or occluded. Inspect the images for visibility. Each scene folder retains `scene.json`, geometry and textures, with export and capture logs alongside it. These stills do not measure frame rate or loading pauses.

## Residential streets and nearby shops

Run `npm run review:drives -- calgary alfredton hamilton leicester` to check four public routes between named intersections. Each inventory links to its OpenStreetMap extract. The checks below use building and land-use tags sampled on 31 December 2026. Counts include footprints with at least one vertex within 28 m of the full route, including buildings outside the camera view. Roofs, gardens and façade details are illustrative.

- **Calgary, Canada.** At 135 m, look for separate homes along [Brantford Crescent NW](https://www.openstreetmap.org/way/4814284). The corridor includes 41 mapped houses. At 301 m, check that the turn onto Northmount Drive reaches the [retail area](https://www.openstreetmap.org/way/1036083196) and [commercial building](https://www.openstreetmap.org/way/547830868).
- **Alfredton, Australia.** Check the gaps between houses at 146 m on [Munro Street](https://www.openstreetmap.org/way/98362231). The route passes 26 mapped houses. [Residential blocks](https://www.openstreetmap.org/way/128228338) continue to Arthur Street. The [retail parcel](https://www.openstreetmap.org/way/150785022) sits farther north, off the driven street.
- **Hamilton, New Zealand.** The map leaves 33 nearby building types unspecified. Check the [residential land on Herbert Road](https://www.openstreetmap.org/way/354053404) against the distinct [Queenwood Village retail building](https://www.openstreetmap.org/way/354053365) approaching the final junction at 295 m.
- **Leicester, England.** The route passes 11 mapped terrace footprints. Check for [attached housing along St Leonards Road](https://www.openstreetmap.org/way/304950971) at 248 m. Keep the continuous street frontage and distinguish the [shops on Clarendon Park Road](https://www.openstreetmap.org/node/296997332) after the turn at 346 m.

Road data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [OSRM](https://project-osrm.org/) supplied the routes. See the [building photo credits](../../public/geography/credits.html), [landmark credits](../../public/landmarks/credits.html) and [sign inventories](../../public/signs/cities/sources.html) before reusing images.


## East County, Oregon

Run `npm run review:drives -- troutdale-south troutdale-north reynolds mhcc`. These public checks start at a mapped junction or campus drive. [South Troutdale Road](https://www.openstreetmap.org/way/196393332) is traversed twice in opposite directions. The other drives use [Reynolds High School’s entrance lane](https://www.openstreetmap.org/way/128545662) and the [Mt. Hood Community College approach](https://www.openstreetmap.org/way/5510866). Check [the observation and photo sources](../../docs/field/area-guide.md). Heights, colors, grades and details beyond the photographed surfaces remain estimates.
