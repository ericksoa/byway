import * as T from 'three'
import data from '../data/bay-bridge.json' with { type: 'json' }

// Source locations are in half meters east and north of the connector origin.
// The renderer accepts any active city's projection, so the bridge stays
// registered when the camera passes between SF, the bay and Oakland.
const [lat0, lon0] = data.center
const dy = 111320,
  dx = dy * Math.cos((lat0 * Math.PI) / 180)
const local = (lon, lat) => [(lon - lon0) * dx, (lat - lat0) * dy]
const clamp = (t) => Math.max(0, Math.min(1, t))
const mix = (l, h, t) => l + (h - l) * t
const smooth = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))

export function inBay(lon, lat) {
  return lon >= -122.404 && lon <= -122.309 && lat >= 37.777 && lat <= 37.837
}

// Bin centerlines by station. An I-80 point must agree with the position
// AND the travel direction; the upper and lower maps overlap horizontally.
function profile(raw) {
  const line = raw.map((row) => row.map((n) => n / 2))
  const index = new Map()
  const key = (x, n) => Math.floor(x / 40) * 1024 + Math.floor(n / 40)
  for (let i = 1; i < line.length; i++) {
    const [x, n, y] = line[i - 1],
      [u, v, h] = line[i]
    const a = u - x,
      b = v - n,
      len = Math.hypot(a, b)
    if (!len) continue
    const edge = { x, n, y, h, a, b, len }
    for (let j = 0; j <= Math.ceil(len / 20); j++) {
      const t = j / Math.ceil(len / 20)
      const id = key(x + a * t, n + b * t)
      if (!index.has(id)) index.set(id, new Set())
      index.get(id).add(edge)
    }
  }
  function match(x, n, bearing) {
    const angle = (bearing * Math.PI) / 180
    const vx = Math.sin(angle),
      vn = Math.cos(angle)
    let best = 5,
      hit
    const cell = key(x, n)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const group = index.get(cell + i * 1024 + j)
        if (!group) continue
        for (const e of group) {
          if ((e.a * vx + e.b * vn) / e.len < 0.57) continue
          const t = clamp(((x - e.x) * e.a + (n - e.n) * e.b) / (e.len * e.len))
          const dist = Math.hypot(x - e.x - t * e.a, n - e.n - t * e.b)
          if (dist >= best) continue
          best = dist
          hit = { h: mix(e.y, e.h, t) }
        }
      }
    return hit
  }
  return { line, match }
}
// The centerline profile starts lowering the upper deck before it clears
// the adjacent lane envelope at Yerba Buena. Carry it high through the
// crossover, then lower smoothly onto the two side-by-side carriageways.
const westProfile = data.west.map(([u, v, y]) => {
  const x = u / 2
  const extra = 4.1 * smooth((x + 2020) / 190) * smooth((-1640 - x) / 190)
  return [u, v, y + 2 * extra]
})
const east = profile(data.east),
  west = profile(westProfile),
  fremont = profile(data.fremont),
  first = profile(data.first)
function interstate(name) {
  return /^(?:I[- ]?80\b|San Francisco[– -]+Oakland Bay Bridge)/i.test(name)
}
function crossing(x, n, bearing) {
  return (Math.sin((bearing * Math.PI) / 180) > 0 ? east : west).match(x, n, bearing)
}
export function onBayBridge(lon, lat, bearing, roadName = 'I-80') {
  return inBay(lon, lat) && interstate(roadName) && !!crossing(...local(lon, lat), bearing)
}

function terrainAt(grid, x, n) {
  const u = (x - grid.x) / grid.step,
    v = (grid.n - n) / grid.step
  const i = Math.floor(u),
    j = Math.floor(v),
    k = i + j * grid.w
  if (i < 0 || j < 0 || i >= grid.w - 1 || j >= grid.h - 1) return 0
  return (
    mix(
      mix(grid.data[k], grid.data[k + 1], u - i),
      mix(grid.data[k + grid.w], grid.data[k + grid.w + 1], u - i),
      v - j,
    ) / 10
  )
}

// This is the actual connector's OSM station profile with approximated
// structural elevations. Use the terrain outside the bridge, never the
// terrain under a stacked deck or over the Yerba Buena tunnel.
export function bayHeight(lon, lat, bearing, roadName = 'I-80', terrainY) {
  if (!inBay(lon, lat)) return null
  const [x, n] = local(lon, lat)
  if (interstate(roadName)) {
    const deck = crossing(x, n, bearing)
    if (deck) return deck.h
  }
  if (/^(?:Ramp|Fremont Street)$/i.test(roadName)) {
    const ramp = first.match(x, n, bearing) ?? fremont.match(x, n, bearing)
    if (ramp) return ramp.h
  }
  if (interstate(roadName) || roadName === 'Local road') {
    if (x >= 1250 && x <= 2550 && Math.abs(n - 1300) < 330) {
      const y = terrainAt(data.landing, x, n)
      const start = Math.sin((bearing * Math.PI) / 180) > 0 ? 4.45 : 3.1
      const landing = mix(start, y, smooth((x - 1260) / 70))
      return Number.isFinite(terrainY) ? mix(landing, terrainY, smooth((x - 2310) / 220)) : landing
    }
  }
  return null
}

// OpenCities SF includes anonymous parts for bridge supports. They would
// otherwise acquire storefronts and office windows at the tower locations.
const towers = data.beams.filter((row) => (row[1] >= 1.9 && row[7] > 250) || row[1] === 6)
export function isBaySupport(city, building) {
  if (city?.id !== 'us/san-francisco' || !building.outline?.length) return false
  if (building.id) return /^(?:w)?(?:43271247[6-9]|236374789|113633925[89]|237735191)$/.test(building.id)
  const [lat, lon] = city.unproject(...building.outline[0])
  if (!inBay(lon, lat)) return false
  const [x, n] = local(lon, lat)
  return towers.some((p) => Math.hypot(x - p[2] / 2, n - p[3] / 2) < 34)
}

const xyz = ([x, n, y]) => new T.Vector3(x, y, -n)
const half = (arr, i = 0) => xyz(arr.slice(i, i + 3).map((v) => v * 0.5))
const colors = new Map()
function tint(code) {
  if (!colors.has(code)) colors.set(code, new T.Color(code))
  return colors.get(code)
}

// Assemble triangulated structural members in a handful of draws. Geometry
// here uses connector-local meters in Three's east/up/south convention.
class Batch {
  positions = []
  colors = []
  uv = []
  indices = []
  quad(a, b, c, d, color, uv) {
    const id = this.positions.length / 3
    const t = tint(color)
    for (const p of [a, b, c, d]) {
      this.positions.push(p.x, p.y, p.z)
      this.colors.push(t.r, t.g, t.b)
    }
    if (uv) this.uv.push(...uv)
    else {
      const u = a.distanceTo(b) / 4,
        v = b.distanceTo(c) / 4
      this.uv.push(0, 0, u, 0, u, v, 0, v)
    }
    this.indices.push(id, id + 1, id + 2, id, id + 2, id + 3)
  }
  beam(a, b, w, h, color) {
    const dir = new T.Vector3().subVectors(b, a)
    if (dir.lengthSq() < 0.0001) return
    dir.normalize()
    const u = (Math.abs(dir.y) > 0.995 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0))
      .cross(dir)
      .normalize()
      .multiplyScalar(w / 2)
    const v = new T.Vector3()
      .crossVectors(dir, u)
      .normalize()
      .multiplyScalar(h / 2)
    const ring = (p) => [
      p.clone().sub(u).sub(v),
      p.clone().add(u).sub(v),
      p.clone().add(u).add(v),
      p.clone().sub(u).add(v),
    ]
    const l = ring(a),
      r = ring(b)
    for (let i = 0; i < 4; i++) this.quad(l[i], l[(i + 1) % 4], r[(i + 1) % 4], r[i], color)
    this.quad(l[3], l[2], l[1], l[0], color)
    this.quad(...r, color)
  }
  mesh(group, name, props = {}, cast = true) {
    if (!this.positions.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    if (this.uv.length) geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.indices)
    geo.computeVertexNormals()
    const mesh = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...props }),
    )
    mesh.name = name
    mesh.castShadow = cast
    mesh.receiveShadow = true
    group.add(mesh)
    return mesh
  }
}

const frame = (a, b) => {
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const east = (b.x - a.x) / len,
    south = (b.z - a.z) / len
  return (t, w, y) =>
    new T.Vector3(mix(a.x, b.x, t) - w * south, mix(a.y, b.y, t) + y, mix(a.z, b.z, t) + w * east)
}
const asMeter = ([lat, lon, h]) => xyz([...local(lon, lat), h])
const { from, to } = data.tunnels[0]
const mouth = asMeter(from),
  exit = asMeter(to)
const tunnelAxis = frame(mouth, exit)
const islandPlane = (x, n) => {
  const ax = exit.x - mouth.x,
    an = mouth.z - exit.z
  const len = Math.hypot(ax, an)
  const t = ((x - mouth.x) * ax + (n + mouth.z) * an) / len
  const across = ((x - mouth.x) * an - (n + mouth.z) * ax) / len
  return { t, across, len }
}
const dark = '#465465',
  grey = '#7c8c99',
  light = '#d8dad7',
  stone = '#aaaba6'

// Test a pier footprint against the lower travel envelope and nearby
// street centre lines. A bent can straddle several lanes at a flyover.
function rampFootings(model, city) {
  const world = (p) => p.clone().multiply(model.scale).add(model.position)
  const firstRamp = first.line.map((a) => world(xyz(a))).map((p) => [p.x, p.z])
  const mouth = world(xyz(east.line[0]))
  const roads = [{ line: firstRamp, width: 20 }]
  for (const deck of city?.bridges || []) {
    const end = deck.line.at(-1)
    if (deck.width > 10 && end && Math.hypot(end[0] - mouth.x, end[1] - mouth.z) < 1.2)
      roads.push({ ...deck, width: deck.width + 8 })
  }
  for (const road of city?.roads || [])
    if (road.line.some(([x, z]) => Math.abs(x - mouth.x) < 600 && Math.abs(z - mouth.z) < 620))
      roads.push(road)
  return (p) => {
    const { x, z } = world(p)
    for (const { line, width } of roads) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = line[i - 1],
          u = line[i][0] - a,
          v = line[i][1] - b
        const t = clamp(((x - a) * u + (z - b) * v) / (u * u + v * v || 1))
        if ((x - a - t * u) ** 2 + (z - b - t * v) ** 2 < (width * 0.5 + 1.9) ** 2) return false
      }
    }
    return true
  }
}

// A connector model can end at a fork. Continue the broad slab along the
// unique OpenCities deck sharing its endpoint, height and outgoing tangent.
// The two surveys have different elevation datums. Ease their small offset
// out along the first span, keeping the surveyed heights after that.
function outletDeck(model, city, profile) {
  const [end, prior] = profile.line.slice(-2).reverse().map(xyz)
  const heading = end.clone().sub(prior).normalize()
  const candidates = []
  for (const { width, line } of city?.bridges || []) {
    if (width < 11 || width > 22 || line.length < 2) continue
    const local = ([x, z, y]) => new T.Vector3(x, y, z).sub(model.position).divide(model.scale)
    const start = local(line[0])
    if (Math.hypot(start.x - end.x, start.z - end.z) > 1.2 || Math.abs(start.y - end.y) > 2) continue
    const lane = line.map(local)
    if (lane[1].clone().sub(start).normalize().dot(heading) < 0.8) continue
    let distance = 0
    for (let i = 1; i < lane.length; i++) {
      distance += Math.hypot(lane[i].x - lane[i - 1].x, lane[i].z - lane[i - 1].z)
      lane[i].y += (end.y - start.y) * (1 - smooth(distance / 65))
    }
    if (distance > 45) candidates.push({ lane: lane.slice(1), half: width / 2 })
  }
  if (candidates.length === 1) return candidates[0]
}

function addSpans(steel, concrete, lamps, clear, outlet) {
  // Match both deck edges from the same cross section. The two directional
  // OSM carriageway centerlines differ by a few meters, even on stacked spans.
  function roadEdge(p, path, offset) {
    const line = path.line
    let dist = Infinity,
      out
    for (let k = 1; k < line.length; k++) {
      const [x, n] = line[k - 1],
        [u, v] = line[k],
        a = u - x,
        b = v - n
      const t = clamp(((p.x - x) * a + (-p.z - n) * b) / (a * a + b * b))
      const error = (x + t * a - p.x) ** 2 + (n + t * b + p.z) ** 2
      if (error >= dist) continue
      dist = error
      out = frame(xyz(line[k - 1]), xyz(line[k]))(t, offset, -0.5)
    }
    return out
  }
  // Set the cable slightly wider toward the anchorages. Connect hangers
  // to the true outer edge of the deck so none descend through a lane.
  function cable(v) {
    const middle = (v.x + 1451.5) * 0.59 + (v.z + 475) * 0.807
    const side = middle > 0 ? 1 : -1
    const offset = side * 31.9 - middle
    const reach = smooth((160 - v.y) / 88)
    v.x += offset * 0.59 * reach
    v.z += offset * 0.807 * reach
    return v
  }
  for (const row of data.beams) {
    const [color, width] = row
    const a = half(row, 2),
      b = half(row, 5)
    if (color === '#c2c9c9') {
      cable(b)
      const side = (b.x + 1451.5) * 0.59 + (b.z + 475) * 0.807
      a.copy(roadEdge(b, side > 0 ? east : west, 11.16))
    }
    // Piers, anchor blocks and tower legs use half-widths from the builder.
    const base = color === '#b4b0a5'
    const size = width * (base ? 2 : width >= 1 ? 1.45 : width <= 0.2 ? 0.64 : 1.35)
    ;(base ? concrete : steel).beam(a, b, size, size, color)
    if (!base && width >= 1.9 && b.y - a.y > 100) {
      lamps.beam(b, b.clone().add(new T.Vector3(0, 0.75, 0)), 0.7, 0.7, '#ff593c')
    }
  }
  for (const line of data.cables) {
    for (let i = 3; i < line.length; i += 3) {
      const a = half(line, i - 3),
        b = half(line, i)
      const eastSpan = a.x > -1800
      if (eastSpan) {
        cable(a)
        cable(b)
      }
      steel.beam(a, b, 0.84, 0.84, eastSpan ? light : grey)
      if (eastSpan && i === 3) {
        const edge = roadEdge(a, (a.x + 1451.5) * 0.59 + (a.z + 475) * 0.807 > 0 ? east : west, 11.16)
        steel.beam(a, edge, 0.86, 0.86, light)
      }
      if (eastSpan && i === line.length - 3) {
        const edge = roadEdge(b, (b.x + 1451.5) * 0.59 + (b.z + 475) * 0.807 > 0 ? east : west, 11.16)
        steel.beam(b, edge, 0.86, 0.86, light)
      }
      if (i % 6 === 0) {
        const lightPoint = a.clone()
        lightPoint.y += 0.43
        lamps.beam(lightPoint, lightPoint.clone().add(new T.Vector3(0, 0.34, 0)), 0.4, 0.4, '#ffdfa1')
      }
    }
  }
  for (const path of [east, west, fremont]) {
    const lane = path.line.map(xyz)
    const split = lane.length
    if (path === west && outlet) lane.push(...outlet.lane)
    let nextPost = 22,
      nextTie = 2,
      station = 0
    const prevTies = {}
    for (let i = 1; i < lane.length; i++) {
      const a = lane[i - 1],
        b = lane[i],
        len = a.distanceTo(b)
      const point = frame(a, b)
      const continuation = i >= split
      const ramp = path === fremont || continuation
      const upper = path === west && !continuation
      const stacked = a.x < -1790
      const spanWidth = continuation ? outlet.half : ramp ? 4.75 : stacked ? 10.1 : 11.5
      const depth = ramp ? 1.35 : stacked ? 0.84 : 2.7
      const y = -0.28
      // Adjacent slabs meet along one bisector instead of leaving a changing
      // triangular gap at each quantized map vertex.
      const sideAt = (k) => {
        const a = lane[Math.max(0, k - 1)],
          b = lane[Math.min(lane.length - 1, k + 1)]
        return new T.Vector3(a.z - b.z, 0, b.x - a.x).normalize()
      }
      const endAt = (k, w, h) =>
        lane[k]
          .clone()
          .addScaledVector(sideAt(k), continuation && k === split - 1 ? (w * 10.1) / spanWidth : w)
          .add(new T.Vector3(0, h, 0))
      const edge = (w, h) => [endAt(i - 1, w, h), endAt(i, w, h)]
      // Keep the traveled route's asphalt as the visible wearing surface.
      // The structural slabs below also form the entire opposite deck.
      const slab = (w, h, u, j, color) =>
        concrete.quad(endAt(i - 1, w, h), endAt(i, w, h), endAt(i, u, j), endAt(i - 1, u, j), color)
      slab(-spanWidth, y, spanWidth, y, '#585c5c')
      slab(spanWidth, y - depth, -spanWidth, y - depth, stacked ? '#495563' : stone)
      for (const side of [-1, 1]) {
        const edgeWidth = side * spanWidth
        slab(edgeWidth, y, edgeWidth, y - depth, stacked ? grey : light)
        if (ramp) {
          slab(edgeWidth, y, edgeWidth, 0.65, '#dcd9ce')
          slab(edgeWidth, 0.65, edgeWidth - side * 0.26, 0.65, '#efebdf')
          slab(edgeWidth - side * 0.26, 0.65, edgeWidth - side * 0.39, y, stone)
          steel.beam(...edge(edgeWidth, 0.78), 0.13, 0.13, light)
          steel.beam(...edge(edgeWidth, -1.45), 0.25, 0.22, '#e6e3db')
          for (const w of [spanWidth * 0.24, spanWidth * 0.72]) {
            steel.beam(...edge(side * w, -1.9), 0.22, 0.62, grey)
            steel.beam(...edge(side * w, -2.21), 0.53, 0.09, light)
          }
          continue
        }
        const sideOffset = side * 9.82
        slab(sideOffset, y, sideOffset, 0.57, stacked ? grey : light)
        slab(sideOffset, 0.57, sideOffset + side * 0.33, 0.57, '#e6e3d8')
        steel.beam(...edge(sideOffset, 0.71), 0.155, 0.13, stacked ? grey : '#e7e7e2')
      }
      while (nextTie < station + len) {
        const t = (nextTie - station) / len
        if (ramp) {
          steel.beam(
            point(t, 0.13 - spanWidth, -1.86),
            point(t, spanWidth - 0.13, -1.86),
            0.32,
            0.43,
            grey,
          )
          for (const side of [-1, 1]) {
            const lens = point(t, side * 2.3, -2.13)
            lamps.beam(lens, point(t, side * 2.3 + 1.04, -2.13), 0.27, 0.105, '#fff2d2')
            steel.beam(
              point(t, side * spanWidth, 0.55),
              point(t, side * spanWidth, 1.02),
              0.13,
              0.14,
              light,
            )
          }
        }
        if (stacked && upper && a.x < -2040) {
          // Cross gates under the westbound deck and longitudinal girders
          // create depth and moving bands of shadow on the lower deck.
          steel.beam(point(t, -10, -1.47), point(t, 10, -1.47), 0.46, 0.85, grey)
          steel.beam(point(t, -10, -1.88), point(t, 10, -1.88), 0.67, 0.11, dark)
          if (Math.abs(a.x + 2080) > 145) {
            for (const side of [-1, 1]) {
              const head = point(t, side * 10, -1.1)
              const base = roadEdge(head, east, -side * 10.42)
              // At a split, the upper centreline can be several metres
              // off the lower one. Seat the column outside the lower lane
              // and transfer the offset through a short overhead beam.
              const shift = Math.hypot(head.x - base.x, head.z - base.z)
              if (shift > 8) continue
              const top = shift > 1 ? new T.Vector3(base.x, head.y, base.z) : head
              if (top !== head) steel.beam(top, head, 0.6, 0.68, grey)
              const elbow = base.clone().lerp(top, 0.7)
              steel.beam(base, top, 0.4, 0.5, dark)
              steel.beam(elbow, point(t, side * 7.35, -1.5), 0.28, 0.32, grey)
              const old = prevTies[side]
              if (old && base.distanceTo(old.base) < 25) {
                steel.beam(old.base, base, 0.36, 0.67, grey)
                steel.beam(old.top, top, 0.44, 0.52, grey)
                steel.beam(old.up ? old.base : old.top, old.up ? top : base, 0.32, 0.46, grey)
                steel.beam(
                  old.base.clone().lerp(base, 0.5),
                  old.top.clone().lerp(top, 0.5),
                  0.11,
                  0.12,
                  dark,
                )
              }
              prevTies[side] = { base, top, up: !old?.up }
            }
          }
          for (const side of [-1, 1]) {
            lamps.beam(point(t, side * 7, -2.05), point(t, side * 5.65, -2.05), 0.25, 0.095, '#ffdeaa')
          }
        }
        nextTie += 11
      }
      if (stacked && upper && a.x < -2040) {
        for (const w of [-8, -4, 0, 4, 8]) steel.beam(...edge(w, -1.22), 0.26, 0.5, dark)
      }
      while (nextPost < station + len) {
        const t = (nextPost - station) / len
        const inTunnel = a.x > -2165 && a.x < -1980
        if (ramp && a.y > 13) {
          const foot = (side) => {
            for (let w = 0; w <= 29; w += 1.5) if (clear(point(t, side * w, 0))) return side * w
          }
          const left = foot(-1),
            right = foot(1)
          if (left != null && right != null) {
            const lo = Math.min(0.1 - spanWidth, left - 1.12),
              hi = Math.max(spanWidth - 0.1, right + 1.12)
            concrete.beam(point(t, lo, -2.63), point(t, hi, -2.63), 1.8, 0.98, '#d9d8d0')
            for (const w of new Set([left, right])) {
              concrete.beam(point(t, w, -2.67), point(t, w, -a.y + 3), 1.77, 2.12, stone)
              concrete.beam(point(t, w, -3.56), point(t, w, -3.03), 2.25, 2.55, '#c7c5bd')
            }
          }
        } else if (!ramp && !inTunnel && (!stacked || upper)) {
          for (const side of [-1, 1]) {
            const pole = point(t, side * 9.96, 8)
            steel.beam(point(t, side * 9.96, 0.3), pole, 0.135, 0.135, stacked ? dark : light)
            steel.beam(pole, point(t, side * 7.5, 8.65), 0.105, 0.105, light)
            lamps.beam(point(t, side * 7.8, 8.55), point(t, side * 6.9, 8.55), 0.35, 0.15, '#ffecbd')
          }
        }
        nextPost += ramp ? 36 : 56
      }
      station += len
    }
  }
}

function addTunnel(masonry, lining, bulbs) {
  // Portal and both levels share the station measured on the lower bore.
  const at = tunnelAxis
  const shell = [
    [-13.5, -1],
    [-13.5, 12],
  ]
  for (let i = 1; i <= 22; i++) {
    const t = (i / 22) * Math.PI
    shell.push([-1.5 - 12 * Math.cos(t), 12 + 9.4 * Math.sin(t)])
  }
  shell.push([10.5, -1])
  for (let i = 1; i < shell.length; i++) {
    const [x, y] = shell[i - 1],
      [u, v] = shell[i]
    const face = (a, b, w, h, color) =>
      lining.quad(at(a, x, y), at(b, x, y), at(b, w, h), at(a, w, h), color)
    face(0, 1, u, v, i === 1 || i === shell.length - 1 ? '#c3c2b3' : '#827e70')
    for (const t of [0, 1]) {
      const shift = t === 0 ? -0.014 : 0.014
      masonry.beam(at(t + shift, x, y), at(t + shift, u, v), 2.2, 1.6, stone)
      masonry.quad(
        at(t + shift, x, y),
        at(t + shift, u, v),
        at(t + shift, u > 0 ? 24 : -26, v + 5),
        at(t + shift, x > 0 ? 24 : -26, y + 5),
        stone,
      )
    }
  }
  for (const t of [0, 1]) {
    const a = t === 0 ? -0.012 : 1.012
    for (const side of [-1, 1]) {
      const x = side * 12 - 1.5
      masonry.beam(at(a, x, -2), at(a, x, 14), 1.8, 1.8, '#bcc0be')
      masonry.beam(at(a, side * 22, -2), at(a, side * 22, 24), 3.2, 3.2, stone)
    }
    masonry.beam(at(a, -24, 24), at(a, 24, 24), 4, 2.1, stone)
  }
  for (let i = 0; i < 22; i++) {
    const t = i / 22
    for (const side of [-1, 1]) {
      const w = side * 6.7 - 1.5
      bulbs.beam(at(t, w, 17.9), at(t + 0.024, w, 17.9), 0.35, 0.2, '#ffe4b6')
      const edge = side * 12 - 1.5
      for (const h of [1.65, 12.2]) {
        lining.beam(
          at(t, edge - side * 0.15, h),
          at(t + 1 / 22, edge - side * 0.15, h),
          0.12,
          0.23,
          '#8e6e46',
        )
      }
    }
  }
}

function addTerrain(land, grove) {
  for (const grid of [data.island, data.landing]) {
    const uv = (p) => [0.5 + p.x / 11550, 0.5 - p.z / 11550]
    const vertices = []
    for (let j = 0; j < grid.h; j++)
      for (let i = 0; i < grid.w; i++) {
        const x = grid.x + i * grid.step,
          n = grid.n - j * grid.step
        let y = grid.data[j * grid.w + i] / 10 - 0.85
        if (grid === data.island) {
          // The hill is continuous over both tunnel decks. Keep the surface
          // above the vehicle envelope over the bore, with an open cut at
          // each portal so no triangle intrudes from either end.
          const { t, across, len } = islandPlane(x, n)
          if (Math.abs(across + 1.5) < 43) {
            if (t >= -5 && t <= len + 5) y = Math.max(y, 80)
            else y = Math.min(y, 51)
          }
        }
        const p = new T.Vector3(x, y, -n)
        const k = vertices.length
        vertices.push(p)
        if (!i || !j) continue
        const points = [vertices[k - grid.w - 1], vertices[k - 1], p, vertices[k - grid.w]]
        if (points.every((q) => q.y < -0.22)) continue
        if (grid === data.island) {
          const center = islandPlane(x - grid.step * 0.5, n + grid.step * 0.5)
          if (
            Math.abs(center.across + 1.5) < 36 &&
            (Math.abs(center.t) < 29 || Math.abs(center.t - center.len) < 29)
          )
            continue
        }
        land.quad(...points, '#dddedd', points.flatMap(uv))
      }
  }
  for (let i = 0; i < data.trees.length; i += 3) {
    const x = data.trees[i] / 2,
      n = data.trees[i + 1] / 2
    const h = Math.min(17, data.trees[i + 2] / 10)
    const y = terrainAt(data.island, x, n)
    if (y < 1 || Math.abs(islandPlane(x, n).across) < 36) continue
    for (const angle of [0, Math.PI / 2]) {
      const v = angle + x,
        u = h * 0.44 * Math.cos(v),
        w = h * 0.44 * Math.sin(v)
      grove.quad(
        new T.Vector3(x - u, y - 2, -n - w),
        new T.Vector3(x + u, y - 2, -n + w),
        new T.Vector3(x + u, y + h, -n + w),
        new T.Vector3(x - u, y + h, -n - w),
        '#b4bd98',
        [0.433, 0, 0.998, 0, 0.998, 1, 0.433, 1],
      )
    }
  }
}

/** Construct once per geographic projection. Return a disposer with
 * .night(0..1) to track the simulation's day/night lighting. */
export function addBayBridge(group, project, city) {
  const model = new T.Group()
  model.name = 'San Francisco–Oakland Bay Bridge'
  const [cx, cz] = project(lat0, lon0)
  model.position.set(cx, 0, cz)
  model.scale.set(
    (project(lat0, lon0 + 0.01)[0] - cx) / (0.01 * dx),
    1,
    (project(lat0 - 0.01, lon0)[1] - cz) / (0.01 * dy),
  )
  const steel = new Batch(),
    concrete = new Batch(),
    lamps = new Batch()
  const lining = new Batch(),
    bulbs = new Batch(),
    ground = new Batch(),
    grove = new Batch()
  addSpans(steel, concrete, lamps, rampFootings(model, city), outletDeck(model, city, west))
  addTunnel(concrete, lining, bulbs)
  addTerrain(ground, grove)
  const maps = []
  function texture(url, tile = false, linear = false) {
    if (typeof document === 'undefined') return null
    const t = new T.TextureLoader().load(url)
    if (tile) t.wrapS = t.wrapT = T.RepeatWrapping
    if (!linear) t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 4
    maps.push(t)
    return t
  }
  const metal = texture('/surface/metal_plate_02_arm.webp', true, true)
  const normal = texture('/surface/metal_plate_02_nor_gl.jpg', true, true)
  const wall = texture('/surface/concrete_wall_007.webp', true)
  steel.mesh(model, 'Structural steel', {
    metalness: 0.48,
    roughness: 0.82,
    normalMap: normal,
    normalScale: new T.Vector2(0.39, 0.39),
    roughnessMap: metal,
  })
  concrete.mesh(model, 'Deck slabs, piers and anchor blocks', {
    map: wall,
    color: new T.Color(1.75, 1.75, 1.75),
    roughness: 0.9,
  })
  lining.mesh(model, 'Yerba Buena tunnel lining', {
    map: wall,
    emissiveMap: wall,
    emissive: 0x655642,
    roughness: 0.87,
  })
  bulbs.mesh(model, 'Tunnel lighting', { emissive: 0xffdfb5, emissiveIntensity: 1.25 }, false)
  const lighting = lamps.mesh(
    model,
    'Road lighting and cable markers',
    { emissive: 0xffdeba, emissiveIntensity: 0.07 },
    false,
  )
  ground.mesh(model, 'USGS terrain', { map: texture('/bridge/shore.webp'), roughness: 0.91 })
  grove.mesh(
    model,
    'YBI trees',
    { map: texture('/surface/trees.webp'), alphaTest: 0.47, roughness: 0.95 },
    false,
  )
  group.add(model)
  const dispose = () => {
    model.removeFromParent()
    for (const t of maps) t.dispose()
    for (const mesh of model.children) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
    model.clear()
  }
  dispose.night = (value) => {
    lighting.material.emissiveIntensity = 0.07 + clamp(value) * 2.8
  }
  return dispose
}
