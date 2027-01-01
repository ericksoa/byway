import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, readdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import sharp from 'sharp'
import { streetStore } from './street-store.mjs'
import { photograph } from './aerial-check.mjs'
import { streetMap } from '../src/street-layers.js'
import { offsetLine, streetBounds, tileKey } from '../src/street-data.js'

const path = Array.from({ length: 17 }, (_, i) => [-100, 45 + i * 0.00005, 3.5])
const input = { path, text: 'Some private details that should never be saved' }
const empty = { publicFeatures: [], edits: [] }
const interpret = async () => ({
  features: [{ kind: 'fence', side: 'right', material: 'wood' }],
  model: 'example',
})
const check = async () => null
async function fixture(t, extra) {
  const root = await mkdtemp(join(tmpdir(), 'byway-observations-'))
  t.after(() => rm(root, { force: true, recursive: true }))
  return { root, ...streetStore({ root, interpret, check, ...extra }) }
}
test('preview only, then persist the roadside on the map and undo after a restart', async (t) => {
  const store = await fixture(t)
  const { draft } = await store.preview(input)
  assert.equal(draft.tile, tileKey(draft.center))
  assert.deepEqual(await readdir(store.root), [])
  const east = draft.features[0].geometry.coordinates
  assert.ok(east.every(([lon]) => lon > -100))
  assert.deepEqual(east, offsetLine(path.toReversed(), 'left', 9).reverse())
  assert.deepEqual(east, offsetLine(path.toReversed(), 'east', 9).reverse())
  assert.throws(() => offsetLine(path, 'north', 9), /bends/)
  const saved = await store.save(draft.id)
  assert.deepEqual(saved.bbox, streetBounds(saved.features))
  const file = join(store.root, saved.id + '.geojson')
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o077, 0)
  assert.ok(!(await readFile(file, 'utf8')).includes('private details'))
  const another = streetStore({ root: store.root })
  assert.deepEqual(await another.nearby([-100, 45]), [draft])
  assert.deepEqual(await another.nearby([0, 0]), [])
  const city = { project: (lat, lon) => [lon + 100, 45 - lat] }
  const view = streetMap(
    city,
    { ...empty, edits: [saved] },
    { ...saved, features: saved.features.map((f) => ({ ...f, id: 'retry' })) },
  )
  assert.equal(view.length, 1)
  assert.ok(view[0].line[0][0] > 0)
  await another.remove(draft.id)
  assert.deepEqual(await store.nearby([-100, 45]), [])
  await assert.rejects(store.save(draft.id), /again/)
  await assert.rejects(store.remove('../other'), /Invalid/)
})
test('reject unbounded input, malformed coordinates and expired previews', async (t) => {
  let now = 1
  const store = await fixture(t, { now: () => now })
  for (const invalid of [
    [],
    [
      [0, 0, 4],
      [8, 8, 4],
    ],
    [[0, 0, -2], path[1]],
    [[181, 45, 3], path[0]],
    path.concat(path, path, path, path, path),
  ])
    await assert.rejects(store.preview({ ...input, path: invalid }))
  const { draft } = await store.preview(input)
  now += 601000
  await assert.rejects(store.save(draft.id), /again/)
  assert.deepEqual(await readdir(store.root), [])
})
test('scan proposes only supported canopy locations and no synthetic tree when coverage is missing', async (t) => {
  const store = await fixture(t, {
    interpret: () => assert.fail('text inference was not requested'),
    check: async (draft) => ({
      source: 'Aerial',
      checks: {
        [draft.features[0].id]: {
          locations: [
            [-100, 45],
            [-100, 45.00001],
            [-100, 45.0004],
          ],
        },
      },
    }),
  })
  const { draft } = await store.preview({ scan: true, path })
  assert.equal(draft.features.length, 2)
  assert.equal(draft.features[0].geometry.type, 'Point')
  assert.equal(draft.features[0].properties.evidence, 'aerial estimate')
  const noImage = await fixture(t)
  await assert.rejects(noImage.preview({ scan: true, path }), /No suitable/)
})
test('georeferenced RGB measurements distinguish dark green cover from paving and bright grass', async () => {
  const disk = async (color) =>
    photograph(
      await sharp({ create: { width: 100, height: 100, channels: 3, background: color } })
        .png()
        .toBuffer(),
      [-0.0005, -0.0005, 0.0005, 0.0005],
    )
  const leaves = await disk('#254528')
  assert.equal(leaves([0, 0]).canopy, true)
  assert.equal(leaves([1, 0]), null)
  assert.equal((await disk('#aaaaaa'))([0, 0]).canopy, false)
  assert.equal((await disk('#b0d280'))([0, 0]).canopy, false)
})
test('every published roadside feature has one source, a valid geographic extent, and one owner', async () => {
  const read = async (p) => JSON.parse(await readFile('public/geography/' + p, 'utf8'))
  const { chunks } = await read('streets.json')
  const seen = new Set()
  for (const { key, bbox, count } of chunks) {
    const { features, sources } = await read(key + '/streets.geojson')
    assert.deepEqual(streetBounds(features), bbox)
    assert.equal(count, features.length)
    for (const f of features) {
      assert.ok(!seen.has(f.id))
      seen.add(f.id)
      assert.ok(sources[f.properties.source].url.startsWith('https://'))
      const g = f.geometry
      assert.equal(
        key,
        tileKey(
          g.type === 'Point' ? g.coordinates : g.coordinates[Math.floor(g.coordinates.length / 2)],
        ),
      )
      if (g.type === 'Point') assert.ok(f.properties.greenPercent > 0)
    }
  }
  assert.ok(seen.size > 0)
})

test('a directory set at server startup is used by both local previews and subsequent reads', async (t) => {
  const store = streetStore({ interpret, check })
  const before = process.env.BYWAY_STREETS_DIR
  const { root } = await fixture(t)
  process.env.BYWAY_STREETS_DIR = root
  t.after(() => {
    if (before === undefined) delete process.env.BYWAY_STREETS_DIR
    else process.env.BYWAY_STREETS_DIR = before
  })
  const { draft } = await store.preview(input)
  await store.save(draft.id)
  assert.deepEqual(await readdir(root), [draft.id + '.geojson'])
  assert.deepEqual(await streetStore({ root }).nearby(draft.center), [draft])
  await store.remove(draft.id)
  assert.deepEqual(await readdir(root), [])
})
