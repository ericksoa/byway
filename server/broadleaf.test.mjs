import test from 'node:test'
import assert from 'node:assert/strict'
import { vegetation } from '../src/vegetation.js'

test('broadleaf forms retain their position and identity across district detail changes', () => {
  // Move the district centre while keeping the same world coordinates. The
  // tree row stays parallel to the straight road and in the same sort order.
  const trees = Array.from({ length: 30 }, (_, i) => ({ x: 12, z: i * 4, height: 5 }))
  function render(center) {
    const meshes = {}
    vegetation(
      {
        add: ({ material, geometry }) => {
          meshes[material] = geometry.attributes
        },
      },
      { trees },
      center,
      0,
      { point: () => false },
      {
        ground: () => 0,
        type: () => 1,
        blocked: () => false,
        closest: (_, z) => ({ x: 0, z, half: 5, y: 0 }),
      },
    )
    const { position, uv } = meshes.broadleaf
    for (const attr of [position, uv, meshes.bark?.position].filter(Boolean)) {
      assert.ok(attr.array.every(Number.isFinite))
    }
    const stride = center === 0 ? 6 * 9 * 6 : 2 * 6
    const selected = []
    for (let i = 0; i < uv.count; i += stride) {
      // In the near view, skip the rear depth layer and one cell to find
      // the same bottom edge used by the native tree-well lookup.
      const start = i + (center === 0 ? (9 + 1) * 6 : 0)
      const midpoint = (position.getZ(start) + position.getZ(start + 1)) * 0.5
      assert.ok(Math.abs(midpoint - 4 * Math.round(midpoint / 4)) < 1e-4)
      selected.push([Math.floor(uv.getX(i) * 4), Math.round(midpoint)])
    }
    return selected
  }
  const near = render(0)
  assert.equal(new Set(near.map(([form]) => form)).size, 4)
  assert.deepEqual(render(320), near)
})
