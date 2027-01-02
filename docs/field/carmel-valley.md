# From Carmel Mission to Carmel Valley Village

[Open the drive](http://127.0.0.1:5173/?drive=carmel-valley&view=3d). Choose **Carmel Valley Village** for this view at 21.280 km. The camera stays on West Carmel Valley Road and looks toward the public library across the parking lot.

![Byway’s library view from West Carmel Valley Road](carmel-valley/driver.webp)

## What the photographs changed

The [Friends of the Carmel Valley Library](https://focvl.org/) published a straight-on [entrance photograph in the Summer 2020 issue of Open Book, page 1](https://focvl.org/wp-content/uploads/2024/08/Newsletter-Vol21-No1-Summer-2020.pdf#page=1). It shows the rising fascia with the number 65, irregular stone courses, floodlights, a recessed entry, a planted bed and an accessible parking placard. The first model had a uniform wall and a flat strip of planting. Comparing both views led to another pass on the mortar joints, raised eave and front signs.

![Byway courtyard inspection from an estimated position matching the 2020 photograph](carmel-valley/courtyard.webp)

The [Fall 2024 issue, page 2](https://focvl.org/wp-content/uploads/2024/11/Fall-2024-Newsletter-Vol25No2.pdf#page=2), credits Signs by Van with restoring three signs and replacing two. Its photographs distinguish the hanging metal panel from the earlier post sign. The model recreates the permanent sign and leaves off the changing hours and event boards. The inspection camera below stands by the sidewalk. Its position and the post’s exact offset are estimates.

![Byway’s interpretation of the hanging library sign](carmel-valley/sign.webp)

The Friends’ photographs are linked as references. All three images here are original Byway renders. The [3D geometry](../../src/valley-landmarks.js) uses the shared [DM Serif Display lettering](../../data/districts/DM-Serif-LICENSE.txt). Materials, door positions, planting, small hardware and letter spacing are inferred. The rendered backdrop has fewer trees than the photograph. The asphalt apron, cobbled strip, utility pole and neighboring shops still need closer photo matching.

## Checking the library dimensions

The [mapped library](https://www.openstreetmap.org/way/624031801) has 12 corners and an approximate footprint of 528 m². The street-facing wing is 8.24 m wide. The entrance sits about 6 m behind its front wall. The [USGS aerial](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export?bbox=-121.73549597,36.48012423,-121.73426703,36.48111237&bboxSR=4326&imageSR=3857&size=880,880&adjustAspectRatio=false&format=jpg&f=image) helps locate the parking apron and roof volumes. The [USGS FEMA point cloud](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/CA_FEMA_Z4_B1_2018/ept.json) independently supplies height information that the facade photograph cannot show.

1. We sampled 173,742 returns within 75 m east and west and 77 m north and south of 36.4806183, −121.7348815. In a band 0.35–2 m outside the footprint, 522 ground returns had a median elevation of 122.07 m.
2. From the western corner we measured east along the facade and inward perpendicular to it. The high ridge over the rear wing spans a sample window 11.5–20.9 m along and 17.7–18.65 m inward. Its 48 non-ground returns had a median of 127.955 m. That suggests an overall height near 5.9 m above the surrounding ground.
3. After adjusting the shed pitch and the rear roof, the integrated model’s highest roof vertex was 127.966 m. We intersected the modeled roof triangles vertically above 2,610 non-ground returns higher than 123 m and at least 0.4 m inside the footprint. Absolute differences were 0.095 m at the median and 0.648 m at the 90th percentile. These measure the fit to the same survey used for modeling. The data include some canopy and do not establish centimetre-level field accuracy.

## The road and the visitor stop

The [26.799 km route](../../data/corridors/carmel-valley.json) begins at the exact final vertex of the [Carmel loop](../../data/corridors/carmel.json). It follows Junipero and Rio Road, turns onto Lasuen Drive, and visits [Carmel Mission](https://carmelmission.org/) at 1.355 km.

This visit uses the [one-way aisle](https://www.openstreetmap.org/way/289707338) from Lasuen toward Rio in a [customer parking area](https://www.openstreetmap.org/way/204510605). The [Mission’s visitor map](https://carmelmission.org/map-and-guide/) marks parking outside the visitor entrance. This is a simulated visitor stop. Actual entry depends on the Mission’s posted hours and restrictions. The map grants no general through access.

Back on Rio Road the car turns north briefly on Highway 1 and joins Carmel Valley Road at 2.826 km. It passes the [Rancho Cañada area](https://www.mprpd.org/palo-corona-regional-park) and Robinson Canyon Road. At 16.655 km the camera faces the [Garland Ranch Regional Park](https://www.mprpd.org/garland-ranch-regional-park) visitor center from the highway. The last stops include [Carmel Valley Community Park](https://www.openstreetmap.org/way/560204293), the library, Village Drive and Via Los Tulares. The drive ends at [node 89822664](https://www.openstreetmap.org/node/89822664), the last mapped vertex before the road leaves the village census area heading east.

The [automated drive check](../../server/carmel-valley.test.mjs) verified all 1,121 edges against the directed road inventory with network access disabled. The lookup includes 45 road sections and eight camera stops. Travel time is estimated from speed tags and road classes. Road and building data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0, via the December 31, 2026 [Geofabrik Northern California extract](https://download.geofabrik.de/north-america/us/california/norcal.html).

## Which boundaries count

The area survey uses three distinct public boundaries. Areas are measured in California Albers, EPSG:3310, and include water. The sources were checked January 1, 2027.

| Area                      | Measured area | Source and purpose                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Carmel-by-the-Sea         |     2.749 km² | [US Census TIGERweb incorporated place 0611250](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query?f=geojson&where=GEOID%3D%270611250%27&outFields=GEOID%2CNAME&outSR=4326) defines the city. The [county LAFCO city limits](https://maps.co.monterey.ca.us/server/rest/services/LAFCO/City_Limits/FeatureServer) give 2.752 km² as a cross-check. |
| Carmel Valley Master Plan |   108.372 km² | [County of Monterey Planning Areas](https://maps.co.monterey.ca.us/server/rest/services/Planning/County_Planning_Areas/FeatureServer/1) object 11, plan 12. The separate coastal Carmel Land Use Plan is excluded.                                                                                                                                                                                           |
| Carmel Valley Village     |    49.673 km² | [US Census TIGERweb census-designated place 0611324](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/5/query?f=geojson&where=GEOID%3D%270611324%27&outFields=GEOID%2CNAME&outSR=4326) includes the village’s eastern end.                                                                                                                               |

The master plan covers about 71.7% of the village census area. Their union with the city measures **125.161 km²**. A further 1.072 km of the driven centerline lies outside those shapes, mostly around Rio Road and Highway 1. Byway keeps the road corridor there as well. The town, plan and census boundaries describe different areas and are not interchangeable.

US Census Bureau TIGERweb supplies federal public-domain geographic data. The County of Monterey provides its own [planning layer and GIS disclaimer](https://www.arcgis.com/home/item.html?id=d033fbb1035f4d4992fa74ff7d5d1c5c) as-is. We used it to select the area for processing. Raw county files, point clouds and third-party photographs stay outside the source tree.
