// Optional offline logo import. Supply a directory containing tags.json,
// wd.json and commons.json to use previously collected source metadata.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
const ua = { 'User-Agent': 'Byway map build/1.0 (https://github.com/ericksoa/byway)' }
const tmp = process.argv[2]
const read = async (p) => JSON.parse(await readFile(p))
const cached = async (key, run) => (tmp ? read(tmp + '/' + key + '.json') : run())
const folder = 'public/brands/'
await mkdir(folder, { recursive: true })
const pois = new Map()
for (const c of (await read('public/cities/catalog.json')).places.filter((p) => p.local)) {
  const file = 'public/businesses/' + c.id.replace('/', '-') + '.json.gz'
  const data = JSON.parse(gunzipSync(await readFile(file)))
  for (const [, , rows] of data.rows)
    for (const p of rows) {
      if (
        /^n\d+$/.test(p.id) &&
        p.name &&
        ['fast_food', 'cafe', 'restaurant', 'convenience', 'coffee'].includes(p.category)
      )
        pois.set(p.id, p)
    }
}
const fetchJSON = async (url, init = {}) => {
  const r = await fetch(url, { headers: ua, ...init })
  if (!r.ok) throw Error('Lookup failed ' + r.status)
  return r.json()
}
const osm = await cached('tags', () =>
  fetchJSON(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({
      data:
        '[out:json][timeout:45];node(id:' +
        Array.from(pois.keys(), (s) => s.slice(1)).join(',') +
        ')["brand:wikidata"];out tags;',
    }),
  }),
)
if (osm.remark || !osm.osm3s?.copyright?.includes('ODbL')) throw Error('Invalid OSM source')
const verified = osm.elements.filter(
  (e) =>
    e.type === 'node' &&
    pois.get('n' + e.id)?.name === e.tags?.name &&
    /^Q\d+$/.test(e.tags['brand:wikidata']),
)
const ids = Array.from(new Set(verified.map((e) => e.tags['brand:wikidata'])))
const wd = await cached('wd', async () => {
  const entities = {}
  for (let i = 0; i < ids.length; i += 40) {
    const url = new URL('https://www.wikidata.org/w/api.php')
    url.search = new URLSearchParams({
      action: 'wbgetentities',
      ids: ids.slice(i, i + 40).join('|'),
      format: 'json',
      props: 'claims|labels',
      languages: 'en',
    })
    Object.assign(entities, (await fetchJSON(url)).entities)
  }
  return { entities }
})
const choices = new Map()
for (const id of ids) {
  const rows = (wd.entities[id]?.claims?.P154 || []).filter(
    (c) =>
      c.rank !== 'deprecated' &&
      !c.qualifiers?.P582 &&
      !c.qualifiers?.P1001 &&
      c.mainsnak.datavalue?.type === 'string',
  )
  const live = rows.filter((c) => c.rank === 'preferred')
  const pool = live.length ? live : rows
  if (pool.length === 1) choices.set(id, pool[0])
}
const records = await cached('commons', async () => {
  const files = {},
    names = [...choices.values()].map((c) => 'File:' + c.mainsnak.datavalue.value)
  for (let i = 0; i < names.length; i += 25) {
    const url = new URL('https://commons.wikimedia.org/w/api.php')
    url.search = new URLSearchParams({
      action: 'query',
      titles: names.slice(i, i + 25).join('|'),
      format: 'json',
      prop: 'imageinfo',
      iiprop: 'url|extmetadata|sha1|size|mime|timestamp',
    })
    for (const p of Object.values((await fetchJSON(url)).query.pages))
      files[p.title.slice(5)] = p.imageinfo?.[0]
  }
  return files
})
const manifest = {}
for (const [id, c] of choices) {
  const file = c.mainsnak.datavalue.value,
    asset = records[file],
    m = asset?.extmetadata
  if (
    !m ||
    m.License?.value !== 'pd' ||
    m.Copyrighted?.value !== 'False' ||
    !m.Categories?.value?.split('|').includes('PD textlogo') ||
    asset.size > 80000
  )
    continue
  if (!asset.url.startsWith('https://upload.wikimedia.org/')) continue
  const response = await fetch(asset.url, { headers: ua })
  if (!response.ok) continue
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length !== asset.size || createHash('sha1').update(bytes).digest('hex') !== asset.sha1)
    continue
  const ext = { 'image/svg+xml': 'svg', 'image/png': 'png', 'image/jpeg': 'jpg' }[asset.mime]
  if (!ext) continue
  if (
    ext === 'svg' &&
    /<(?:script|foreignObject|iframe|image)\b|\bon\w+\s*=|(?:xlink:)?href\s*=\s*["'](?!#)|<!ENTITY|@import/i.test(
      bytes.toString(),
    )
  )
    continue
  const name = id + '.' + ext
  await writeFile(folder + name, bytes)
  const author = (m.Artist?.value || 'Unknown')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/(Unknown author)+/g, 'Unknown author')
    .trim()
  const meta = {
    brandId: id,
    image: '/brands/' + name,
    url: asset.descriptionurl,
    license: 'Public domain (PD-textlogo)',
    author,
    date: asset.timestamp.slice(0, 10),
    osmDate: osm.osm3s.timestamp_osm_base.slice(0, 10),
    statement: 'https://www.wikidata.org/entity/statement/' + c.id.replace('$', '-'),
    width: asset.width,
    height: asset.height,
  }
  for (const e of verified.filter((e) => e.tags['brand:wikidata'] === id))
    manifest['n' + e.id] = {
      ...meta,
      name: e.tags.name,
      osm: 'https://www.openstreetmap.org/node/' + e.id,
    }
  console.log(id, file)
}
await writeFile(folder + 'index.json', JSON.stringify(manifest) + '\n')
console.log(Object.keys(manifest).length, 'exact nodes')
