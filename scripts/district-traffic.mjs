// Reuse the exact mapped street records for any route through this area.
// The output omits editor names, contact details, parcel addresses and notes.
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { tileKey, streetBounds } from '../src/street-data.js'
import { streetObject } from '../server/street-objects.mjs'

const [work, target] = process.argv.slice(2)
if (!work || !target) throw Error('Supply the public input cache and compiled district folder')
const data = async (p) => JSON.parse(await readFile(p))
const atlas = await data(join(target, 'districts.json'))
const areas = []
const allowed = new Set(
  'access advertising amenity backrest barrier bicycle_parking bollard bridge colour crossing cycleway destination direction distance driving_side emergency exit_to fire_hydrant footway height highway hiking hov indoor information junction lamp lamp_mount lamp_type lane_markings lanes layer level lit location man_made markings maxheight maxspeed motor_vehicle motorcar name network oneway parking railway ref reversible service sidewalk stop surface traffic_sign traffic_signals tunnel turn vehicle width'.split(
    ' ',
  ),
)
const sign =
  /^(motorway_junction|traffic_signals|stop|give_way|crossing|street_lamp|milestone|rest_area|services|service_area|destination_sign|gantry)$/
const omit =
  /^(path|footway|cycleway|pedestrian|steps|bridleway|track|construction|proposed|corridor|platform)$/
const tagsOf = (t) =>
  Object.fromEntries(
    Object.entries(t).filter(
      ([k, v]) =>
        allowed.has(k.split(':')[0]) &&
        typeof v === 'string' &&
        v.length < 512 &&
        !/[<>\p{Cc}]/u.test(v),
    ),
  )
for (const area of [...new Set(atlas.chunks.map((t) => t.area))]) {
  const owners = new Set(atlas.chunks.filter((t) => t.area === area).map((t) => t.key))
  const groups = new Map(),
    elements = new Map(),
    dates = {}
  const query = await readFile(join(work, area + '-roads.query'), 'utf8')
  const [s, w, n, e] = query
    .match(/\(([0-9.,-]+)\)/)[1]
    .split(',')
    .map(Number)
  for (const layer of ['roads', 'places', 'features', 'controls']) {
    const doc = await data(join(work, area + '-' + layer + '.json'))
    if (!doc.osm3s?.timestamp_osm_base || doc.remark) throw Error('Incomplete source ' + layer)
    dates[layer] = doc.osm3s.timestamp_osm_base
    for (const obj of doc.elements) {
      const { id, type, tags: t = {} } = obj
      const tags = tagsOf(t)
      if (
        type === 'node' &&
        layer === 'places' &&
        t.name &&
        !['private', 'no'].includes(t.access) &&
        !t.disused &&
        !t.abandoned &&
        (/^(restaurant|fast_food|cafe|ice_cream|food_court|pub|bar)$/.test(t.amenity) ||
          /^(bakery|pastry|deli|convenience)$/.test(t.shop))
      ) {
        for (const key of [
          'shop',
          'addr:street',
          'addr:housenumber',
          'brand:wikidata',
          'opening_hours',
          'cuisine',
          'check_date',
        ])
          if (t[key] && !/[<>\p{Cc}]/u.test(t[key])) tags[key] = t[key]
        elements.set('n' + id, { id, type, lat: obj.lat, lon: obj.lon, tags })
      } else if (type === 'way') {
        if (!obj.geometry?.length || !obj.nodes || obj.geometry.length !== obj.nodes.length) continue
        if (layer !== 'controls' && (!t.highway || (omit.test(t.highway) && t.footway !== 'crossing')))
          continue
        if (
          ['private', 'no'].includes(t.access) ||
          ['private', 'no'].includes(t.motor_vehicle) ||
          ['driveway', 'parking_aisle'].includes(t.service)
        )
          continue
        elements.set('w' + id, { id, type, tags, nodes: obj.nodes, geometry: obj.geometry })
      } else if (
        type === 'node' &&
        (layer === 'controls' || sign.test(t.highway) || streetObject(obj))
      ) {
        const key = 'n' + id
        if (!sign.test(t.highway)) delete tags.name
        elements.set(key, {
          id,
          type,
          lat: obj.lat,
          lon: obj.lon,
          tags: { ...elements.get(key)?.tags, ...tags },
        })
      }
    }
  }
  for (const obj of elements.values()) {
    const line = (obj.geometry || [obj]).map((p) => [p.lon, p.lat])
    const indices = line.map(tileKey)
    const key = owners.has(indices[Math.floor(indices.length / 2)])
      ? indices[Math.floor(indices.length / 2)]
      : indices.find((k) => owners.has(k))
    if (!key) continue
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(obj)
  }
  const chunks = []
  for (const [key, rows] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const bbox = streetBounds(
      rows.map((o) => ({
        geometry: { type: 'LineString', coordinates: (o.geometry || [o]).map((p) => [p.lon, p.lat]) },
      })),
    )
    const packet =
      JSON.stringify({
        key,
        osm3s: {
          copyright: '© OpenStreetMap contributors, https://www.openstreetmap.org/copyright ODbL 1.0',
          timestamp_osm_base: dates.roads,
        },
        dates,
        elements: rows,
      }) + '\n'
    const dest = resolve(target, key)
    await mkdir(dest, { recursive: true })
    await writeFile(join(dest, 'traffic.json'), packet)
    chunks.push({
      key,
      bbox,
      count: rows.length,
      sha256: createHash('sha256').update(packet).digest('hex'),
    })
  }
  areas.push({ area, bounds: [w, s, e, n], tiles: [...owners], dates, chunks })
  console.log(
    area,
    chunks.length,
    chunks.reduce((a, c) => a + c.count, 0),
  )
}
await writeFile(join(target, 'traffic.json'), JSON.stringify({ version: 1, areas }) + '\n')
