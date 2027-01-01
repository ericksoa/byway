// Keep district sampling identical to the app's bounded Overture reader.
// Every window comes from the same dated PMTiles release.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { parseArgs } from 'node:util'
import { createOverture } from '../server/overture.mjs'
import { projection } from '../src/geography.js'

const areas = {
  troutdale: [-122.433, 45.505, -122.366, 45.567],
  'russian-hill': [-122.4282, 37.7948, -122.4054, 37.812],
}
const { values } = parseArgs({
  options: {
    area: { type: 'string' },
    work: { type: 'string' },
    release: { type: 'string', default: '2026-12-16.0' },
    fetch: { type: 'boolean' },
    help: { type: 'boolean' },
  },
})
const { area, work, release } = values
if (
  values.help ||
  !Object.hasOwn(areas, area) ||
  !work ||
  !/^20\d\d-\d\d-\d\d\.\d{1,3}$/.test(release)
) {
  console.error(
    'node scripts/district-places.mjs --area troutdale|russian-hill --work DIR [--release YYYY-MM-DD.N] [--fetch]',
  )
  process.exit(values.help ? 0 : 2)
}
const dir = resolve(work, area)
const target = join(dir, 'places.json')
function save(path, value) {
  const tmp = path + '.' + process.pid + '.part'
  writeFileSync(tmp, JSON.stringify(value))
  renameSync(tmp, path)
}
const accepted = new Set(['CDLA-Permissive-2.0', 'Apache-2.0', 'CC0-1.0'])
function validate(data) {
  if (data.release !== release || !Array.isArray(data.places))
    throw Error('Unexpected Overture release or schema. Use a fresh work directory to change releases.')
  for (const p of data.places) {
    if (
      !p.id ||
      !p.address ||
      !p.source ||
      !p.name ||
      !accepted.has(p.license) ||
      p.operatingStatus !== 'open' ||
      !(p.confidence >= 0.9 && p.confidence <= 1) ||
      p.point?.length !== 2 ||
      !p.point.every(Number.isFinite)
    )
      throw Error('Invalid place in ' + target)
  }
  return data
}

async function collect() {
  if (existsSync(target)) {
    const cache = validate(JSON.parse(readFileSync(target, 'utf8')))
    if (!cache.places.length) throw Error('Empty places cache in ' + target)
    return cache
  }
  const [w, s, e, n] = areas[area]
  const dy = 1120 / 111320,
    dx = dy / Math.cos((s * Math.PI) / 180)
  const folder = join(dir, 'windows-' + release)
  const places = new Map()
  let reader = createOverture({ release })
  // At this latitude an 890 m search can touch more than four PMTiles.
  // Split a partial result into four overlapping searches, then clip
  // back to the requested circle. Never silently publish missing tiles.
  async function windowPlaces(point, radiusM, split = true) {
    const [x, y] = point
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await reader({ point, radiusM })
      if (row.release === release && !row.partial) return row.places
      if (split) {
        const geo = projection(y, x)
        const unique = new Map()
        for (const a of [-1, 1])
          for (const b of [-1, 1]) {
            const center = geo.unproject((a * radiusM) / 2, (b * radiusM) / 2).reverse()
            const part = await windowPlaces(center, radiusM * 0.72, false)
            for (const p of part) {
              const distance = Math.hypot(...geo.project(p.point[1], p.point[0]))
              if (distance <= radiusM) unique.set(p.id, p)
            }
          }
        return [...unique.values()]
      }
      if (attempt < 2) {
        await pause(2500 * (attempt + 1))
        reader = createOverture({ release })
      }
    }
    throw Error('Incomplete Overture result. Completed windows are cached.')
  }
  let index = 0
  for (let y = s + dy / 2; y < n + dy / 2; y += dy)
    for (let x = w + dx / 2; x < e + dx / 2; x += dx) {
      const file = join(folder, index++ + '.json')
      let data
      if (existsSync(file)) {
        data = validate(JSON.parse(readFileSync(file, 'utf8')))
        if (data.point?.[0] !== x || data.point?.[1] !== y) throw Error('Window mismatch in ' + file)
      } else {
        if (!values.fetch)
          throw Error('Missing ' + target + ' and ' + file + '. Use --fetch to collect.')
        const rows = await windowPlaces([x, y], 890)
        data = validate({
          release,
          point: [x, y],
          places: rows.filter((p) => p.operatingStatus === 'open' && p.confidence >= 0.9 && p.address),
        })
        mkdirSync(folder, { recursive: true })
        save(file, data)
      }
      for (const p of data.places) places.set(p.id, p)
    }
  if (!places.size) throw Error('No addressed businesses returned for ' + area)
  const result = { release, places: [...places.values()] }
  save(target, result)
  return result
}
const data = await collect()
console.log(
  area,
  release,
  data.places.length,
  'addressed places',
  [...new Set(data.places.map((p) => p.license))].join(', '),
)
