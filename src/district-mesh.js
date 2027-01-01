import { vistaHouse } from './vista-house.js'
import { springdale } from './springdale.js'
import { sweetbriar } from './sweetbriar.js'
import { overpasses } from './overpasses.js'
import { gateway } from './gateway.js'
import { streetscape } from './streetscape.js'
import { addYards } from './yards.js'
import { clipLine } from './visible-roads.js'
import { districtGrade, roadbed } from './ramps.js'
import { vegetation } from './vegetation.js'
import { createFrontages } from './frontages.js'
import { frontageCorridor } from './frontage-corridor.js'
import { createClearance } from './clearance.js'
import { terrainPatch } from './terrain.js'
import { Batch, polygon } from './batch.js'

const gray = (n) => [n, n, n]
const clamped = (v, min, max) => Math.max(min, Math.min(max, v))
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
  const lower = roadbed(points)
  const campus = sweetbriar(urban, city, p, skip, clearance)
  const spring = springdale(urban, city, p, campus?.skip ?? skip, clearance)
  const vista = vistaHouse(urban, city, p, spring?.skip ?? campus?.skip ?? skip, clearance, lower)
  const roofs = new Batch()
  const frontages = createFrontages({ Batch, group: urban, walls, masonry, trim, solid })
  const { found, lettering, photoWalls, lots, kinds } = frontages.build(
    city,
    records,
    vista?.skip ?? spring?.skip ?? campus?.skip ?? skip,
    p.x,
    p.z,
    roofs,
    polygon,
    clearance,
    frontageCorridor(points, p),
  )
  if (vista) kinds.vistaHouse = 1
  if (spring?.school) kinds.springdaleSchool = 1
  if (spring?.pub) kinds.springdalePub = 1
  if (campus?.school) kinds.sweetbriarElementary = 1
  if (campus?.park) kinds.sweetbriarPark = 1
  if (gateway(urban, city, p, points, clearance)) kinds.gateway = 1
  const surface = terrainPatch({
    lower,
    group: urban,
    city,
    x: p.x,
    z: p.z,
    roadPoints: points,
    coastal,
    extra: records?.additionalBuildings,
    lots,
  })
  if (surface && city.overpasses?.length)
    kinds.overpasses = overpasses(urban, city, p, points, clearance, surface)
  const side = districtRoads(city, p, points, lower, surface)
  if (lots.length && surface) {
    const yards = addYards(urban, lots, surface, points, p.x, p.z, clearance)
    surface.yards = yards
    kinds.paths = yards.paths.length
    kinds.gardenTrees = yards.trees.length
  }
  if (surface) surface.streetscape = streetscape(urban, city, p, points, surface, clearance, kinds)
  if (surface?.streetscape) kinds.streetTrees = surface.streetscape.trees.length
  if (vista && surface) {
    const blocked = surface.blocked
    surface.blocked = (x, z, r, mapped) =>
      Math.hypot(x - vista.x, z - vista.z) < 24 || blocked(x, z, r, mapped)
  }
  const garden = spring?.trees ? { ...city, trees: spring.trees } : city
  vegetation(urban, garden, p.x, p.z, clearance, surface)
  roofs.draw(urban, 'roof', true)
  side.draw(urban, asphalt)
  side.paths.draw(urban, 'concrete')
  kinds.roadStrips = side.segments

  return { parts, found, lettering, photoWalls, kinds }
}

export function districtRoads(city, p, points, lower = roadbed(points), surface) {
  const roads = new Batch(),
    paths = new Batch()
  const grade = districtGrade(points),
    roadTone = gray(0.37),
    pathTone = gray(0.73)
  let segments = 0
  // Sample the actual rendered terrain at each shoulder. A single elevation
  // per centerline on a cross-slope buried the uphill half of many streets.
  for (const road of city.roads) {
    if (road.brunnel === 'tunnel') continue
    const w = clamped(Number(road.width) || 5, road.path ? 0.8 : 2, 24)
    const batch = road.path ? paths : roads
    const tint = road.path ? pathTone : roadTone
    for (let i = 1; i < road.line.length; i++) {
      const pair = clipLine(road.line[i - 1], road.line[i], p.x, p.z, road.path ? 410 : 935)
      if (!pair) continue
      const [a, b] = pair,
        dx = b[0] - a[0],
        dz = b[1] - a[1],
        len = Math.hypot(dx, dz)
      if (len < 0.01) continue
      const u = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.z - a[1]) * dz) / (len * len)))
      const distance = Math.hypot(a[0] + u * dx - p.x, a[1] + u * dz - p.z)
      const n = Math.max(1, Math.ceil(len / (distance < 115 ? 2.5 : distance < 360 ? 6 : 14)))
      const cross = distance < 140 && w > 4 ? Math.ceil(w / 3.5) : 1
      const point = (t, side) => {
        const x = a[0] + dx * t + (dz / len) * side,
          z = a[1] + dz * t - (dx / len) * side
        const land = surface?.ground(x, z)
        const y =
          Number.isFinite(land) && !road.brunnel
            ? land + (road.path ? 0.051 : 0.089)
            : city.ground(x, z) - 0.135
        return [x, grade(x, z, y), z]
      }
      for (let j = 0; j < n; j++)
        for (let k = 0; k < cross; k++) {
          const l = w * (k / cross - 0.5),
            r = l + w / cross
          batch.quad(
            point(j / n, r),
            point(j / n, l),
            point((j + 1) / n, l),
            point((j + 1) / n, r),
            w / (6 * cross),
            len / (6 * n),
            tint,
          )
        }
      segments++
    }
  }
  lower(roads.p)
  lower(paths.p)
  roads.paths = paths
  roads.segments = segments
  return roads
}
