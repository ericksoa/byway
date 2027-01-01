# Homes and shops from the driver’s seat

Each pair shows the same mapped location and camera direction. The left frame uses the [earlier renderer](https://github.com/ericksoa/byway/commit/ff148778388368734ee436e63ceb43cc5aa959ad). The right frame uses the revised neighborhood and junction models. Both runs used Godot Forward+ on Apple Metal at 1600 × 900 with the solar clock fixed to 12.8. Select any image for the full frame.

| Public road and distance | Before | After |
| --- | --- | --- |
| [Brantford Crescent NW](https://www.openstreetmap.org/way/4814284), Calgary, Canada · 135 m | ![Shopfronts on both sides](neighborhoods/calgary-before.jpg) | ![Detached homes and garages](neighborhoods/calgary-after.jpg) |
| [Munro Street](https://www.openstreetmap.org/way/98362231), Alfredton, Australia · 146 m | ![Wide paving and repeated shop windows](neighborhoods/alfredton-before.jpg) | ![Front gardens and separated houses](neighborhoods/alfredton-after.jpg) |
| [St Leonards Road](https://www.openstreetmap.org/way/304950971), Leicester, England · 248 m | ![Arched retail windows](neighborhoods/leicester-before.jpg) | ![Brick terraces with front doors and chimneys](neighborhoods/leicester-after.jpg) |
| [Herbert Road area](https://www.openstreetmap.org/way/354053404), Hamilton, New Zealand · 127 m | ![Uniform commercial façades](neighborhoods/hamilton-before.jpg) | ![Residential frontage before the shopping area](neighborhoods/hamilton-after.jpg) |

## How to check another neighborhood

1. Start with the [public drive review](../../data/field-drives/README.md). Run `npm run review:drives -- calgary alfredton hamilton leicester` for these four routes. Compare the distances in each run’s `summary.json` before comparing frames.
2. Check the mapped building use and nearby businesses first. Where a footprint lacks a type, the renderer considers the surrounding land use, dimensions, shared walls, neighbors and street. The same rules run beyond these four routes. The [context tiles](../../public/geography/context.json) contain source observations. Estimates stay in the scene.
3. Look along side streets and at both ends of a junction. A long road segment should appear when it crosses the view even if both endpoints are outside the scene. Curbs should open where roads connect and continue past grade-separated crossings.
4. Check a mix of residential and commercial blocks. A correctly classified home can still have the wrong roof, color, driveway or garden. Fixtures establish map locations. These views show simulated architecture and traffic. The terrain can obscure distant streets, and the map can omit paths and individual buildings.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Routes from [OSRM](https://project-osrm.org/). Terrain and scenery include OpenFreeMap, Mapzen and EOX IT Services GmbH. Resampled EOX Sentinel-2 cloudless imagery includes modified Copernicus Sentinel data 2016, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Climate data](https://doi.org/10.6084/m9.figshare.21789074.v2) adapted from Beck et al. (2023) under CC BY 4.0. See [scenery sources](../../public/geography/README.md), [surface credits](../../public/architecture/README.md) and [vehicle art](../../public/campaigns/credits.json).
