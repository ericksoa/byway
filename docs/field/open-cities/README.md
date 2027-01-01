# Repeat a district review

Byway uses [OpenCities](https://opencities.dev/) for its 3D city maps. These two projects can share measurements while keeping their own formats. The OpenCities examples below use shape sections. The Byway driver views also use photographed wall surfaces. Dates and usage terms stay with the source records.

## Work one tile at a time

1. If you don’t have [public road review files](../districts.md), create the drive inventory and render the district once. The queue needs `plan.json`, `coverage.json`, the individual drive reports and the saved images. It checks that the review is for the requested district.
2. Run the commands below from Byway. Each queue needs an empty output directory. You can use `--review PATH` if your road review is elsewhere.
3. Give each available coding agent a different job from `index.json`. A job owns one map tile and lists the OSM way IDs and suggested local result file. Use this prompt with the paths from the job.

> Review only the walls in the assigned GeoJSON file. Check each saved driver view against recent, openly licensed street photos and the mapped footprint. Check the side of the building, capture date, author, license, evidence URL and any mismatch. An indoor map point cannot verify a tenant or a wall. Write your findings and any proposed photo crops to your assigned result folder. Leave uncertain matches for another visit and keep the shared catalogs unchanged.

4. A single reviewer checks the proposed [building packets](../../../public/geography/README.md), imports accepted walls and rebuilds the index. Replay the same roads and distances. Check the approach, the opposite direction where legal, occlusion and the parts of the building without photography. Save one commit per edited geographic tile.
5. Run the queue again with `--previous`. The comparison reports added candidates, remaining candidates, footprints with newly accepted coverage and other removals. It tracks buildings. A photo of one wall does not imply full coverage of the property.
6. Stop repeating the same photo search when it returns only the same sources. Record the missing angle or date. Look again when new imagery arrives, or use the next pass to improve a separate layer like terrain or crossings.

```sh
node scripts/district-queue.mjs --area troutdale --out previews/pass-1/troutdale
node scripts/district-queue.mjs --area russian-hill --out previews/pass-1/russian-hill

# After importing reviewed changes
node scripts/district-queue.mjs --area troutdale --out previews/pass-2/troutdale --previous previews/pass-1/troutdale
node scripts/district-queue.mjs --area russian-hill --out previews/pass-2/russian-hill --previous previews/pass-1/russian-hill
```

These commands generate work files. They don’t start external agents, spend voice credits, upload photos or open pull requests.

## What the next pass found

The first queue examined 2,620 saved road views. It proposed 71 buildings in 18 tile jobs. An unchanged replay generated identical jobs. After a second pass 12 leads remained in Troutdale and 58 in Russian Hill, across 17 tiles. This is a conservative queue for visible commercial and civic properties. Buildings with unresolved conflicting listings or no public-use evidence stay out of it.

The actual gain was **14 wall sections across seven buildings**. One came from a queued footprint. A separate neighborhood search found six additional waterfront buildings. In particular, the menu at Sugarpine is on a short return around the corner from the first camera's view. The queue ranks places to investigate. It can't decide which side an image belongs on.

### Byway comparisons

Earlier views are on the left. Nine licensed photographs supplied the new details. The camera and traffic tracks matched across the eight test routes. An additional check of the museum and drive-in replaced unrelated generic storefronts on unphotographed walls with estimates based on the observed levels, colors and trim. Those surfaces remain approximate.

![Sugarpine Drive-In, with the photographed service window on the corner](sugarpine.jpg)

![San Francisco Maritime Museum, with a photographed entrance](polk.jpg)

![Street detail near the waterfront](beach.jpg)

![The neighboring rowing clubs](clubs.jpg)

![Jefferson Street near Hyde](jefferson.jpg)

### OpenCities comparisons

These captures show the OpenCities viewer running the proposed map files locally. The three San Francisco buildings retain their full public footprints. Reference photos informed the shapes and colors, without embedding photographs, signs or logos in the building models.

![Galileo Gymnasium and the Chocolate and Cocoa Buildings before and after](san-francisco.jpg)

The Troutdale map’s square includes surrounding areas. Edgefield, the depot, Harlow House, Reynolds High School and the airport control tower are the five tour stops. The Barn Exhibit Hall also has a detailed model.

![Troutdale in the OpenCities viewer](troutdale.jpg)

### Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [OpenCities](https://opencities.dev/), ODbL 1.0. See [the district data and vehicle credits](../districts.md) and [OpenCities attribution](https://github.com/william-wei-zhu/opencities/blob/main/ATTRIBUTION.md). Source imagery for the Byway walls comes from Wikimedia Commons. The images were cropped, corrected for perspective, projected and relit. The adaptations keep their original licenses.

- [Sugarpine Drive-In](../../../public/geography/16/10489/23435/sources.json) by Another Believer, CC BY-SA 4.0.
- [The Power House, Maritime Museum, Buena Vista Cafe and rowing clubs](../../../public/geography/16/10481/25323/sources.json) by Kingofthedead, Almonroth, The wub, BriefEdits and Neal Mueller, CC BY-SA 3.0 or 4.0 as recorded per photo.
- [Haslett Warehouse visitor center](../../../public/geography/16/10482/25323/sources.json) by Clyde Charles Brown, CC BY-SA 4.0.
