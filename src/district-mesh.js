import { createFrontages } from './frontages.js'
import { createClearance } from './clearance.js'
import { terrainPatch } from './terrain.js'
import { Batch, polygon } from './batch.js'

const PI = Math.PI
const hash = (n) => {
  const u = Math.sin(n * 47.4731) * 43758.5453
  return u - Math.floor(u)
}
const gray = (n) => [n, n, n]
const clamped = (v, min, max) => Math.max(min, Math.min(max, v))
function line(batch, a, b, width, y, color, h = y) {
  const [x, z] = a,
    [u, v] = b
  const len = Math.hypot(x - u, z - v)
  if (len < 0.01) return
  const dz = ((u - x) * width) / len / 2,
    dx = ((z - v) * width) / len / 2
  batch.quad(
    [x + dx, y, z + dz],
    [u + dx, h, v + dz],
    [u - dx, h, v - dz],
    [x - dx, y, z - dz],
    len / 6,
    width / 6,
    color,
  )
}
function tileTree(batch, x, z, h, broad, tint = 1, ground = 0) {
  const size = h * (broad ? 0.87 : 0.64)
  const a = hash(x + z) * PI
  for (let k = 0; k < 3; k++) {
    const dx = (size * Math.cos(a + (k * PI) / 3)) / 2,
      dz = (size * Math.sin(a + (k * PI) / 3)) / 2
    batch.quad(
      [x - dx, ground - 0.18, z - dz],
      [x + dx, ground - 0.18, z + dz],
      [x + dx, h + ground, z + dz],
      [x - dx, h + ground, z - dz],
      broad ? 0.565 : 0.426,
      1,
      gray(tint),
      broad ? 0.433 : 0.002,
    )
  }
}

// Only numeric buffers, signs and nearby-place records cross the thread
// boundary. Materials and WebGL resources live on the rendering thread.
export function bakeDistrict({ city, records, skip }, { p, points, coastal }) {
  const parts = []
  const urban = {
    add({ geometry, material, castShadow }) {
      const { position, normal, color, uv } = geometry.attributes
      geometry.computeBoundingSphere()
      const sphere = [...geometry.boundingSphere.center.toArray(), geometry.boundingSphere.radius]
      parts.push({
        material,
        sphere,
        castShadow,
        position: position.array,
        normal: normal?.array,
        color: color.array,
        uv: uv.array,
        index: geometry.index?.array,
      })
    },
  }
  const walls = Array.from({ length: 12 }, (_, i) => 'wall' + i),
    masonry = ['brick', 'stone']
  const asphalt = 'asphalt',
    concrete = 'concrete',
    trees = 'trees',
    soil = 'soil',
    trim = 'trim',
    solid = 'solid'
  const clearance = createClearance(points, city)
  const roofs = new Batch(),
    side = new Batch(),
    leaves = new Batch()
  const frontages = createFrontages({ Batch, group: urban, walls, masonry, trim, solid })
  const { found, lettering } = frontages.build(city, records, skip, p.x, p.z, roofs, polygon, clearance)
  const greyRoad = gray(0.49)
  const height = (x, z) => city.ground(x, z)
  const near = (x, z, r) => (x - p.x) ** 2 + (z - p.z) ** 2 < r * r
  for (const road of city.roads) {
    const linePts = road.line
    if (!linePts.length || road.brunnel === 'tunnel') continue
    for (let i = 1; i < linePts.length; i++) {
      const a = linePts[i - 1],
        b = linePts[i]
      if (!near(...a, 460) && !near(...b, 460)) continue
      const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 11))
      let last = a
      for (let j = 1; j <= n; j++) {
        const next = [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]
        line(
          side,
          last,
          next,
          clamped(Number(road.width) || 5, 2, 18),
          height(...last) - 0.135,
          greyRoad,
          height(...next) - 0.135,
        )
        last = next
      }
    }
  }
  for (const t of city.trees)
    if (near(t.x, t.z, 335) && !clearance.point(t.x, t.z, height(t.x, t.z), 0.6, t.height))
      tileTree(
        leaves,
        t.x,
        t.z,
        clamped(t.height, 3, 21),
        true,
        0.61 + hash(t.x) * 0.44,
        height(t.x, t.z),
      )
  terrainPatch({
    group: urban,
    city,
    x: p.x,
    z: p.z,
    roadPoints: points,
    soil,
    concrete,
    coastal,
    plant: (u, v, h) => tileTree(leaves, u, v, h, false, 0.5 + hash(u) * 0.4, height(u, v)),
  })
  roofs.draw(urban, 'roof', true)
  side.draw(urban, asphalt)
  leaves.draw(urban, trees, true)

  return { parts, found, lettering }
}
