# Across the Golden Gate to the Marin Headlands

Start the [Marin Headlands loop](http://127.0.0.1:5173/?drive=us-101-marin) on Lombard Street at Scott Street. Follow US 101 north over the Golden Gate Bridge and take Exit 442. The drive goes through the Baker–Barry Tunnel, climbs McCullough Road, passes Hawk Hill and descends west on Conzelman Road. Rathbone and Field Roads lead back to Bunker Road for the return crossing. The finish is on the eastbound side of the original intersection.

[Valhalla](https://valhalla.github.io/valhalla/) routed 27.108 km on the mapped driving network. The [saved trace](../../data/corridors/us-101-marin.json) has 1,419 vertices. All 140 directed road runs matched [OpenStreetMap](https://www.openstreetmap.org/copyright) ways. The westbound segment on [way 12171160](https://www.openstreetmap.org/way/12171160) is one-way. Bunker Road uses the same single lane in opposite directions on the two tunnel visits. The simulation estimates signal timing and assumes an open road. Check [park alerts](https://www.nps.gov/goga/planyourvisit/conditions.htm) for actual conditions.

![Northbound on the Golden Gate Bridge in the Metal renderer](../../public/us-101-marin.webp)

## What the drive found

The pairs below show the same browser camera and station, earlier on the left and revised on the right. These are simulator frames. The linked reference photographs are separate.

**Baker–Barry Tunnel at 7.40 km.** A dark rectangular passage became a vaulted bore with a single row of fixtures. [Orin Zebest’s 2007 photograph](<https://commons.wikimedia.org/wiki/File:Minute-n-a-half_Tunnel_(1861546041).jpg>) (CC BY 2.0) shows the section and lane edges. [Way 23781511](https://www.openstreetmap.org/way/23781511) identifies the alternating lane, bicycle lanes and posted vehicle clearance. The arch dimensions and lamp spacing are estimates.

![Baker–Barry ceiling and lighting](marin/tunnel.jpg)

**Conzelman Road at 11.72 km.** A photo check showed that the simulated lamps and downtown sidewalks were out of place on this descent. [verygreen’s view of the bends](https://commons.wikimedia.org/wiki/File:Conzieman_Road_-_panoramio.jpg) (CC BY-SA 3.0, 2009) shows a steel rail on the outside of the cuts. [Nine mapped guardrail lines](../../data/corridors/marin-field.json) inform the side and extent of individual runs. The renderer offsets short spans to clear the vehicle lane. The bridge remains available to the renderer across the edge of San Francisco’s map. [Christoph Strässler’s Hawk Hill view](https://commons.wikimedia.org/wiki/File:Golden_Gate_Bridge_seen_from_Hawk_Hill.jpg) (CC BY-SA 2.0, 2018) documents the sightline.

![Cliff descent and guardrail](marin/conzelman.jpg)

**Battery Rathbone/McIndoe at 13.56 km.** After adding the detailed footprints the renderer treated a historic battery as a row of shops. [Way 422270508](https://www.openstreetmap.org/way/422270508) records a fort at layer −1. The [USGS aerial](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=-122.51901%2C37.82626%2C-122.51705%2C37.82727&bboxSR=4326&imageSR=3857&size=1050,680&format=jpg&f=image) shows three earth-covered ranges separated by open courts. [ChrisStubbs’ photograph](https://commons.wikimedia.org/wiki/File:Bunkers,_Conzelman_Rd_-_panoramio.jpg) (CC BY-SA 3.0, 2009) shows the exposed concrete. The replacement follows the mapped frontage with approximate positions, roof slopes, door recesses and vertical dimensions.

![Battery front on Conzelman Road](marin/battery.jpg)

**Lombard Street.** The surface boulevard now keeps its curb edges on the reviewed blocks. Two July 17, 2026 panoramas document the [La Luna Inn office](https://panoramax.xyz/#focus=pic&pic=503dfff6-5f03-46e3-91cb-e21b6cc90234) and [parking court](https://panoramax.xyz/#focus=pic&pic=8578dc31-b1bb-4c1f-8531-bcf36793cd4c). Both projected surfaces are in the Metal export. Vehicles, shade and a pole obscure portions of these walls. The [two source files and adaptations](../../public/geography/16/10477/25325/sources.json) are by LowestPotential via Panoramax, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Byway cropped, reprojected and relit each image. Building height and projecting details are estimates.

## Replay measurements

The [replay record](marin/replay.json) covers the full drive, including both endpoints. Chrome on Apple M2 Pro graphics sampled every 40 m at 960 × 540 with fixed lighting and dry pavement. The repeat pass had 679 mapped positions, 391 decoded views and six six-second clips. Elevation, road surface and the new survey were present at every sample. There were no terrain-through-lane flags. The largest vertical change at a scenery rebuild fell from 4.816 m to 0.206 m. All eight numbered exit records had a panel within the viewing frustum. Occlusion, lettering and sign placement still need street-level review.

The generic opposing-road detector flagged 129 samples. All 129 matched the [separate Golden Gate model](../../public/bridge/golden-gate.md) by roadway, position, bearing and deck elevation. This check distinguishes the custom bridge from a gap in the general road layer. It cannot verify vehicle traffic in every opposing lane.

## The OpenCities park map

The [Marin Headlands contribution](https://github.com/ericksoa/opencities/tree/6556cd45b8afac9d1b0d17d83222786c6ae29fd7/places/us/marin-headlands) covers a 6.02 km square. The five tour stops are Point Bonita Lighthouse, Hawk Hill, Battery Rathbone/McIndoe, Fort Barry Balloon Hangar and the Marin Headlands Visitor Center. These images show the actual OpenCities viewer. Yellow edges indicate a selection. The Byway drive above uses its own renderer.

![Opening view and all five stops in the OpenCities viewer](marin/park.jpg)

The park combines OpenStreetMap footprints, USDA NAIP aerial imagery and public USGS 3DEP laser scans. Of the 2,701 mapped buildings, 2,639 received a scan-based height. Seven custom structures use a total of 639 original sections. Point Bonita’s suspension bridge also has a separate cable and tower model. Its walking surface is about 2.15 m wide. The two sets of suspension cables are 2.55 m apart.

The park and San Francisco passed the OpenCities neighbor check with matched wide roads and a 0.5 m terrain difference. Replaying this 27.108 km route forward and in reverse through the OpenCities map selector at two-metre intervals showed continuous coverage in both directions. These are coverage checks. Public hours and closures can change. See [Point Bonita access information](https://www.nps.gov/goga/pobo.htm) before visiting.

[Model and photograph references](https://github.com/ericksoa/opencities/blob/6556cd45b8afac9d1b0d17d83222786c6ae29fd7/places/us/marin-headlands/SOURCES.md) · [Terrain and modeling notes](https://github.com/ericksoa/opencities/blob/6556cd45b8afac9d1b0d17d83222786c6ae29fd7/places/us/marin-headlands/LESSONS.md)

## Map contribution queue

A comparison with the 112 [upstream map extents](https://github.com/william-wei-zhu/opencities/tree/fdd8bb2bf8f8b82328594cce8f9dde17d64c4fa0/places/us) found 269 consecutive samples outside the existing squares from 8.12 to 18.84 km. Near Field Road the nearest map edge was about 2.9 km away. [OpenCities request #2100](https://github.com/william-wei-zhu/opencities/issues/2100) proposes the western Marin Headlands, with separate checks for the Baker–Barry portal, the one-way descent and the battery’s open courts. Prior work already covers the Golden Gate Bridge and the separate Robin Williams Tunnel.

Keep the unused [Marina Motel office reference](https://commons.wikimedia.org/wiki/File:Street_view_of_Marina_Motel_on_Lombard_Street,_San_Francisco.jpg) (nasir khan, CC BY-SA 2.0, 2015) for another pass. This angle does not cover the full frontage. The Panoramax search yielded 73 nearby candidate matches on this drive, 33 with the same general heading. It found no reliable sequences on the western Headlands. Candidate links alone cannot justify a new building or sign.

## Reproduce

Use Node 22, the project dependencies, Chrome and ffmpeg. To add local Panoramax candidate links, follow the [corridor photo instructions](peninsula.md). Preserve the labeled direction for each candidate and inspect the actual street and sightline before publishing a correction.

```sh
out=previews/Marin
node scripts/corridor/snapshot.mjs us-101-marin "$out"
node scripts/corridor-review.mjs --route "$out/route.json" --inventory "$out/inventory.json" \
  --out "$out/complete" --step 40 --hour 13.55 --width 960 \
  --motion 120,3700,7540,11720,13500,21550
node scripts/corridor/marin-report.mjs "$out/complete"
```

Map and derived database © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, from Geofabrik Northern California, December 31, 2026 at 21:24:20 UTC. [OpenCities](https://opencities.dev/) [attribution](../../public/cities/ATTRIBUTION.md) and [map sources](../../public/cities/sources.json). See [the corridor methods and asset credits](peninsula.md). Marin adds two zoom-12 tile pairs with 1,945 filtered road and place records, 108 terrain cells, 1,101 footprints, 346 mapped trees and 12,086 estimated crowns. The compiler used six USDA and USGS imagery windows plus USGS 3DEP terrain. The stored imagery classifications and tree estimates are approximate. Raw orthophotos are excluded.
