import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { sweetbriar } from '../src/sweetbriar.js'
import { projection } from '../src/geography.js'
import { createClearance } from '../src/clearance.js'

async function scene() {
  const city = { ...projection(45.51619, -122.3828), ground: () => 72.3 }
  const { buildings } = JSON.parse(await readFile('public/geography/16/10489/23441/district.json'))
  city.buildings = buildings
    .filter(([id]) => ['w370803840', 'w370803966'].includes(id))
    .map(([id, line, tags]) => ({
      id,
      height: tags.height,
      base: 0,
      outline: line.map(([x, y]) => city.project(y, x)),
      district: 'troutdale',
    }))
  const skip = new Set(),
    parts = []
  const draw = (x, z, points = []) =>
    sweetbriar({ add: (mesh) => parts.push(mesh) }, city, { x, z }, skip, createClearance(points, city))
  return { city, parts, draw, skip }
}

test('Sweetbriar replaces the two surveyed footprints once and leaves the base map unchanged', async () => {
  const { draw, parts, skip, city } = await scene()
  assert.equal(draw(1800, 0), undefined)
  assert.equal(parts.length, 0)
  const result = draw(-20, 20)
  assert.ok(result.school)
  assert.equal(result.park, false)
  assert.deepEqual([...result.skip], ['w370803840', 'w370803966'])
  assert.equal(skip.size, 0)
  assert.equal(city.buildings.length, 2)
  assert.ok(parts.some((p) => p.material === 'glazing'))
  for (const p of parts) {
    const { position, uv, color } = p.geometry.attributes
    assert.equal(position.count, uv.count)
    assert.equal(position.count, color.count)
    assert.ok(position.array.every(Number.isFinite))
  }
})

test('Street clearance wins over the school entrance and the park marker', async () => {
  const { city, draw } = await scene()
  const lane = (x, z) => [-4, 4].map((offset) => ({ x: x + offset, z, dx: 0, dz: 1, half: 2, y: 72.3 }))
  assert.equal(draw(0, 0, lane(0, 0)).school, false)
  const [x, z] = city.project(45.516222, -122.37985)
  assert.ok(draw(x, z).park)
  assert.equal(draw(x, z, lane(x, z)).park, false)
  city.buildings[0].outline.pop()
  assert.equal(draw(0, 0).school, false)
})
