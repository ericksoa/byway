import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadCity } from '../src/cities.js'
import { loadBusinesses } from '../src/businesses.js'
import { trackFor } from '../src/trip.js'
import { roadProfile } from '../src/profile.js'
import { roadPoints } from '../src/roadway.js'
import { createClearance } from '../src/clearance.js'
import { frontageCorridor } from '../src/frontage-corridor.js'
import { createFrontages } from '../src/frontages.js'
import { Batch, polygon } from '../src/batch.js'

test('Bush Street and a second commercial route retain the same physical storefront through the section handoff', async (t) => {
  t.mock.method(globalThis, 'fetch', async (path) => new Response(await readFile('public' + path)))
  const city = await loadCity(37.7909, -122.403019)
  const shops = await loadBusinesses(city)
  // Exercise actual mesh generation, recording the lettering commands instead
  // of rasterizing the atlas. Restrict geometry to the affected footprints.
  const prior = globalThis.OffscreenCanvas
  t.after(() => {
    if (prior) globalThis.OffscreenCanvas = prior
    else delete globalThis.OffscreenCanvas
  })
  let labels
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {
        scale() {},
        save() {},
        restore() {},
        translate() {},
        fillRect() {},
        fillText(value) {
          labels.push(value)
        },
        getImageData() {},
      }
    }
  }
  for (const [id, station, name] of [
    ['sf-oakland', 900, '34 Trinity Arts & News'],
    ['sf-monterey', 300, 'Cafe 22'],
  ]) {
    const route = JSON.parse(await readFile('data/routes/' + id + '.json'))
    const { signs } = JSON.parse(await readFile('data/signs/' + id + '.json'))
    const [building, entries] = [...shops].find(([, rows]) => rows.some((r) => r.name === name))
    const records = new Map([[building, entries]])
    records.materials = shops.materials
    const track = trackFor(route)
    const profile = roadProfile(route, track)
    profile.setMap(city, city.project)
    profile.events(signs)
    function section(d) {
      profile.build(d)
      const p = profile.sample(d)
      const points = roadPoints(track, profile.sample, d, { city, events: signs, project: city.project })
      const buffers = {}
      labels = []
      const group = {
        add({ geometry, material }) {
          const { position, uv, color } = geometry.attributes
          buffers[material] = [position.array, uv.array, color.array]
        },
      }
      const frontage = createFrontages({
        Batch,
        group,
        walls: ['w0', 'w1', 'w2', 'w3'],
        masonry: ['brick', 'stone'],
        trim: 'trim',
        solid: 'solid',
      })
      const { found } = frontage.build(
        { ...city, buildings: [building] },
        records,
        new Set(),
        p.x,
        p.z,
        new Batch(),
        polygon,
        createClearance(points, city),
        frontageCorridor(points, p),
      )
      const sign = found.find((r) => r.name === name)?.sign
      assert.ok(sign && buffers.glazing && buffers.placards)
      assert.ok(labels.some((text) => text.toUpperCase() === name.toUpperCase()))
      return { sign, labels, buffers }
    }
    assert.deepEqual(section(station - 150), section(station + 150))
  }
})

test('a long edge follows a bent drive even when its first vertex and both capture centers are distant', () => {
  const points = Array.from({ length: 401 }, (_, i) => ({
    d: 2 * i,
    x: Math.max(0, 2 * i - 400),
    z: Math.min(0, 2 * i - 400),
  }))
  const views = [125, 275].map((i) => frontageCorridor(points, points[i]))
  const wall = (view) => view.wall([-10, -320], [-10, 0], 1, 0, 320)
  assert.ok(views.every((v) => wall(v).distance < 100 && wall(v).facing < 0))
  assert.equal(views[0].distance(12, 12), views[1].distance(12, 12))
  assert.ok(views.every((v) => v.distance(500, 500) > 310))
})
