import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import { plateDesign, plateMounts, createPlates } from '../src/plates.js'
import { profiles } from '../src/car.js'
import boundaries from '../src/region-boundaries.json' with { type: 'json' }

test('regional pairs follow passenger rules, keep one simulated identity and fit each body', () => {
  const pairs = [
    'US-CA',
    'US-WA',
    'US-OR',
    'US-NY',
    'US-NJ',
    'US-TX',
    'US-VA',
    'CA-BC',
    'CA-ON',
    'DE',
    'FR',
    'GB',
    'JP',
    'IT',
    'ES',
    'NL',
    'IE',
    'AU',
    'NZ',
    'HK',
    'SG',
    'IN',
    'MX-CMX',
    'MX-BCN',
  ]
  for (const id of [...pairs, 'US-FL', 'US-PA', '']) {
    const design = plateDesign(id, 139)
    assert.equal(design.front, pairs.includes(id))
    assert.equal(design.id, id || 'neutral')
    assert.equal(design.serial, plateDesign(id, 139).serial)
    assert.notEqual(design.serial, plateDesign(id, 138).serial)
    for (const [kind, shape] of Object.entries(profiles)) {
      const mounts = plateMounts(kind, design)
      assert.equal(mounts.length, design.front ? 2 : 1)
      assert(mounts[0][1] > 0)
      if (design.front) assert(mounts[1][1] < 0)
      assert(mounts.every(([y, z]) => y > 0.3 && Math.abs(z) < 2.22 * shape.length))
    }
  }
  assert.equal(plateDesign('US-CA', 12, true).serial, 'BYWAY')
  assert.equal(plateDesign('xx').id, 'neutral')
  assert.equal(plateDesign('XX').id, 'neutral')
  assert.match(plateDesign('ES').serial, /^\d{4} [BCDFGHJKLMNPRSTVWXYZ]{3}$/)
  assert.match(plateDesign('NL').serial, /^[GHJKNPRSXZ][GHJKLNPRSTXZ]{2}-\d{2}-[GHJKLNPRSTXZ]$/)
  assert.match(plateDesign('IT').serial, /^[A-Z]{2} \d{3} [A-Z]{2}$/)
  assert.match(plateDesign('IE').serial, /^242-D-\d{5}$/)
  assert.match(plateDesign('GB').serial, /^[A-Z]{2}\d{2} [A-Z]{3}$/)
  assert.match(plateDesign('US-CA').serial, /^\d[A-Z]{3}\d{3}$/)
})

test('WebGL and Metal use matching cells, face outward and retain registrations across regions', async (t) => {
  const calls = []
  const context = new Proxy(
    { createLinearGradient: () => ({ addColorStop() {} }), fillText: (s) => calls.push(s) },
    { get: (o, p) => o[p] || (() => {}) },
  )
  const prior = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => context }) }
  t.after(() => {
    if (prior) globalThis.document = prior
    else delete globalThis.document
  })
  const reader = createPlates({
    point: (d) => (d < 500 ? [-122.407, 37.788] : [-0.128, 51.51]),
    distance: 2000,
  })
  const ego = { id: 0, station: 900, originStation: 0, kind: 'wagon', opacity: 1 }
  const lead = { id: 201, station: 900, originStation: 880, kind: 'sedan', opacity: 1 }
  const dynamic = reader.batch(2)
  dynamic.add(ego, new Matrix4(), true)
  dynamic.add(lead, new Matrix4())
  dynamic.flush(0.35)
  assert.equal(dynamic.mesh.geometry.drawRange.count, 24)
  const { position, normal, uv } = dynamic.mesh.geometry.attributes
  assert(normal.getZ(0) > 0 && normal.getZ(6) < 0)
  assert(position.getX(0) < position.getX(1) && position.getX(6) > position.getX(7))
  assert(uv.getY(0) < uv.getY(2))
  assert(calls.includes('California'))
  const web = calls.slice()
  calls.length = 0
  const native = await reader.export(
    async (texture) => ({ width: texture.image.width }),
    [{ cars: [ego, lead] }, { cars: [{ ...lead, station: 100 }] }],
  )
  assert.deepEqual(calls, web)
  assert.equal(native.slots[201].length, 2)
  assert.notEqual(native.slots[201][0][4], native.slots[201][1][4])
  assert.equal(native.slots[0].length, 2)
  assert.equal(native.map.width, 2048)
  calls.length = 0
  const mexican = createPlates({ point: () => [-99.1332, 19.4326], distance: 900 })
  const pair = await mexican.export(async () => ({}), [{ cars: [ego] }])
  assert.ok(calls.includes('CIUDAD DE MÉXICO') && calls.includes('F') && calls.includes('T'))
  assert.notEqual(pair.slots[0][0][4], pair.slots[0][1][4])
  const parked = reader.batch(2, true)
  parked.add({ kind: 'wagon', d: 100, side: -1 }, new Matrix4())
  parked.flush()
  assert.equal(parked.mesh.geometry.attributes.position.count, 12)
  parked.flush()
  assert.equal(parked.mesh.visible, false)
  dynamic.dispose()
  parked.dispose()
})

test('all Mexican passenger series stay in the allowed range, with a separate city series', () => {
  const states = new Set(boundaries.map((row) => row[0]).filter((id) => id.startsWith('MX-')))
  assert.equal(states.size, 32)
  for (const state of states) {
    for (let i = 0; i < 80; i++) {
      const p = plateDesign(state, i)
      assert.equal(p.id, state)
      assert.equal(p.width, 0.3)
      assert.equal(p.height, 0.15)
      assert.doesNotMatch(p.serial, /[IÑOQ]/)
      if (state === 'MX-CMX') assert.match(p.serial, /^[A-Z](?!00)\d{2}-[A-Z]{3}$/)
      else assert.match(p.serial, /^[A-Z]{3}-(?!000)\d{3}-[A-Z]$/)
      if (state === 'MX-BCN') assert(p.serial >= 'AGA-' && p.serial < 'CZ')
      if (state === 'MX-JAL') assert(p.serial >= 'HSA-' && p.serial < 'LG')
      if (state === 'MX-MEX') assert(p.serial >= 'LGA-' && p.serial < 'PF')
    }
  }
})
