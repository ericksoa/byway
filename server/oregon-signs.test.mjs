import { test } from 'node:test'
import assert from 'node:assert/strict'
import { locateSign } from '../src/placards.js'
import { oregonBlade, oregonCity } from '../src/oregon-blades.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import roofs from '../public/geography/roofs.json' with { type: 'json' }

function blade(name, point, extra = {}) {
  const s = locateSign({ name, type: 'street', point, ...extra }, { id: 'us/portland' }, null, null, {})
  assert.equal(s.name, name)
  return oregonBlade(s)
}

test('the intersection owns the Oregon blade across map loads and camera directions', () => {
  const p = [-122.6412276, 45.5335799]
  assert.equal(oregonCity(p), 'portland')
  assert.equal(blade('Northeast 24th Avenue', p).top, 'SULLIVAN’S GULCH')
  assert.equal(blade('Northeast Halsey Street', p).label, 'NE HALSEY ST')
  assert.equal(blade('Northeast 24th Avenue', [-122.641199, 45.535119]).top, '')
  assert.equal(blade('Northwest Flanders Street', [-122.674503, 45.52595]).block, '400')
  assert.equal(blade('Northwest Flanders Street', [-122.675508, 45.525934]).block, '')
  assert.equal(blade('Southeast Hawthorne Boulevard', [-122.626844, 45.512053]).block, '1500')
  assert.equal(oregonCity([-122.431, 45.50032]), 'gresham')
  assert.equal(oregonCity([-122.38699, 45.51309]), 'troutdale')
  assert.equal(oregonCity([-122.528, 45.626]), undefined)
  assert.equal(blade('Northwest Flanders Street', [-122.405, 37.77]), undefined)
})

test('Gresham keeps the Powell residential, signal and heritage treatments distinct', () => {
  assert.equal(blade('Southwest Junction Place', [-122.481985, 45.491763]).kind, 'gresham')
  assert.equal(blade('Southwest Florence Avenue', [-122.4401, 45.4978]).label, 'SW FLORENCE AV')
  const palm = blade('Southeast Palmquist Road', [-122.399721, 45.486703])
  assert.equal(palm.kind, 'mast')
  assert.equal(palm.label, 'Palmquist Rd')
  assert.equal(blade('Southeast Palmquist Road', [-122.413848, 45.486816]).label, 'SE PALMQUIST RD')
  assert.equal(blade('Southeast Cleveland Avenue', [-122.421076, 45.49802]).label, 'Cleveland Av')
  const historic = blade('Northeast 4th Street', [-122.43099, 45.500321])
  assert.equal(historic.label, 'NE FOURTH ST')
  assert.equal(historic.top, 'HISTORIC DOWNTOWN')
  assert.equal(blade('Northeast 4th Street', [-122.42966, 45.50032]).top, '')
})

test('Troutdale matches both P711 faces to the measured widths and keeps timber off mast arms', () => {
  const crossing = [-122.3870796, 45.5130411]
  for (const [name, inches] of [
    ['Southeast 40th Street', 32],
    ['South Troutdale Road', 46],
  ]) {
    const v = blade(name, crossing)
    assert.equal(v.post, 'P711')
    assert.equal(v.timber, true)
    assert.equal(v.height, 10 * 0.0254)
    assert.equal(v.width, inches * 0.0254)
  }
  assert.equal(blade('South Buxton Road', [-122.388351, 45.54075]).label, 'S Buxton Rd')
  const overhead = blade('Northwest Graham Road', [-122.395706, 45.552799], { signalMount: true })
  assert.equal(overhead.timber, false)
  assert.equal(overhead.label, 'GRAHAM RD')
  assert.equal(blade('Northwest Graham Road', [-122.395706, 45.552799]).label, 'NW Graham Rd')
})

test('roof estimates reference current footprint edges and sit in the owning district tile', () => {
  let count = 0,
    aprons = 0,
    ridges = 0
  for (let [key, item] of Object.entries(roofs.tiles)) {
    const base = 'public/geography/' + key
    const bytes = readFileSync(base + '/roofs.json')
    assert.equal(createHash('sha256').update(bytes).digest('hex'), item.sha256)
    const rows = JSON.parse(bytes)
    const polygons = new Map(JSON.parse(readFileSync(base + '/district.json')).buildings)
    assert.equal(Object.keys(rows).length, item.count)
    for (let [id, r] of Object.entries(rows)) {
      const shape = polygons.get(id)
      assert.deepEqual(shape[0], r.anchor)
      assert.equal(shape.length, r.vertices)
      if (r.approach) {
        const [edge, fraction, width] = r.approach
        assert.ok(shape[edge] && fraction > 0 && fraction < 1 && width >= 3 && width <= 6)
        aprons++
      }
      if (r.turn != null) {
        assert.ok([0, 1].includes(r.turn) && r.rise > 0 && r.rise < 4)
        ridges++
      }
      count++
    }
  }
  assert.ok(count > 500 && aprons > 150 && ridges > 60)
})
