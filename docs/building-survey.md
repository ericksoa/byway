# Building survey queue

Open the [field review page](../data/building-survey/index.html) locally and select the folder containing its [ranked index](../data/building-survey/index.json) and `16` subfolder. Or run the following from the repository root and open [the viewer](http://127.0.0.1:5184/). This small server binds only to the local computer. It works independently of the driving app.

```sh
node data/building-survey/viewer.js
```

Filter by city, photo availability, asset need or local decision. Use the arrow keys to move through the results. The diagram shows the target wall in orange, the virtual camera in green and nearby queued walls in gray. The dashed line indicates the road heading at one point. The diagram does not reconstruct street geometry. The camera map and evidence links open external sites only on request.

Decisions and field notes stay in browser storage for the selected wall and candidate. **Export reviews** downloads a JSON file of all marked or annotated records, including those outside the current filter. Export before changing browsers, switching between file and server mode, or clearing browser data. If storage is disabled, export before closing or opening another folder. Review decisions never modify the source data or place artwork in a drive.

The December 31, 2026 snapshot covers six selected public corridors. It contains 77 distinct buildings in 17 tiles. Of these, 73 need an asset, three have reference material awaiting review, and one has an uncertain placement. The 14 unverified links point to 13 different photographs.

| Public corridor                                                                                                 | Buildings | Unverified Panoramax links |
| --------------------------------------------------------------------------------------------------------------- | --------: | -------------------------: |
| [Ballarat, Lydiard Street South and North](../data/building-survey/16/58956/40155.geojson)                      |        10 |                          0 |
| [Chartres, Avenue Jehan de Beauce to Boulevard Adelphe Chasles](../data/building-survey/16/33038/22659.geojson) |        15 |                         13 |
| [Leadville, US 24](../data/building-survey/16/13418/24988.geojson)                                              |        17 |                          0 |
| [Puebla, Calle 4 Oriente](../data/building-survey/16/14892/29235.geojson)                                       |        13 |                          0 |
| [San Francisco, Geary Street to 1st Street](../data/building-survey/16/10484/25327.geojson)                     |        20 |                          0 |
| [Seattle, Cherry Street and 6th Avenue](../data/building-survey/16/10498/22888.geojson)                         |         2 |                          1 |

The links in the table open example tiles. The index lists every tile. A zero means the supplied public photo records produced no eligible match. Other imagery may exist.

## Checking a candidate

1. Follow `source` to the [OpenStreetMap](https://www.openstreetmap.org/copyright) footprint. A `public-use-lead` means a ground-floor or level-unspecified point of interest lies inside the polygon. Check `useEvidence` before identifying a tenant or entrance. The point alone cannot identify a particular wall.
2. In the simulator, `stationM` is distance along the original route in metres. `camera` gives the corresponding longitude and latitude. `roadHeading` follows the road and `lookBearing` points at the wall, both in degrees clockwise from north. These are virtual viewpoints.
3. If present, `candidate.url` opens the nearby [Panoramax](https://panoramax.xyz/) picture. Its own `lookBearing` is calculated from the published capture point. Check the viewing angle, number of bays, adjacent facades, doorway and date against independent records. Every photo link is **unverified**. A close camera does not prove that the wall is in frame or clear of obstructions.
4. Before using any image, inspect its linked STAC record, author and license. Keep uncertain alignments as references. The [building importer](../scripts/building-chunks.mjs) takes separately reviewed media, wall endpoints and image corners. Refresh the survey after importing new assets.

For example, in Puebla the possible location of [monument 03879](https://www.openstreetmap.org/way/527070648) remains marked `confirm-placement`. The map outline does not establish the historic building’s identity. Ballarat’s [Provincial Hotel](https://www.openstreetmap.org/way/204027446), Leadville’s [Iron Building](https://www.openstreetmap.org/way/319511155) and [Old Church](https://www.openstreetmap.org/way/480819325) remain `verify-reference`.

## Ballarat review notes

These six buildings remain in the queue after visual review. The links below show the photographs checked separately from the Panoramax search.

- [Provincial Hotel, way 204027446](https://www.openstreetmap.org/way/204027446) stays a reference. A [frontal view](https://commons.wikimedia.org/wiki/File:Ballarat_Provincial_Hotel_002.JPG) shows a sale sign over the entrance. The limits of the arcaded section along the mapped wall are unclear.
- [Church, way 204023787](https://www.openstreetmap.org/way/204023787) has tall pointed windows extending into a [steep gable](https://commons.wikimedia.org/wiki/File:Ballarat_ChristTheKingCathedral1.JPG). A rectangular crop either includes sky or cuts off the windows. Cars obscure the lower frontage.
- [Way 204006238](https://www.openstreetmap.org/way/204006238) and [way 204006240](https://www.openstreetmap.org/way/204006240) need clearer wall boundaries. The [view of Craig’s Royal Hotel](https://commons.wikimedia.org/wiki/File:Ballarat_Craig%27s_Hotel_002.JPG) and [neighboring buildings](https://commons.wikimedia.org/wiki/File:Lydiard_Street,_Ballarat.jpg) do not establish where the individual mapped frontages divide.
- [Way 204020086](https://www.openstreetmap.org/way/204020086) appears only in part beside [Old Colonists’ Hall](https://commons.wikimedia.org/wiki/File:Ballarat_Old_Colonists_Hall_001.JPG). A wider view would help confirm both ends of the verandah.
- [Commonwealth Bank, way 202867718](https://www.openstreetmap.org/way/202867718) needs a photograph of the correct corner. The [Sturt Street view](https://commons.wikimedia.org/wiki/File:Ballarat_lydiard_sturt.jpg) shows the opposite corner. Another [bank photograph](https://commons.wikimedia.org/wiki/File:Ballarat_National_Bank_of_Australasia.JPG) identifies a different institution.

## Surveying another route offline

The [survey script](../scripts/survey-route.mjs) reads a Byway route with `coordinates` and `distance`, plus local Overpass JSON. Export closed building ways with geometry and optionally public points of interest around the corridor. Include surrounding footprints for occlusion checks. For a small public area, zoom in on [Overpass Turbo](https://overpass-turbo.eu/) and export the raw JSON result of this query.

```overpass
[out:json][timeout:35];
(
  way["building"]({{bbox}});
  node["name"][~"^(shop|amenity|tourism)$"~"."]({{bbox}});
);
out geom;
```

Use a fresh local output directory. For the San Francisco example, save the public map extract as `buildings.json` and run the following from the project root.

```sh
node scripts/survey-route.mjs --route data/routes/sf-oakland.json \
  --start 0 --end 1650 --area "San Francisco downtown" \
  --osm buildings.json --limit 20 --out /tmp/byway-downtown
```

Repeat `--osm` for additional extracts. Optional `--panoramax` files accept arrays of STAC items or FeatureCollections from a bounded [Panoramax search](https://api.panoramax.xyz/api/search). No account, key or live request is used by the script. For long routes, use local sections with `--start` and `--end` in metres so the local map projection stays accurate.

To combine corridors, use `node scripts/survey-route.mjs --manifest survey.json --out /tmp/byway-reviewed`. A manifest is an array of jobs with paths relative to the manifest, and each job may restrict the output to reviewed OSM way IDs with `include`. Append another job and regenerate to add a city. Open the result with **Open folder** or run `node data/building-survey/viewer.js /tmp/byway-reviewed`. The city list follows the data automatically.

```json
[
  {
    "area": "Seattle downtown",
    "route": "data/routes/seattle-rainier.json",
    "start": 0,
    "end": 393,
    "osm": ["seattle-buildings.json"],
    "panoramax": ["seattle-stac.json"],
    "include": [111557287, 107124286]
  }
]
```

Review the proposed walls and camera positions before sharing a corridor. A map may omit residential or access restrictions. Keep private routes, precise personal destinations and raw extracts local. The shared sample uses selected public corridors and explicit way lists. It omits endpoint labels, complete tracks, contact fields, accounts, EXIF and image files.

## How ranking works

The script checks the [reviewed geography catalog](../public/geography/index.json) first. A textured or modeled building drops out. Inferred placements and reference-only buildings still need review. The script samples the route every five metres and checks outward-facing walls between 3 and 150 metres long. The nearest sample must be within 48 metres of the wall midpoint. The chosen view must lie within 56 degrees of the road heading and within 85 metres of the target.

A wall receives up to 25 points for width, 25 for proximity, 30 for the facing angle and visibility of three points across the wall, and 13 for a missing asset or 20 for an unresolved reference. A blocked midpoint disqualifies the view. The visibility score is an estimate on a scale of 0–100. The two-dimensional test cannot account for trees, scaffolding, traffic, relative heights or stale outlines.

The best wall wins per building. Each corridor contributes up to its limit before the final deduplication and ranking by OSM way. Tile keys use the footprint bounding-box centre and the same zoom-16 grid as the asset catalog. Eligible Panoramax shots must be public, ready, within 4–45 metres and pointed toward the selected wall. The recorded field of view, line of sight, producer and license links are checked independently of the ranking.

Map geometry and derived data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Routes use [OSRM](https://project-osrm.org/). Panoramax links retain the producer, capture date, item record and per-item license. The sample includes CC BY-SA 4.0 and Etalab Open License 2.0 records. No third-party photograph is redistributed by this queue.
