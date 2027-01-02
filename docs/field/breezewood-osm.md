# Breezewood observations for OpenStreetMap

**Check the two I-70 toll nodes first.** Both still describe cash payment at the plaza. The Pennsylvania Turnpike Commission ended roadside cash collection in 2020. The Commission separately announced that toll collection west of Reading would move to open-road gantries on **January 3, 2027 at 12:01 a.m. Eastern**. The location of collection may change before these observations are reviewed.

We checked live OpenStreetMap objects on January 2, 2027 UTC, before the announced switch. The [seven review records](../../data/field/osm/breezewood/review.json) include versions, relevant tags, neighbors, history and source links. No changeset, edit, note or community message has been submitted to OSM. The inspection links open existing objects without supplying tags.

## Which toll points still collect payment?

| Direction | Toll node | Connected road and route |
| --- | --- | --- |
| I-70 east toward US 30 | [6056247678 v1](https://www.openstreetmap.org/node/6056247678) · [Inspect in iD](https://www.openstreetmap.org/edit?editor=id&node=6056247678#map=19/39.9895733/-78.2522221) | [Way 643584397 v8](https://www.openstreetmap.org/way/643584397), [eastbound route 6896529](https://www.openstreetmap.org/relation/6896529) |
| I-70 west onto the turnpike | [6056247679 v1](https://www.openstreetmap.org/node/6056247679) · [Inspect in iD](https://www.openstreetmap.org/edit?editor=id&node=6056247679#map=19/39.9898609/-78.2523637) | [Way 643584394 v7](https://www.openstreetmap.org/way/643584394), [westbound route 943212](https://www.openstreetmap.org/relation/943212) |

The [Commission’s payment guidance](https://www.paturnpike.com/all-electronic-tolling) identifies E-ZPass and Toll By Plate as the two options. A driver can use a credit card to settle a later invoice. That does not establish card acceptance on the road. The [December 29, 2026 announcement](https://www.paturnpike.com/media-center/news-and-media/details/2026/12/29/pa-turnpike-commission-ready-to-launch-open-road-tolling-statewide) distinguishes the 2020 transition from the subsequent change of equipment and locations. It also says reconstruction west of Reading will continue through 2028. A surviving roof alone cannot establish an active collection point.

1. Recheck [the rollout](https://www.paturnpike.com/all-electronic-tolling/open-road-tolling), both directions, any new gantries between interchanges and current mapping. The [plaza outline 643584400 v3](https://www.openstreetmap.org/way/643584400) carries both `building=yes` and `barrier=toll_booth`. Its shared boundary with the [office](https://www.openstreetmap.org/way/643584399) also matters. Review these alongside the two distinct nodes.
2. **Only if a node still marks active collection here**, independently confirm the [payment attributes](https://wiki.openstreetmap.org/wiki/Key:payment:*). Both nodes have `payment:cash=yes`, `payment:credit_cards=yes` and `payment:license_plate=no`. For an active point accepting only E-ZPass and plate billing, consider `payment:cash=no`, `payment:credit_cards=no` and `payment:license_plate=yes`. The existing `payment:e_zpass=yes` and `payment:debit_cards=no` are consistent with that case.
3. **If collection has moved**, set those payment suggestions aside. Review the actual state of each [toll booth](https://wiki.openstreetmap.org/wiki/Tag:barrier%3Dtoll_booth) and [gantry](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dtoll_gantry) with local mappers. Avoid moving shared geometry, guessing gantry coordinates, duplicating a collection point or removing the roads’ `toll=yes` solely because the plaza ceased charging.

## Two roofs that looked missing

A first pass through individually tagged ways missed both forecourt roofs at Sac’s. **OpenStreetMap already represents them** in [Shell multipolygon 13196451 v4](https://www.openstreetmap.org/relation/13196451). The relation carries `building=roof` and `amenity=fuel`. The two outer ways have no individual tags. Each points back to that same relation. Keep both rings, the [separate store](https://www.openstreetmap.org/way/606860403), [driveway](https://www.openstreetmap.org/way/1043861022) and [retail area](https://www.openstreetmap.org/way/1473400738). **Do not add duplicate roofs or a second fuel amenity.**

![USGS plan views showing the two existing Shell canopy outlines and the toll plaza with two separate toll nodes](../../data/field/osm/breezewood/canopies.png)

The [measurement windows](../../data/field/osm/breezewood/measurements.json) contain the origins, sampling bounds, plane elevations, sample counts and method. USGS points alone determined the dimensions and heights. We compared the resulting surfaces with current OSM geometry afterward.

| Surface | Estimated span | Points used for fit | Separate check points in wider band | Median rise above nearby ground |
| --- | ---: | ---: | ---: | ---: |
| [East canopy, way 167177330 v4](https://www.openstreetmap.org/way/167177330) | 30.27 × 8.51 m | 552 | 109 of 112 | 5.29 m |
| [West canopy, way 314618541 v4](https://www.openstreetmap.org/way/314618541) | 26.87 × 7.80 m | 438 | 94 of 94 | 5.26 m |
| [Historical toll roof](https://www.openstreetmap.org/way/643584400) | 70.41 × 19.77 m | 2,901 | 674 of 701 | 6.23 m |

The estimated canopy rectangles contain 98.2% and 100% of their respective mapped outer areas. Their centers fall within 0.50 m and 0.27 m of the mapped centroids. The estimated toll roof contains both toll nodes. The current plaza outline covers 78.4% of that estimate. Differences may include overhangs, survey dates and the geometry each mapper chose to represent.

We fit the plan rectangles to connected groups of class 1 returns at depth 11 in the [USGS point cloud](https://usgs-lidar-public.s3.us-west-2.amazonaws.com/PA_Northcentral_B1_2019/ept.json). The checks used other returns at coarser levels inside those rectangles and a height interval expanded by one metre above and below. The samples come from the same collection. The table describes the upper roof surface relative to the median of nearby ground returns. It cannot establish vehicle clearance, a legal height limit, a property boundary or current operations. No height edit is proposed.

## Three businesses to check in person

| Existing object | What the evidence says | Decision |
| --- | --- | --- |
| [Travelers’ Oasis forecourt 314618547 v8](https://www.openstreetmap.org/way/314618547) · [Inspect](https://www.openstreetmap.org/edit?editor=id&way=314618547#map=19/39.9989681/-78.2355535) | A [January 2024 photograph](https://commons.wikimedia.org/wiki/File:Breezewood_Pennsylvania_As_Seen_From_Inside_a_Car.jpg) shows Mobil with Dunkin’ and pizza signs. [Shell’s city list](https://find.shell.com/us/fuel/locations/pennsylvania/breezewood/en_US) only returned [121 N Breezewood Road](https://find.shell.com/us/fuel/10071575-121-n-breezewood-rd/en_US), the Sac’s site, also facility 05-03169. The state tank inventory still uses Shell in facility 05-12225’s name at 16520 Lincoln Highway. | Verify fuel branding at the pumps and road sign. Keep the [store](https://www.openstreetmap.org/node/12321282642) and [Dunkin’](https://www.openstreetmap.org/node/6874561288) separate. Hold the rebrand until the conflict is resolved. |
| [Taco Bell listing 153005958 v4](https://www.openstreetmap.org/way/153005958) · [Inspect](https://www.openstreetmap.org/edit?editor=id&way=153005958#map=19/39.9998583/-78.2358133) | The same photograph shows Breezewood Quick Stop on a former bell-shaped panel. [Taco Bell’s Pennsylvania list](https://locations.tacobell.com/pa.html) omitted Breezewood. State facility 05-06685 records Marathon nearby. | Check which building the panel serves. The [neighboring store](https://www.openstreetmap.org/way/314618549) and [Marathon forecourt](https://www.openstreetmap.org/way/314618546) are separate objects. A new panel does not prove who occupies the restaurant. |
| [Former Hardee’s 151505186 v9](https://www.openstreetmap.org/way/151505186) · [Inspect](https://www.openstreetmap.org/edit?editor=id&way=151505186#map=19/39.9997158/-78.2401814) | The map combines abandoned and demolished-building attributes with a current fast-food amenity. An existing note mentions a fire. [Hardee’s Pennsylvania directory](https://locations.hardees.com/pa/) omitted Breezewood. | Verify what remains and who operates there. Directory absence cannot establish demolition or the date of a change. |

**Keep the existing [Sunoco forecourt 314618548 v7](https://www.openstreetmap.org/way/314618548).** [Sunoco’s station listing](https://www.sunoco.com/locations/store/16490-lincoln-hwy-breezewood-pa-0288198500) and state facility 05-60130 agree on 16490 Lincoln Highway. A freestanding sign would need its own site check.

The [Pennsylvania Active Storage Tanks layer](https://www.arcgis.com/home/item.html?id=e1f540ebd85d4be2a0e2960697edab18) reported a January 8, 2026 data edit date. It includes tanks temporarily out of use. A registered facility name may lag a retail brand. The [photographic study](breezewood-signs.md) explains how Byway handled these clues for the simulation.

## Rights and review

Map matching, object metadata and the mapped overlays © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Map services and data available from U.S. Geological Survey, National Geospatial Program. The independent measurements use the [public-domain 3DEP collection](https://registry.opendata.aws/usgs-lidar/). Operator pages, agency records and photography provide leads for independent confirmation. Do not trace restricted sources, transfer their protected content or import simulator assets.

Follow the [contribution process](osm-contributions.md#how-to-contribute-responsibly). Reopen objects, members, histories and local conflicts before any individual edit. Use only a source permitted by the [Contributor Terms](https://osmfoundation.org/wiki/Licence/Contributor_Terms). Record the actual observation and date. A planned transfer from this packet requires local discussion, license review, a documented plan and [import review](https://wiki.openstreetmap.org/wiki/Import/Guidelines), including when typed by hand. Address concerns and wait at least 14 days after the formal review post. Follow the [automated edits](https://wiki.openstreetmap.org/wiki/Automated_Edits_code_of_conduct) and [organised editing](https://osmfoundation.org/wiki/Organised_Editing_Guidelines) rules where applicable.
