# Byway building photographs

The [credits viewer](credits.html) groups dated photographs by city and links the photographers, licenses and map records. Open `/geography/credits.html` in the running app. The [index](index.json) lists locally bundled tiles at Web Mercator zoom 16. Each tile pairs `buildings.geojson` with `sources.json` and its original downloaded JPEGs.

The separate [street index](streets.json) covers reviewed paths, fences and tree estimates. See [the field notes](../../docs/field/area-guide.md) for the sources, uncertainty and rebuild procedure. Personal corrections stay outside this directory.

The [district index](districts.json) covers terrain, canopy candidates, parks, named places and building observations. The separate [traffic index](traffic.json) includes road directions, lane tags, controls and crossings. Read [the district notes](../../docs/field/districts.md) for the methods, coverage and attribution. Original public photos can retain source camera and geolocation metadata.

The [Peninsula corridor catalog](corridors.json) stores groups of zoom-16 terrain cells in zoom-12 files. It pairs ground samples from USGS 3DEP with estimated vegetation from USGS imagery, and OSM building, barrier and crossing geometry. [Field notes, licenses and road files](../../docs/field/peninsula.md) explain coverage and the separate photo review.

The [Sweetbriar roof observations](roofs.json) contain estimated roof colors, ridge information and paved approaches. [Field notes](../../docs/field/sweetbriar.md) explain the sources and limitations. See also the [Marin field report](../../docs/field/marin.md).

## Inspecting projected details

Open [the Tabor Opera House](http://127.0.0.1:5173/facade.html?wall=tabor-opera-house) in a running app or choose a photo in the credits viewer. The selector moves among 114 documented walls on 72 buildings. Drag the model or adjust the light to see the recesses and projections. **Flat photo** uses the current crop, **3D view** uses the modeled surface and **Clay** shows the same geometry without lettering or photographic shadows. See [paired drive samples](../../docs/field/architecture/README.md).

## How Byway uses a photograph

- **Texture** projects the selected part of an image onto the matching wall. A flat image uses a perspective transform. A 2:1 panorama uses a local tangent plane before sampling the original panorama. A surviving section of a clipped wall uses only the corresponding part of the photograph.
- **Model** guides a separate reconstruction. **Reference** can inform estimates, but the photograph stays off the wall. Byway skips inferred building placements. The [survey queue](../../docs/building-survey.md) contains leads for review.
- Building height, trim and entrances can be estimates. Photographs preserve the signs, shadows and any foreground objects visible on the capture date. A shop may have changed since then.

The [context index](context.json) covers separate `context.geojson` files for mapped trees, street objects, building uses, colors and heights. Each file identifies the source and retrieval time. In Chartres, Byway matches heights from [IGN BD TOPO®](https://www.data.gouv.fr/datasets/bd-topo-r/) to overlapping footprints. This layer supplies no photographs.

## Publishing and reuse

Map geometry and derived map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Keep that attribution and provide access to the corresponding database when distributing derived map data. The photographic works have individual terms in each tile’s `sources.json`.

Byway crops, reprojects and lights the wall artwork. Each adapted texture retains its source license. Preserve titles, authors, source and license links and identify changes for CC BY and CC BY-SA. Share adaptations of CC BY-SA material under the same or a compatible license. CC0 denotes a public domain dedication. The Chartres panoramas by geovelo via Panoramax and the adapted IGN building data use [Etalab Open Licence 2.0](https://alliance.numerique.gouv.fr/licence-ouverte-open-licence/). Retain producer credits and source links with update information.

When sharing recordings or images, include the applicable credits or a working public link to them. A relative app path or stripped video metadata can leave viewers without the sources. A source credit implies no endorsement.

## Adding reviewed material

Prepare a local folder with JPEGs and two JSON files.

1. `footprints.json` contains Overpass JSON with `osm3s.timestamp_osm_base` and closed building ways including node IDs and geometry. For a multipolygon, include its parent relation with the outer way. The imported polygon uses the outer ring.
2. `facades.json` contains a `sources` object and a `facades` array. Each source needs a lowercase JPEG filename ending in `.jpg`, `title`, `author`, `date`, `license`, `licenseURL`, `sourceURL`, `photoURL`, pixel `size` as width and height, and the file’s `sha256`. Use `file` for the filename. Preserve the item `record` and `updated` date for Panoramax.
3. Each facade needs an `id`, source key in `source`, numeric OSM `way`, applicable `relation`, `name`, `levels`, metric `height`, hex `wallColor` and `trimColor`, `use`, `role` and location-specific `evidence` links. For textures, order `wall` endpoints left to right as seen from outside, each in longitude then latitude. Order `quad` pixels clockwise from top left, with y increasing downward. Use `projection` of `panorama` for spherical imagery. A partial edge also records `fullWall` and two fractions in `wallFraction`.

Run from the repository root. Importing replaces observations for each included way. Include all its walls and use a new source key and filename for replacement images.

```sh
node scripts/building-chunks.mjs /path/to/reviewed-folder "City, region"
node scripts/building-chunks.mjs
```

The first command imports and rebuilds the index. The second audits without writing. Use `node scripts/building-chunks.mjs --index` after direct tile edits. Inspect alignment and attribution before publishing. The checks verify file and geometry consistency, while identifying the building and confirming reuse rights require source review.

## Airport references

The [SFO facility tile](16/10488/25367/facilities.json) matches five existing OpenStreetMap records for the four terminal buildings and the Domestic Garage. Its second layer associates covered airport curb geometry with four mapped ways. Two photographs of domestic Arrivals by BrokenSphere from June 2009 guide the finish of the columns, ceiling and railings. Terminal signs identify mapped facilities. Their placement, current operations and the location of numbered doors have not been verified. The two original JPEGs are licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

## Repeating the review

1. [Drive a public corridor](../../data/field-drives/README.md) and record the route distance where the building is visible. Compare both oblique angles with source photographs. Check the entrance, footprint orientation and capture date. Record unresolved candidates in the [review queue](../../docs/building-survey.md).
2. Preserve the original media file and its source record. Add confirmed observations using the importer above. For a facility, store a separate `facilities.json` with the linked map IDs, bounding box, observations and source metadata. Keep review coordinates and private route endpoints out of public media and filenames.
3. To refresh mapped context, run `node scripts/street-context.mjs chartres` or substitute `ballarat`, `leadville`, `puebla`, `calgary`, `alfredton`, `hamilton` or `leicester`. This contacts Overpass and, for Chartres, IGN. Supply a second argument with a local folder containing the corresponding `<area>-build.json` and optional `chartres-ign.json` to work offline.
4. Run `node scripts/building-chunks.mjs --index` after reviewed changes, then `node scripts/building-chunks.mjs` to verify footprints, original image dimensions, hashes, license records and tile assignment. Run `npm test` and repeat the same drive. Include the updated index when shipping tiles.

## Street observations

The importer accepts an optional `curb` on a verified wall texture. It records the OSM road way, `orientation` of `parallel`, `evidence` of `photo` and a provenance note. A vehicle can appear only along that short wall, on the facing side of the matching road. Parking restrictions and geometric checks take precedence. The photographs in [Leadville](16/13418/24988/sources.json) and [Ballarat](16/58956/40155/sources.json) record past street conditions. They cannot establish current parking permission or occupancy.

Point features in the context layer have `kind` for street objects. Other point features are mapped trees. The simulator uses the same allowlist for fresh roadside data and the stored tiles. It omits unknown hydrant types, underground and restricted objects, and bicycle parking inside buildings. Missing support or insufficient space can also keep a mapped item out of a frame. [Model sources](../furniture/sources.html) describe the approximations.

The June 2026 [Chartres panoramas](16/33037/22659/sources.json) by geovelo via Panoramax show Le Khedive, Babylone and a dental practice. [Mission locale](16/33038/22660/sources.json) retains a foreground tree from the actual capture. The Babylone image covers a partial storefront. Its split along the mapped wall was estimated visually.

## Registering architectural details

For an observation with `use` set to `texture`, the optional `relief` object contains arrays of features. Measure each `box` as `[left, top, right, bottom]` from 0 to 1 in the rectified wall image, with y increasing downward. Preserve the left-to-right wall order even for a reversed map polygon. Retain only details you can locate in the cited image. An unannotated wall continues to use the existing photo projection.

| Array       | Meaning                                                                                                                                                                          | Allowed depth       |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| `openings`  | Non-overlapping `door` or `window` boxes. Optional `arch` is the rise as a fraction of opening height from 0 to 0.5.                                                             | 0.06–0.65 m inward  |
| `bands`     | A `sill`, `lintel`, `pier`, `cornice` or `sign` using the photographed face.                                                                                                     | 0.04–0.42 m outward |
| `awnings`   | Style `flat`, `slope`, `barrel` or `gable`. Set `filled` for a closed front. Optional gable `roof` gives the left and right peak positions and the fascia height within the box. | 0.38–1.10 m outward |
| `balconies` | A deck with a rail and ironwork. The box spans the photographed railing and floor.                                                                                               | 0.38–1.10 m outward |
| `steps`     | A flight of 2–14 steps with integer `count`. Depth covers the whole flight.                                                                                                      | 0.25–1.10 m outward |

The importer validates the numeric bounds and rejects overlapping openings. Optional `color` values use six-digit hex. Building depth cannot be recovered exactly from a single front image. These modeled dimensions are estimates within the existing 1.2 m road setback. On a low crop the renderer adjusts the façade’s vertical registration to keep canopies above head height. Some image occlusions and original shadows remain visible.

The street renderer samples one padded crop per image across all its walls, including adjacent properties. Full source images and the original source links remain in the tile. If the same photo becomes available at higher resolution, confirm the author, license, frame and orientation, update its dimensions and hash and rescale `quad` pixel coordinates. The normalized feature boxes stay unchanged only when the crop is identical. Never use a guessed replacement for a missing face.
