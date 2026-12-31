import { districtGrade, roadbed } from './ramps.js'
import { vegetation } from './vegetation.js'
import { createFrontages } from './frontages.js'
import { frontageCorridor } from './frontage-corridor.js'
import { createClearance } from './clearance.js'
import { terrainPatch } from './terrain.js'
import { Batch, polygon } from './batch.js'

const gray = (n) => [n, n, n]
const clamped = (v, min, max) => Math.max(min, Math.min(max, v))
function line(batch, a, b, width, y, color, h, grade) {
  const [x, z] = a,
    [u, v] = b
  const len = Math.hypot(x - u, z - v)
  if (len < 0.01) return
  const dz = ((u - x) * width) / len / 2,
    dx = ((z - v) * width) / len / 2
  batch.quad(
    [x + dx, grade(x + dx, z + dz, y), z + dz],
    [u + dx, grade(u + dx, v + dz, h), v + dz],
    [u - dx, grade(u - dx, v - dz, h), v - dz],
    [x - dx, grade(x - dx, z - dz, y), z - dz],
    len / 6,
    width / 6,
    color,
  )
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
        photoWindow: city.photoWindows?.[material],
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
    trim = 'trim',
    solid = 'solid'
  const clearance = createClearance(points, city)
  const roofs = new Batch()
  const frontages = createFrontages({ Batch, group: urban, walls, masonry, trim, solid })
  const { found, lettering, photoWalls } = frontages.build(
    city,
    records,
    skip,
    p.x,
    p.z,
    roofs,
    polygon,
    clearance,
    frontageCorridor(points, p),
  )
  const lower = roadbed(points)
  const side = districtRoads(city, p, points, lower)
  const surface = terrainPatch({
    lower,
    group: urban,
    city,
    x: p.x,
    z: p.z,
    roadPoints: points,
    coastal,
    extra: records?.additionalBuildings,
  })
  vegetation(urban, city, p.x, p.z, clearance, surface)
  roofs.draw(urban, 'roof', true)
  side.draw(urban, asphalt)

  return { parts, found, lettering, photoWalls }
}

export function districtRoads(city, p, points, lower = roadbed(points)) {
  const side = new Batch()
  const greyRoad = gray(0.49)
  const grade = districtGrade(points)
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
          grade,
        )
        last = next
      }
    }
  }
  lower(side.p)
  return side
}
