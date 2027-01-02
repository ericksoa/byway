# Whalers Cabin and Whalers Cove

**This is a simulated visit.** On January 1, 2027 at 4:21 p.m. Pacific, [California State Parks](https://www.parks.ca.gov/?page_id=571) reported Point Lobos State Natural Reserve closed because of severe weather. Check the live park notice before traveling. The route recreates ordinary visitor access. The same page described a $10 vehicle day-use fee, general vehicle length limit of 21 feet, and museum access subject to staffing.

## From Highway 1

The [1,060.8 m drive](../../data/corridors/point-lobos.json) begins on southbound [Cabrillo Highway](https://www.openstreetmap.org/way/37722769). At 238.4 m it turns right onto the [asphalt visitor road](https://www.openstreetmap.org/way/10464782). At 372.7 m it passes the mapped [fee booth](https://www.openstreetmap.org/node/1361253243). The gate is a routing and admission reference. Its architecture has not been reconstructed.

Stay on the visitor road at the fork. The first camera stop at 853.9 m looks back along the front of [Whalers Cabin and Whaling Station Museum](https://www.openstreetmap.org/way/214418282). The second at 1,042.2 m looks across [Whalers Cove](https://www.openstreetmap.org/node/369165918). The route ends at [node 1657741434](https://www.openstreetmap.org/node/1657741434) in the visitor parking area, before the short spur toward the water.

## Photo comparison

| Daderot, November 2013 | Byway, 853.9 m |
| --- | --- |
| ![Whalers Cabin, photographed from the northwest end of the front](point-lobos/cabin-daderot-2013.jpg) | ![Whalers Cabin seen from the visitor road, approaching the opposite gable](point-lobos/cabin-byway.jpg) |

The photos show a long, weathered plank facade with four windows. Short six-pane windows flank two taller twelve-pane sashes. The cabin has a low gable, courses of wooden shakes, a metal flue toward the left end, a marker at the steps and a group of bones beyond the door. The [2026 view](https://commons.wikimedia.org/wiki/File:2026_10_18_Point_Lobos_Whalers_Cabin.jpg) shows the door closed, which is how it appears here. No inscription is inferred from an unreadable plaque.

The [model](../../src/point-lobos.js) replaces the generic footprint and suppresses nearby inferred trees where the grove is rebuilt. The verge is uncurbed, with no inferred line of lamps. The simulator leaves synthetic through traffic on Highway 1 so the last stretch reads as a parking approach. Other visitors can drive there when the reserve is open.

## Alignment and measurement

The mapped rectangle is 11.67 by 4.25 m. We sampled the [2018 USGS laser survey](https://s3-us-west-2.amazonaws.com/usgs-lidar-public/CA_FEMA_Z4_B1_2018/ept.json) within 128 m east or west and 105 m north or south of 36.519032, −121.940459. The resulting 248,756 points include high tree crowns above the building.

Starting at the southeast corner, measure distance along the facade to the northwest and offset toward the road. A robust fit to 172 unclassified returns between 11.55 and 13.7 m puts the ridge at 13.42 m elevation. The ridge rises toward the middle at about 0.48 m per horizontal metre across the roof. Its alignment varies by 0.121 m toward the road per metre along the wall, a rotation of about 6.9°. The median absolute residual is 0.068 m. The cabin uses the measured proportions and sits on the local road terrain, so its absolute roof elevation can differ slightly. The median of 42 nearby ground returns within two metres of the facade was 9.52 m.

The road centerline stays fixed. All 33 edges match the direction of travel permitted by the stored OpenStreetMap ways. The [regression test](../../server/point-lobos.test.mjs) checks the displayed stops, lane clearance, finite geometry, through traffic and a conflicting road. In the actual browser camera, the renderer reported one cabin and seven cypresses. Individual trunk positions, siding colors, the stone markers and display pieces are estimates.

![Byway camera at 1,042.2 m looking across Whalers Cove](point-lobos/cove-byway.jpg)

## References and rights

- [Daderot, Whalers Cabin Museum, 2013](https://commons.wikimedia.org/wiki/File:Whalers_Cabin_Museum_-_Point_Lobos_State_Reserve_-_DSC07142.JPG), [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The photograph in the comparison is resized. The simulator uses original geometry.
- [Sean O’Flaherty, Whalers Cabin, circa 2005](https://commons.wikimedia.org/wiki/File:Whalers_Cabin.jpg), CC BY-SA 3.0. [Joyce Cory, 2015](https://commons.wikimedia.org/wiki/File:Whaler%27s_Cabin_Museum_-_Point_Lobos_State_Natural_Preserve_(24056082089).jpg), CC BY 2.0. [Everwest, October 2026](https://commons.wikimedia.org/wiki/File:2026_10_18_Point_Lobos_Whalers_Cabin.jpg), CC BY 4.0. Reference views for windows, cladding, door, trees and the placement of the exhibits.
- [Diliff, Whalers Cove, May 2013](https://commons.wikimedia.org/wiki/File:Whaler%27s_Cove,_Point_Lobos,_CA,_US_-_May_2013.jpg), CC BY-SA 3.0. Reference for the relation between the parking area and the water.
- Map services and data available from U.S. Geological Survey, National Geospatial Program. Map geometry © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. See [material credits](../../public/surface/PBR.md).
