# Roadside inventory

These route-relative extracts use [OpenStreetMap](https://www.openstreetmap.org/copyright) data © OpenStreetMap contributors, available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Each file retains its database timestamp. Follow a row’s `sources` links for the underlying records, which may change after extraction.

Run `node scripts/roadside.mjs` from the project root to refresh the eight directional snapshots. To replay local Overpass responses use `node scripts/roadside.mjs /path/to/responses` with `geo-<route>.json` files, including the `-reverse` variants. `OVERPASS_URL` selects another Overpass service. A personal installation uses short cached windows and spaces new requests at least six seconds apart. Configure a dedicated instance for heavy traffic.

## Reading the records

- `at` measures meters from the start of the drive, including for windows in a longer route. `point` is the original longitude and latitude of a node, the midpoint of an open line, or an average of the vertices of a closed site outline. `offset` is lateral distance in meters, positive to the driver's right. Zero means on the centerline. At bends or route endpoints, the point and its nearest road sample may also differ longitudinally.
- Gantry ways must intersect the driven trace at a transverse angle. Their `ends` and `width` describe the recorded span. A guide attached to a gantry retains the node and way links and the same longitudinal station. For example, [exit 8B](https://www.openstreetmap.org/node/11079740536) is on [this overhead assembly](https://www.openstreetmap.org/way/1008269326) in the eastbound drive toward Oakland. Sign geometry, face designs, mounting heights and visibility remain estimates.
- A numeric `bearing` is the outward-facing compass direction in degrees. Way-relative forward and backward signs require a nearby connected road whose heading matches the approach. Signs without sufficient orientation evidence may be absent. A mapped rail crossing identifies an intersecting rail location and does not establish which warning devices are installed.
- Advertising records identify mapped sites. An `operator` can be the owner of the equipment. It does not identify the advertiser, establish that a display is active, or confirm its current message. Recorded lighting, roof position, support type, face dimensions and text are included only when available. Never treat an illustrative billboard texture as evidence of an advertisement at that address.
- Nearby services, milestones and advertising structures are geographic context, not routing instructions or evidence of access. A site within the search corridor may be hidden by buildings, vegetation or other roads. The data is incomplete and unsuitable for navigation.

## Food businesses on custom drives

The live route query also returns named food and drink nodes within the corridor. These are separate from traffic controls and the eight offline snapshots. The app uses ground-floor records, matches them to buildings and keeps an address separate from a building number. Where a node links directly to a Commons image the business panel offers that link. Only [reviewed photographs](../../public/storefronts/index.json) are projected onto walls. An exact brand ID can select a [verified mark](../../public/brands/README.md).
