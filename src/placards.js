import { oregonCity } from './oregon-blades.js'
import { signStandard } from './sign-standards.js'
import { regionAt } from './regions.js'
// Scene streaming areas overlap and are rectangular. A sign near their edges
// must follow the municipality containing the crossing, in both directions.
function contains(ring, lat, lon) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [y, x] = ring[i],
      [v, u] = ring[j]
    if (y > lat !== v > lat && lon < x + ((u - x) * (lat - y)) / (v - y)) inside = !inside
  }
  return inside
}
export function municipalIndex(rows) {
  const items = rows
    .map((row) => {
      let north = -Infinity,
        south = Infinity,
        west = Infinity,
        east = -Infinity
      for (const ring of row.rings)
        for (const [lat, lon] of ring) {
          north = Math.max(north, lat)
          south = Math.min(south, lat)
          east = Math.max(east, lon)
          west = Math.min(west, lon)
        }
      return { ...row, north, west, east, south, area: (east - west) * (north - south) }
    })
    .sort((a, b) => a.area - b.area)
  const known = new Set(items.map((x) => x.id))
  function locate([lon, lat]) {
    return items.find((b) => {
      if (lon < b.west || lon > b.east || lat < b.south || lat > b.north) return false
      let hit = false
      for (const ring of b.rings) if (contains(ring, lat, lon)) hit = !hit
      return hit
    })
  }
  return { locate, known }
}
export function locateSign(s, city, track, borders, fallback) {
  const crossing = s.point || track.point(s.at + (s.evidence === 'intersection' ? 7 : 0))
  const owner = borders?.locate(crossing)
  const local = city && !city.tiled ? city.id : null
  // An authoritative sign record wins over a coarse polygon at a city line.
  const id = s.sfmta
    ? 'us/san-francisco'
    : s.evidence === 'inventory'
      ? local
      : owner?.id || (!borders?.known.has(local) ? local : null)
  const [cityCountry, style] = id?.split('/') || []
  const result = { ...fallback, ...s }
  const region = regionAt(...crossing)
  const country = region.split('-')[0].toLowerCase() || owner?.id.split('/')[0] || cityCountry
  if (region) result.region = region
  if (country) {
    result.country = country
    result.international = country !== 'us'
    result.washington =
      region === 'US-WA' || (!region && (owner?.region || city?.region) === 'Washington')
    result.left = signStandard(result).left
  }
  if (s.type === 'street') {
    result.style = (country === cityCountry && style) || 'generic'
    if (owner && id === owner.id) result.boundary = owner.source
    if (region === 'US-OR') {
      const city = oregonCity(crossing)
      if (city) {
        result.style = city
        result.point = crossing
        result.boundary = 'U.S. Census Bureau TIGERweb'
      }
    }
  }
  return result
}
// A D3-2 is an overhead guide. That tag can change its size and mounting
// but does not establish a different color for the local street-name blade.
export function sfBlade(sign) {
  return sign.type === 'street' && (sign.style === 'san-francisco' || sign.sfmta === true)
}
