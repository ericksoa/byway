import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import * as T from 'three'
import { cladding, wallFinish } from '../src/cladding.js'
import { Batch } from '../src/batch.js'
import { finishes } from '../src/finishes.js'
import { streetBay } from '../src/street-bays.js'

test('measured repeats stay aligned across all packed surface channels and every image is released', () => {
  for (const stage of [1, 5]) {
    const loaded = new Set()
    const map = (name, folder) => {
      const path = new URL('../public/' + folder + '/' + name + '.webp', import.meta.url)
      assert.ok(existsSync(path), String(path))
      const texture = new T.Texture()
      loaded.add(texture)
      texture.addEventListener('dispose', () => loaded.delete(texture))
      return texture
    }
    const finishesForStage = finishes(map, [{ map: null }], stage)
    for (const [key, [, metres]] of Object.entries(cladding)) {
      const mat = finishesForStage.materials[key]
      assert.equal(mat.map.colorSpace, T.SRGBColorSpace)
      assert.equal(mat.map.repeat.x, 3 / metres)
      if (stage < 2) {
        assert.equal(mat.normalMap, null)
        continue
      }
      for (const channel of [mat.roughnessMap, mat.aoMap, mat.normalMap]) {
        assert.deepEqual(channel.repeat, mat.map.repeat)
        assert.equal(channel.colorSpace, T.NoColorSpace)
      }
    }
    finishesForStage.dispose()
    assert.equal(loaded.size, 0)
  }
})
test('mapped materials win over the guessed finish and street-level bays stay on their retained walls', () => {
  const design = {
    seed: 16,
    style: 'curtain',
    material: 'ashlar',
    stone: [0.6, 0.4, 0.3],
    glass: [0.21, 0.22, 0.23],
  }
  for (const [material, key] of Object.entries({
    timber: 'timber',
    red_brick: 'kilnRed',
    stone: 'sandstone',
    concrete: 'concreteWall',
    stucco: 'stucco',
  }))
    assert.equal(wallFinish(design, { material }), key)
  for (const [garage, entry] of [
    [false, true],
    [false, false],
    [true, false],
  ]) {
    const materials = Object.fromEntries(
      ['shadow', 'glazing', 'shutter', 'aluminum', 'structure'].map((k) => [k, new Batch()]),
    )
    streetBay({
      materials,
      pt: (t, h, o) => [t * 5, h, o],
      width: 5,
      start: 0.06,
      end: 0.94,
      y: 15,
      entry,
      seed: 16,
      k: 1,
      design,
      near: true,
      garage,
    })
    assert.equal(materials.shutter.p.length > 0, garage)
    assert.equal(materials.glazing.p.length > 0, !garage)
    for (const { p, uv } of Object.values(materials)) {
      assert.ok(uv.every(Number.isFinite))
      for (let i = 0; i < p.length; i += 3) {
        assert.ok(p[i] >= 0 && p[i] <= 5)
        assert.ok(p[i + 1] > 14.75 && p[i + 1] < 18.4)
        assert.ok(p[i + 2] > 0 && p[i + 2] < 0.3)
      }
    }
  }
})
