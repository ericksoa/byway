# Carmel civic landmarks

The visitor lane at Carmel Mission shows both bell towers above the garden. The original Carmel loop passes about 200 m to the north, with buildings between the road and the Mission. The drive therefore uses the mapped one-way [visitor aisle](https://www.openstreetmap.org/way/289707338) on the Carmel Valley route for this view. The [Mission](https://carmelmission.org/) sets visitor and parking access.

[Slide between the photo and the 3D model in Byway](http://127.0.0.1:5173/survey/coast/index.html?compare=mission).

The left column shows the field reference, the middle shows a Byway inspection camera set up to compare that photograph, and the right shows the actual opening view from the vehicle. Only the right column represents a route stop. These are browser renders captured with the local terrain, road and vegetation layers active on January 1, 2027. Open any picture at full size to compare detail.

| Reference photo | Byway inspection | Byway driver |
| --- | --- | --- |
| [![Mission, photo by Burkhard Mücke](../../public/survey/coast/checks/mission-reference.jpg)](../../public/survey/coast/checks/mission-reference.jpg) | [![Mission facade comparison](../../public/survey/coast/checks/mission-inspection.jpg)](../../public/survey/coast/checks/mission-inspection.jpg) | [![Carmel Valley route at 1,354.6 m](carmel-district/mission-drive.jpg)](carmel-district/mission-drive.jpg) |
| [![Library, photo by btwashburn](../../public/survey/coast/checks/library-reference.jpg)](../../public/survey/coast/checks/library-reference.jpg) | [![Library entrance comparison](../../public/survey/coast/checks/library-inspection.jpg)](../../public/survey/coast/checks/library-inspection.jpg) | [![Carmel route at 285 m](carmel-district/library-drive.jpg)](carmel-district/library-drive.jpg) |
| [![Park, photo by Gregory Ford Henderson](../../public/survey/coast/checks/park-reference.jpg)](../../public/survey/coast/checks/park-reference.jpg) | [![Park lawn comparison](../../public/survey/coast/checks/park-inspection.jpg)](../../public/survey/coast/checks/park-inspection.jpg) | [![Carmel route at 27 m](carmel-district/park-drive.jpg)](carmel-district/park-drive.jpg) |

The reference files are unchanged Wikimedia Commons 960-pixel previews. They retain their own licenses, separate from the code. No photograph is used as an in-game texture.

- [Mission San Carlos Borromeo](https://commons.wikimedia.org/wiki/File:Pfarrkirche_der_Mission_San_Carlos_Borromeo_de_Carmelo_in_Carmel-by-the-Sea.JPG), Burkhard Mücke, September 18, 2015, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- [Harrison Memorial Library, Carmel](https://commons.wikimedia.org/wiki/File:Harrison_Memorial_Library,_Carmel.jpg), btwashburn, December 14, 2021, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
- [Devendorf Park main lawn area](https://commons.wikimedia.org/wiki/File:Devendorf_Park_main_lawn_area.jpg), Gregory Ford Henderson, March 17, 2022, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## What was measured

The [survey packet](../../data/districts/carmel-district.json) separates existing map features, laser measurements and USGS aerial links. Its three origins use latitude and longitude. Horizontal offsets are metres east and south. Each sampling window gives minimum east, minimum south, maximum east and maximum south.

[USGS 3DEP, California FEMA zone 4, block 1, 2018](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/CA_FEMA_Z4_B1_2018/ept.json) supplies the observations. For each site, use the Web Mercator coordinates of the origin and multiply horizontal offsets by the cosine of the origin latitude. Reverse the northing sign for south. Keep elevations in metres. The analysis read EPT depths 5 through 11, separated class 2 ground from class 1 unclassified returns, then checked roof profiles in sections against the [USGS aerial mosaic](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer). The packet stores counts, medians, 95th percentiles and maxima. An unclassified return might be a tree, roof or equipment. Reported sample precision does not establish survey accuracy.

| Observation | Laser evidence | Interpretation |
| --- | --- | --- |
| [Mission basilica](https://www.openstreetmap.org/way/1251791840) | Highest dome-area return 29.94 m near 36.5429028, −121.9200294. Median of 181 ground returns in the forecourt 12.96 m. | Observed rise about 17 m. A thin metal cross can sit above the highest return. |
| Mission nave | Main ridge 95th percentile 23.84 m and maximum 23.89 m. | The ridge rises about 10.9 m above the forecourt. The secondary tower is lower than the domed belfry. |
| [Harrison Memorial Library](https://www.openstreetmap.org/way/576570686) | One narrow strip across the gable yielded 65 returns, maximum 74.50 m. Median of 43 ground samples to the south 66.82 m. West wing ridge about 73.35 m. | Main gable rise about 7.7 m. A return over 81 m at the northeast corner is inconsistent with the roof sections and was excluded. |
| [Devendorf Park](https://www.openstreetmap.org/way/43538890) | Crown peaks reach 96.22 m on the west and 90.41 m on the east. Median of 817 ground returns on the central lawn 71.77 m. | High branches reach roughly 24 and 19 m over the lawn. The scan alone cannot place the trunks precisely. |

The USGS measurements can inform a mapper’s field review. The named buildings and paths already exist in OpenStreetMap. None of the heights above is a proposed automatic edit. Confirm current structures, the height reference at each entrance and the top of the Mission cross before tagging a total height. The [HALS CA-71 report](https://www.loc.gov/pictures/item/ca3925/) attributes its dimensions to Google Earth. No measurements from that document were used. Photo-derived ornament, estimated positions and render heights are separate from the federal laser observations.

## What the model interpolates

- **Mission.** The [historic buildings](https://www.openstreetmap.org/way/204510479), [Downie Museum](https://www.openstreetmap.org/way/204510506), [Bethlehem Chapel](https://www.openstreetmap.org/way/1498945560), [museum](https://www.openstreetmap.org/way/1498945561) and [Blessed Sacrament Chapel](https://www.openstreetmap.org/way/1498945562) remain separate mapped features. The renderer fits pitched roof strips along their principal axes. For the basilica it interpolates a dome through narrowing rings, cuts belfry arches, and places a stepped geometric quatrefoil above the oak doorway. A first rectangular museum approximation obscured the entrance. A transverse laser section located the inner roof edge and restored the court opening. Courtyard palms, window grilles and finishes are estimates. See MARELBU’s [bell tower](https://commons.wikimedia.org/wiki/File:Carmel_,_CA_USA_-_Mission_San_Carlos_Borromeo_-_panoramio_%2814%29.jpg) and [courtyard](https://commons.wikimedia.org/wiki/File:Carmel_,_CA_USA_-_Mission_San_Carlos_Borromeo_-_panoramio_%286%29.jpg), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).
- **Library.** The [library point](https://www.openstreetmap.org/node/368170803) and L-shaped outline anchor the main reading room, a second lower ridge and the side balcony. The three tall blue arches, wooden sign, sloped stair, agaves and railings follow the photo observations. The stair direction and lamp and garden locations are approximate. See Gregory Ford Henderson’s [window](https://commons.wikimedia.org/wiki/File:Harrison_Memorial_Library_front_window.jpg), [doorway](https://commons.wikimedia.org/wiki/File:Harrison_Memorial_Library_Front_View.jpg) and [side elevation](https://commons.wikimedia.org/wiki/File:Harrison_Memorial_Library_side_view.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- **Park.** [Three](https://www.openstreetmap.org/way/463182068) [mapped](https://www.openstreetmap.org/way/508456466) [walks](https://www.openstreetmap.org/way/1468611602) follow the terrain. The lawn clears inferred woodland while retaining mapped trees. Branches, bushes, rail-free paths, memorial stones and benches are interpretations. No unconfirmed inscriptions are drawn. See Gregory Ford Henderson’s [walkway](https://commons.wikimedia.org/wiki/File:Devendorf_Park_walkway.jpg), [memorial](https://commons.wikimedia.org/wiki/File:Carmel%27s_Servicemen_Memorial_at_Devendorf_Park.jpg) and [founder’s plaque](https://commons.wikimedia.org/wiki/File:J._Frank_Devendorf_bust_and_plaque.jpg), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## Camera checks and limits

The [camera file](carmel-district/cameras.json) contains local eye positions, rotations, fields of view and manually identified image points. A nearest-triangle check against the emitted meshes placed all 21 model points within 7.1 cm of a modeled surface. This checks the model coordinates only. It says nothing about real-world survey error. An approximate pinhole camera fit minimized squared projection errors with priors on position and lens. To compare the library entrance we constrained the camera to the stair side of a nearby canopy. The withheld points were excluded from the camera fit. These photographs also informed the model, so the figures measure consistency with the pictured elevations. Other views and hidden surfaces require separate observations.

| Photo | Camera fit | Held-out root-mean-square projection error |
| --- | --- | --- |
| Mission, 960 × 640 | 7 controls | 31.3 pixels across 6 checks. The rose center is about 10 pixels off. The high cross tip is about 63 pixels low. |
| Library, 960 × 720 | 5 controls | 15.7 pixels across 3 window checks. The largest discrepancy is about 20 pixels at the sill. |
| Park, 960 × 585 | Approximate position and bearing from the image location | Qualitative only. The model has denser overhead foliage, and part of the flag is hidden. |

To reproduce the projection, create a Three.js perspective camera from the stored vertical field of view and aspect ratio, set its local position and YXZ rotation, then project each local point. Convert normalized screen coordinates to pixels with the top-left origin. The error is the square root of the mean squared Euclidean distance to the corresponding source pixel. Seasonal foliage, sunlight, access and hidden walls remain uncertain.

[Renderer](../../src/carmel-district.js) · [Focused checks](../../server/carmel-district.test.mjs) · [© OpenStreetMap contributors, ODbL 1.0](https://www.openstreetmap.org/copyright) · [DM Serif Display font license](../../data/districts/DM-Serif-LICENSE.txt)
