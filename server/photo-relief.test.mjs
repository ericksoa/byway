import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import * as T from 'three'
import { Batch } from '../src/batch.js'
import { installBuildings, photographedWall, photoWindow } from '../src/building-atlas.js'
import { configureWallMaterial, validRelief } from '../src/photo-relief.js'

const unit = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]
const door = { kind: 'door', box: [0.27, 0.25, 0.6, 0.99], depth: 0.55, arch: 0.22 }
const windowPane = { kind: 'window', box: [0.74, 0.25, 0.89, 0.66], depth: 0.24 }
const relief = {
  openings: [door, windowPane],
  bands: [{ kind: 'sign', box: [0.16, 0.02, 0.65, 0.095], depth: 0.31 }],
  awnings: [{ style: 'slope', box: [0.03, 0.12, 0.23, 0.2], depth: 1.1 }],
  balconies: [{ box: [0.72, 0.55, 0.92, 0.7], depth: 0.89, color: '#182835' }],
}
function make(face, { width = 10, height = 10, y1 = 0, y2 = 0 } = {}) {
  const surface = new Batch(),
    shell = new Batch(),
    edges = new Batch()
  const pt = (t, y, z = 0) => [(face.start + (face.end - face.start) * t) * width, y, z]
  photographedWall({
    face,
    pt,
    width: Math.abs(face.end - face.start) * width,
    y1,
    y2,
    bottom: -1,
    top: height,
    shell,
    edges,
    realSurface: () => surface,
    trim: '#896642',
    tint: [1, 1, 1],
  })
  return { surface, shell, edges }
}
function trace(draw) {
  const material = new T.MeshBasicMaterial({ side: T.DoubleSide })
  const group = new T.Group()
  for (const [key, batch] of Object.entries(draw)) {
    if (!batch.p.length) continue
    batch.draw(group, material, true).name = key
  }
  return (x, y) =>
    new T.Raycaster(new T.Vector3(x, y, 3), new T.Vector3(0, 0, -1)).intersectObjects(group.children)[0]
}
const close = (n, target) => assert.ok(Math.abs(n - target) < 0.0001, n + ' expected ' + target)
const sample = {
  wall: [
    [0, 0],
    [10, 0],
  ],
  uv: unit,
  relief,
  start: 0,
  end: 1,
}
test('photographic openings remove the front skin, and the arch, sill, rail and canopy are solid at their own depths', () => {
  const { surface, shell, edges } = make(sample)
  const hit = trace({ surface, shell, edges })
  close(hit(4, 5).point.z, -0.55)
  close(hit(7.9, 6.3).point.z, -0.24)
  close(hit(2.8, 7.2).point.z, 0)
  close(hit(4.35, 7.2).point.z, -0.55)
  close(hit(3, 9.5).point.z, 0.31)
  close(hit(1.4, 8.2).point.z, 1.1)
  close(hit(7.9, 2.84).point.z, 0.89)
  const markers = new Set(surface.c.filter((_, i) => i % 3 === 2))
  assert.deepEqual([...markers].sort(), [0, 1])
})
test('reversing and trimming the wall keeps the photographed coordinate and does not paste the entire door twice', () => {
  const plain = { ...sample, relief: { openings: [door] } }
  for (const [start, end] of [
    [0, 1],
    [1, 0],
    [0.22, 0.51],
    [0.52, 0.22],
  ]) {
    const { surface } = make({ ...plain, start, end })
    const hit = trace({ surface })(4.3, 5.2)
    close(hit.point.z, -0.55)
    close(hit.uv.x, 0.43)
    close(hit.uv.y, 1 - (10 - 5.2) / 10.36)
    assert.equal(trace({ surface })(9.8, 4) != null, Math.max(start, end) === 1)
  }
})
test('bad geometry cannot introduce overlapping openings, invalid profiles or uncontrolled protrusions', () => {
  assert.ok(validRelief(relief))
  for (const data of [
    { openings: [door, door] },
    { openings: [{ ...door, arch: 0.51 }] },
    { openings: [{ ...door, box: [0.2, 0.5, 0.1, 0.9] }] },
    { openings: [{ ...door, depth: NaN }] },
    { awnings: [{ style: 'gable', depth: 0.8, box: [0, 0.4, 1, 0.5], roof: [0.6, 0.35, 0.3] }] },
    { balconies: [{ box: [0, 0.1, 1, 0.4], depth: 1.3 }] },
    { steps: [{ box: [0, 0.9, 1, 1], depth: 0.9, count: -1 }] },
  ])
    assert.equal(validRelief(data), false)
})
test('the geometric photo layer shares one material while preserving the window mask', () => {
  const mat = configureWallMaterial(new T.MeshStandardMaterial())
  assert.equal(mat.vertexColors, true)
  const shader = { ...T.ShaderLib.standard }
  mat.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /diffuseColor.rgb \*= vColor.r/)
  assert.match(shader.fragmentShader, /roughnessFactor, vColor.b/)
  mat.dispose()
})
test('every detailed public wall fits its source crop and the road setback, including shared images and subedges', async () => {
  const root = 'public/geography/',
    get = async (p) => JSON.parse(await readFile(root + p))
  const index = await get('index.json')
  let checked = 0,
    segments = 0
  for (const { key } of index.chunks) {
    const { features } = await get(key + '/buildings.geojson'),
      media = await get(key + '/sources.json')
    const [lon, lat] = features[0].geometry.coordinates[0][0]
    const city = installBuildings(
      {
        buildings: [],
        project: (y, x) => [(x - lon) * 111320 * Math.cos((lat * Math.PI) / 180), (lat - y) * 111320],
        tiled: true,
      },
      [{ key, media, features }],
    )
    for (const b of city.buildings) {
      const seen = new Set()
      for (const face of Object.values(b.survey.walls)) {
        if (!face.relief) continue
        assert.ok(validRelief(face.relief), face.id)
        const [[x, z], [u, v]] = face.wall,
          width = Math.hypot(x - u, z - v)
        // Rotate to a test plane to measure protrusion independent of azimuth.
        const local = {
          ...face,
          wall: [
            [0, 0],
            [width, 0],
          ],
        }
        const { surface, edges, shell } = make(local, { width, height: b.height, y1: 0.15, y2: -0.2 })
        const [l, low, r, high] = city.photoWindows['store:' + face.image]
        for (const mesh of [surface, edges, shell]) {
          assert.ok(mesh.p.every(Number.isFinite) && mesh.c.every(Number.isFinite))
          assert.equal(mesh.p.length % 9, 0)
          for (let i = 0; i < mesh.p.length; i += 3) {
            const d = mesh.p[i + 2]
            assert.ok(d >= -0.651 && d <= 1.121, face.id)
          }
        }
        for (let i = 0; i < surface.uv.length; i += 2) {
          const x = surface.uv[i],
            y = surface.uv[i + 1]
          assert.ok(
            x >= l - 0.0001 && x <= r + 0.0001 && y >= low - 0.0001 && y <= high + 0.0001,
            face.id + ' crop',
          )
        }
        seen.add(face.id)
        segments++
      }
      checked += seen.size
    }
  }
  assert.ok(checked >= 35 && segments > checked)
  const [left, , right] = photoWindow({ uv: unit })
  assert.deepEqual([left, right], [0, 1])
})
