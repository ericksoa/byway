import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import { plateRegion, plateDesign, createPlates } from '../src/plates.js'

test('Victoria requires state coverage and keeps the two faces on parked and moving vehicles', async (t) => {
  for (const p of [
    [143.858, -37.56],
    [144.96, -37.81],
  ])
    assert.equal(plateRegion(...p), 'AU-VIC')
  for (const p of [
    [151.209, -33.87],
    [146.91, -36.073],
    [147.32, -42.9],
  ])
    assert.equal(plateRegion(...p), 'AU')
  assert.equal(plateRegion(NaN, 0), '')
  assert.match(plateDesign('AU-VIC', 11).serial, /^2[A-Z]{2}-[1-9][A-Z]{2}$/)
  assert.match(plateDesign('AU', 11).serial, /^BW /)
  const text = []
  const ctx = new Proxy(
    { createLinearGradient: () => ({ addColorStop() {} }), fillText: (s) => text.push(s) },
    { get: (o, p) => o[p] || (() => {}) },
  )
  const old = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
  t.after(() => {
    if (old) globalThis.document = old
    else delete globalThis.document
  })
  const plates = createPlates({ point: () => [143.858, -37.56], distance: 300 })
  const parked = plates.batch(1, true)
  parked.add({ kind: 'wagon', side: -1, d: 50 }, new Matrix4())
  parked.flush()
  assert.equal(parked.mesh.geometry.attributes.position.count, 12)
  const native = await plates.export(
    async () => ({}),
    [{ cars: [{ id: 7, kind: 'sedan', station: 100 }] }],
  )
  assert.equal(native.slots[7].length, 2)
  assert.deepEqual(native.slots[7][0].slice(2, 4), [0.372, 0.134])
  assert.equal(text.filter((s) => s === 'VICTORIA - THE EDUCATION STATE').length, 2)
  parked.dispose()
})
