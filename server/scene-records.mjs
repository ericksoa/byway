// Treat a projected label as a hint, never as a script or a URL. Resolve
// objects against the actual catalog by key and geography before speaking.
import { verifyBusiness } from './verify-business.mjs'
import { readFile } from 'node:fs/promises'
import { gunzip } from 'node:zlib'
import { promisify } from 'node:util'
import atlas from '../public/cities/catalog.json' with { type: 'json' }
import landmarks from '../data/sights.json' with { type: 'json' }
import { projection } from '../src/geography.js'

export { landmarks }
export const validPoint = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 90
export function metres(a, b) {
  return Math.hypot(...projection(a[1], a[0]).project(b[1], b[0]))
}
const areas = atlas.places.filter((c) => c.local)
const nearbyAreas = (p) =>
  areas.filter((a) => metres(p, [a.center[1], a.center[0]]) < a.reach * 1.5 + 900)
const cached = new Map()
const inflate = promisify(gunzip)
async function load(city, kind) {
  const path = new URL(
    '../public/' + kind + '/' + city.id.replace('/', '-') + '.json.gz',
    import.meta.url,
  )
  return JSON.parse((await inflate(await readFile(path))).toString())
}
const osm = (id) =>
  'https://www.openstreetmap.org/' + { n: 'node', w: 'way', r: 'relation' }[id[0]] + '/' + id.slice(1)
async function index(city) {
  const [shops, geometry] = await Promise.all([load(city, 'businesses'), load(city, 'cities')])
  const map = new Map(),
    eateries = []
  const { unproject } = projection(...city.center)
  for (const [, , entries] of shops.rows) {
    for (const row of entries) {
      if (!row.name || row.category === 'address' || !/^[nwr]\d+$/.test(row.id)) continue
      const p = unproject(row.x, row.z).reverse()
      if (!validPoint(p)) continue
      const record = {
        key: row.id,
        title: row.name,
        point: p,
        address: row.address,
        category: row.category,
        kind: 'business',
        hours: row.hours,
        sources: [osm(row.id)],
      }
      map.set(row.id, record)
      if (
        /^(restaurant|cafe|bakery|fast_food|deli|ice_cream|coffee|food_court|pastry)$/.test(row.category)
      )
        eateries.push(record)
    }
  }
  for (const m of geometry.models || []) {
    if (!m.name || !m.corners?.length) continue
    const key = m.name.toLowerCase().replaceAll(' ', '-')
    const title = m.name.replaceAll('-', ' ').replace(/(^| )\w/g, (c) => c.toUpperCase())
    const point = unproject(m.corners[0] / 10, -m.corners[2] / 10).reverse()
    map.set(key, {
      key,
      title,
      point,
      kind: 'landmark',
      sources: [m.id ? osm(m.id) : 'https://opencities.dev'],
    })
  }
  return { map, eateries }
}
async function catalogs(point) {
  return Promise.all(
    nearbyAreas(point).map((c) => {
      if (!cached.has(c.id)) cached.set(c.id, index(c))
      return cached.get(c.id)
    }),
  )
}
export function featured(key, point) {
  if (!Object.hasOwn(landmarks, key)) return
  const site = landmarks[key]
  if (metres(point, site.point) > site.radius) return
  return {
    ...site,
    key,
    kind: key.startsWith('n')
      ? 'business'
      : key.endsWith('bridge') || key === 'golden-gate'
        ? 'bridge'
        : key === 'cable-track'
          ? 'rail'
          : 'landmark',
  }
}
export async function resolveTarget(hint, point, signal) {
  const { key, point: where } = hint
  const fixed = featured(key, point)
  if (!validPoint(where)) return
  if (fixed) {
    // Long structures use a mesh centroid which can be far from the
    // particular span or section of track currently in view.
    const radius =
      fixed.kind === 'bridge' || fixed.kind === 'rail'
        ? fixed.radius
        : fixed.kind === 'business'
          ? 75
          : 400
    return metres(fixed.point, where) <= radius ? fixed : undefined
  }
  if (metres(point, where) > 3100) return
  for (const city of await catalogs(point)) {
    const row = city.map.get(key)
    if (!row) continue
    const store = row.kind === 'business'
    if (metres(row.point, where) > (store ? 75 : 400) || metres(row.point, point) > (store ? 180 : 3100))
      continue
    return row
  }
  // Overseas and live POIs may be absent from local snapshots. Resolve
  // them from the public source instead of trusting browser-supplied text.
  if (/^[nwr]\d{1,14}$/.test(key) && metres(point, where) < 130) {
    return (
      (await verifyBusiness({ key, point: where }, signal)) || {
        key,
        point: where,
        kind: 'business',
        lookup: true,
      }
    )
  }
}
export async function foodNear(point) {
  const options = (await catalogs(point)).flatMap((c) => c.eateries)
  return options
    .map((r) => ({ ...r, distance: metres(point, r.point) }))
    .filter((r) => r.distance <= 750)
    .sort((a, b) => a.distance - b.distance)
}
