import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { ShaderLib, Texture } from 'three'
import { finishes } from '../src/finishes.js'

test('retail optics share the same shelf and room projections in WebGL and Metal', async () => {
  const native = await readFile(new URL('../native/glass.gdshader', import.meta.url), 'utf8')
  const atlases = [new Texture(), new Texture()]
  const rooms = new Texture()
  const finish = finishes(
    (name) => (name === 'rooms' ? rooms : new Texture()),
    [{ map: null }],
    5,
    atlases,
  )
  const shader = { ...ShaderLib.standard, uniforms: {} }
  finish.materials.glazing.onBeforeCompile(shader)
  const body = (s) => s.match(/vec4 displayCrop[\s\S]*?\/\/ End retail optics/)?.[0]
  const optics = body(shader.fragmentShader)
  assert.ok(optics)
  assert.equal(body(native), optics)
  // Each category has two crops, wholly inside its own strip of the 1254px atlas.
  const crops = Array.from(optics.matchAll(/vec4\(([\d.,]+)\)/g), (m) => m[1].split(',').map(Number))
  assert.equal(crops.length, 16)
  for (const [index, [x, y, right, bottom]] of crops.entries()) {
    const row = Math.floor(index / 2) % 4
    assert.ok(x >= 0 && x < right && right <= 1254)
    assert.ok(y >= row * 313.5 && y < bottom && bottom <= (row + 1) * 313.5)
  }
  assert.equal(shader.uniforms.roomAtlas.value, rooms)
  assert.equal(shader.uniforms.storeAtlas.value, atlases[0])
  assert.equal(shader.uniforms.shopAtlas.value, atlases[1])
  finish.night(0.83)
  assert.equal(shader.uniforms.dusk.value, 0.83)
  finish.dispose()
})

test('display bays use one continuous shop projection and fit the retained frontage in both directions', async () => {
  const { Batch } = await import('../src/batch.js')
  const { retailBay } = await import('../src/retail.js')
  for (const nx of [-1, 1])
    for (const width of [1.11, 4, 12.85])
      for (const near of [true, false]) {
        const materials = Object.fromEntries(
          ['structure', 'timber', 'granite', 'aluminum', 'glazing', 'shadow'].map((k) => [
            k,
            new Batch(),
          ]),
        )
        const awnings = new Batch()
        const seed = 9282
        const out = retailBay({
          materials,
          awnings,
          x: 0,
          z: 0,
          nx,
          nz: 0,
          ground: 0,
          width,
          height: 3.5,
          seed,
          design: { glass: [0.18, 0.14, 0.12] },
          kind: 6,
          canopy: true,
          paint: [0.1, 0.12, 0.16],
          near,
        })
        for (const m of [...Object.values(materials), awnings]) {
          for (let i = 0; i < m.p.length; i += 3) {
            const [x, y, z] = m.p.slice(i, i + 3)
            assert.ok(
              nx * x >= 0 && nx * x < 1.2 && Math.abs(z) <= width / 2 + 0.001 && y >= -0.25 && y <= 3.52,
            )
            if (m === materials.glazing) {
              const u = m.uv[(i / 3) * 2] - 2 * (seed % 997)
              const v = m.uv[(i / 3) * 2 + 1] - 10
              assert.ok(Math.abs(u - (0.5 - (nx * z) / width)) < 1e-5)
              assert.ok(v >= 0 && v <= 1)
            }
          }
        }
        const glass = materials.glazing.p
        assert.ok(glass.length > 0 && out.depth <= 1.2)
        if (width > 3) assert.equal(new Set(glass.filter((_, i) => i % 3 === 0)).size, 2)
      }
})
