# Troutdale’s 1974 Gran Torino

Start a simulated drive in Troutdale, Oregon, or enter town on a longer drive. Choose the chase camera to see the white four-door sedan. The browser also has a view over its hood. The car changes back when the route leaves the city. Captured footage has its own vehicle.

![The white four-door in downtown Troutdale](peninsula/torino.jpg)

![Chase camera on the Historic Columbia River Highway](peninsula/troutdale.jpg)

With RoadLore enabled, Deez gets a line about Byway’s author driving a white Gran Torino in high school. The story cue fires once during a drive. The car can come back on every re-entry. The number 1974 is the model year.

The city test uses the [Census TIGERweb incorporated-place polygon](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4), GEOID 4174850, in geographic coordinates. The [local boundary](../../data/troutdale-boundary.json) retains the five interior exclusions. Each browser pose and exported native frame uses its own position on the route, so seeking and reversing work without carrying state from a previous drive.

## Model and references

[The original mesh generator](../../scripts/torino.mjs) builds a [single shared GLB](../../public/vehicle/torino-74.glb) for Three.js and Godot. Ford marketed this sedan as the **Gran Torino 4-Door Pillared Hardtop**, sales number 31. The reference dimensions come from the [revised 1974 sales brochure, printed page 12](https://xr793.com/wp-content/uploads/2024/07/1974-Ford-Torino-Rev.pdf#page=7) and the [dealer handbook, page C-5](https://xr793.com/wp-content/uploads/2021/10/1974-Ford-Torino-Facts.pdf#page=14). Both list the 217.6-inch overall length for this trim.

| Ford measurement | Inches | Metres |
| --- | ---: | ---: |
| Overall length | 217.6 | 5.527 |
| Body width | 79.3 | 2.014 |
| Height | 53.5 | 1.359 |
| Wheelbase | 118 | 2.997 |
| Front tread | 63.4 | 1.610 |
| Rear tread | 63.5 | 1.613 |

The [four-door side profiles](https://xr793.com/wp-content/uploads/2024/07/1974-Ford-Torino-Rev.pdf#page=12) and the [rear three-quarter view](https://xr793.com/wp-content/uploads/2024/07/1974-Ford-Torino-Rev.pdf#page=7) informed the pillar angles, long painted roof, two handles per side, rear doors sweeping around the wheel arches, lower chrome trim and dark-centered wheel covers. [Ford’s wheel options on page C-21](https://xr793.com/wp-content/uploads/2021/10/1974-Ford-Torino-Facts.pdf#page=30) show the base full wheel cover used as a reference. The model includes the segmented grille, four sealed-beam headlamps, Ford deck lettering and fuel-door wreath. White paint and the four-door body follow the owner's description. Wheel covers, white-stripe tires, cabin upholstery, mirrors and bumper details are interpretations. The Oregon plate reads BYWAY and is fictional. The driver is an anonymous figure.

The following photographs of related Gran Torino variants helped check the common front and rear trim. Ford’s four-door drawings govern the doors, roof, glass, wheelbase and body proportions. The model embeds no photographs or third-party meshes.

- [Headlamp surrounds and segmented grille](<https://commons.wikimedia.org/wiki/File:1974_Ford_Gran_Torino_(14567953546).jpg>), Kieran White, CC BY 2.0.
- [Bumper corners and fender lettering](https://commons.wikimedia.org/wiki/File:1974_Ford_Gran_Torino.jpg), Hugh Llewelyn, CC BY-SA 4.0.
- [Rear bumper and wraparound lamp recesses](<https://commons.wikimedia.org/wiki/File:Starsky_and_Hutch_Gran_Torino_(5752611869).jpg>), Shane K, CC BY-SA 2.0.
- [Tail-panel profile](https://commons.wikimedia.org/wiki/File:W7783_Ford_Torino_DS_20160202_010L930.jpg), Llann Wé², CC BY-SA 4.0.

Run `node scripts/torino.mjs` to rebuild. Run `node --test server/torino.test.mjs` to verify the city limits, both crossing directions, native frame selection, dimensions, door arrangement, steering, wheel rotation and lights.

The front portrait uses an inspection camera in the Byway scene. The chase view uses the Metal driver. [Troutdale scenery, image and vehicle credits](districts.md#credits).
