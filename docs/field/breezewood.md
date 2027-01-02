# Breezewood, Pennsylvania

[Start at the strip at 8 p.m.](http://127.0.0.1:5173/?drive=breezewood&stop=the-strip&hour=20&view=3d) · [See it from the other end](http://127.0.0.1:5173/?drive=breezewood-east&stop=the-strip-westbound&hour=20&view=3d) · [Daytime approach](http://127.0.0.1:5173/?drive=breezewood&stop=the-strip&hour=14&view=3d)

![The pylons above Lincoln Highway after dark in Byway](breezewood/skyline.webp)

Watch the guide signs as the car heads toward Pittsburgh. For several blocks, I-70 west and US 30 east share pavement. The reverse drive follows the Baltimore and Washington signs. The two itineraries include 12 scenic starts and follow separate directed map edges. The simulator uses the same survey for custom trips through the area. Check current conditions and toll instructions before traveling.

| From the road | What the survey changed |
| --- | --- |
| [![Daylight down the strip](breezewood/day.webp)](breezewood-signs.md) | The tall pylons appear close together from an elevated, long-lens camera. In the driver view the same signs open out to either side. We checked the skyline against photographs taken from both approaches. |
| [![Overhead sign toward the Turnpike](breezewood/east.webp)](breezewood-roads.md) | Two overhead trusses follow laser cross-sections and photographed arrows. The street allows driveways and signalized turns. We removed continuous simulated freeway barriers there. |
| [![West approach at night](breezewood/west.webp)](breezewood-signs.md) | On 21 sign towers the painted faces light up with the clock. Dark ink, blank price digits and the support posts stay distinct. Real fuel prices are not simulated. |
| [![The motor lodge wing and the entrance to Sheetz](breezewood/sheetz.webp)](breezewood-buildings.md) | The gas canopies have open pump aisles, fixtures and colored edges. The native renderer places downlights at the actual modeled lamps. Windows, lit faces and the rolling weather in the episode are artistic interpretations. |
| [![Former diner](breezewood/diner.webp)](breezewood-buildings.md) | The former Classic American Diner has a silver barrel entrance. The film’s waitress June and her story are fictional. The old restaurant is shown closed. |
| [![The car at the lights](breezewood/lights.webp)](breezewood-roads.md) | Street lights pick up the car and wet pavement. The film adds a disco ball, a truck and a rain squall for the comedy. Those props are excluded from both mapping projects. |

## Finding and checking the buildings

We assembled the strip from the [December 31, 2026 Pennsylvania extract](https://download.geofabrik.de/north-america/us/pennsylvania.html), [National Map aerial imagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer), the [2019 USGS point cloud](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/PA_Northcentral_B1_2019/ept.json) and dated ground photographs. See the [building study](breezewood-buildings.md), [pylon observations](breezewood-signs.md) and [road evidence](breezewood-roads.md). Older photos are useful for silhouettes. They cannot establish who occupies a site today.

Byway retains 103 mapped building and canopy outlines, including 11 open roofs. A first pass found 92. Reading untagged outer ways of simple building relations recovered both roofs at Sac’s. Including nine independently tagged roof ways brought the total to 103. **39 sites** have extra detail, comprising 21 individually designed structures and another 18 fitted roof meshes. The counts include separate wings and pump islands.

For the second group we sampled 2,887,304 observations in 90 lidar tiles across the strip. Within each outline we excluded a 75 cm rim, sorted surface returns by location and reserved every fifth point. A median of seven nearby training returns estimates the height of each eave and interior vertex. We triangulate the uneven roof, discard triangles outside the footprint, and compare the fitted surface with the reserved points. The 18 models retained 7,205 checks. Their per-roof median absolute differences ranged from about 1 to 22 cm. Both sets of observations come from the same 2019 survey. That result measures consistency with the scan, not present-day height accuracy.

[Ben Schumin’s 2006 photograph of the guest building](https://commons.wikimedia.org/wiki/File:Guest_building_at_Days_Inn_in_Breezewood_(50999140417).png) informed the two-level galleries, paired blue doors, pale posts, railings and turquoise landing edges. The photograph does not identify each wing. Bay spacing, porch furniture, closures and trim remain estimates. Roof colors are sampled only when the overhead image passes the patch consistency check. The remaining buildings use general scenery.

## Checks and contributions

- We checked a full statute mile on either side of both routes in UTM zone 17N. All of that area lies in the [155 selected cells](../../data/corridors/breezewood-area.json), about 34 km² including edge cells. The data cover 265 vehicle ways, 32 named public places, 30,176 estimated canopy peaks and 24 mapped trees. All 18,074 shared terrain elevations agreed.
- The first review found 17 positions where the opposite highway was not matched. The [corrections](breezewood-roads.md#opposing-lanes) were checked on both full drives with outside requests blocked. The repeat pass sampled 392 positions, saved 235 views and eight motion clips, and reported no automated flags or errors. This does not check every sightline.
- The [OpenCities contribution](https://github.com/william-wei-zhu/opencities/pull/2153) has its own area and format. It includes 85 buildings, 84 with laser measurements, 17 individually modeled buildings, ten pump canopies and 21 freestanding signs. See the [five-stop tour](open-cities/breezewood.jpg) and [street and forecourt views](open-cities/breezewood-forecourts.jpg). OpenCities previews retain the project's on-screen credits.
- [OpenStreetMap review packet](breezewood-osm.md) documents the cashless toll conversion, uncertain business labels and why two apparently missing roofs are already mapped. No OSM changeset or automated transfer is included.

## Rebuild the local scenery

Begin with the [road rebuild](breezewood-roads.md#rebuild-and-verify). Use the same working folder and dated extract. Add laspy and lazrs to that Python environment. The examples below use Bash or Zsh. The source services may return newer data on later runs.

```sh
routes=(data/corridors/breezewood.json data/corridors/breezewood-east.json)
python3 -B "$base/pacific.py" "$work/land" "$work/terrain" "${routes[@]}" --area "$area" --fetch
python3 -B "$base/plant_sources.py" "$work/land" "$work/terrain" --bounds=-78.33,39.93,-78.17,40.07
python3 -B "$base/coast_forest.py" "$work/land" "$work/terrain" "$work/trees" --national-only
python3 -B "$base/amenities.py" "$area" "$work/places.json" "$PA_PBF"
python3 -B "$base/breezewood-land.py" "$PA_PBF" "$area" "$work/land" "$work/extra" "$work/packed" "${routes[@]}" --fetch
python3 -B "$base/carmel_lidar.py" "$work/land" "$work/cloud" "$work/land/window.geojson" --collection PA_Northcentral_B1_2019 --fetch
python3 -B "$base/roof_fit.py" "$work/land" "$work/cloud" "$work/roofs.json"
python3 -B "$base/offline_pack.py" "$work/land" "$work/trees" "$work/extra" "$work/packed" --fetch --details "$work/places.json" --roofs "$work/roofs.json" --colors
python3 -B "$base/photographs.py" "$work/land" "$work/packed" --region breezewood
python3 -B "$base/breezewood-scan.py" "$work/cloud" --fetch
python3 -B "$base/breezewood-roofs.py" "$work/land" "$work/cloud/strip.npy" "$work/detailed.json"
```

Keep other regional catalog entries when installing staged packets. The detailed roof compiler reads the installed z12 landscape packets. Compare the new scan with the [published mesh record](../../data/districts/breezewood-roofs.json) before replacing any data. The [imagery manifest](../../public/geography/12/breezewood-photos.json) records source and output checksums.

Map and derived geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Map services and data available from U.S. Geological Survey, National Geospatial Program. USGS 3DEP lidar and USDA / USGS contiguous US orthoimagery are public domain. The [High Resolution Canopy Height Maps](https://registry.opendata.aws/dataforgood-fb-forests/) are by Meta and World Resources Institute, 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Source imagery for canopy height maps © 2016 Maxar. Byway derived cover estimates and canopy peaks. Vegetation communities use [LANDFIRE 2024 EVT](https://lfps.usgs.gov/arcgis/rest/services/Landfire_LF2024/LF2024_EVT_CONUS/ImageServer). The models use [lettering and material credits](breezewood-buildings.md) and [Car Concept](../../public/vehicle/credits.html). Photographs are credited at their linked sources. No submitted reference photo is included.
