// Run from the project root. Optionally give a directory containing previously
// downloaded geo-<route>.json Overpass responses to rebuild without networking.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { querySigns, extractSigns } from '../server/signs.mjs'

const raw = process.argv[2]
await mkdir('data/signs', { recursive: true })
for (const drive of ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey']) {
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
