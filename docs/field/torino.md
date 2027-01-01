# Troutdale’s 1974 Gran Torino

Start a simulated drive in Troutdale, Oregon, or enter town on a longer drive. Choose the chase camera to see the white two-door hardtop. The browser also has a view over its hood. The car changes back when the route leaves the city. Captured footage has its own vehicle.

![The white hardtop in downtown Troutdale](peninsula/torino.jpg)

![Chase camera on the Historic Columbia River Highway](peninsula/troutdale.jpg)

With RoadLore enabled, Deez gets a line about Byway’s author driving a white Gran Torino in high school. The story cue fires once during a drive. The car can come back on every re-entry. The number 1974 is the model year.

The city test uses the [Census TIGERweb incorporated-place polygon](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4), GEOID 4174850, in geographic coordinates. The [local boundary](../../data/troutdale-boundary.json) retains the five interior exclusions. Each browser pose and exported native frame uses its own position on the route, so seeking and reversing work without carrying state from a previous drive.

## Model and references

[The original mesh generator](../../scripts/torino.mjs) builds a [single shared GLB](../../public/vehicle/torino-74.glb) for Three.js and Godot. Model size follows the [1974 two-door specifications](https://en.wikipedia.org/wiki/Ford_Torino#1974) of 211.4 inches long, 79.3 inches wide and a 114-inch wheelbase. The body contours, trim, wheels, upholstery and lighting are visual estimates. The Oregon plate reads BYWAY and is fictional.

The photographs below informed the shape and fittings. The model contains no photographs, traced textures or third-party meshes.

- [Front corner and eight-section grille](<https://commons.wikimedia.org/wiki/File:1974_Ford_Gran_Torino_(14567953546).jpg>), Kieran White, CC BY 2.0.
- [Hardtop profile and chrome trim](https://commons.wikimedia.org/wiki/File:1974_Ford_Gran_Torino.jpg), Hugh Llewelyn, CC BY-SA 4.0.
- [Rear bumper, fuel door and wraparound lenses](<https://commons.wikimedia.org/wiki/File:Starsky_and_Hutch_Gran_Torino_(5752611869).jpg>), Shane K, CC BY-SA 2.0.
- [Rear quarter and roofline](https://commons.wikimedia.org/wiki/File:W7783_Ford_Torino_DS_20160202_010L930.jpg), Llann Wé², CC BY-SA 4.0.

Run `node scripts/torino.mjs` to rebuild. Run `node --test server/torino.test.mjs` to verify the city limits, both crossing directions, native frame selection, wheelbase, steering, wheel rotation and lights.

The front portrait uses an inspection camera in the Byway scene. The chase view uses the Metal driver. [Troutdale scenery, image and vehicle credits](districts.md#credits).
