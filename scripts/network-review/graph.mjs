// Physical coverage is measured once per OSM way section, even on two-way
// roads. Topology comes from shared node IDs, never proximity or crossings.
import { extractSigns } from '../../server/signs.mjs'
import { regionalSides } from '../../src/traffic-regions.js'
const mainRoad =
  /^(?:(?:motorway|trunk|primary|secondary|tertiary)(?:_link)?|unclassified|road|residential|living_street|service)$/
const allowed = ['yes', 'public', 'permissive', 'designated']
const positive = ['yes', '1', 'true']
const negative = ['no', '0', 'false']
const levels = ['motorcar', 'motor_vehicle', 'vehicle', 'access']
const access = (t, side) => levels.map((k) => t[k + ':' + side] ?? t[k]).find(Boolean)
function classify(t, uncertainEnabled = false) {
  const road = t.highway
  const explicit = [t.motorcar, t.motor_vehicle, t.vehicle].some((a) => allowed.includes(a))
  if (!mainRoad.test(road) && !(explicit && ['pedestrian', 'track'].includes(road)))
    return { reason: 'non-motor road or unknown track' }
  if (positive.includes(t.area) || (t.construction && t.construction !== 'no') || t.proposed)
    return { reason: 'area or construction' }
  if (
    Object.keys(t).some((k) =>
      /^(motorcar|motor_vehicle|vehicle|access|oneway)(:.*)?:conditional$/.test(k),
    )
  )
    return { reason: 'conditional' }
  const one =
    t['oneway:motorcar'] ??
    t['oneway:motor_vehicle'] ??
    t['oneway:vehicle'] ??
    t.oneway ??
    (road === 'motorway' || t.junction === 'roundabout' ? 'yes' : 'no')
  if (![...positive, ...negative, '-1'].includes(one)) return { reason: 'variable direction' }
  const ok = (side) => !access(t, side) || allowed.includes(access(t, side))
  const f = one !== '-1' && ok('forward'),
    r = !positive.includes(one) && ok('backward')
  if (!f && !r) return { reason: 'restricted access' }
  if (road === 'service' && !['alley', undefined].includes(t.service))
    return { reason: 'ancillary service (unconfirmed)' }
  const uncertain =
    road === 'service' && !t.name && t.service !== 'alley' && !explicit && !allowed.includes(t.access)
  if (uncertain && !uncertainEnabled) return { reason: 'unnamed service (public access unconfirmed)' }
  return { f, r, uncertain }
}
export const meters = ([a, b], [u, v]) =>
  111195 * Math.hypot((u - a) * Math.cos(((b + v) * Math.PI) / 360), v - b)
const cross = (a, b, c, d) => a * d - b * c
function inside([x, y], ring) {
  let hit = false
  for (let i = 1; i < ring.length; i++) {
    const [a, b] = ring[i - 1],
      [u, v] = ring[i]
    if (b > y !== v > y && x < ((u - a) * (y - b)) / (v - b) + a) hit = !hit
  }
  return hit
}
// Split boundary crossings in both directions. A straight way can enter and
// leave several islands or holes without a single OSM vertex inside.
function clipper(boundary) {
  const sets = (boundary.features || [boundary]).flatMap((f) => {
    const g = f.geometry || f
    if (g.type === 'Polygon') return [g.coordinates]
    if (g.type === 'MultiPolygon') return g.coordinates
    throw Error('Expected Polygon or MultiPolygon')
  })
  if (!sets.length) throw Error('Missing boundary')
  const cuts = []
  for (const ring of sets.flat()) {
    if (meters(ring[0], ring.at(-1)) > 0.01) throw Error('Unclosed boundary')
    for (let i = 1; i < ring.length; i++) {
      const [x, y] = ring[i - 1],
        [u, v] = ring[i]
      cuts.push({
        x,
        y,
        dx: u - x,
        dy: v - y,
        w: Math.min(x, u),
        e: Math.max(x, u),
        s: Math.min(y, v),
        n: Math.max(y, v),
      })
    }
  }
  return ([x, y], [u, v]) => {
    const lo = Math.min(x, u),
      hi = Math.max(x, u),
      s = Math.min(y, v),
      n = Math.max(y, v)
    const dx = u - x,
      dy = v - y,
      ts = [0, 1]
    for (const c of cuts) {
      if (c.w > hi || c.e < lo || c.s > n || c.n < s) continue
      const de = cross(dx, dy, c.dx, c.dy)
      if (!de) continue
      const t = cross(c.x - x, c.y - y, c.dx, c.dy) / de
      const j = cross(c.x - x, c.y - y, dx, dy) / de
      if (t > 1e-9 && t < 1 - 1e-9 && j >= -1e-9 && j <= 1 + 1e-9) ts.push(t)
    }
    const point = (t) => (t === 1 ? [u, v] : [x + t * dx, y + t * dy])
    ts.sort((a, b) => a - b)
    const spans = []
    for (let k = 1; k < ts.length; k++) {
      const a = ts[k - 1],
        b = ts[k]
      if (b - a < 1e-9) continue
      const p = point((a + b) / 2)
      if (sets.some(([outer, ...holes]) => inside(p, outer) && !holes.some((h) => inside(p, h))))
        spans.push({ a, b, from: point(a), to: point(b) })
    }
    return spans
  }
}
function add(map, k, item) {
  if (!map.has(k)) map.set(k, [])
  map.get(k).push(item)
}
export function network(osm, boundary, features = {}, uncertainEnabled = false) {
  if (osm.remark || features.remark || !Array.isArray(osm.elements))
    throw Error('Incomplete OSM extract')
  const nodes = new Map(
    [...osm.elements, ...(features.elements || [])]
      .filter((e) => e.type === 'node')
      .map((n) => [n.id, n]),
  )
  const junctions = new Set(),
    closed = new Set(),
    turns = new Map(),
    viaWays = new Set()
  for (const n of nodes.values()) {
    const t = n.tags || {}
    const permission = access(t, 'forward')
    if (
      (permission && !allowed.includes(permission)) ||
      (!permission &&
        t.barrier &&
        !['no', 'entrance', 'cattle_grid', 'border_control', 'toll_booth'].includes(t.barrier))
    )
      closed.add(n.id)
  }
  for (const r of osm.elements) {
    if (
      r.type !== 'relation' ||
      r.tags?.type !== 'restriction' ||
      /(^|;)(motorcar|motor_vehicle|vehicle)(;|$)/.test(r.tags.except || '')
    )
      continue
    const rule =
      r.tags['restriction:motorcar'] ??
      r.tags['restriction:motor_vehicle'] ??
      r.tags.restriction ??
      r.tags['restriction:conditional']
    const refs = (role) => r.members.filter((m) => m.role === role).map((m) => m.ref)
    // Split rather than guess through via-way or unrecognized restrictions.
    const via = r.members.filter((m) => m.role === 'via')
    if (via.some((m) => m.type === 'way')) {
      for (const id of refs('via')) viaWays.add(id)
    } else
      for (const v of via) {
        junctions.add(v.ref)
        for (const id of refs('from')) add(turns, v.ref + ':' + id, { rule, to: refs('to') })
      }
  }
  for (const n of closed) junctions.add(n)
  const ways = [],
    touch = new Map(),
    missing = [],
    through = new Set()
  for (const w of osm.elements) {
    if (w.type !== 'way' || !w.tags?.highway) continue
    const kind = classify(w.tags, uncertainEnabled)
    const geometry = w.geometry || w.nodes?.map((id) => nodes.get(id))
    if (
      !geometry ||
      geometry.length < 2 ||
      geometry.length !== w.nodes?.length ||
      geometry.some((p) => !Number.isFinite(p?.lat + p?.lon))
    ) {
      missing.push({ id: w.id, reason: 'missing geometry' })
      continue
    }
    const way = { ...w, geometry }
    ways.push({ way, kind })
    for (const id of w.nodes) {
      add(touch, id, way)
      if (!kind.reason) {
        if (through.has(id)) junctions.add(id)
        through.add(id)
      }
    }
  }
  const byWay = new Map(ways.map(({ way }) => [way.id, way]))
  const clip = clipper(boundary),
    edges = [],
    excluded = [],
    out = new Map(),
    inc = new Map()
  for (const { way, kind } of ways) {
    const { id, nodes: ids, geometry, tags: t } = way
    const name = t.name || t.ref || 'Unnamed ' + t.highway
    let active
    for (let i = 1; i < ids.length; i++) {
      const a = geometry[i - 1],
        b = geometry[i]
      for (const span of clip([a.lon, a.lat], [b.lon, b.lat])) {
        const len = meters(span.from, span.to)
        if (len < 1e-6) continue
        const from = span.a === 0 ? ids[i - 1] : 'clip:' + id + ':' + i + ':' + span.a
        const to = span.b === 1 ? ids[i] : 'clip:' + id + ':' + i + ':' + span.b
        if (!active || active.to !== from || junctions.has(from)) {
          active = {
            key: id + ':' + i + ':' + span.a,
            way: id,
            from,
            to,
            name,
            highway: t.highway,
            coordinates: [span.from],
            length: 0,
            ...kind,
          }
          ;(kind.reason ? excluded : edges).push(active)
        }
        active.to = to
        active.coordinates.push(span.to)
        active.length += len
      }
    }
  }
  for (const e of edges) {
    for (const reverse of [false, true]) {
      if (reverse ? !e.r : !e.f) continue
      const arc = {
        e,
        reverse,
        a: reverse ? e.to : e.from,
        b: reverse ? e.from : e.to,
        line: reverse ? e.coordinates.toReversed() : e.coordinates,
      }
      add(out, arc.a, arc)
      add(inc, arc.b, arc)
    }
  }
  function valid(a, b) {
    if (a.b !== b.a || closed.has(a.b) || a.e === b.e) return false
    if (a.e.way !== b.e.way && (viaWays.has(a.e.way) || viaWays.has(b.e.way))) return false
    for (const { rule, to } of turns.get(a.b + ':' + a.e.way) || []) {
      if (rule === 'no_u_turn' && a.e.way === b.e.way) continue
      if (
        rule?.startsWith('only_')
          ? !to.includes(b.e.way)
          : !rule?.startsWith('no_') || to.includes(b.e.way)
      )
        return false
    }
    return cosine(a, b) > -0.74
  }
  return { edges, excluded, missing, out, inc, valid, touch, nodes, osm, byWay }
}
// Separate inspection only. Keep the public junctions for topology but
// never include a normal through road in this audit's routes or totals.
export function serviceAudit(graph) {
  const filter = (m) =>
    new Map(
      [...m].map(([id, arcs]) => [id, arcs.filter((a) => a.e.uncertain)]).filter(([, a]) => a.length),
    )
  return {
    ...graph,
    edges: graph.edges.filter((e) => e.uncertain),
    out: filter(graph.out),
    inc: filter(graph.inc),
  }
}
function cosine(a, b) {
  const [x, y] = a.line.at(-2),
    [u, v] = b.line[1],
    [w, h] = b.line[0]
  const c = Math.cos((h * Math.PI) / 180)
  const dx = (w - x) * c,
    dy = h - y,
    ex = (u - w) * c,
    ey = v - h
  return (dx * ex + dy * ey) / (Math.hypot(dx, dy) * Math.hypot(ex, ey))
}
const rank = (a, b) =>
  cosine(a, b) + (a.e.name === b.e.name ? 0.52 : 0) + (a.e.way === b.e.way ? 0.25 : 0)
export function traversals(graph, start) {
  const { edges, out, inc, valid } = graph
  const arcs = [...out.values()].flat()
  if (start != null && !out.has(start)) throw Error('Start must be a legal outgoing junction')
  // Prefer constrained origins (one-way and dead ends), then grow both
  // ends without revisiting a junction. Restart across gaps and at gates.
  const cost = (a) => (inc.get(a.a)?.length || 0) + (a.e.r && a.e.f ? 2 : 0) + (a.e.uncertain ? 5 : 0)
  arcs.sort((a, b) => cost(a) - cost(b) || b.e.length - a.e.length)
  if (start != null) arcs.unshift(out.get(start).toSorted((a, b) => b.e.length - a.e.length)[0])
  const plans = [],
    used = new Set()
  for (const seed of arcs) {
    if (used.has(seed.e)) continue
    const trip = [seed],
      seen = new Set([seed.a, seed.b])
    used.add(seed.e)
    for (const before of [false, true]) {
      if (before && seed.a === start) continue
      while (true) {
        const edge = before ? trip[0] : trip.at(-1)
        const options = before ? inc.get(edge.a) : out.get(edge.b)
        const choices = (options || []).filter(
          (a) =>
            !used.has(a.e) &&
            !seen.has(before ? a.a : a.b) &&
            (before ? valid(a, edge) : valid(edge, a)),
        )
        const score = (a) => (before ? rank(a, edge) : rank(edge, a))
        const next = choices.sort((a, b) => score(b) - score(a))[0]
        if (!next) break
        used.add(next.e)
        seen.add(before ? next.a : next.b)
        if (before) trip.unshift(next)
        else trip.push(next)
      }
    }
    plans.push(trip)
  }
  if (used.size !== edges.length) throw Error('Unassigned driving section')
  return plans
}

export function routeFor(graph, trip) {
  const coordinates = [trip[0].line[0]],
    roads = [],
    segments = [],
    elements = new Set()
  let distance = 0
  for (const a of trip) {
    const { e, line } = a
    if (meters(coordinates.at(-1), line[0]) > 0.01) throw Error('Discontinuous route')
    if (roads.at(-1)?.name !== e.name) roads.push({ name: e.name, at: distance })
    coordinates.push(...line.slice(1))
    segments.push({
      key: e.key,
      way: e.way,
      name: e.name,
      highway: e.highway,
      at: distance,
      until: distance + e.length,
      reverse: a.reverse,
    })
    distance += e.length
    const source = graph.byWay.get(e.way)
    elements.add(source)
    for (const k of source.nodes) for (const w of graph.touch.get(k) || []) elements.add(w)
  }
  const endpoint = (name, [lon, lat]) => ({ name, lon, lat, detail: name })
  const route = {
    from: endpoint(roads[0].name, coordinates[0]),
    to: endpoint(roads.at(-1).name, coordinates.at(-1)),
    roads,
    coordinates,
    distance,
    duration: distance / 10,
    exits: [],
    attribution: [
      { name: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' },
    ],
  }
  route.drivingSides = regionalSides(route)
  for (const w of [...elements])
    for (const id of w.nodes) if (graph.nodes.has(id)) elements.add(graph.nodes.get(id))
  const events = extractSigns(route, { ...graph.osm, elements: [...elements] })
  // Clipping replaces the first or last vertex of a way with a point on it.
  // A coordinate matcher correctly rejects that partial edge. Retain the
  // verified way dimensions through the cut without extrapolating signs
  // or traffic controls to invented intersection nodes.
  for (const [i, a] of trip.entries()) {
    if (Number.isInteger(a.a) && Number.isInteger(a.b)) continue
    const { at, until, way, reverse } = segments[i]
    const dir = reverse ? 'backward' : 'forward'
    const row = events.find(
      (e) => e.type === 'road' && e.id === way && e.dir === dir && e.at < until && e.until > at,
    )
    if (row) {
      if (row.at > at) {
        row.at = at
        row.point = a.line[0]
      }
      row.until = Math.max(row.until, until)
      continue
    }
    const source = graph.byWay.get(way)
    const pair = source.geometry.slice(0, 2).map(({ lon, lat }) => [lon, lat])
    if (reverse) pair.reverse()
    const span = meters(...pair)
    if (!span) continue
    const full = extractSigns(
      { coordinates: pair, distance: span },
      { ...graph.osm, elements: [source] },
    ).find((e) => e.type === 'road')
    if (full) events.push({ ...full, at, until, point: a.line[0] })
  }
  events.sort((a, b) => a.at - b.at)
  return { route, segments, events }
}
