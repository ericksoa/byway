# Rest areas, service signs and location markers

The [roadside importer](../server/roadside.mjs) keeps each site's map link. A mapped facility establishes a location. Its sign, shoulder placement and directional arrow are a visual interpretation. A separate mapped sign can supply its own distance, symbols or exit number. The simulator does not verify entrances, opening hours or current conditions.

## What appears on a drive

- On the Seattle–Rainier drive, [mile 164](https://www.openstreetmap.org/node/13534878737) and [mile 163.9](https://www.openstreetmap.org/node/10948470283) on I-5 have an unsigned road reference. Their faces use plain stacked numerals. The enhanced shield layout requires a recognized signed route and cardinal direction.
- Both approaches to [Elbe Rest Area](https://www.openstreetmap.org/way/1322947644) use the restroom and picnic pictograms. On December 31, 2026, [OpenStreetMap way version 2](https://www.openstreetmap.org/way/1322947644/history/2) reported `toilets=yes` and `picnic_table=yes`. [WSDOT](https://wsdot.wa.gov/travel/roads-bridges/rest-areas/elbe-sr-7-multidirectional) corroborated both amenities. The two saved records preserve the original map snapshot date and separately identify this check.
- The [first](https://www.openstreetmap.org/node/1618128766) and [second](https://www.openstreetmap.org/node/1618128727) rest stops on the Monterey drive have no recorded amenity list. Their signs carry no facility symbols.

Custom drives use [rest areas](https://wiki.openstreetmap.org/wiki/Tag:highway%3Drest_area), [services](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dservices) and [destination symbols](https://wiki.openstreetmap.org/wiki/Key:destination:symbol) from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. The renderer can show up to six confirmed symbols. It excludes unknown symbols and does not merge separate destinations or assign nearby businesses to a rest stop. A [milestone](https://wiki.openstreetmap.org/wiki/Tag:highway%3Dmilestone) needs a numeric distance. The default unit is kilometres, even on a British motorway. A road number alone supplies no distance.

## Drawing references

- [FHWA MUTCD, 11th edition, chapters 2H and 2I](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/Chapter2hthu2n.pdf). Figures 2H-5 through 2H-7 and Table 2H-1 cover D10 mileposts and separate tenths. Figures 2I-1, 2I-3 and 2I-5 cover D9 services and D5 rest areas. [WSDOT Series D](https://wsdot.wa.gov/publications/manuals/fulltext/M55-05/SeriesD.pdf) gives the Washington D10 dimensions.
- [Mexico SICT and SEDATU, 2023 manual](https://www.gob.mx/cms/uploads/sedatu/Manual_de_sealizacin_2023_VF.pdf). Figures III.4-6 and III.4-7 and Table III.4-4 give 30 × 120 cm shielded SII-14 posts and 30 × 76 cm plain SII-15 posts. At five-kilometre intervals a supported route reference enables the shield.
- [UK Traffic Signs Regulations, Schedule 11, item 61](https://www.legislation.gov.uk/uksi/2016/362/schedule/11/made). Diagram 2718 supplies the route, carriageway and location layout. It requires all three mapped values. The [Department for Transport motorway service area examples](https://www.gov.uk/government/publications/know-your-traffic-signs/motorway-signs-signals-and-road-markings#signs-for-motorway-service-areas) inform the side arrow and facility tiles.

The [sign artwork](../src/service-signs.js) uses original vector drawings and the shared route shields. Lettering, supplementary pictograms, named facilities, dimensions outside the standard examples and other regional layouts are approximations.
