import { signStandard } from './sign-standards.js'
import { rowAt } from './profile.js'
import { roadAt } from './trip.js'

// D2 distance signs and their equivalents are separate from exit advances.
// An exit's "1 mile" refers to the ramp, never to the city printed on it.
export function mappedLines(s) {
  if (s.lines?.length) return s.lines
  if (
    s.exit ||
    /^US:E/i.test(s.kind || '') ||
    typeof s.dest !== 'string' ||
    typeof s.distance !== 'string'
  )
    return
  const names = s.dest.split(';').map((n) => n.trim())
  const lengths = s.distance.split(';').map((n) => n.trim())
  if (!names.length || names.length > 3 || names.length !== lengths.length) return
  if (names.length === 1 && !/^US:D2-|^(distance|confirmation|reassurance)$/.test(s.kind || '')) return
  const lines = []
  for (let i = 0; i < names.length; i++) {
    const match = /^(\d+(?:[.,]\d+)?)\s*(mi|miles?|km)$/i.exec(lengths[i])
    if (!names[i] || /^none$/i.test(names[i]) || !match) return
    const value = Number(match[1].replace(',', '.'))
    if (!Number.isFinite(value) || value <= 0) return
    lines.push({ name: names[i], value, unit: match[2].toLowerCase() === 'km' ? 'km' : 'mi' })
  }
  return lines
}

export function cityBoards(route, roads, existing, localize) {
  if (!route?.cities?.length || !roads.length) return []
  const out = [],
    prior = []
  const towns = route.guideTowns
    ? [...route.cities, ...route.guideTowns].sort((a, b) => a.at - b.at)
    : route.cities
  // These are consecutive names on one surveyed mainline. The scenic
  // CA 254 branch changes alignment, so never count it as US 101 miles.
  const mainline =
    route.guideTowns &&
    new Set([
      'Redwood Highway',
      'Orrs Creek Bridge',
      'Daniel Broeske Memorial Highway',
      'Willits Bypass',
      'Broadway Street',
      'West 5th Street',
      '5th Street',
    ])
  const sameHighway = (from, city) => {
    const ref = roadAt(route, from)
    if (mainline?.has(ref))
      return !route.roads.some((r) => r.at > from && r.at < city.at - 5000 && !mainline.has(r.name))
    return !route.roads.some((r) => r.at > from && r.at < city.at - 5000 && r.name !== ref)
  }
  const candidates = []
  // At long distances include a major through city, measured along the route.
  // On shorter stretches place the panel after entering the mainline.
  const low = roads[0].at,
    high = roads.at(-1).until
  for (const city of route.cities)
    if (city.population >= 250000) {
      for (const unit of [1609.344, 1000])
        for (let step = 100; step <= 700; step += 100) {
          const at = city.at - step * unit
          if (at < low || at > high || at < 300) continue
          const site = localize({ at })
          if (signStandard(site).miles !== (unit === 1609.344)) continue
          candidates.push({ at, major: city })
        }
    }
  for (const road of route.roads) {
    const at = road.at + 630
    if (at >= low && at < high) candidates.push({ at })
  }
  for (const s of existing)
    if (s.junctionAt != null && !s.advance && !s.gore) candidates.push({ at: s.junctionAt + 620 })
  for (let at = Math.ceil((low - 1500) / 18000) * 18000 + 1500; at < high; at += 18000)
    candidates.push({ at })
  for (const { at, major } of candidates) {
    if (at < low || at > high || prior.some((t) => Math.abs(t - at) < 9800)) continue
    const road = rowAt(roads, at)
    if (!road || road.tunnel || road.bridge || !['motorway', 'trunk'].includes(road.highway)) continue
    if (existing.some((s) => Math.abs(s.at - at) < (s.type === 'distanceBoard' ? 12000 : 225))) continue
    const site = localize({ at, type: 'distanceBoard', evidence: 'route-estimate' })
    const miles = signStandard(site).miles
    const unit = miles ? 1609.344 : 1000
    const ahead = towns.filter(
      (c) => c.at - at > unit * 2.5 && c.at - at < unit * 750 && sameHighway(at, c),
    )
    if (!ahead.length || (major && !ahead.includes(major))) continue
    const far = major ?? ahead.reduce((a, b) => ((a.population || 0) > (b.population || 0) ? a : b))
    const list = [far]
    for (const city of ahead) {
      if (list.length === 3) break
      if (list.every((q) => Math.abs(q.at - city.at) > unit * 4 && q.name !== city.name)) list.push(city)
    }
    list.sort((a, b) => a.at - b.at)
    site.lines = list.map((c) => ({
      name: c.name,
      value: Math.round((c.at - at) / unit),
      unit: miles ? 'mi' : 'km',
    }))
    site.sources = list.map((c) => c.source || 'https://www.geonames.org/' + c.id + '/')
    out.push(site)
    prior.push(at)
  }
  return out
}
export function distanceSize(lines) {
  const width = Math.min(7.4, Math.max(4.35, 2.1 + Math.max(...lines.map((l) => l.name.length)) * 0.217))
  return [width, 0.46 + 0.64 * lines.length]
}
export function distanceFace(s) {
  const standard = signStandard(s),
    metric = !standard.miles
  const [w, h] = distanceSize(s.lines)
  const c = document.createElement('canvas')
  c.width = Math.round(w * 240)
  c.height = Math.round(h * 240)
  const g = c.getContext('2d')
  g.scale(240, 240)
  g.fillStyle = standard.board
  g.strokeStyle = '#fafbf5'
  g.lineWidth = 0.044
  g.beginPath()
  g.roundRect(0.025, 0.025, w - 0.05, h - 0.05, 0.115)
  g.fill()
  g.stroke()
  const rtl = ['sa', 'il', 'ir', 'ae', 'eg', 'iq', 'jo', 'qa', 'kw', 'om', 'sy', 'ye'].includes(
    standard.country,
  )
  g.textBaseline = 'middle'
  for (const [i, line] of s.lines.entries()) {
    const y = 0.565 + i * 0.64
    g.fillStyle = '#fafbf5'
    g.textAlign = rtl ? 'right' : 'left'
    g.font = '650 0.431px Overpass, Arial, sans-serif'
    g.fillText(line.name, rtl ? w - 0.22 : 0.22, y, w - 1.84)
    g.textAlign = rtl ? 'left' : 'right'
    g.font = 'bold 0.445px Overpass, Arial, sans-serif'
    const suffix = line.unit === 'mi' && metric ? ' mi' : line.unit === 'km' && !metric ? ' km' : ''
    g.fillText(String(line.value) + suffix, rtl ? 0.25 : w - 0.25, y, 1.28)
  }
  return c
}
