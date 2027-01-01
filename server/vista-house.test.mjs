import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createClearance } from '../src/clearance.js'
import { roadbed } from '../src/ramps.js'
import { curbSide } from '../src/roadway.js'
import { vistaHouse } from '../src/vista-house.js'

test('Vista House clears its actual one-way loop and yields to a conflicting road', async () => {
  const source = await readFile('data/corridors/12/657/1464/roads.json.gz')
  const { elements } = JSON.parse(gunzipSync(source))
  const loop = elements.find((r) => r.id === 145892558)
  const project = (lat, lon) => [(lon + 122.24437835) * 77970, (45.5395671 - lat) * 111320]
  const city = { project, ground: () => 225, buildings: [{ id: 'w145892556' }, { id: 'other' }] }
  const points = loop.geometry.map(({ lat, lon }) => {
    const [x, z] = project(lat, lon)
    const r = Math.hypot(x, z)
    return { x, z, y: 225, dx: x / r, dz: z / r, half: 2.2 }
  })
  const meshes = []
  const group = {
    add(mesh) {
      meshes.push(mesh)
    },
  }
  const skip = new Set(['prior'])
  const clearance = createClearance(points, city)
  const v = vistaHouse(group, city, points[0], skip, clearance, roadbed(points))
  assert.deepEqual(v.skip, new Set(['prior', 'w145892556']))
  assert.deepEqual(skip, new Set(['prior']))
  for (const side of [-1, 1]) assert.equal(curbSide({ id: loop.id, ...loop.tags }, side), false)
  let highest = 0
  for (const { geometry } of meshes) {
    const p = geometry.attributes.position
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) - 225
      highest = Math.max(h, highest)
      if (h > 0) assert.equal(clearance.point(p.getX(i), p.getZ(i)), false)
    }
  }
  assert.ok(highest > 12.4 && highest < 13)
  const crossing = [-23, 23].map((x) => ({ x, z: 0, dx: 0, dz: 1, y: 225, half: 3 }))
  meshes.length = 0
  const occupied = createClearance(crossing, city)
  assert.equal(vistaHouse(group, city, points[0], skip, occupied, roadbed(crossing)), undefined)
  assert.equal(meshes.length, 0)
})
