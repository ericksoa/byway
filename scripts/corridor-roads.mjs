// Refresh the side roads and lamp inventory for the included itineraries.
import { readFile, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { trackFor } from '../src/trip.js'
import { corridorRoads } from '../server/corridor-roads.mjs'
const folder = 'data/roadside/'
const names = ['sf-oakland', 'sf-monterey', 'seattle-snoqualmie', 'seattle-rainier']
for (const name of names) {
  if (process.argv[2] && name !== process.argv[2]) continue
  const route = JSON.parse(await readFile('data/routes/' + name + '.json'))
  const track = trackFor(route)
  const points = []
  // Sampling at 60 m within a 125 m lookup halo also covers the return side.
  for (let d = 0; d < route.distance; d += 60)
    points.push(
      ...track
        .point(d)
        .slice()
        .reverse()
        .map((n) => n.toFixed(6)),
    )
  const data =
    '[out:json][timeout:90];node(around:125,' +
    points.join(',') +
    ')->.near;(way(bn.near)["highway"~"^(motorway|trunk)$"];node.near["highway"="street_lamp"];);out geom;'
  const r = await fetch(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({ data }),
    headers: { 'User-Agent': 'Byway road inventory / github.com/ericksoa/byway' },
    signal: AbortSignal.timeout(100000),
  })
  if (!r.ok) throw Error('Map provider returned ' + r.status + ' for ' + name)
  const osm = await r.json()
  if (osm.remark || !osm.osm3s?.timestamp_osm_base) throw Error('Incomplete data for ' + name)
  const { ways, lamps } = corridorRoads(osm)
  if (!ways.length) throw Error('No divided roads for ' + name)
  console.log(name, ways.length, 'ways', lamps.length, 'lamp nodes')
  await writeFile(
    folder + name + '-corridor.json',
    JSON.stringify({
      source: '© OpenStreetMap contributors',
      url: 'https://www.openstreetmap.org/copyright',
      license: 'ODbL 1.0',
      asOf: osm.osm3s.timestamp_osm_base,
      ways,
      lamps,
    }) + '\n',
  )
  if (!process.argv[2]) await wait(7000)
}
