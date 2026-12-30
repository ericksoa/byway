// Rebuild a small open track inventory. Optional filenames replay saved responses.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { regions } from '../src/railways.js'
await mkdir('public/tracks', { recursive: true })
async function load(rows, filename) {
  if (filename) return JSON.parse(await readFile(filename))
  const query =
    '[out:json][timeout:35];(' +
    rows.map(([, ...bounds]) => 'way[railway=tram][gauge](' + bounds.join(',') + ');').join('') +
    ');out tags geom;'
  const res = await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(query), {
    headers: { 'user-agent': 'Byway map assets/1.0' },
    signal: AbortSignal.timeout(55000),
  })
  if (!res.ok) throw Error('Overpass failed: ' + res.status)
  return res.json()
}
for (const [group, file] of [
  [regions.slice(0, 1), process.argv[2]],
  [regions.slice(1), process.argv[3]],
]) {
  const { elements, osm3s, remark } = await load(group, file)
  if (remark || !elements?.length) throw Error('Incomplete map response')
  for (const [id, s, w, n, e] of group) {
    const ways = []
    for (const { tags: t, id: way, geometry: g } of elements) {
      if (
        t.railway !== 'tram' ||
        t.service ||
        t.tunnel ||
        t.bridge ||
        (t.layer && Number(t.layer) !== 0) ||
        t.location === 'underground' ||
        t.embedded_rails === 'no' ||
        !/^\d{3,4}$/.test(t.gauge)
      )
        continue
      if (!g.some((p) => p.lat >= s && p.lat <= n && p.lon >= w && p.lon <= e)) continue
      const cable =
        t.cable_tram === 'cable' ||
        (id === 'sf' && t.gauge === '1067' && t.network === 'Muni' && t.electrified === 'no')
      ways.push({ way, gauge: +t.gauge, cable, points: g.map((p) => [p.lat, p.lon]) })
    }
    if (!ways.length) throw Error('No usable tracks in ' + id)
    console.log(id, ways.length, ways.filter((w) => w.cable).length)
    await writeFile(
      'public/tracks/' + id + '.json',
      JSON.stringify({
        date: osm3s.timestamp_osm_base,
        source: '© OpenStreetMap contributors · ODbL 1.0',
        ways,
      }) + '\n',
    )
  }
}
