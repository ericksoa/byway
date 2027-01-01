# Bixby Creek Bridge

[State Route 1 at Bixby Creek](https://www.openstreetmap.org/way/120270844) bends on both approaches. The mapped way is about 248 m long. The bridge occupies only the central 217.6 m. The profile runs from the north end of the way toward Big Sur, in either direction of driving.

## Survey

The [Federal Highway Administration 2025 California bridge inventory](https://www.fhwa.dot.gov/bridge/nbi/2025/delimited/CA25.txt) identifies the structure as 44 0019 at 05-MON-001-59.37. Its recorded length is 217.6 m with one 100.6 m main span, nine approach spans, 7.3 m of roadway and 8.4 m of total deck width. Each curb is listed at 0.2 m. The model uses these inventory dimensions. Some historical accounts describe a 360-foot arch. That figure exceeds the federal inventory’s maximum span, so the open span here follows the inventory.

The [2018 USGS laser survey](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_FEMA_Z4_B1_2018/ept.json) includes 3,546 classified deck returns within 116 m east or west and 210 m north or south of 36.37147, −121.90197. Project the returns to the nearest segment of the mapped road, group by 5 m of distance along it, and estimate the center of each group from its transverse limits. Fitting the center returns gives a southbound grade of −1.94% and an elevation of 82.58 m at 140 m. The model uses the measured grade and keeps the existing map centerline. Aerial and laser locations differ from that line by up to roughly 8 m on the north bend.

A fit to 546 points under the deck gives the profile of the open arch. The top of the rib lies about 3.2 m below the deck at the crown and 39–40 m below it at the towers. The renderer places the concrete piers and paired ribs below the roadway, then follows the same pavement sections for the balustrades. Each rail panel splits where the pavement changes direction. This prevents a long chord from cutting into the travel lane. Both directions share a single physical structure.

The [USGS aerial](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?bbox=-121.9047,36.3694,-121.8997,36.3737&bboxSR=4326&imageSR=4326&adjustAspectRatio=false&size=896,957&format=jpg&f=image) shows the turnout, exposed cliffs and the bend in the mouth of [Bixby Creek](https://www.openstreetmap.org/way/73186540). The stream follows the terrain mesh. Its width and the sand bars are estimates and will vary seasonally.

## Photographic references

- [Jav72, drone view, February 2025](https://commons.wikimedia.org/wiki/File:Bixby_Bridge_Big_Sur_drone.jpg), CC BY-SA 4.0. Five free piers on the longer approach, two on the shorter one, the two tower tops and the open spandrels.
- [John Dillenbeck, July 2024](https://commons.wikimedia.org/wiki/File:Bixby_Creek_Bridge_July_2024.jpg), CC0, and [Johnwayne Stroud, August 2012](https://commons.wikimedia.org/wiki/File:Beneath_The_Bixby_Canyon_Bridge_-_panoramio.jpg), CC BY-SA 3.0. Paired arch ribs, pier ties and openings in the towers.
- [King of Hearts, May 2011](https://commons.wikimedia.org/wiki/File:Bixby_Creek_Bridge_May_2011_003.jpg), CC BY-SA 4.0. The sign at the north turnout reads “HISTORIC BRIDGE / BIXBY BRIDGE / 1932”. The photograph also shows narrow openings with rounded heads below the rail, a curved end block and three amber reflectors. Its precise post position, the slot count and the concrete colors are estimated. The photo establishes the sign in 2011.
- [Diliff, May 2013](https://commons.wikimedia.org/wiki/File:Bixby_Creek_Bridge,_California,_USA_-_May_2013.jpg), CC BY-SA 3.0. Abutment, railing profile and approach curvature.

## Elsewhere on the highway

Where only a terrain raster is available, the road profile estimates bridge ends from up to five road samples between 12 and 44 m beyond each abutment. Short, steep height changes that the surrounding grade does not support are smoothed on through highways. Fitted shoulders meet the ground and retain the mapped centerline. Those elevations are estimates. The measured Bixby deck takes precedence.

Sources checked January 1, 2027. Original geometry with map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Lettering from [Overpass](../../data/districts/Overpass-LICENSE.txt), SIL Open Font License 1.1. The photographs are visual references and are not embedded.
