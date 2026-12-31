# Warning and regulatory sign artwork

Byway draws sign faces from explicit mapped sign codes. The road authority manuals describe what each type looks like. A manual does not establish that a sign exists along a particular road.

## Drawing references

- [FHWA MUTCD, 11th edition, Part 2C](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part2c.pdf) covers turns, curves and chevrons in Figure 2C-1, hill signs in Figure 2C-5, road geometry in Figure 2C-6, advance control warnings in Figure 2C-8, merges and lane changes in Figure 2C-11 and object markers in Figure 2C-17.
- [FHWA Part 2B, Figure 2B-10](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part2b.pdf) illustrates passing restrictions, keep-right and keep-left panels. [FHWA Part 8, Figure 8B-4](https://mutcd.fhwa.dot.gov/pdfs/11th_Edition/part8.pdf) shows the circular W10-1 railroad warning.
- [Mexico SICT and SEDATU, Manual de señalización y dispositivos para el control del tránsito en calles y carreteras](https://www.gob.mx/sedatu/documentos/manual-de-senalizacion-y-dispositivos-para-el-control-del-transito-en-calles-y-carreteras), 2023, section III.2.6, printed pages 146, 152–155, 158 and 161–163. SP-6 through SP-7A distinguish curves from sharp turns. SP-17 to SP-21C cover merging, two-way travel, exits and changes of width. SP-29B1 and SP-29B2 distinguish descent from ascent. SP-35, SP-37 and SP-38 through SP-38C cover railways, signals, dividers and islands.

These are vector interpretations sized for the simulator. Lettering, material finish, fastening, location within the shoulder and scale are approximations. The simulator does not supply driving instructions or certify the current condition of any sign.

## Matching a sign to the drive

The on-road extractor checks the [OpenStreetMap](https://www.openstreetmap.org/copyright) node and its incoming road against the driven route, keeps links to both, and excludes ambiguous intersections. A way-relative direction, a directed sign tag, a one-way approach or an explicit sign face within 30 degrees of the reverse approach bearing can identify the applicable direction. An unsupported or contradictory direction suppresses the sign. Regulatory artwork creates no speed, traffic or routing rule.

A US merge, lane drop, added lane, turn or chevron needs a side qualifier. The suffix on OM3 identifies the **location** of an obstruction. OM3-L stripes descend toward the right, OM3-R toward the left, and OM3-C allows passage on both sides. Mexican SP-17 and SP-17A encode opposite sides in the national catalog.

A truck sign can show a grade only when the sign or a grade plaque explicitly reports a percentage. A conflicting percentage leaves the truck unnumbered. The renderer never derives a posted grade from mapped incline, terrain or speed. A crossing, merge or change of lane count by itself is insufficient evidence of an advance warning sign.

## Seattle inventory

The [warning inventory](../public/signs/cities/seattle-warnings.json.gz) includes 1,505 active faces from the [Seattle Department of Transportation street sign inventory](https://www.arcgis.com/home/item.html?id=f4ba1c9fd5ac43edadf6565835269b51), updated December 30, 2026. Run `node scripts/sdot-warnings.mjs` to refresh it. The reader checks status, code, sign description, color and compass orientation and excludes conflicting records. A timestamp check rejects a download if the source changes during collection. See the [Seattle open data policy](https://www.seattle.gov/Documents/Departments/SeattleGovPortals/CityServices/OpenDataPolicyV1.pdf).

The simulator only displays matching faces on a supported road within the central Seattle map. A sign must face the approaching car within 27 degrees and sit on its right shoulder, 4.6 to 12 metres from the route centerline. The matcher also needs a nearby, named crossing on the same road and rejects a competing parallel road. This deliberately excludes some real signs.

To check a custom drive on Queen Anne Avenue North, enter `47.628062, -122.356697` as the start and `47.630440, -122.356625` as the destination. The December 31, 2026 OSRM route passed [signal ahead SGN-179762](https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/SDOT_Street_Signs/FeatureServer/1/query?where=UNITID%3D%27SGN-179762%27&outFields=UNITID,SIGNTYPE,FACING,TEXT,SIGNSZ,COLOR1,CURRENT_STATUS&outSR=4326&f=pjson) at 84 metres and [right lane ends SGN-61070](https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/SDOT_Street_Signs/FeatureServer/1/query?where=UNITID%3D%27SGN-61070%27&outFields=UNITID,SIGNTYPE,FACING,TEXT,SIGNSZ,COLOR1,CURRENT_STATUS&outSR=4326&f=pjson) at 172 metres. Both face south. The first has recorded dimensions and the second uses estimated dimensions. Neither appears on the reverse approach.
