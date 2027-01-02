---
name: byway-roadlore
description: Build Byway scenic drives, run a photo-to-3D survey and correction loop, verify local signage and road curves, prepare evidence for OpenCities or OpenStreetMap, or produce original GTA-style RoadLore comedy missions and promotional films. Use for Byway and RoadLore work, including rechecking a previously mapped route.
---

# Byway and RoadLore

Work from the Byway checkout. Use the tools and paths below when present at the current revision. Keep the skill with the code so changes to the renderer, evidence formats or cast travel with it. Load only the relevant guides.

- For a new route, a photo reference, more geometry or a rough ride, use [Survey and corrections](references/survey.md).
- For exits, street plates, warning signs, mileage, merges, destination arrows or border changes, use [Local signage](references/signs.md).
- For a comic story, a narrated drive or an episode for X, use [Mission production](references/episodes.md).

For a read-only review, use the [local report workflow](references/survey.md) with existing captures. Separate contextual frames, projected sign centers and visually confirmed text. Include the exact shot or clip station with each proposed correction.

## A combined drive

1. Confirm the intended road, start, end and direction. Use the real directed route as the common distance clock. Keep the main road continuous. Label any alternative scenic bypass as a separate choice. Check the current catalog and open claims before proposing a new map upstream.
2. Run the current build through the route. Inspect both the approach and a moving sequence, record what looks wrong and start collecting public photo references for the next section while rendering this one. Work in corridors teams can own without racing on the same files.
3. Use the same stations for references, signs, terrain, road samples, validation clips and punchlines. Keep source dates, viewpoint, license, uncertainty and model changes with each site. Preserve public evidence under `docs/field/` and pack the geometry by geographic tile.
4. Replay each changed stretch from the same camera. Verify a second direction or an independent view where available. Give unresolved conflicts and failed checks a new review entry. Stop repeating when the agreed coverage is checked, remaining gaps need new evidence, or further passes no longer improve the measured result. Do not mark unresolved cases verified.
5. For a film, move the cast and lighting through the verified route. Keep fictional vehicles, extra lights, gags and staged incidents in a film-only variant. For a map contribution, follow the target project's current process and report what actually reached it.

## Privacy and delivery

Keep personal origins, unlicensed originals, keys and working files outside the public tree. Use a public intersection for shared routes. A saved home approach belongs in local configuration. Remove precise pins from public metadata, preview frames, logs, fixtures and archives. A photo supplied for comparison alone carries no permission to redistribute it. Never copy credentials from chat into an example or a commit.

Respect the user's current publication scope. Publishing Byway assets, submitting upstream mapping work and posting a finished film are separate actions. For this project keep finished films local for the user's X launch unless instructed otherwise. Verify the pushed revision and any release archive against the local bytes. Give direct links to the drive, comparisons, deliverables, and review status, with material estimates and gaps.
