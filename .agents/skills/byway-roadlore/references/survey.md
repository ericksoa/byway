# Drive, gather, fit, replay

## Trace the trip

Use the dated source extract and the current routing engine. Check each edge for direction, access, turns, route continuity and elevation layer. Keep route vertices and chainage independent of rendered camera smoothing. Make sure a roundabout, a signed bypass or a ferry is a real choice supported by the source. Use `scripts/corridor/redwood-route.py` and `breezewood-roads.mjs` as examples, reading each tool's own arguments. Merge new tiles with existing streets in the same map square. Check for lost IDs, duplicate buildings, stale tenants and untagged outer ways with a tagged parent relation.

For public presets the following runs a reproducible short review from the project root. Pick a new temporary folder per revision. Chrome, Node and FFmpeg are needed for a moving pass.

```sh
work=$(mktemp -d)
node scripts/corridor/snapshot.mjs breezewood "$work"
node scripts/corridor-review.mjs --offline --route "$work/route.json" \
  --inventory "$work/inventory.json" --out "$work/before" \
  --start 800 --end 1390 --step 20 --hour 16 --width 832 --motion 990,1210
node .agents/skills/byway-roadlore/scripts/review.mjs "$work/before" \
  --inventory "$work/inventory.json" > "$work/queue.json"
```

Replace the preset, intervals and camera settings for the actual route. For longer drives split the distance into consecutive intervals. Include section boundaries, ramps, major turns and skyline changes. A full sweep can start at 100 m spacing. Tighten the step around hazards and pull-offs. Repeat the snapshot if source matching changed. Compare two runs with `node .agents/skills/byway-roadlore/scripts/review.mjs "$work/after" "$work/before"`. The helper checks the route, camera settings and sampled stations before comparing flags. Supply the current run first. For a read-only review of existing captures, start with the helper and open the saved views and clips. Keep the report private until reviewed because it includes precise locations.

- Read `start`, `end` and `settings` before comparing frames. Distances are metres along the drive. `motion` lists each clip’s actual start, end, file, frame count, frame rate and availability. Check that a clip spans the approach and the turn. A recording starting just past the corner cannot verify it.
- A queue row’s `at` is the sampled station. Open `view` at its actual `viewAt`. For comparisons, `previousView` names a saved frame in the prior folder at that exact station if available. Check both `errors` and `previousErrors`.
- `viewKind` distinguishes a board-center projection from nearby context or an unavailable file. Each `firstProjected` board carries its own nearest `savedProjection` by distance from the first sample, or null. Its `at` belongs to that screenshot. The board’s own `at` is farther along the road. Inspect the actual image for readable text, occlusion and cropping. A second panel on the same gantry can need another screenshot.
- Optional `--inventory` checks mapped exits against projected final panels. Use the snapshot that produced the current review. A different inventory hash stops the comparison. See [Local signage](signs.md) for interpretation.

## Build the evidence as the drive progresses

- For every new section, open the saved frames and motion clips, then look for ground photography facing the same way. Search official project sheets, open street imagery, the public agency, Commons and the venue. Pair street photos with public orthoimagery, building outlines and lidar. Check rights separately for visual reference, measurement, map tracing, and redistribution. A public viewer alone establishes none of these rights.
- Record route and station, location and side, source object and version, photographer, date, URL, rights, horizontal and vertical units, independent observations, what was inferred, inspection render and outstanding questions. Keep dated signs and removed structures out of the current layer unless deliberately modeling a historic drive. Use the side of a storefront facing the road. Avoid filling blank facades with unrelated businesses.
- Project into local metres. Document axis order and map projection. Estimate roof, ground, ridge, pylon and span heights separately. Reject canopy, utility and outlier returns. Divide samples **before** fitting. For polygons, constrain interpolation to the footprint. Check on separate points, give sample counts, median and upper-percentile residuals. A same-flight check does not prove current surveyed accuracy. For a photo, estimate pose and field of view with visible control points. Reproject withheld points, compare silhouette, opening widths, signs and occlusion. Keep telephoto comparisons distinct from actual driver views.
- Choose the appropriate local community map, canopy heights and species references. Preserve mapped trunks over inferred peaks. Check pavement clearance, bridge approaches, forest floor, shorelines and distant tree lines. Avoid draping a bridge on the canyon bottom. See `docs/field/carmel-survey.md`, `breezewood-buildings.md` and `redwood-forest.md` for worked examples.
- Follow the local source recipes. Byway uses zoom 16 cells grouped into zoom 12 packets with separate road and landscape indexes, plus coarser skyline tiles. Maintain source times and checksums. Inspect compressed payloads too. Update only touched cells, keep adjacent coverage, and validate every shared ground sample.

## Check the ride

Use `track.point` to verify exact source positions. Check the actual ribbon, markings and trajectory with `track.pavement`, the road profile and the emitted mesh. Compare consecutive edge headings, steering changes per metre, lateral deviation, grade and seam displacement before and after. Inspect a moving turn at 1× and 3×, including a cold load, a seek and a reverse approach if legal. Run the bend, lane and clearance tests and inspect ramps, one-way turns, short connectors, hairpins, tunnels and grade-separated roads. Preserve the reported flags. Distinguish a missing opposite road from a special bridge deck that already carries both directions. An empty issue list alone cannot establish visual fidelity.

Run `npm test`, `npm run build`, `npm run test:clearance` and relevant focused tests. Use `BYWAY_TEST_METAL=1 npm test` on a supported Mac with Godot installed. Run GPU benchmarks without another render competing for the device. Record the build, camera, nearest in-game frame, errors and any remaining mismatches. Repeat on the actual delivered build.

## Give back

- **OpenCities**. Check the upstream map bounds, claims, issues, current contributor instructions and fork. Prepare the place or landmark in its own branch. Check the tour, names for private residents, attribution, occupancy, physical scale and low-detail representation. Follow the current contributor review and visual sign-off requirements. For authorized PRs explain Byway’s use case, cite the inspections and sources, include renders and follow checks through merge or reviewer handoff. Use original geometric work appropriate for that project's style. Keep unrelated film art out.
- **OpenStreetMap**. Recheck the existing node, way, member ways, relations, tags, history and versions live. Check licensing and current independent evidence. Provide review records and inspection links with conflict/hold reasons. Separate independently verified real features from simulated shapes. For authorized edits follow the [import guidelines](https://wiki.openstreetmap.org/wiki/Import/Guidelines), [automated edits policy](https://wiki.openstreetmap.org/wiki/Automated_Edits_code_of_conduct) and local review appropriate to the work. Use the mapper’s authorized account. See `docs/field/osm-contributions.md`. Publishing a review packet or merging an OpenCities PR leaves OSM unchanged.
