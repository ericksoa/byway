import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { PerspectiveCamera, Triangle, Vector3 } from 'three'
import field from '../data/districts/carmel-district.json' with { type: 'json' }
import cameras from '../docs/field/carmel-district/cameras.json' with { type: 'json' }
import { carmelDistrict } from '../src/carmel-district.js'
import { projection } from '../src/geography.js'

// A control can fall in the middle of a face, such as the spring of a window.
// Check the actual triangle surfaces without accepting nearby foliage.
function checkSurface(site, controls) {
  const { osm, origin } = field[site]
  const city = {
    ...projection(...origin),
    ground: () => 0,
    buildings: [{ id: osm.basilica ?? osm.building }],
  }
  const surfaces = []
  const add = ({ material, geometry }) => {
    if (material === 'structure' || material === 'glazing') surfaces.push(geometry.attributes.position)
  }
  carmelDistrict({ add }, city, { x: 0, z: 0 }, new Set(), {
    point: () => false,
    intersects: () => false,
  })
  const triangle = new Triangle(),
    hit = new Vector3()
  for (const { label, local } of controls) {
    const point = new Vector3(...local)
    const onModel = surfaces.some((positions) => {
      for (let i = 0; i < positions.count; i += 3) {
        triangle.setFromAttributeAndIndices(positions, i, i + 1, i + 2)
        if (triangle.closestPointToPoint(point, hit).distanceTo(point) < 0.08) return true
      }
      return false
    })
    assert.ok(onModel, site + ' ' + label + ' is more than 8 cm from the model')
  }
}

test('Carmel photo controls match the rendered facades and reproduce held-out errors', async () => {
  const counts = { mission: [7, 6], library: [5, 3], park: [0, 0] }
  assert.deepEqual(cameras.sites.map((s) => s.site).sort(), Object.keys(counts).sort())
  for (const view of cameras.sites) {
    const { site, width, height, controls = [] } = view
    assert.deepEqual(view.origin, field[site].origin)
    assert.equal(+(width / height).toFixed(6), view.ar, site)
    for (const kind of ['reference', 'inspection']) {
      const image = await sharp('public/survey/coast/checks/' + site + '-' + kind + '.jpg').metadata()
      if (kind === 'reference') assert.deepEqual([image.width, image.height], [width, height])
      assert.equal(image.height, Math.round((image.width * height) / width), site + ' ' + kind)
    }
    const [fitted, held] = counts[site]
    assert.equal(controls.filter((c) => c.kind === 'fit').length, fitted, site)
    assert.equal(controls.filter((c) => c.kind === 'held out').length, held, site)
    if (!held) continue // Devendorf Park is a visual comparison only.
    checkSurface(site, controls)
    const camera = new PerspectiveCamera(view.fov, view.ar)
    camera.position.fromArray(view.view)
    camera.rotation.set(...view.rot, 'YXZ')
    camera.updateMatrixWorld()
    let sum = 0
    for (const c of controls) {
      const { x, y, z } = new Vector3(...c.local).project(camera)
      const u = ((x + 1) * width) / 2,
        v = ((1 - y) * height) / 2
      assert.ok(z >= -1 && z <= 1)
      assert.deepEqual([+u.toFixed(1), +v.toFixed(1)], c.projected, site + ' ' + c.label)
      if (c.kind === 'held out') sum += (u - c.source[0]) ** 2 + (v - c.source[1]) ** 2
    }
    assert.equal(+Math.sqrt(sum / held).toFixed(1), view.heldOutRmsPx, site)
  }
})
