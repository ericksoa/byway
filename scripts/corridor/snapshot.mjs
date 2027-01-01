// Bind the same public road inventory to route metres for repeatable QA.
// This never resolves an arbitrary personal origin or contacts a map service.
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { corridors } from '../../server/corridor-atlas.mjs'
import { districtRoads } from '../../server/district-roads.mjs'
import { withCitySigns } from '../../server/route-cities.mjs'
import { extractSigns } from '../../server/signs.mjs'
import { extractRoadside, extractRestaurants } from '../../server/roadside.mjs'
import { corridorRoads } from '../../server/corridor-roads.mjs'
import { streetObjects } from '../../server/street-objects.mjs'
const [id, output] = process.argv.slice(2)
const registered = corridors.find((c) => c.corridor === id)
if (!registered || !output) throw Error('Supply a public corridor ID and an output folder')
const r = withCitySigns(registered)
const local = await districtRoads(r)
if (!local?.complete) throw Error('Incomplete road packets')
const { osm } = local
const signs = extractSigns(r, osm)
const supplemental = {
  start: 0,
  end: r.distance,
  rows: extractRoadside(r, osm),
  highways: corridorRoads(osm),
  objects: streetObjects(osm),
  restaurants: extractRestaurants(osm),
}
await mkdir(output, { recursive: true })
for (const [name, data] of Object.entries({ route: r, inventory: { signs, supplemental } }))
  await writeFile(join(output, name + '.json'), JSON.stringify(data) + '\n')
console.log(id, r.distance + ' m', signs.filter((s) => s.type === 'exit').length + ' exit records')
