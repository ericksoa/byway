import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { leaves, localMatrix, surveyTiles, unwrapTile } from '../src/survey-tiles.js'
import { projection } from '../src/geography.js'
const { items } = JSON.parse(readFileSync('public/survey/index.json', 'utf8'))

test('PLATEAU municipal bounds include Tokyo Station and skip non-Japanese locations', async (t) => {
  assert.equal(items.length, 308)
  assert.equal(new Set(items.map((d) => d.id)).size, items.length)
  for (const {
    url,
    bounds: [w, s, e, n],
  } of items) {
    assert.equal(new URL(url).origin, 'https://assets.cms.plateau.reearth.io')
    assert.ok(w < e && s < n)
  }
  const [lon, lat] = [139.7673, 35.6838]
  const tokyo = items.find((d) => d.id === '13101_bldg_lod2')
  const [w, s, e, n] = tokyo.bounds
  assert.ok(w < lon && lon < e && s < lat && lat < n)
  const request = t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected request')
  })
  const layer = surveyTiles({}, { lat: 47.6, lon: -122.3 })
  assert.equal((await layer.load()).children.length, 0)
  assert.equal(request.mock.callCount(), 0)
  layer.dispose()
})

test('tile selection respects bounds and permits only same-origin B3DM leaves', () => {
  const data = items[0],
    tile = (x, y, uri) => ({
      boundingVolume: { region: [x, y, x + 0.001, y + 0.001].map((d) => (d * Math.PI) / 180) },
      content: { uri },
    })
  const root = {
    ...tile(139.767, 35.683, 'parent.b3dm'),
    children: [
      tile(139.767, 35.683, 'data/data428.b3dm'),
      tile(138.1, 34.3, 'far.b3dm'),
      tile(139.767, 35.683, 'https://untrusted.example/external.b3dm'),
      tile(139.767, 35.683, 'nested.json'),
    ],
  }
  const result = leaves(data, root, 139.7673, 35.6838)
  assert.equal(result.length, 1)
  assert.ok(result[0].url.endsWith('/data/data428.b3dm'))
  assert.equal(leaves(data, root, 139.3, 35.3).length, 0)
  assert.throws(() => unwrapTile(new ArrayBuffer(14)), /Invalid B3DM/)
})

test('a glTF Y-up tile is projected to east/up/south and preserves local meters', () => {
  const lat = 35.68,
    lon = 139.767,
    phi = (lat * Math.PI) / 180,
    lambda = (lon * Math.PI) / 180
  const s = Math.sin(phi),
    c = Math.cos(phi),
    u = Math.sin(lambda),
    v = Math.cos(lambda)
  const major = 6378137,
    e2 = 0.0066943799901413165,
    radius = major / Math.sqrt(1 - e2 * s * s)
  const center = [(radius + 50) * c * v, (radius + 50) * c * u, (radius * (1 - e2) + 50) * s]
  const matrix = localMatrix(projection(lat, lon), center)
  assert.ok(new T.Vector3().applyMatrix4(matrix).length() < 1e-5)
  for (const [vec, wanted] of [
    [
      [c * v, s, -c * u],
      [0, 1, 0],
    ],
    [
      [-u, 0, -v],
      [1, 0, 0],
    ],
    [
      [-s * v, c, s * u],
      [0, 0, -1],
    ],
  ])
    assert.ok(new T.Vector3(...vec).applyMatrix4(matrix).distanceTo(new T.Vector3(...wanted)) < 0.01)
})

test('clearance removes only impacted survey substitutions and restores them after a seek', () => {
  const layer = surveyTiles({}, { lat: 35.682, lon: 139.768 })
  for (let i = 0; i < 2; i++) {
    const building = new T.Group()
    building.userData = { feature: 'bldg-' + i, skip: new Set(['w' + i]) }
    building.add(new T.Mesh())
    layer.group.add(building)
  }
  const first = layer.group.children[0].children[0]
  assert.equal(layer.applyClearance({ landmark: (m) => m === first }), true)
  assert.deepEqual([...layer.skip], ['w1'])
  assert.equal(layer.group.children[0].visible, false)
  assert.equal(layer.applyClearance({ landmark: () => false }), true)
  assert.deepEqual([...layer.skip], ['w0', 'w1'])
  assert.equal(layer.group.children[0].visible, true)
  assert.equal(layer.applyClearance({ landmark: () => false }), false)
  layer.dispose()
  assert.equal(layer.skip.size, 0)
})
