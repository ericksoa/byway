import { gap } from './tour-places.mjs'

// Select the circuit on public streets, using OSM node identity for junctions.
// The routing service subsequently checks the ordered points against its own
// one-way rules, turn restrictions, and the connected driving network.
function contains(ring, { lon, lat }) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[i],
      [u, v] = ring[j]
    if (y > lat !== v > lat && lon < ((u - x) * (lat - y)) / (v - y) + x) inside = !inside
  }
  return inside
}
export function inArea(center, radius) {
  const g = center.boundary
  const polygons = g?.type === 'Polygon' ? [g.coordinates] : g?.coordinates
  return (p) =>
    gap(center, p) <= radius &&
    (!polygons ||
      polygons.some(([outer, ...holes]) => contains(outer, p) && !holes.some((r) => contains(r, p))))
}

function graph(elements, inside) {
  const nodes = new Map()
  const controls = new Map(elements.filter((w) => w.type === 'node').map((w) => [w.id, w.tags]))
  for (const { type, tags: t, nodes: ids, geometry } of elements) {
    if (
      type !== 'way' ||
      !geometry ||
      !/^(residential|living_street|unclassified|tertiary|secondary|primary)$/.test(t?.highway)
    )
      continue
    if (
      /^(private|no|delivery|customers|permit|agricultural|forestry|destination)$/.test(
        t.motorcar || t.motor_vehicle || t.vehicle || t.access,
      ) ||
      t.area === 'yes'
    )
      continue
    const one = ['1', 'true', 'yes'].includes(t.oneway) || (!t.oneway && t.junction === 'roundabout')
    let a
    for (const [i, point] of geometry.entries()) {
      const id = ids[i]
      const tag = controls.get(id)
      if (!point || (tag?.barrier && !['yes', 'permissive'].includes(tag.motor_vehicle || tag.access))) {
        a = null
        continue
      }
      if (!nodes.has(id)) nodes.set(id, { ...point, id, tag, inside: inside(point), out: [], in: [] })
      const b = nodes.get(id)
      if (a && a !== b) {
        const length = gap(a, b)
        const cost =
          length *
          (a.inside && b.inside ? 1 : 6) *
          ({ primary: 4, secondary: 2.6, tertiary: 1.5 }[t.highway] || 1)
        const add = (from, to) => {
          const e = {
            from,
            to,
            length,
            cost,
            key: Math.min(a.id, b.id) + '/' + Math.max(a.id, b.id),
            name: t.name,
          }
          from.out.push(e)
          to.in.push(e)
        }
        if (length > 0.05) {
          if (t.oneway !== '-1') add(a, b)
          if (!one) add(b, a)
        }
      }
      a = b
    }
  }
  return [...nodes.values()]
}

// Distance from an address to each road segment, not just to vertices.
function offset(p, a, b) {
  const k = Math.cos((p.lat * Math.PI) / 180)
  const x = (p.lon - a.lon) * k,
    y = p.lat - a.lat,
    dx = (b.lon - a.lon) * k,
    dy = b.lat - a.lat
  const f = Math.max(0, Math.min(1, (dx * x + dy * y) / (dx * dx + dy * dy || 1)))
  return 111195 * Math.hypot(x - f * dx, y - f * dy)
}

function nearbyCircle(nodes, origin) {
  let closest = Infinity,
    found
  // Follow a continuous dead-end stem up to its first junction. A closer
  // circle one street over is never evidence for a turn on this street.
  for (const end of nodes) {
    if (end.tag?.highway !== 'turning_circle' || end.out.length !== 1 || end.in.length !== 1) continue
    let current = end,
      previous,
      distance = 0
    while (distance < 650) {
      const next = current.out.filter((e) => e.to !== previous)
      if (next.length !== 1 || current.in.length !== current.out.length) break
      const edge = next[0]
      if (!edge.to.out.some((e) => e.to === current)) break
      const metres = offset(origin, current, edge.to)
      if (metres < closest && (!origin.street || origin.street === edge.name)) {
        closest = metres
        found = end
      }
      previous = current
      current = edge.to
      distance += edge.length
    }
  }
  if (!found || closest > 65 || gap(found, origin) < 17)
    throw Error(
      'I couldn’t verify a turning circle on the starting street. Try another start or leave out the cul-de-sac.',
    )
  return found
}

// Reverse shortest paths allow a walk to come home without adding long
// detours. Costs favor local streets. Distances are always real metres.
function returnPaths(home) {
  home.cost = 0
  home.remaining = 0
  const queue = [home]
  for (let i = 0; i < queue.length; i++) {
    const to = queue[i]
    to.queued = false
    for (const e of to.in) {
      const p = e.from
      if (p.cost <= to.cost + e.cost) continue
      p.cost = to.cost + e.cost
      p.remaining = to.remaining + e.length
      p.homeward = e
      if (!p.queued) {
        p.queued = true
        queue.push(p)
      }
    }
  }
}

// Remove branches that can only be exited by reversing into oncoming
// traffic. Keep the selected turnaround and the approach to the origin.
function trimSpurs(nodes, home, start) {
  const queue = nodes.slice()
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i]
    if (n === home || n === start || !(n.in.length + n.out.length)) continue
    if (
      n.in.length &&
      n.out.length &&
      (n.in.length > 1 || n.out.length > 1 || n.in[0].from !== n.out[0].to)
    )
      continue
    for (const { from } of n.in) {
      from.out = from.out.filter((e) => e.to !== n)
      queue.push(from)
    }
    for (const { to } of n.out) {
      to.in = to.in.filter((e) => e.from !== n)
      queue.push(to)
    }
    n.out = []
    n.in = []
  }
}

function walk(start, home, target, seed) {
  const taken = new Map(),
    path = []
  let distance = 0,
    unique = 0,
    inside = 0,
    penalty = 0
  function take(e) {
    path.push(e)
    distance += e.length
    if (e.from.inside && e.to.inside) inside += e.length
    if (!taken.has(e.key)) unique += e.length
    taken.set(e.key, (taken.get(e.key) || 0) + 1)
    penalty += e.cost - e.length
  }
  let u = start
  function jitter() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // Explore several reproducible alternatives. No U-turns at arbitrary
  // nodes, including when rejoining the shortest path back to the start.
  for (let i = 0; i < 1700; i++) {
    if (distance + u.remaining >= target * 0.9 && (!u.homeward || u.homeward.to !== path.at(-1)?.from))
      break
    let next,
      best = Infinity
    for (const e of u.out) {
      if (e.to === path.at(-1)?.from || !Number.isFinite(e.to.remaining)) continue
      if (e.to !== home && !e.to.out.some((a) => a.to !== u)) continue
      const extra = Math.max(0, distance + e.length + e.to.remaining - target)
      const score = (taken.get(e.key) || 0) * 3 + e.cost / e.length + extra / 55 + jitter() * 2
      if (score < best) {
        best = score
        next = e
      }
    }
    if (!next) break
    take(next)
    u = next.to
    if (u === home && (distance > target * 0.86 || u.out.length === 1)) break
  }
  while (u !== home) {
    if (!u.homeward || u.homeward.to === path.at(-1)?.from) return
    take(u.homeward)
    u = u.homeward.to
  }
  if (!path.length || inside < Math.min(target * 0.48, 800)) return
  return {
    path,
    score: unique - Math.abs(target - distance) * 1.8 - (distance - inside) * 4 - penalty * 0.25,
  }
}

function steer(path) {
  const pins = []
  let run = []
  // Pin the middle of a block, where snapping to an intersecting street
  // cannot accidentally turn the car around.
  for (const [i, e] of path.entries()) {
    run.push(e)
    const next = path[i + 1]
    if (next && e.to.out.length < 3 && e.name === next.name) continue
    const length = run.reduce((s, r) => s + r.length, 0)
    if (length >= 25) {
      let left = length / 2
      for (const edge of run) {
        if (left <= edge.length) {
          const { from: a, to: b } = edge
          const t = left / edge.length
          pins.push({
            lat: a.lat + (b.lat - a.lat) * t,
            lon: a.lon + (b.lon - a.lon) * t,
            name: edge.name || 'Local street',
          })
          break
        }
        left -= edge.length
      }
    }
    run = []
  }
  return pins.length <= 60
    ? pins
    : Array.from({ length: 60 }, (_, i) => pins[Math.round((i * (pins.length - 1)) / 59)])
}

export function circuit(elements, center, origin, { turnaround, seconds, radius }) {
  if (turnaround && !origin) throw Error('Please include the starting street for the cul-de-sac.')
  const inside = inArea(center, radius)
  const nodes = graph(elements, inside)
  const nearest = nodes
    .filter((n) => n.in.length && n.out.length && (!origin ? n.inside : true))
    .sort((a, b) => gap(a, origin || center) - gap(b, origin || center))
  let home = nearest.find((n) => n.out.length > 1)
  if (!home)
    throw Error('There aren’t enough connected local roads here. Try a nearby town or intersection.')
  const start = origin || { name: 'Start', lon: home.lon, lat: home.lat }
  const turn = turnaround ? nearbyCircle(nodes, start) : undefined
  if (origin && gap(home, origin) > 900)
    throw Error('The start is too far from the neighborhood. Try a starting point within it.')
  trimSpurs(nodes, home, turn)
  returnPaths(home)
  const target = Math.max(700, seconds * 5.7 - (turn ? gap(origin, turn) : 0))
  let best
  for (let seed = 1; seed <= 80; seed++) {
    const result = walk(turn || home, home, target, seed * 773)
    if (result && (!best || result.score > best.score)) best = result
  }
  if (!best)
    throw Error('I couldn’t find a connected loop here. Try a nearby neighborhood or a longer drive.')
  let pins = steer(best.path)
  if (turn) {
    // The routing service will retrace the stem. Only the apex needs a pin.
    pins = pins.filter((p, i) => i !== 0 || gap(p, turn) > gap(start, turn) + 20)
    pins.unshift({
      name: 'Cul-de-sac',
      lat: turn.lat,
      lon: turn.lon,
      source: 'https://www.openstreetmap.org/node/' + turn.id,
    })
  }
  return { start, pins, turn, inside }
}
