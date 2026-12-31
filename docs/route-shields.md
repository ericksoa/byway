# Highway markers and guide signs

Byway uses the same route marker artwork for highway guides, roadside route markers, the dashboard and the atlas. The route number, destination and any cardinal direction come from mapped records. A modeled standalone marker identifies the road being traveled. Its placement can be estimated. An overhead shield can refer to a different road reached at an exit. **TO** marks a connection to a route farther along.

## How to read the signs

- Interstate markers have a red band above a blue field. A U.S. highway such as US 101 has a white shield with black numerals. Three-digit federal signs use a wider format.
- California uses the green rounded spade. The independent marker carries the curved state name. The guide sign uses the number alone inside the shape.
- Washington uses the white state profile. New York uses a white outline with a rounded upper crest and a point below. Suffixes such as **9A** stay attached to the number.
- Where the state design is unavailable, Byway keeps the reference in text. A bare number on an atlas tile needs a route network to select a shield. A state route with a generic **SR** prefix uses the location of its sign. The location can be uncertain near a border or on a long water crossing.
- The atlas abbreviates the smallest artwork to keep the numbers legible. Sign textures are vector reconstructions using Overpass lettering. Their exact size, mounting, advance distance and presence at a given spot can be inferred. Use the app for sightseeing only.

## Records and estimates

Select a sign in the browser to inspect its source. A mapped panel may identify a particular structure, destination or distance. A road’s route reference is enough to draw a reassurance marker. Its position and hardware are then estimates. Byway can place advance boards by measuring back along a continuous approach to a mapped junction. The distance printed there refers to the junction. [City distance boards](distance-signs.md) use separate evidence.

Route references on overlapping highways can share an assembly. Direction-specific references follow the direction of travel along the mapped way. The renderer keeps separate destinations and connections when both are supplied. An unqualified legal speed on a road segment is insufficient evidence for a posted speed sign.

## Sources

| Authority | Drawing or rule |
| --- | --- |
| Federal Highway Administration | [MUTCD 11th edition, Chapter 2D](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/Chapter2d.pdf), Table 2D-1 and Sections 2D.10–2D.15. [Chapter 2E](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/Chapter2e.pdf) covers freeway guide signs. |
| Caltrans | [G28-1 on guide signs](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/signs/g/f0018811-g28-1-a11y.pdf) and [G28-2 for independent use](https://dot.ca.gov/-/media/dot-media/programs/safety-programs/documents/signs/g/f0018812-g28-2-a11y.pdf). |
| Washington State Department of Transportation | [Sign Fabrication Manual, Series M](https://wsdot.wa.gov/publications/manuals/fulltext/M55-05/SeriesM.pdf), sheets M1-1, M1-4, M1-4A, M1-5 and M1-5A. |
| New York State Department of Transportation | [State supplement](https://dot.ny.gov/document/nys-supplement-2010-edition-effective-march-16-2011), Sections 2D.11, 2E.14 and sign drawing SD-G11, page 256. |
| Map data | © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). [Destination references](https://wiki.openstreetmap.org/wiki/Key:destination:ref) and [connecting routes](https://wiki.openstreetmap.org/wiki/Key:destination:ref:to) describe signed destinations. The [OpenMapTiles schema](https://openmaptiles.org/docs/schema/#transportation_name) identifies highway networks in the atlas. State lookup uses [US Census Bureau and Natural Earth boundaries](road-regions.md). |

A San Francisco example is [the split toward US 101 South and San Jose](https://www.openstreetmap.org/node/767741496). The [US 101 carriageway](https://www.openstreetmap.org/way/123741461) supplies a separate route reference. The compass legend follows the mapped destination on the ramp. Byway never derives a signed compass direction from a curve, a sign’s physical orientation or the car’s instantaneous heading.

## International coverage

Every one of the 249 ISO 3166-1 country and territory assignments and Kosovo (XK) has an explicit profile in [sign-standards.js](../src/sign-standards.js). Byway checks the sign’s location against the [Census and Natural Earth indexes](road-regions.md#region-lookup). The United States, Canada and Mexico have subdivision codes. Elsewhere, country and territory codes determine the profile. Crossing a border can change units, wording, warning shapes, colors and symbols during a single drive. Actual destinations come from map data, including non-Latin text. Lettering outside the bundled Latin font uses the local system’s font coverage.

Profiles group related national conventions. The data include regional exceptions such as Québec’s ARRÊT, Japan’s inverted triangular stop sign, Israel’s raised hand, Turkey’s DUR and Puerto Rico’s kilometer distances with speed limits in mph. Some entries represent a broader regional convention, including remote territories with little public-road coverage. A blue or green direction board, a generic exit symbol and a text route reference remain approximations where more specific data are unavailable. The presence of a profile does not guarantee routable roads, exact bilingual wording or surveyed signage. Use the simulation for sightseeing only.

### Mexico

The federal [SICT and SEDATU manual](https://www.gob.mx/sedatu/documentos/manual-de-senalizacion-y-dispositivos-para-el-control-del-transito-en-calles-y-carreteras) contains the following [2023 design references](https://www.gob.mx/cms/uploads/sedatu/Manual_de_sealizacin_2023_VF.pdf). Page numbers refer to the printed pages.

| Element | Reference | Implementation |
| --- | --- | --- |
| Controls | SR-6, SR-7 and SR-9, pp. 192–194 | ALTO, CEDA EL PASO and a red-ring speed limit with km/h on a white square |
| Identification | SII-7, SII-8, SII-9, pp. 259–262 | White federal shield with MÉXICO heading, separate lower D for directly identified toll routes, pointed state shield with the mapped state abbreviation |
| Interchanges | SII-19a and SII-19b, pp. 239–240 | Exit pictogram with a white distance strip below the green destination board, e.g. “02 a 500 m” |
| Color and lettering | III.4.1.4 and III.4.2.5, pp. 251 and 294 | Black lettering on white street-name signs, white lettering on green destination boards |
| Warnings | SP-35 and SP-37 | Yellow diamond for a mapped rail-crossing or traffic-light warning |

For example, a mapped MEX 15D carries a D below 15. A reference written as MEX 15 omits it. Byway only selects the toll design from the explicit suffix. A precise location or road type alone cannot establish a toll. Some signs in the field use older conventions.

### Other references and checks

- [OpenStreetMap sign directions](https://wiki.openstreetmap.org/wiki/Key:direction) distinguish a sign’s physical orientation from the direction shown to a traveler.
- [UK Department for Transport traffic signs](https://www.gov.uk/guidance/the-highway-code/traffic-signs), [Ontario’s official driver handbook](https://www.ontario.ca/document/official-mto-drivers-handbook/signs), [German StVO Annex 2](https://www.gesetze-im-internet.de/stvo_2013/anlage_2.html) and [Spain’s Reglamento General de Circulación](https://www.boe.es/buscar/act.php?id=BOE-A-2003-23514) provide national examples.
- Comparative references for regional approximations include [stop signs](https://en.wikipedia.org/wiki/Stop_sign), [European road signs](https://en.wikipedia.org/wiki/Comparison_of_European_road_signs) and [MUTCD-influenced signs](https://en.wikipedia.org/wiki/Comparison_of_MUTCD-influenced_traffic_signs). The renderer draws the sign artwork. See the [country profiles](../src/sign-standards.js) and [route marker definitions](../src/route-shields.js) for individual conventions.
- The [coverage tests](../server/sign-standards.test.mjs) compare assignments against the [ISO alpha-2 list distributed by pycountry](https://github.com/pycountry/pycountry/blob/main/src/pycountry/databases/iso3166-1.json), check a cross-border drive, and distinguish mapped controls from unsigned road attributes.
