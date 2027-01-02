// Merge the two new public itineraries into the existing geographic catalog.
// In shared SF and Marin tiles retain earlier cells and unrelated road records.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
const root = process.argv[2]
if (!root) throw Error('Supply the staging directory')
const digest = (b) => createHash('sha256').update(b).digest('hex')
const read = (f) => JSON.parse(readFileSync(f))
const paths =
  root === '--align-terrain'
    ? []
    : [
        ['roads', 'data/corridors', 'index.json', join(root, 'stage/data/corridors')],
        ['landscape', 'public/geography', 'corridors.json', join(root, 'pack')],
      ]
function mixed(p, old) {
  assert.equal(p.osm3s.timestamp_osm_base, old.osm3s.timestamp_osm_base)
  if (p.elements) {
    const ids = new Set(p.elements.map((r) => r.type + r.id))
    for (const item of old.elements) if (!ids.has(item.type + item.id)) p.elements.push(item)
  } else {
    const keys = new Set(p.cells.map((c) => c.key))
    for (const item of old.cells) if (!keys.has(item.key)) p.cells.push(item)
    p.imagery = { ...old.imagery, ...p.imagery }
  }
}
for (const [kind, output, manifest, source] of paths) {
  const catalog = read(join(output, manifest)),
    next = read(join(source, manifest)),
    rows = new Map(catalog.chunks.map((c) => [c.key, c]))
  if (next.routes) {
    assert.equal(next.osm3s.timestamp_osm_base, catalog.osm3s.timestamp_osm_base)
    catalog.routes = [...new Set([...catalog.routes, ...next.routes])]
  }
  for (const row of next.chunks) {
    assert.match(row.key, /^12\/\d+\/\d+$/)
    const name = row.key + '/' + kind + '.json.gz',
      out = join(output, name)
    let bytes = readFileSync(join(source, name))
    assert.equal(digest(bytes), row.sha256)
    const data = JSON.parse(gunzipSync(bytes))
    assert.equal(data.key, row.key)
    const prior = rows.get(row.key)
    if (prior) {
      const old = readFileSync(out)
      assert.equal(digest(old), prior.sha256)
      mixed(data, JSON.parse(gunzipSync(old)))
      row.bbox = row.bbox.map((v, i) =>
        i < 2 ? Math.min(v, prior.bbox[i]) : Math.max(v, prior.bbox[i]),
      )
      if (data.elements) row.count = data.elements.length
      else {
        row.cells = data.cells.length
        for (const n of ['buildings', 'barriers', 'spans'])
          row[n] = data.cells.reduce((s, c) => s + (c[n]?.length ?? 0), 0)
        for (const [name, mapped] of [
          ['mappedTrees', true],
          ['crowns', false],
        ])
          row[name] = data.cells.reduce(
            (s, c) => s + c.trees.filter((a) => a.length > 4 === mapped).length,
            0,
          )
      }
      bytes = gzipSync(JSON.stringify(data), { level: 6 })
      row.sha256 = digest(bytes)
    } else assert(!existsSync(out), 'Unindexed target: ' + name)
    mkdirSync(dirname(out), { recursive: true })
    writeFileSync(out, bytes)
    rows.set(row.key, row)
  }
  catalog.chunks = [...rows.values()]
  writeFileSync(join(output, manifest), JSON.stringify(catalog, null, 2) + '\n')
  console.log(kind, next.chunks.length)
  if (kind === 'landscape') {
    for (const dir of ['9', '12'])
      for (const file of readdirSync(join(source, dir), { recursive: true })) {
        if (
          !/^(\d+\/\d+\/(ground-[01][01]\.webp|relief(-[01][01])?\.png)|redwood-photos\.json)$/.test(
            file,
          )
        )
          continue
        const dest = join(output, dir, file)
        mkdirSync(dirname(dest), { recursive: true })
        copyFileSync(join(source, dir, file), dest)
      }
  }
}

// Align only the samples exactly shared with the retained survey. Old SF
// and Marin cells use the 1/3 arc-second DEM. Their values can differ from
// the dynamic 3DEP surface even at identical locations. Work in global
// sample coordinates so corner ownership survives a packet boundary.
function alignTerrain() {
  const folder = 'public/geography',
    manifest = join(folder, 'corridors.json')
  const index = read(manifest),
    area = read('data/corridors/redwood-area.json')
  const id = (x, y) => x * 65536 + y
  const selected = new Set()
  for (const [y, l, r] of area.bands) for (let x = l; x <= r; x++) selected.add(id(x, y))
  assert.equal(selected.size, area.cells)
  const movable = new Set(),
    fixed = new Set(),
    near = new Set()
  const packet = (pos) => '12/' + Math.floor(pos / 65536 / 16) + '/' + Math.floor((pos % 65536) / 16)
  for (const pos of selected) {
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1]) {
        const other = pos + id(dx, dy)
        if (selected.has(other)) continue
        movable.add(pos)
        fixed.add(other)
        near.add(packet(other))
      }
  }
  const load = (row) => {
    const file = join(folder, row.key, 'landscape.json.gz')
    const bytes = readFileSync(file)
    assert.equal(digest(bytes), row.sha256, file)
    return JSON.parse(gunzipSync(bytes))
  }
  function visit(data, ids, fn) {
    for (const cell of data.cells) {
      const [, x, y] = cell.key.split('/').map(Number)
      if (!ids.has(id(x, y))) continue
      const grid = cell.ground
      assert.equal(grid.length, 65 ** 2)
      let z = 0
      for (let i = 0; i < grid.length; i++) {
        z += grid[i]
        const u = i % 65,
          v = Math.floor(i / 65)
        if (u !== 0 && u !== 64 && v !== 0 && v !== 64) continue
        const key = (x * 64 + u) * 2 ** 22 + y * 64 + v
        z = fn(key, z, i, grid)
      }
    }
  }
  const heights = new Map(),
    affected = new Set()
  for (const row of index.chunks) {
    if (!near.has(row.key)) continue
    const data = load(row)
    for (const c of data.cells) {
      const [, x, y] = c.key.split('/').map(Number)
      if (!fixed.has(id(x, y))) continue
      for (const dx of [-1, 0, 1])
        for (const dy of [-1, 0, 1]) {
          const pos = id(x + dx, y + dy)
          if (selected.has(pos)) affected.add(packet(pos))
        }
    }
    visit(data, fixed, (key, z) => {
      if (heights.has(key)) assert.equal(heights.get(key), z, 'Conflicting previous survey at ' + key)
      heights.set(key, z)
      return z
    })
  }
  let total = 0
  for (const row of index.chunks) {
    if (!affected.has(row.key)) continue
    const data = load(row)
    let changes = 0
    visit(data, movable, (key, z, i, grid) => {
      const target = heights.get(key)
      if (target === undefined || target === z) return z
      // The stream is delta coded. Undo the correction at the very
      // next sample to keep each interior value exactly as supplied.
      grid[i] += target - z
      if (i + 1 < grid.length) grid[i + 1] -= target - z
      changes++
      return target
    })
    if (!changes) continue
    const bytes = gzipSync(JSON.stringify(data), { level: 6 })
    row.sha256 = digest(bytes)
    writeFileSync(join(folder, row.key, 'landscape.json.gz'), bytes)
    total += changes
    console.log(row.key, changes, 'matched elevation samples')
  }
  if (total) writeFileSync(manifest, JSON.stringify(index, null, 2) + '\n')
  console.log(total, 'updated samples')
}

alignTerrain()
