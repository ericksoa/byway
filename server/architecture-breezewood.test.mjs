import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Mesh } from 'three'
import east from '../data/corridors/breezewood-east.json' with { type: 'json' }
import west from '../data/corridors/breezewood.json' with { type: 'json' }
import sampled from '../data/districts/breezewood-roofs.json' with { type: 'json' }
import survey from '../data/districts/breezewood-buildings.json' with { type: 'json' }
import { breezewoodBuildings } from '../src/breezewood-buildings.js'
import { createClearance } from '../src/clearance.js'
import { projection } from '../src/geography.js'
import { trackFor } from '../src/trip.js'

const city = {
  ...projection(...survey.origin),
  ground: (x, z) => 394 + 0.009 * x - 0.003 * z,
  buildings: [],
}
const center = { x: 0, z: 0 }

test('both directions through Breezewood keep the shops and open pump islands clear of the road', () => {
  for (const [route, at] of [
    [east, 5020],
    [west, 1145],
  ]) {
    const track = trackFor(route)
    const lane = track.stations(at - 415, at + 414, 3).map((d) => {
      const [lon, lat] = track.point(d)
      const [x, z] = city.project(lat, lon)
      const angle = (track.bearing(d, 4) * Math.PI) / 180
      return { x, z, y: city.ground(x, z), dx: Math.cos(angle), dz: Math.sin(angle), half: 5 }
    })
    const clearance = createClearance(lane, city)
    const materials = new Set()
    const group = {
      add({ geometry, material }) {
        const { position, color, normal, uv } = geometry.attributes
        for (const a of [position, color, normal, uv]) {
          assert.equal(a.count, position.count)
          assert.ok(a.array.every(Number.isFinite), material)
        }
        assert.equal(clearance.landmark(new Mesh(geometry)), false, material)
        materials.add(material)
      },
    }
    const result = breezewoodBuildings(group, city, center, new Set(), clearance)
    assert.ok(materials.has('concrete') && materials.has('asphalt') && materials.has('glazing'))
    assert.equal(result.kinds.breezewoodDiner, 1)
    assert.ok(result.kinds.breezewoodMeasured >= 14)
    for (const model of sampled.roofs) {
      assert.ok(model.checks >= 16 && model.medianCm <= 53 && model.p85Cm <= 142)
      assert.equal(model.triangles.length % 3, 0)
      assert.ok(model.triangles.every((i) => model.points[i] && i >= 0))
    }
    assert.equal(result.kinds.breezewoodShell, 2)
    for (const site of survey.survey) {
      assert.ok(site.samples.every((n) => n > 0))
      if (!['vacant', 'sheetz', 'sunoco', 'mobil', 'marathon', 'exxon', 'shell'].includes(site.kind))
        continue
      assert.ok(result.skip.has(site.id), site.kind)
      assert.ok(result.open(...site.center))
    }
  }
})
test('the two Shell pump roofs retain the outer ways of the same multipolygon', () => {
  const roofs = survey.survey.filter((item) => item.osmRelation === 13196451)
  assert.deepEqual(roofs.map((r) => r.id).sort(), ['w167177330', 'w314618541'])
  const prior = new Set([roofs[0].id])
  const out = breezewoodBuildings({ add() {} }, city, center, prior, createClearance([], city))
  assert.equal(out.kinds.breezewoodShell, 1)
  assert.ok(roofs.every((r) => out.skip.has(r.id)))
  assert.equal(prior.size, 1)
})

test('occupied or distant sites do not create duplicate or obstructing buildings', () => {
  const group = {
    add() {
      assert.fail('Unexpected building')
    },
  }
  assert.equal(breezewoodBuildings(group, city, { x: 2000, z: 0 }, new Set(), {}), undefined)
  assert.equal(
    breezewoodBuildings(
      group,
      city,
      center,
      new Set([...survey.survey, ...sampled.roofs].map((b) => b.id)),
      {},
    ),
    undefined,
  )
  assert.equal(
    breezewoodBuildings(group, city, center, new Set(), { intersects: () => true }),
    undefined,
  )
})
