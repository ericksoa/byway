import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Batch } from '../src/batch.js'
import { applyIdentities, photoBlade, projector } from '../src/storefronts.js'
import catalog from '../public/storefronts/online.json' with { type: 'json' }

test('streamed storefronts preserve exact branch IDs, licensed source files and measured UV corners', async () => {
  const entries = Object.values(catalog)
  assert.ok(entries.some((p) => p.tallBay) && entries.some((p) => p.signOnly))
  for (const photo of entries) {
    assert.match(photo.recordUrl, /^https:\/\/(?:explore.overturemaps.org|www.openstreetmap.org)\//)
    assert.match(photo.osm, /^https:\/\/www.openstreetmap.org\/way\/\d+$/)
    assert.match(photo.url, /^https:\/\/commons.wikimedia.org\/wiki\/File:/)
    assert.ok(photo.author && photo.date && photo.licenseUrl && photo.license)
    const bytes = await readFile('public' + photo.image)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), photo.sha256)
    for (const quad of [photo.uv, photo.bladeUv].filter(Boolean)) {
      const uv = projector(quad)
      for (const [i, [x, y]] of quad.entries()) {
        const [u, v] = uv(i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0)
        assert.ok(Math.hypot(u - x, v - (1 - y)) < 1e-6)
      }
    }
    const shop = { id: photo.id, name: photo.name, address: photo.address }
    const impostor = { ...shop, id: 'n1' },
      moved = { ...shop, address: '11 Side Street' }
    const places = new Map([[{}, [shop, impostor, moved]]])
    applyIdentities(places, catalog, {})
    assert.equal(shop.photo, photo)
    assert.equal(impostor.photo, undefined)
    assert.equal(moved.photo, undefined)
  }
})

test('only remove a redundant, anonymous tile label on the same authenticated footprint', () => {
  const shot = Object.values(catalog).find((p) => p.tileAlias)
  const apple = { id: shot.id, name: shot.name, address: shot.address }
  const label = { name: shot.tileAlias },
    neighbor = { name: shot.tileAlias, address: '120 Another Street' }
  const a = {},
    b = {},
    map = new Map([
      [a, [apple, label, neighbor]],
      [b, [label]],
    ])
  applyIdentities(map, catalog, {})
  assert.deepEqual(map.get(a), [apple, neighbor])
  assert.deepEqual(map.get(b), [label])
})

test('projecting hotel panel clears pedestrians, stays inside the curb and reads in both directions', () => {
  const photo = Object.values(catalog).find((p) => p.signOnly)
  const batch = new Batch(),
    trim = new Batch()
  photoBlade({ photo, batch, trim, x: 0, z: 0, nx: 0, nz: 1, ground: 0 })
  for (const mesh of [batch, trim]) {
    assert.ok(mesh.p.length)
    for (let i = 0; i < mesh.p.length; i += 3) {
      assert.ok(mesh.p[i + 2] >= 0 && mesh.p[i + 2] < 1.2)
      assert.ok(mesh.p[i + 1] >= 4 && mesh.p[i + 1] <= 12.1)
    }
  }
  // Seen from +X the viewer's right is -Z. Seen from -X it is +Z.
  const face = 10 * 6 * 6 * 3
  for (let i = 0; i < batch.p.length; i += face) {
    const x = batch.p[i],
      z = batch.p[i + 2]
    assert.ok(x * (batch.p[i + 8] - z) < 0)
    assert.ok(batch.p[i + 1] > batch.p[i + 4])
  }
})
