// Rebuild the January 2021 E105 historical illustration. This is an ODbL
// extract. Each branch follows its own archived carriageway. Do not query
// live routing or reverse one-way geometry to manufacture a return trip.
import { readFile, writeFile } from 'node:fs/promises'
const date = '2021-01-01T00:00:00Z'
const boundary = 237997167
const paths = {
  RUUA: [
    -24682239, 36785172, 36785173, 890843396, 890843361, 890843360, 890843355, 890843354, 885521136,
    890843398, -420419417,
  ],
  UARU: [
    420419417, 890843399, 890845450, 890843334, 890843333, 890845449, 185272667, 890843397, 42967231,
    42967232, 42967230, 24682239,
  ],
}
async function extract() {
  const ids = [boundary, ...new Set(Object.values(paths).flat().map(Math.abs))]
  const url = new URL('https://overpass-api.de/api/interpreter')
  url.searchParams.set(
    'data',
    '[out:json][timeout:30][date:"' + date + '"];way(id:' + ids.join(',') + ');out meta geom;',
  )
  const response = await fetch(url, {
    headers: { 'User-Agent': 'Byway-local/1.0 (historical driving simulator)' },
    signal: AbortSignal.timeout(45000),
  })
  if (!response.ok) throw Error('Historical road archive unavailable')
  return response.json()
}
const snapshot = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : await extract()
const ways = new Map(snapshot.elements.map((way) => [way.id, way]))
const seam = ways.get(boundary)
if (
  !seam ||
  seam.tags.boundary !== 'administrative' ||
  seam.tags.admin_level !== '2' ||
  seam.timestamp > date ||
  seam.version !== 6
)
  throw Error('Missing historical country boundary')
const routes = {}
for (const [pair, ids] of Object.entries(paths)) {
  const line = [],
    versions = []
  let last, crossing
  for (const id of ids) {
    const w = ways.get(Math.abs(id))
    if (
      !w ||
      !w.timestamp ||
      w.timestamp > date ||
      w.type !== 'way' ||
      w.tags.highway !== 'trunk' ||
      w.tags.int_ref !== 'E 105' ||
      !w.version ||
      (w.tags.oneway && (id < 0 || w.tags.oneway !== 'yes'))
    )
      throw Error('Review the archived way ' + id)
    const nodes = id < 0 ? w.nodes.toReversed() : w.nodes
    const points = id < 0 ? w.geometry.toReversed() : w.geometry
    if (last != null && last !== nodes[0]) throw Error('Disconnected historical line')
    versions.push([w.id, w.version])
    for (let i = last == null ? 0 : 1; i < points.length; i++) {
      if (seam.nodes.includes(nodes[i])) {
        if (crossing !== undefined) throw Error('Multiple country changes')
        crossing = line.length
      }
      line.push([points[i].lon, points[i].lat])
    }
    last = nodes.at(-1)
  }
  if (crossing === undefined) throw Error('No shared border vertex')
  routes[pair] = { ref: 'E105', crossing, versions, line }
}
await writeFile(
  new URL('../data/border-archive.json', import.meta.url),
  JSON.stringify({
    date,
    source: '© OpenStreetMap contributors, ODbL 1.0',
    url: 'https://www.openstreetmap.org/copyright',
    boundary: [boundary, seam.version],
    routes,
  }) + '\n',
)
