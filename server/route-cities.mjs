import { redwoodTowns } from './redwood-signs.mjs'
import inventory from '../data/roadside/distance-signs.json' with { type: 'json' }
// GeoNames cities15000, CC BY 4.0, reduced by scripts/route-cities.py.
// Match a city to the nearest station on the driven route, not the straight
// line between trip endpoints. For a bypass this estimates a turnoff.
import cities from '../data/route-cities.json' with { type: 'json' }
import { trackFor } from '../src/trip.js'

const grid = new Map()
const wrap = (x) => ((x + 540) % 360) - 180
const key = (x, y) => Math.floor(wrap(x) * 4) * 1024 + Math.floor(y * 4)
for (const entry of cities) {
  const id = key(entry[2], entry[3])
  if (!grid.has(id)) grid.set(id, [])
  grid.get(id).push(entry)
}
export function routeCities(route) {
  if (route.distance < 2500) return []
  const track = trackFor(route)
  const nearest = new Map()
  let d = 0
  while (d < route.distance) {
    const end = Math.min(route.distance, d + 500)
    const [x, y] = track.point(d),
      [u, v] = track.point(end)
    const scale = Math.max(0.05, Math.cos((y * Math.PI) / 180)) * 111320
    const ax = wrap(u - x) * scale,
      ay = (v - y) * 111320
    const cells = Math.ceil(10000 / (scale * 0.25))
    for (let i = -cells; i <= cells; i++)
      for (let j = -1; j <= 1; j++) {
        for (const [id, name, lon, lat, population] of grid.get(key(x + i * 0.25, y + j * 0.25)) || []) {
          const dx = wrap(lon - x) * scale,
            dy = (lat - y) * 111320
          if (Math.abs(dx) > 10000 || Math.abs(dy) > 10000) continue
          const t = Math.min(1, Math.max(0, (dx * ax + dy * ay) / (ax * ax + ay * ay || 1)))
          const gap = Math.hypot(dx - t * ax, dy - t * ay)
          if (
            gap > Math.min(9000, 1400 + Math.sqrt(population) * 6) ||
            gap >= (nearest.get(id)?.gap ?? Infinity)
          )
            continue
          nearest.set(id, { id, name, at: Math.round(d + t * (end - d)), gap, population })
        }
      }
    d = end
  }
  return [...nearest.values()]
    .filter((c) => c.at > 1200 && (c.at < route.distance - 300 || c.gap < 2200))
    .map((c) => ({ ...c, gap: Math.round(c.gap) }))
    .sort((a, b) => a.at - b.at)
}

// Sign inventory points are normally outside the travel lane. Project only
// onto a nearby segment of the same route, in the measured travel direction.
export function locateDistanceSigns(route, inventory) {
  const track = trackFor(route)
  const normalize = (s) => String(s).toUpperCase().replace(/[ .-]/g, '')
  const out = []
  const marks = track.vertexAt
  for (const sign of inventory) {
    if (!Number.isFinite(sign.heading)) continue
    let best = 40,
      station
    const [lon, lat] = sign.point
    const k = 111320 * Math.cos((lat * Math.PI) / 180)
    for (let i = 1; i < route.coordinates.length; i++) {
      const a = route.coordinates[i - 1],
        b = route.coordinates[i]
      if (lat < Math.min(a[1], b[1]) - 0.0005 || lat > Math.max(a[1], b[1]) + 0.0005) continue
      const dx = (b[0] - a[0]) * k,
        dy = (b[1] - a[1]) * 111320
      if (dx * dx + dy * dy < 1e-8) continue
      if (Math.cos(Math.atan2(dx, dy) - (sign.heading * Math.PI) / 180) < 0.83) continue
      const x = (lon - a[0]) * k,
        y = (lat - a[1]) * 111320
      const f = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy || 1)))
      const dist = Math.hypot(x - f * dx, y - f * dy)
      if (dist >= best) continue
      const at = marks(i - 1) + f * (marks(i) - marks(i - 1))
      const road = route.roads.findLast((r) => r.at <= at)
      if (
        !Number.isFinite(at) ||
        !road ||
        !road.name.split(';').some((s) => normalize(s) === normalize(sign.ref))
      )
        continue
      best = dist
      station = at
    }
    if (station != null)
      out.push({ ...sign, at: station, type: 'distanceBoard', evidence: 'sign-inventory' })
  }
  return out
}

export function withCitySigns(route) {
  const towns = route.corridor?.startsWith('redwood-') && redwoodTowns(route, trackFor(route))
  return {
    ...route,
    cities: routeCities(route),
    distanceBoards: locateDistanceSigns(route, inventory),
    ...(towns && { guideTowns: towns }),
  }
}
