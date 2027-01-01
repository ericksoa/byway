// Work in the current district's projected metres. The source center, target
// address, selected route and direction of travel never choose a building use.
import { climateClass } from './landscape-regions.js'
import { regionAt } from './regions.js'

const home = /^(house|detached|bungalow|single_family|single_family_house|cabin|farmhouse|villa)$/
const attached =
  /^(terrace|terraced_house|townhouse|row_house|rowhouse|semi_detached|semidetached_house|duplex)$/
const multi =
  /^(apartments|apartment|multifamily|multi_family|dormitory|condominium|residential_building)$/
const business =
  /^(shop|store|retail|supermarket|restaurant|fast_food|bakery|mall|pharmacy|convenience|fuel|grocery|cafe|coffee_shop|bar|pub|clothes|hairdresser|beauty|food|clothing|alcohol|car_repair|laundry|electronics|books|butcher|deli|department_store|florist)$/
const protectedArea =
  /^(school|kindergarten|mosque|university|college|hospital|police|fire_station|place_of_worship|cemetery|military|pitch|playground|stadium|prison|railway|airport|aerodrome|church|religious|civic|parking|sports_centre|hotel|museum|library|townhall|public|park)$/
const commerce = /^(commercial|office|bank|offices)$/
const factory = /^(industrial|warehouse|factory|manufacturing|depot|workshop|distribution|logistics)$/
const outbuilding = /^(garage|garages|shed|carport|outbuilding|storage|hut)$/
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const value = (v) => (typeof v === 'string' ? v.toLowerCase().replace(/[- ]/g, '_') : '')
export function zoneType(p) {
  for (const v of [p.amenity, p.subclass, p.class, p.landuse]) {
    if (!v) continue
    if (v === 'residential') return 'residential'
    if (business.test(v)) return 'retail'
    if (factory.test(v)) return 'industrial'
    if (commerce.test(v)) return 'commercial'
    if (protectedArea.test(v)) return 'protected'
  }
}
export function houseStyle(lon, lat) {
  const area = regionAt(lon, lat),
    climate = climateClass(lon, lat)
  if (['US-OR', 'US-WA', 'CA-BC'].includes(area) && lon < -120.7) return 'pacific-northwest'
  if ([4, 5, 6, 7].includes(climate)) return 'arid'
  if (climate > 0 && climate <= 3) return 'tropical'
  if (/^(JP|KR|TW)(-|$)/.test(area)) return 'east-asia'
  if (/^(AU|NZ)(-|$)/.test(area)) return 'oceania'
  if (climate >= 19) return 'cold'
  if ([8, 9, 10].includes(climate) && /^(ES|PT|IT|GR|HR|TR|FR|CY|MA|TN)(-|$)/.test(area))
    return 'mediterranean'
  return [8, 11, 12, 14, 17].includes(climate) ? 'warm' : 'temperate'
}
function contains(ring, x, z) {
  let yes = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j]
    if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) yes = !yes
  }
  return yes
}
export function metrics(ring) {
  let area = 0,
    x = 0,
    z = 0,
    ux = 0,
    uz = 0,
    longest = 0
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = ring[i],
      [c, d] = ring[(i + 1) % ring.length]
    const k = a * d - b * c
    area += k
    x += (a + c) * k
    z += (b + d) * k
    const w = Math.hypot(c - a, d - b)
    if (w > longest) {
      longest = w
      ux = (c - a) / w
      uz = (d - b) / w
    }
  }
  if (!Number.isFinite(area) || Math.abs(area) < 4) return
  x /= 3 * area
  z /= 3 * area
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (const [a, c] of ring) {
    const u = a * ux + c * uz,
      v = c * ux - a * uz
    l = Math.min(l, u)
    r = Math.max(r, u)
    t = Math.min(t, v)
    b = Math.max(b, v)
  }
  return {
    x,
    z,
    area: Math.abs(area) / 2,
    narrow: Math.min(r - l, b - t),
    long: Math.max(r - l, b - t),
    winding: Math.sign(area),
  }
}
function index() {
  const bins = new Map(),
    coord = (v) => Math.floor(v / 40)
  const key = (i, j) => i * 65536 + j
  function visit(x, z, r, fn) {
    for (let i = coord(x - r); i <= coord(x + r); i++)
      for (let j = coord(z - r); j <= coord(z + r); j++) fn(key(i, j))
  }
  return {
    add(x, z, o) {
      const k = key(coord(x), coord(z))
      if (!bins.has(k)) bins.set(k, [])
      bins.get(k).push(o)
    },
    near(x, z, r) {
      const items = new Set()
      visit(x, z, r, (k) => {
        for (const o of bins.get(k) || []) items.add(o)
      })
      return items
    },
  }
}
function touching(a, b) {
  // Require a length of coincident wall, not merely a shared lot corner.
  for (let i = 0; i < a.length; i++) {
    const [x, z] = a[i],
      [u, v] = a[(i + 1) % a.length],
      len = Math.hypot(u - x, v - z)
    if (len < 1.7) continue
    const dx = (u - x) / len,
      dz = (v - z) / len
    for (let j = 0; j < b.length; j++) {
      const [l, t] = b[j],
        [r, w] = b[(j + 1) % b.length]
      if (Math.abs((l - x) * dz - (t - z) * dx) > 0.42 || Math.abs((r - x) * dz - (w - z) * dx) > 0.42)
        continue
      const y = (l - x) * dx + (t - z) * dz,
        h = (r - x) * dx + (w - z) * dz
      if (Math.min(len, Math.max(y, h)) - Math.max(0, Math.min(y, h)) >= 1.7) return true
    }
  }
  return false
}
export function roadFront(ring, shape, roads) {
  let best = Infinity,
    result
  for (let i = 0; i < ring.length; i++) {
    const [x, z] = ring[i],
      [u, v] = ring[(i + 1) % ring.length],
      w = Math.hypot(u - x, v - z)
    if (w < 2.15) continue
    const nx = ((v - z) * shape.winding) / w,
      nz = ((x - u) * shape.winding) / w,
      mx = (x + u) / 2,
      mz = (z + v) / 2
    for (const s of roads) {
      const along = clamp((mx - s.x) * s.dx + (mz - s.z) * s.dz, 0, s.len)
      const px = s.x + s.dx * along,
        pz = s.z + s.dz * along
      const dist = Math.hypot(px - mx, pz - mz)
      if (dist < 1 || dist > 72) continue
      const facing = ((px - mx) * nx + (pz - mz) * nz) / dist
      if (facing < 0.53) continue
      const score =
        dist + (1 - facing) * 16 + Math.abs(nx * s.dx + nz * s.dz) * 9 - Math.min(w, 15) * 0.36
      if (score < best) {
        best = score
        result = { edge: i, dist, road: s, nx, nz }
      }
    }
  }
  return result
}
export function neighborhood(city, records, cx, cz) {
  const homes = index(),
    roads = index(),
    points = index(),
    info = new Map()
  const zones = []
  for (const { type, rings } of city.landUses || []) {
    const shape = metrics(rings[0])
    if (shape) zones.push({ type, rings, area: shape.area })
  }
  zones.sort((a, b) => a.area - b.area)
  const close = (x, z, r) => Math.abs(x - cx) < r && Math.abs(z - cz) < r
  for (const road of city.roads || []) {
    if (
      road.path ||
      road.brunnel ||
      ['motorway', 'trunk', 'track', 'path'].includes(road.class) ||
      road.service === 'parking_aisle' ||
      road.service === 'driveway'
    )
      continue
    for (let i = 1; i < road.line.length; i++) {
      const [x, z] = road.line[i - 1],
        [u, v] = road.line[i],
        len = Math.hypot(u - x, v - z)
      if (len < 0.1) continue
      const s = {
        x,
        z,
        len,
        dx: (u - x) / len,
        dz: (v - z) / len,
        width: road.width || 6,
        major: ['primary', 'secondary'].includes(road.class),
      }
      const n = Math.ceil(len / 25)
      for (let j = 0; j <= n; j++) {
        const a = x + ((u - x) * j) / n,
          b = z + ((v - z) * j) / n
        if (close(a, b, 550)) roads.add(a, b, s)
      }
    }
  }
  for (const p of city.usePoints || []) points.add(p.x, p.z, p)
  for (const list of [city.buildings, records?.additionalBuildings || []])
    for (const b of list) {
      if (!b.outline?.length || b.base || !close(...b.outline[0], 600)) continue
      const m = metrics(b.outline)
      if (!m) continue
      info.set(b, m)
      if (m.area >= 18 && m.area < 1300) homes.add(m.x, m.z, { b, m })
    }
  const profile = new Map()
  function decide(b, meta, entries) {
    const m = info.get(b)
    if (!m || b.survey || b.tapers || b.facility || meta?.photos || b.base || !close(m.x, m.z, 485))
      return
    const { x, z, area, narrow, long } = m
    const use = value(meta?.use || b.use)
    const zone =
      b.zone ||
      zones.find((o) => contains(o.rings[0], x, z) && !o.rings.slice(1).some((h) => contains(h, x, z)))
        ?.type
    const height = meta?.height || b.height,
      levels = meta?.levels || b.levels
    if (height > 16 || levels > 4 || area < 7) return
    if (protectedArea.test(use)) return
    const named = entries?.filter((e) => e.name) || []
    const poi = [...points.near(x, z, Math.min(long, 70))].filter((p) => contains(b.outline, p.x, p.z))
    if (poi.some((p) => p.type === 'protected')) return
    const shop = poi.some((p) => p.type === 'retail') || named.some((e) => business.test(e.category))
    const explicitHome = home.test(use),
      residential = use === 'residential'
    const small =
      narrow >= 4 &&
      narrow <= 22 &&
      area >= 39 &&
      area <= 440 &&
      long < 34 &&
      height <= 10.8 &&
      (!levels || levels <= 3)
    let kind,
      reason = 'building'
    if (outbuilding.test(use)) kind = 'auxiliary'
    else if (multi.test(use)) kind = 'apartments'
    else if (attached.test(use)) kind = 'terrace'
    else if (factory.test(use)) kind = 'industrial'
    else if (commerce.test(use) || business.test(use))
      kind = business.test(use) ? 'retail' : 'commercial'
    else if (explicitHome) kind = 'house'
    else if (use && !['yes', 'unknown', 'building', 'residential', 'other'].includes(use)) return
    else if (shop || named.length) {
      kind = shop ? 'retail' : 'commercial'
      reason = 'place'
    } else if (!residential && zone === 'protected') return
    else if (!residential && ['retail', 'commercial', 'industrial'].includes(zone)) {
      kind = zone
      reason = 'landuse'
    } else if (!small && (residential || zone === 'residential')) {
      if (area < 50 || narrow < 3.8 || height < 3.1) kind = 'auxiliary'
      else if (levels >= 3 || height > 9 || residential) kind = 'apartments'
      else if (long >= 25 && narrow < 15 && area < 950) kind = 'terrace'
      else return
      reason = residential ? 'building' : 'landuse'
    }
    const street = roadFront(b.outline, m, roads.near(x, z, 60))
    const sf = b.district && city.id === 'us/san-francisco'
    // A row with narrow lots and party walls is common on San Francisco
    // hillsides. Respect mapped uses, storefronts and separate apartment blocks.
    if (
      sf &&
      !kind &&
      street &&
      !named.length &&
      !shop &&
      !zone &&
      area >= 55 &&
      area < 410 &&
      narrow >= 4 &&
      narrow <= 12.6 &&
      long < 36 &&
      height >= 5 &&
      height <= 15.8 &&
      street.dist < 27
    ) {
      const joined = [...homes.near(x, z, 36)].some(
        ({ b: other }) => other !== b && touching(b.outline, other.outline),
      )
      if (joined || (narrow < 9.6 && long > 1.45 * narrow)) {
        kind = 'terrace'
        reason = joined ? 'party wall' : 'lot proportions'
      }
    }
    if (!kind && small) {
      let similar = 0,
        attached = false
      for (const { b: other, m: q } of homes.near(x, z, 68)) {
        if (other === b) continue
        const gap = Math.hypot(q.x - x, q.z - z)
        if (gap > 68) continue
        if (gap < (q.long + long) * 0.74 && touching(b.outline, other.outline)) {
          attached = true
          break
        }
        if (q.area >= 42 && q.area < 400 && other.height < 11 && q.long < 35) similar++
      }
      if (
        !residential &&
        zone !== 'residential' &&
        (!street || street.dist > 36 || street.road.major || similar < 4)
      )
        return
      if (!residential && !zone && area < 67 && (!entries?.length || height < 4)) return
      if (attached || (narrow < 4.9 && long > narrow * 2.3)) kind = 'terrace'
      else if (height > 9.2 && area > 280) kind = 'apartments'
      else kind = 'house'
      reason = residential ? 'building' : zone === 'residential' ? 'landuse' : 'neighbors'
    }
    if (!kind) return
    if (kind === 'house' && (area > 560 || height > 13.6 || long > 48)) return
    const key = Math.floor(x / 200) * 65536 + Math.floor(z / 200)
    if (!profile.has(key)) profile.set(key, houseStyle(...city.unproject(x, z).reverse()))
    return {
      kind,
      reason,
      zone,
      style: sf ? 'san-francisco' : profile.get(key),
      street,
      front: street?.edge,
      x,
      z,
      area,
    }
  }
  return decide
}
