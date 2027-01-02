# Northbound signs on the Redwood Highway

The [two drives](redwood-route.md) see the same San Rafael and Eureka gantry above US 101. They diverge at Exit 645 near Phillipsville. Simulated advance signs stay off the Golden Gate Bridge to keep them clear of suspension cables. Drivers who continue straight see eight more numbered interchanges before the two routes meet again.

![Byway renderings of the Marin gantry, Willits, Leggett, SR 36 and the legible line from the Alton mileage board.](redwood-signs.jpg)

## Following the evidence

[Caltrans](https://dot.ca.gov/programs/safety-programs/exit) publishes an [interchange directory for US 101](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/exit/202412-calnexus-us-101-a11y.pdf#page=2). The [comparison table](../../data/districts/redwood-signs.json) uses its December 20, 2024 northbound column on pages 2–7. Each entry identifies a map junction, a specific outgoing branch, the directory page and its installation status. Numbers come from directional map data. A matching directory entry can add a destination or a route shield. Proposed numbers, partial installations and facility references have distinct statuses. A directory match alone cannot establish which overhead signs stand today.

- Spencer Avenue, Sausalito, Lytton Springs Road, Independence Lane and Canyon Road stay unnumbered. The directory lists 443, 445A, 507, 509 and 512, but the road data gives no signed number. A directionless map tile cannot supply one.
- The directory distinguishes the existing 484 and 491 from the proposed 484A and 491A. The app keeps the existing numbers. At Airport Boulevard it retains the map's 495B despite the directory's 495. The wording of 439, 467 and 545 differs between sources. The table flags these cases and the sign faces follow the map.
- [Exit 685](https://www.openstreetmap.org/node/85786632) adds the SR 36 East shield from page 2. [The Willits turn](https://www.openstreetmap.org/node/87043412) follows [SR 20 west](https://www.openstreetmap.org/way/25359213) and stays unnumbered.
- On a shared two-way centerline, the direction of a departing one-way ramp helps distinguish opposite traffic. The parser rejects a turn back more than about 139° when passing a branch. It preserves a turn the route actually takes and observes explicit turn restrictions. The guard extends to fallback map tiles.

## Three photographic checks

All positions, panel sizes, supports, lettering and colors are estimates. [Guide placement](../../src/redwood-guides.js) uses the mapped approach, its direction and its endpoint. Starting further along US 101 or taking the scenic route changes the meter offsets. The positions below are measured from the public route origin.

| Site                                       | Reference and interpretation                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Marin, 14.084 km                           | [Fietsbel, February 22, 2008](https://commons.wikimedia.org/wiki/File:Ca-1_N_and_US_101_N_just_before_the_Ca-1_exits_the_US_101.JPG), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The US 101 shield precedes San Rafael and Eureka. Mill Valley and Stinson Beach precede a California 1 shield and a diagonal right arrow on the second panel. The historic pair shares a truss. The advance and split markers identify 445B.                                            |
| Leggett, 288.820 km                        | [Sarah Stierch, November 2022](https://commons.wikimedia.org/wiki/File:Exit_to_Fort_Bragg_Leggett_Drive_Thru_Tree_Rd_-_November_2022_-_Sarah_Stierch.jpg), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The reference shows a right arrow and four lines on two posts. The simulated northbound sign retains the line breaks and uses a **left** arrow based on the [westward branch of SR 1](https://www.openstreetmap.org/node/86990744). The northbound face is an inference. |
| Alton, 400.334 km or 405.760 km via CA 254 | [Adbar, April 10, 2013](https://commons.wikimedia.org/wiki/File:US_101_Alton.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The camera location was estimated retrospectively. Only **Fortuna 3** is legible enough for a distance. The other two lines are omitted.                                                                                                                                                                                                   |

The [distance-board generator](../../src/distance-boards.js) labels additional city and town distances as estimates in the source inspector. It measures along the drive to the point nearest the listed place. The smaller towns use map points within 2.3 km of the route. These do not trigger city arrivals. Estimates on US 101 stop at the CA 254 diversion, avoiding false through distances to Eureka.

## Reading the opposite carriageway

At San Rafael, the [northbound lanes](https://www.openstreetmap.org/way/1138362577) and [southbound lanes](https://www.openstreetmap.org/way/25025887) carry eleven lanes in total. Their mapped lines can be as close as 14.66 m. Centering both pavements on those lines would leave about 2.51 m per lane after allowing for the median and edge markings. This previously made the opposing pavement disappear.

The [carriageway fit](../../src/carriageways.js) retains the driven alignment, honors explicit widths, and eases estimated lane widths to a 2.95 m minimum at constrained pairs. At short conflicts between supported measurements it permits up to 2.6 m of outward correction to the opposite pavement. The largest correction observed at San Rafael was 2.42 m. This is a rendering estimate. It does not move the source map. Tests cover both San Rafael stretches and the narrower three-lane approaches near Novato.

The Eel River [northbound](https://www.openstreetmap.org/way/36983082) and [southbound](https://www.openstreetmap.org/way/36983046) bridge lines diverge by about 173 m. The two ends, road names, routes, directions and levels identify the pair. The bridges follow separate lines with different endpoints. The Golden Gate Bridge has its own six-lane deck model. In Eureka, northbound [Fifth Street](https://www.openstreetmap.org/way/10272807) and southbound [Fourth Street](https://www.openstreetmap.org/way/117809321) are separate streets a block apart. The generic freeway pairing check can flag both the Golden Gate and the downtown grid.

## Recheck both drives

These counts use the complete bundled road packets and one continuous [guide plan](../../src/guides.js) for each drive. Streaming a shorter window can change the spacing of generated signs. The second row counts map records with an agency match, including partial and proposed installations. The simulated advances, markers and estimates are separate from the photographic checks.

| Item                             | US 101 | Via CA 254 |
| -------------------------------- | -----: | ---------: |
| Mapped exit decisions            |    117 |        109 |
| Matched to Caltrans              |    111 |        103 |
| With displayed numbers           |    106 |         98 |
| Generated advance boards         |    271 |        247 |
| Generated markers at ramp splits |    105 |         97 |
| Route confirmation shields       |     83 |         74 |
| Estimated mileage boards         |     25 |         22 |

Run `node --test server/redwood-signs.test.mjs server/carriageways.test.mjs server/paired-width.test.mjs` to check the route choices, source matches, fallback tiles, estimated mileage, photographic locations and a short playback window at Leggett. The browser review sampled the three approaches at 14–16 m intervals. The sheet above shows original Byway artwork. The photographs remain with their authors.

Map features © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0 via [Geofabrik](https://download.geofabrik.de/north-america/us/california/norcal.html). City points from [GeoNames](https://www.geonames.org/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [freeway sign conventions](../freeway-signs.md) for layout and shape references. This is a sightseeing simulation. Field verification would be needed before proposing changes to the public map.
