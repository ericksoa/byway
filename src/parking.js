import * as T from 'three'
import { axles, contactShadow, profiles, radius, vehicleBody, wheel } from './car.js'
import evidence from '../data/parking/curbs.json' with { type: 'json' }

const width = 2.85,
  capacity = 42
const kinds = ['sedan', 'wagon', 'sedan', 'crossover', 'wagon', 'van']
const paint = [0x6b747b, 0x20232a, 0x78362f, 0xdfdfd9, 0x192e46, 0x574842, 0xb3b2a8, 0x455449]
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const sideName = (name) =>
  name
    ?.toUpperCase()
    .replace(/ STREET$/, ' ST')
    .replace(/ AVENUE$/, ' AVE')
    .replace(/ BOULEVARD$/, ' BLVD')
    .replace(/^0/, '')
const meters = new Map()
for (const [lon, lat, name, id, face] of evidence.meters) {
  const k = sideName(name)
  if (!meters.has(k)) meters.set(k, [])
  meters.get(k).push({ lon, lat, id, face })
}
// The photo establishes only a short frontage, never both sides of the
// road. Intersect the lateral ray with the photographed wall in metres.
// Keep the body inside that interval even when the route runs backwards.
export function observedParking(city, p, side, margin = 2.8) {
  for (const site of city.observedCurbs || []) {
    if (site.way !== p.row.id) continue
    const [[ax, az], [bx, bz]] = site.wall
    const span = Math.hypot(bx - ax, bz - az)
    const run = (bx - ax) * p.dz - (bz - az) * p.dx
    if (span < 6 || Math.abs(run) < span * 0.965) continue
    const t = ((p.x - ax) * p.dz - (p.z - az) * p.dx) / run
    if (Math.min(t, 1 - t) * Math.abs(run) < margin) continue
    const distance = side * ((ax + (bx - ax) * t - p.x) * p.dx + (az + (bz - az) * t - p.z) * p.dz)
    if (distance > p.half + 6.2 && distance < p.half + 16) return site
  }
}

function supported(city, p, side) {
  const row = p.row
  const flags = row.parking || evidence.ways[row.id]
  const mapped = flags?.[side * (row.dir === 'backward' ? -1 : 1) > 0 ? 1 : 0]
  if (mapped) return mapped > 0
  if (observedParking(city, p, side)) return true
  // An observed row of parallel bays covers only one side of one way.
  for (const { way, a, b } of city.parallel || []) {
    if (row.id !== way) continue
    const across = side * ((a[0] - p.x) * p.dx + (a[1] - p.z) * p.dz)
    if (across < p.half - 0.6 || across > p.half + 5.5) continue
    const along = ([x, z]) => (x - p.x) * p.dz - (z - p.z) * p.dx
    const from = along(a),
      to = along(b)
    if (Math.min(from, to) < -2.8 && Math.max(from, to) > 2.8) return true
  }
  // A meter identifies a local curb only. Never extend that evidence to the
  // opposite side of a way or to another block with the same name.
  if (!city.project) return false
  for (const { lon, lat, face } of meters.get(sideName(row.name)) || []) {
    const [u, v] = city.project(lat, lon)
    const x = u - p.x,
      z = v - p.z
    const along = x * p.dz - z * p.dx
    const across = (x * p.dx + z * p.dz) * side
    if (face) {
      const east = +face.includes('E') - +face.includes('W')
      const north = +face.includes('N') - +face.includes('S')
      if (Math.abs(along) < 8 && Math.abs(across) < 14 && (east * p.dx - north * p.dz) * side > 0.64)
        return true
    } else if (Math.abs(along) < 3.5 && across >= p.half - 0.4 && across <= p.half + 5) return true
  }
  return false
}
function blockers(city, records, furniture, p) {
  const near = (x, z) => Math.hypot(x - p.x, z - p.z) < 470
  const dots = []
  for (const item of [...(city.trees || []), ...furniture])
    if (near(item.x, item.z)) dots.push([item.x, item.z, item.kind === 'hydrant' ? 5 : 1.2])
  if (city.project)
    for (const [lon, lat, r] of evidence.access) {
      const [x, z] = city.project(lat, lon)
      if (near(x, z)) dots.push([x, z, r])
    }
  const walls = []
  for (const list of [city.buildings, records?.additionalBuildings])
    for (const b of list || []) {
      const ring = b.outline
      if (b.base > 3 || !ring?.length || !near(...ring[0])) continue
      walls.push(ring)
    }
  const arms = []
  for (const road of city.roads || []) {
    if (road.brunnel) continue
    for (let i = 1; i < road.line.length; i++) {
      const a = road.line[i - 1],
        b = road.line[i]
      if (near(...a) || near(...b)) arms.push([a, b, (road.width || 5) / 2])
    }
  }
  return (q, x, z) => {
    // Circumscribe the full body and provide space for doors, mirrors,
    // facade projections and an uninterrupted footpath.
    for (const [u, v, r] of dots)
      if (
        Math.abs((u - x) * q.dx + (v - z) * q.dz) < r + 1.31 + (r === 2.8 ? q.half : 0) &&
        Math.abs((u - x) * q.dz - (v - z) * q.dx) < r + 2.92
      )
        return true
    function distance([u, v], [a, b]) {
      const dx = a - u,
        dz = b - v
      const f = clamp(((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1), 0, 1)
      return Math.hypot(u + dx * f - x, v + dz * f - z)
    }
    for (const [a, b, w] of arms) {
      const dx = b[0] - a[0],
        dz = b[1] - a[1]
      const crossing = Math.abs(dx * q.dx + dz * q.dz) > 0.3 * Math.hypot(dx, dz)
      const parallel = Math.abs((a[0] - q.x) * q.dx + (a[1] - q.z) * q.dz) > 2
      if ((crossing || parallel) && distance(a, b) < w + (crossing ? 5.35 : 1.54)) return true
    }
    for (const ring of walls) {
      let inside = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j],
          b = ring[i]
        if (distance(a, b) < 4.3) return true
        if (a[1] > z !== b[1] > z && x < a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]))
          inside = !inside
      }
      if (inside) return true
    }
    return false
  }
}

export function parkingWidth(slots, at, side) {
  let w = 0
  for (const s of slots || []) {
    if (side !== s.side) continue
    const distance = Math.abs(at - s.d)
    if (s.continueTo != null && at >= s.d && at <= s.continueTo) return width
    const fill = clamp((9.3 - distance) / 5, 0, 1)
    w = Math.max(w, fill * fill * (3 - 2 * fill))
  }
  return w * width
}

// Ease the back edge over a longer run than the parking lane itself.
// A binary width cutoff left a triangle of exposed curb behind each row.
export function parkingApron(slots, at, side) {
  let distance = Infinity
  for (const s of slots || []) if (s.side === side) distance = Math.min(distance, Math.abs(at - s.d))
  const f = clamp((30 - distance) / 20, 0, 1)
  return Math.max(0, width * f * f * (3 - 2 * f) - parkingWidth(slots, at, side))
}

export function parkingPlan({
  city,
  records,
  furniture = [],
  points,
  sample,
  d,
  clear,
  junctions = [],
  crossings = [],
  stops = [],
}) {
  if (!city || !points?.length || (city.tiled && city.buildings.length <= 15)) return []
  const slots = []
  const previous = new Map()
  let blocked
  const lo = Math.max(points[0].d + 10, d - (city.observedCurbs?.length ? 210 : 65)),
    hi = Math.min(points.at(-1).d - 10, d + 340)
  for (let at = Math.ceil(lo / 7) * 7; at <= hi; at += 7) {
    const q = sample(at),
      row = q.row
    if (
      !row ||
      q.bay ||
      q.freeway ||
      row.bridge ||
      row.tunnel ||
      (row.width && q.lane > 4.2) ||
      !['secondary', 'tertiary', 'residential', 'unclassified', 'primary'].includes(row.highway) ||
      Math.abs(q.grade) > 0.115
    )
      continue
    if (
      junctions.some((w) => Math.abs(at - w.at) < w.extent + 8) ||
      crossings.some((w) => Math.abs(at - w.at) < 10 + w.half + Math.abs(w.skew || 0) * q.half) ||
      stops.some((t) => Math.abs(at - t) < 9)
    )
      continue
    for (const side of [-1, 1]) {
      if (!supported(city, q, side)) continue
      // Never use a parallel-parking observation to occupy the median.
      if (side !== q.direction && points.some((p) => p.paired && Math.abs(p.d - at) < 8)) continue
      const x = q.x + side * q.dx * (q.half + 1.49),
        z = q.z + side * q.dz * (q.half + 1.49)
      const usable = [-7, -4, -2, 0, 2, 4, 7].every((offset) => {
        const p = sample(at + offset)
        if (
          p.freeway ||
          p.bay ||
          !p.row ||
          p.row.bridge ||
          p.row.tunnel ||
          p.oneway !== q.oneway ||
          p.row.name !== row.name ||
          p.dx * q.dx + p.dz * q.dz < 0.9985
        )
          return false
        if (
          Math.abs(p.half - q.half) > 0.13 ||
          Math.abs(p.y - q.y - q.grade * offset) > 0.12 ||
          p.y - city.ground(p.x, p.z) > 2.2
        )
          return false
        if (Math.abs(offset) <= 4 && !supported(city, p, side) && p.row.id !== row.id) return false
        const lateral = ((x - p.x) * p.dx + (z - p.z) * p.dz) * side - p.half
        return (
          (Math.abs(offset) > 4 || (lateral > 1.33 && lateral < 1.62)) &&
          clear(p, side * (p.half + 1.48), 1.29, 2.1) &&
          clear(p, side * (p.half + width + 2.65))
        )
      })
      if (!usable) continue
      blocked ??= blockers(city, records, furniture, q)
      if (blocked(q, x, z) || slots.some((s) => Math.hypot(s.x - x, s.z - z) < 6.3)) continue
      const frontage = observedParking(city, q, side)
      const before = previous.get(side)
      // Two separately photographed adjoining walls can leave one vacant
      // space at their seam. Carry the curb through it only when both
      // vehicle-clearance probes cover the interval on the same road.
      if (
        frontage &&
        before?.site.way === row.id &&
        at - before.slot.d === 14 &&
        before.site.wall.some((a) =>
          frontage.wall.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.25),
        ) &&
        !blocked(sample(at - 7), (before.slot.x + x) / 2, (before.slot.z + z) / 2) &&
        observedParking(city, sample(at - 7), side, 0.0)
      ) {
        before.slot.continueTo = at
      }
      const seed = Math.abs(Math.imul((row.id | 0) ^ Math.round(at * 13 + side), 2654435761))
      const direction = q.oneway || side === q.direction ? 1 : -1
      slots.push({
        d: at,
        side,
        x,
        z,
        y: q.y + 0.014,
        observation: frontage?.building,
        yaw: q.dir + (direction < 0 ? Math.PI : 0),
        pitch: Math.atan(q.grade) * direction,
        kind: kinds[((seed >>> 6) ^ (seed >>> 19)) % kinds.length],
        tint: paint[(seed >>> 18) % paint.length],
      })
      if (frontage) previous.set(side, { site: frontage, slot: slots.at(-1) })
      else previous.delete(side)
      if (slots.length === capacity) return slots
    }
  }
  return slots
}

// Frozen instances share the driving fleet's paint and environment probe.
// Parked headlights are reflective lenses with no powered emission.
export function createParking(scene, traffic) {
  const group = new T.Group()
  group.name = 'Mapped curb parking'
  scene.add(group)
  const alloy = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.5,
    metalness: 0.27,
  })
  const contact = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
  let tires, shadows, badges
  const bodies = {}
  function pool(geometry, material, count) {
    const mesh = new T.InstancedMesh(geometry, material, count)
    mesh.count = 0
    mesh.castShadow = mesh.receiveShadow = material !== contact
    group.add(mesh)
    return mesh
  }
  function body(kind) {
    const g = vehicleBody(kind)
    const finish = g.attributes.finish
    for (let i = 0; i < finish.count; i++) if (finish.getX(i) > 3) finish.setX(i, 3)
    g.setAttribute('enamel', new T.InstancedBufferAttribute(new Float32Array(capacity * 3), 3))
    g.setAttribute('motion', new T.InstancedBufferAttribute(new Float32Array(capacity * 2).fill(1), 2))
    return pool(g, traffic.material, capacity)
  }
  function build(options) {
    const slots = parkingPlan(options)
    for (const mesh of group.children) if (mesh.isInstancedMesh) mesh.count = 0
    if (!badges && slots.length) {
      badges = traffic.plates?.batch(capacity, true)
      if (badges) group.add(badges.mesh)
    }
    const matrix = new T.Matrix4(),
      pose = new T.Matrix4(),
      local = new T.Matrix4()
    for (const s of slots) {
      tires ??= pool(wheel(), alloy, 4 * capacity)
      shadows ??= pool(contactShadow(), contact, capacity)
      const mesh = (bodies[s.kind] ??= body(s.kind)),
        shape = profiles[s.kind]
      pose.makeRotationFromEuler(new T.Euler(s.pitch, -s.yaw, 0, 'YXZ')).setPosition(s.x, s.y, s.z)
      badges?.add(s, pose)
      const tint = new T.Color(s.tint)
      mesh.geometry.attributes.enamel.setXYZ(mesh.count, tint.r, tint.g, tint.b)
      mesh.setMatrixAt(mesh.count++, pose)
      shadows.setMatrixAt(
        shadows.count++,
        matrix.multiplyMatrices(pose, local.makeScale(shape.width, 1, shape.length)),
      )
      for (const side of [-1, 1])
        for (const z of axles) {
          local
            .makeRotationY(side < 0 ? Math.PI : 0)
            .setPosition(side * 0.803 * shape.width, radius, z * shape.length)
          tires.setMatrixAt(tires.count++, matrix.multiplyMatrices(pose, local))
        }
    }
    badges?.flush()
    for (const mesh of group.children) {
      if (!mesh.isInstancedMesh) continue
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.geometry.attributes.enamel) mesh.geometry.attributes.enamel.needsUpdate = true
      mesh.computeBoundingSphere()
    }
    return slots
  }
  return {
    group,
    build,
    dispose() {
      group.removeFromParent()
      badges?.dispose()
      for (const mesh of group.children) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      alloy.dispose()
      contact.dispose()
    },
  }
}
