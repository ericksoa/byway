// Publish only the fields consumed by the matcher and public dining guide.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { tileKey, streetBounds } from '../../src/street-data.js'
import { tagsOf, sign, omit } from '../road-records.mjs'
import { streetObject } from '../../server/street-objects.mjs'
import { extractRestaurants } from '../../server/roadside.mjs'
const [work, target, ...files] = process.argv.slice(2)
if (!files.length) throw Error('Provide the input cache, output root and public route files')
const osm3s = JSON.parse(await readFile(join(work, 'source.json')))
const filter = (e) => {
  const t = e.tags
  const tags = tagsOf(t)
  if (e.type === 'way') {
    if (['yes', 'no'].includes(t.toll)) tags.toll = t.toll
    // Respect an explicit absence on both sides without overriding more
    // specific left/right observations. Keep the original tags as evidence.
    if (!t.sidewalk && !t['sidewalk:left'] && !t['sidewalk:right'] && t['sidewalk:both'] === 'no')
      tags.sidewalk = 'no'
    if (['rest_area', 'services', 'service_area'].includes(t.highway))
      for (const k of [
        'drinking_water',
        'picnic_table',
        'toilets',
        'fuel',
        'charging_station',
        'restaurant',
        'lodging',
      ])
        if (['yes', 'no'].includes(t[k])) tags[k] = t[k]
    if (omit.test(t.highway) && t.footway !== 'crossing') return
  } else if (extractRestaurants({ osm3s, elements: [e] }).length) {
    for (const k of ['shop', 'brand:wikidata', 'addr:street', 'addr:housenumber', 'opening_hours'])
      if (t[k] && !/[<>\p{Cc}]/u.test(t[k])) tags[k] = t[k]
  } else {
    if (
      !sign.test(t.highway) &&
      !streetObject(e) &&
      t.barrier !== 'toll_booth' &&
      !t.advertising &&
      !t.railway &&
      !t.information &&
      t.man_made !== 'gantry' &&
      !Object.keys(t).some((k) => /^(traffic_sign|maxspeed|junction:ref|junction:name|exit_to)/.test(k))
    )
      return
    if (!sign.test(t.highway) && !t.advertising && t.barrier !== 'toll_booth') delete tags.name
  }
  return { ...e, tags }
}
const packets = new Map()
for (const row of (await readFile(join(work, 'roads.ndjson'), 'utf8')).trim().split('\n')) {
  const entry = filter(JSON.parse(row))
  if (!entry) continue
  const points = entry.geometry || [entry],
    p = points[Math.floor(points.length / 2)]
  const [, x, y] = tileKey([p.lon, p.lat]).split('/')
  const key = '12/' + (x >> 4) + '/' + (y >> 4)
  if (!packets.has(key)) packets.set(key, [])
  packets.get(key).push(entry)
}
const chunks = []
for (const [key, elements] of [...packets].sort(([a], [b]) => a.localeCompare(b))) {
  const bbox = streetBounds(
    elements.map((e) => ({
      geometry: {
        type: 'LineString',
        coordinates: (e.geometry || [e]).map(({ lon, lat }) => [lon, lat]),
      },
    })),
  )
  const data = gzipSync(JSON.stringify({ key, osm3s, elements }), { level: 9 })
  const path = join(target, 'data/corridors', key)
  await mkdir(path, { recursive: true })
  await writeFile(join(path, 'roads.json.gz'), data)
  chunks.push({
    key,
    bbox,
    count: elements.length,
    sha256: createHash('sha256').update(data).digest('hex'),
  })
}
const routes = files.map((f) =>
  f
    .split('/')
    .at(-1)
    .replace(/\.json$/, ''),
)
await writeFile(
  join(target, 'data/corridors/index.json'),
  JSON.stringify({ version: 1, osm3s, routes, chunks }, null, 2) + '\n',
)
console.log(
  chunks.length,
  'packets',
  chunks.reduce((n, c) => n + c.count, 0),
  'records',
)
