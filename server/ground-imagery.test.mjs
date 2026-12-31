import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aerialPatch, projection } from '../src/geography.js'

// Exercise the actual WMTS requests and placement on the terrain canvas.
// Simulate successful responses even for a wrong tile, just as EOX does.
test('ground imagery uses row then column, draws at the camera and carries its attribution', async (t) => {
  const draws = []
  const original = { document: globalThis.document, createImageBitmap: globalThis.createImageBitmap }
  t.after(() => {
    for (const [name, value] of Object.entries(original)) {
      if (value === undefined) delete globalThis[name]
      else globalThis[name] = value
    }
  })
  t.mock.method(globalThis, 'fetch', async (url) => new Response(url))
  globalThis.createImageBitmap = (blob) => blob.text()
  globalThis.document = {
    createElement() {
      return {
        getContext() {
          return {
            fillRect() {},
            drawImage(url, x, y, w, h) {
              draws.push({ url, x, y, w, h })
            },
          }
        },
      }
    },
  }
  const eox = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/'
  const usgs = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/'
  for (const [lat, lon, target] of [
    [-37.56048577, 143.85797787, eox + '12/2509/3684.jpg'],
    [19.0441854, -98.19423156, eox + '12/1827/930.jpg'],
    [48.4426515, 1.48617918, eox + '12/1416/2064.jpg'],
    [39.249, -106.292, usgs + '13/3123/1677'],
    [1, 179.9999, eox + '12/2036/4095.jpg'],
  ]) {
    draws.length = 0
    const image = await aerialPatch(lat, lon, { id: 'tile', tiled: true, ...projection(lat, lon) })
    const tile = draws.find((row) => row.url === target)
    assert.ok(tile, target)
    assert.ok(tile.x <= 512 && tile.x + tile.w >= 512 && tile.y <= 512 && tile.y + tile.h >= 512)
    if (target.startsWith(usgs)) assert.match(image.attribution.name, /USGS/)
    else {
      assert.match(image.attribution.name, /EOX IT Services GmbH.*Sentinel data 2016/)
      assert.equal(image.attribution.licenseUrl, 'https://creativecommons.org/licenses/by/4.0/')
    }
    if (lon > 179) {
      const across = draws.find((row) => row.url.endsWith('/2036/0.jpg'))
      assert.ok(across.x >= 512 && across.x <= 520, 'column zero meets the camera across the date line')
    }
  }
})

test('estimated hillside walls keep their upper storeys and flyover clearance uses the same roof', async (t) => {
  const { gradedFootprint, createFrontages } = await import('../src/frontages.js')
  const { createClearance } = await import('../src/clearance.js')
  const { Batch, polygon } = await import('../src/batch.js')
  const { frontageCorridor } = await import('../src/frontage-corridor.js')
  const old = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = class {
    getContext() {
      return {}
    }
  }
  t.after(() => {
    if (old) globalThis.OffscreenCanvas = old
    else delete globalThis.OffscreenCanvas
  })
  const building = {
    id: 'tile-test',
    outline: [
      [-8, -6],
      [8, -6],
      [8, 6],
      [-8, 6],
    ],
    base: 0,
    height: 5,
    defaultExtrusion: true,
  }
  const city = { id: 'tiles/test', tiled: true, buildings: [building], ground: (x, z) => 10 + z * 0.5 }
  const graded = gradedFootprint(building)
  assert.equal(graded.height, 5)
  assert.equal(gradedFootprint(building, { levels: 2 }).height, 6.7)
  assert.equal(building.highSideGrade, undefined)
  for (const protectedFields of [
    { base: 3 },
    { facility: {} },
    { survey: {} },
    { tapers: [] },
    { context: { levels: 2, source: 'survey' }, estimatedHeight: false },
    { defaultExtrusion: false, height: 8 },
  ]) {
    const measured = { ...building, ...protectedFields }
    assert.equal(gradedFootprint(measured), measured)
  }
  assert.equal(gradedFootprint(building, { height: 4.2 }), building)
  const points = [-20, 20].map((z, i) => ({ x: 0, z, d: i * 40, y: 17, dx: 1, dz: 0, half: 2 }))
  const bridge = createClearance(points, city)
  assert.equal(bridge.intersects(building), false)
  assert.equal(bridge.intersects(graded), true)
  const roofs = new Batch()
  const renderer = createFrontages({
    Batch,
    group: { add() {} },
    walls: ['w0', 'w1', 'w2', 'w3'],
    masonry: ['brick', 'stone'],
    trim: 'trim',
    solid: 'solid',
  })
  renderer.build(
    city,
    new Map(),
    new Set(),
    0,
    0,
    roofs,
    polygon,
    createClearance([], city),
    frontageCorridor(points, points[0]),
  )
  const y = roofs.p.filter((_, i) => i % 3 === 1)
  assert.equal(Math.max(...y), 18)
  assert.ok(Math.min(...y) > 16)
})
