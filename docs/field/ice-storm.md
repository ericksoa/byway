# Mission 84 · January Ice Storm

Deez left the good scraper in the other car. Harold has a membership card. Amanda knows what happens next.

[Drive to Crown Point](http://127.0.0.1:5173/?drive=columbia-gorge&weather=ice) or [open the browser version](http://127.0.0.1:5173/?drive=columbia-gorge&weather=ice&view=3d). The Columbia River Gorge drive keeps the white [1974 four-door Gran Torino](torino.md) for the whole 10.5 miles. In **Settings**, choose **Driver** for the windshield or **Chase** for a view of the car. You can switch with **C** during the drive.

![The winter drive past downtown Troutdale](gorge/glass.jpg)

## How the storm works

**Settings → Weather** also works on other simulated routes. Choose **Clear** to restore the previous road surface. A link with `weather=ice` selects the storm for that session. Recorded drives and camera reconstructions keep their original weather.

- The east wind travels west at 20 mph (8.9408 m/s). 30,500 drops move through a volume around the camera. Their streaks follow the wind and vehicle velocity, so the rain changes direction across the windshield as the road turns. The rain follows playback time, pauses with the car and disappears in mapped tunnels.
- Pavement darkens in two wheel paths per travel lane. More ice collects near the shoulders and on upward-facing surfaces. Ice on the car moves with its body. Two wipers clear the glass only inside their swept arcs. Droplets gather again according to the last time each blade passed.
- Godot and the browser share the [precipitation](../../native/freezing_rain.gdshader) and [windshield](../../native/ice_glass.gdshader) calculations. The lighting, reflections and materials differ between renderers. [Native export](../../scripts/native-film.mjs) and [interactive Metal](../../scripts/native.mjs) both accept `--weather ice`.
- This fictional weather preset changes the view and ambience. The road and driving controls retain the normal route model. It does not predict actual ice, traction, visibility or road closures.

## How the film was made

The 81.9-second short cuts between 16 rendered shots on the [surveyed route](columbia-gorge.md). It starts near the Troutdale arch, follows the Sandy River, passes [Springdale School and the pub](springdale.md), then heads through Corbett to [Vista House](vista-house.md). The final four shots follow the same slow turn around the arrival circle. The film uses the native tracking camera in Godot Forward+ on Metal, at 1920 × 1080 and 30 frames per second. Secondary traffic was omitted for the Springdale landmarks and the inner circle.

Deez Nuts, Amanda Hugginkiss and Harold Paratestes are fictional RoadLore characters voiced with ElevenLabs. The engine, tires, indicator, gusts, ice pellets, wiper squeaks, radio squelch and snapping card are synthesized sound effects. The stuck wipers, mission graphics and scripted dialogue belong to the short. The interactive drive uses the regular guide. The school closure is a fictional radio gag.

[Friends of Vista House](https://vistahouse.com/history/) documents the May 5, 1918 dedication, Alaskan marble flooring, stained glass and restrooms. [National Weather Service guidance on freezing rain](https://www.weather.gov/safety/winter-ww) describes how liquid rain freezes on contact with cold surfaces.

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Built with [OpenCities](https://opencities.dev), [Valhalla](https://valhalla.github.io/valhalla/), Oregon DOGAMI lidar, OSIP, USGS imagery, USDA NAIP, Mapzen Terrain Tiles and OpenMapTiles. See [OpenCities attribution](../../public/cities/ATTRIBUTION.md), [Troutdale photographs and district sources](districts.md#credits), [sky](../../public/surface/skies.md), [vehicle credits](../../public/vehicle/credits.html), [scanned materials](../../public/architecture/README.md), [road surfaces](../../public/surface/PBR.md) and [campaign artwork](../../public/campaigns/credits.json). Storefront photography by Another Believer, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), was cropped and fitted to mapped facades. Business names and simulated ads imply no endorsement.
