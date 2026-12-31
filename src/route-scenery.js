import { trackFor } from './trip.js'

// Sample along the actual directed line, including multiple passes through a
// district. This is a catalog estimate, independent of online availability.
export function routeCoverage(route, cities) {
  const track = trackFor(route)
  const count = Math.min(5000, Math.max(1, Math.ceil(route.distance / 20)))
  const maps = cities.map(({ center: [lat, lon], reach, name }) => ({
    lat,
    lon,
    reach,
    name,
    east: 111320 * Math.cos((lat * Math.PI) / 180),
  }))
  const segments = [],
    names = new Set()
  let covered = 0
  for (let i = 0; i < count; i++) {
    const [x, y] = track.point(((i + 0.5) * route.distance) / count)
    let best,
      dist = Infinity
    for (const map of maps) {
      const dy = Math.abs(y - map.lat) * 111320
      if (dy > map.reach) continue
      const dx = Math.abs(((x - map.lon + 540) % 360) - 180) * map.east
      if (dx > map.reach) continue
      if (dx * dx + dy * dy < dist) {
        dist = dx * dx + dy * dy
        best = map
      }
    }
    if (best) {
      covered++
      names.add(best.name)
    }
    if (segments.at(-1)?.city !== !!best) segments.push({ city: !!best, length: 0 })
    segments.at(-1).length++
  }
  return { segments, names: [...names], city: Math.round((covered / count) * 100) }
}

export function sceneSummary(r) {
  if (!r) return ''
  const bits = []
  if (r.release) bits.push('Overture ' + r.release.split('.')[0])
  if (r.buildings) bits.push(r.buildings + ' added footprints')
  if (r.shops) bits.push(r.shops + ' business matches')
  if (r.trees) bits.push(r.trees + ' estimated trees')
  if (r.facades) bits.push(r.facades + ' licensed facades')
  if (r.partial) bits.push('partial coverage')
  return bits.join(' · ')
}
