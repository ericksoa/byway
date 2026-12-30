// Run from the project root. Optionally give a directory containing previously
// downloaded geo-<route>.json Overpass responses to rebuild without networking.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { querySigns, extractSigns } from '../server/signs.mjs'

if (process.argv[2] === '--sf') {
  await sanFrancisco(process.argv[3])
  process.exit(0)
}
const raw = process.argv[2]
await mkdir('data/signs', { recursive: true })
for (const drive of ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland']) {
  for (const suffix of ['', '-reverse']) {
    const id = drive + suffix
    const route = JSON.parse(await readFile('data/routes/' + id + '.json', 'utf8'))
    const osm = raw
      ? JSON.parse(await readFile(join(raw, 'geo-' + id + '.json'), 'utf8'))
      : await querySigns(route)
    const signs = extractSigns(route, osm)
    const ids = new Set(
      osm.elements.flatMap((e) => [e.type + '/' + e.id, ...(e.nodes || []).map((n) => 'node/' + n)]),
    )
    assert.ok(signs.some((s) => s.type === 'exit' && s.dest))
    for (const [i, s] of signs.entries()) {
      assert.ok(s.at >= (signs[i - 1]?.at || 0) && s.at <= route.distance)
      assert.ok(s.sources.length && s.sources.every((u) => ids.has(new URL(u).pathname.slice(1))))
      assert.ok(s.type !== 'speed' || (s.limit > 0 && ['traffic_sign', 'maxspeed'].includes(s.evidence)))
    }
    const record = {
      attribution: '© OpenStreetMap contributors',
      license: 'https://www.openstreetmap.org/copyright',
      snapshot: osm.osm3s.timestamp_osm_base,
      signs,
    }
    await writeFile('data/signs/' + id + '.json', JSON.stringify(record) + '\n')
    console.log(
      id,
      Object.fromEntries(
        Object.entries(Object.groupBy(signs, (s) => s.type)).map(([key, list]) => [key, list.length]),
      ),
    )
    if (!raw) await wait(3500)
  }
}

// DataSF points can be snapped to an intersection center. Match both street
// names first, then require spatial agreement. Never treat a point as a pole.
async function sanFrancisco(raw) {
  const { gunzipSync, gzipSync } = await import('node:zlib')
  const root = 'public/signs/cities/'
  const { nodes, names, corners } = JSON.parse(
    gunzipSync(await readFile(root + 'us-san-francisco.json.gz')),
  )
  async function rows(id, file, select, where) {
    if (raw) return JSON.parse(await readFile(join(raw, file + '.json'), 'utf8'))
    const params = new URLSearchParams({ $select: select, $where: where, $limit: 30000 })
    const res = await fetch('https://data.sfgov.org/resource/' + id + '.json?' + params)
    if (!res.ok) throw Error('DataSF request failed: ' + res.status)
    const data = await res.json()
    assert.ok(data.length && data.length < 30000)
    return data
  }
  const signs = await rows(
    'm48z-6ji4',
    'd3',
    'asset_id,sign_code,legend,sign_size,intersection,corner_side_facing,sign_support,shape',
    "status_code='IS' and sign_category='STREET NAME'",
  )
  const blocks = await rows(
    '3psu-pn9h',
    'blocks',
    'cnn,streetname,lf_fadd,rt_fadd,f_st,t_st,line',
    'active=true',
  )
  const abbreviations = {
    STREET: 'ST',
    AVENUE: 'AVE',
    DRIVE: 'DR',
    ROAD: 'RD',
    LANE: 'LN',
    BOULEVARD: 'BLVD',
    PLACE: 'PL',
    COURT: 'CT',
    TERRACE: 'TER',
    PARKWAY: 'PKWY',
    ALLEY: 'AL',
  }
  const key = (s) =>
    s
      .toUpperCase()
      .trim()
      .replace(/[.']/g, '')
      .replace(/\b0(?=\d)/g, '')
      .replace(/\b[A-Z]+\b/g, (w) => abbreviations[w] || w)
  const streetMap = new Map()
  for (const [i, [lat, lon, a, bearingA, b, bearingB]] of corners.entries()) {
    if (!nodes[i]) continue
    for (const [main, other] of [
      [a, b],
      [b, a],
    ]) {
      const name = names[main][0],
        k = key(name) + '|' + key(names[other][0])
      if (!streetMap.has(k)) streetMap.set(k, [])
      streetMap.get(k).push({ node: nodes[i], name, lat, lon, blades: [], ranges: [] })
    }
  }
  function match(pos, names, street, dist) {
    if (!pos || !names || !street) return
    const [x, y] = pos,
      st = key(street)
    const candidates = []
    for (const name of names.split(/\\|\//).map(key)) {
      for (const corner of streetMap.get(st + '|' + name) || []) {
        if (Math.hypot((x - corner.lon) * 88000, (y - corner.lat) * 111320) <= dist)
          candidates.push(corner)
      }
    }
    if (candidates.length === 1) return candidates[0]
  }
  for (const r of signs) {
    const size = r.sign_size?.match(/^(\d+)X(\d+)$/)
    const head = r.corner_side_facing?.match(/(NORTH|SOUTH|WEST|EAST)BOUND TRAFFIC$/)
    if (!r.asset_id || !size || !/^D3-[12]\./i.test(r.sign_code) || !r.intersection || !r.legend)
      continue
    if (!r.intersection.split('\\').map(key).includes(key(r.legend))) continue
    const crossing = match(r.shape?.coordinates, r.intersection, r.legend, 28)
    if (!crossing) continue
    const bearing = head ? { NORTH: 0, EAST: 90, SOUTH: 180, WEST: 270 }[head[1]] : null
    crossing.blades.push([
      r.asset_id,
      r.sign_code,
      r.legend,
      +size[1],
      +size[2],
      bearing,
      r.sign_support,
    ])
  }
  for (const r of blocks) {
    const line = r.line?.coordinates
    const n = Math.min(+r.lf_fadd, +r.rt_fadd)
    if (!r.cnn || !Number.isInteger(n) || n <= 0 || n % 10 !== 0 || !line || line.length < 2) continue
    const crossing = match(line[0], r.f_st, r.streetname, 16)
    if (!crossing) continue
    const [[x, y], [a, b]] = line
    if (a === x && b === y) continue
    const angle = Math.round((Math.atan2((a - x) * 88000, (b - y) * 111320) * 180) / Math.PI)
    crossing.ranges.push([r.cnn, n, angle])
  }
  const result = {}
  let bladeCount = 0,
    rangeCount = 0
  for (const group of streetMap.values())
    for (const { name, node, blades, ranges } of group) {
      if (!blades.length && ranges.length !== 1) continue
      bladeCount += blades.length
      if (ranges.length === 1) rangeCount++
      const record = (result[node] ??= {})
      record[name] = [
        blades.sort((a, b) => a[0].localeCompare(b[0])),
        ranges.length === 1 ? ranges[0] : null,
      ]
    }
  assert.ok(bladeCount > 500 && rangeCount > 500)
  const output = {
    date: new Date().toISOString().slice(0, 10),
    licenses: ['DataSF PDDL', 'OpenStreetMap contributors ODbL'],
    result,
  }
  await writeFile(root + 'sf-blades.json.gz', gzipSync(JSON.stringify(output)))
  console.log(bladeCount, 'street blades,', rangeCount, 'street ranges')
}
