import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { addFurniture } from '../src/furniture.js'
import { geometryArrays, nativeInstances } from '../src/native-export.js'

test('street furniture has grounded, metric, indexed meshes with valid native UVs', async () => {
  const pack = JSON.parse(gunzipSync(await readFile('public/furniture/street.json.gz')))
  for (const kind of ['seat', 'bench', 'hydrant', 'bin', 'planter']) {
    const mesh = new T.BufferGeometryLoader().parse(pack[kind])
    mesh.computeBoundingBox()
    const { min, max } = mesh.boundingBox
    assert.equal(min.y, 0)
    assert.ok(max.y >= 0.44 && max.y < 1.05)
    assert.ok(Math.abs(max.x + min.x) < 0.001 && Math.abs(max.z + min.z) < 0.001)
    const { index, position, normal, uv } = geometryArrays(mesh)
    assert.ok(
      index.length > 0 && index.length < 15000 && index.every((i) => i >= 0 && i < position.length / 3),
    )
    assert.equal(position.length, normal.length)
    assert.equal(uv.length * 3, position.length * 2)
    assert.ok(uv.every((n) => n > 0 && n < 1))
  }
})

test('mapped props follow sloped sidewalk and terrain triangles, omitting unsafe footprints', () => {
  const group = new T.Group(),
    road = new T.Group(),
    district = new T.Group()
  const concrete = new T.MeshBasicMaterial(),
    asphalt = new T.MeshBasicMaterial()
  const city = {
    id: 'us/test',
    ground: () => 23,
    trees: [{ x: 102, z: 6 }],
    buildings: [
      {
        outline: [
          [107, 5],
          [109, 5],
          [109, 7],
          [107, 7],
        ],
      },
    ],
  }
  const points = [
    { x: 80, z: 0, half: 4 },
    { x: 120, z: 0, half: 4 },
  ]
  function surface(x, u, z, v, height, material, indexed = false) {
    const geo = new T.BufferGeometry()
    const corners = [
      [x, z],
      [u, z],
      [x, v],
      [u, v],
    ]
    geo.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        corners.flatMap(([a, b]) => [a, height + (a - 100) * 0.05, b]),
        3,
      ),
    )
    geo.setIndex([0, 2, 3, 0, 3, 1])
    return new T.Mesh(indexed ? geo : geo.toNonIndexed(), material)
  }
  road.add(surface(80, 120, 4, 7, 23.15, concrete), surface(104, 106, 4, 7, 23, asphalt))
  district.userData.ground = surface(80, 120, -20, 20, 22.67, concrete, true)
  district.add(district.userData.ground, surface(102, 108, 8, 14, 22.75, asphalt))
  group.add(district)
  const rows = [
    [100, 6],
    [100, 6],
    [100, 7],
    [100, 2],
    [102, 6],
    [105, 6],
    [108, 6],
    [105, 10],
    [110, 10],
  ].map(([x, z]) => ({ x, z, kind: 'bin' }))
  const remove = addFurniture(group, city, rows, { x: 100, z: 0 }, points, { road, asphalt, concrete })
  const mesh = group.children.find((o) => o.isInstancedMesh)
  assert.equal(mesh.count, 2)
  const { instances: m } = nativeInstances(mesh)
  assert.deepEqual([m[12], m[14], m[28], m[30]], [100, 6, 110, 10])
  assert.ok(Math.abs(m[13] - 23.142) < 0.001)
  assert.ok(Math.abs(m[29] - 23.162) < 0.001)
  assert.ok(Math.abs(m[4] + 0.05) < 0.001)
  remove()
  assert.deepEqual(group.children, [district])
})
