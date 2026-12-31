import { matchBusinesses, sameTenant } from './businesses.js'
import { applyIdentity } from './storefronts.js'

// Overlay one live OSM corridor without mutating cached city records. The
// node supplies the identity. The building match supplies wall geometry only.
export function restaurantRecords(city, base, nodes, photos, logos) {
  if (!nodes.length || (!city?.buildings?.length && !base?.additionalBuildings?.length)) return base
  const candidates = new Map()
  for (const {
    point: [lon, lat],
    ...node
  } of nodes) {
    const [x, z] = city.project(lat, lon)
    if (Math.max(Math.abs(x), Math.abs(z)) > (city.tiled ? 1000 : city.reach)) continue
    candidates.set(node.id, {
      ...node,
      x,
      z,
      source: 'OpenStreetMap',
      addressSource: node.address ? 'business' : null,
    })
  }
  if (!candidates.size) return base
  const result = new Map(base)
  result.additionalBuildings = base?.additionalBuildings
  result.materials = base?.materials
  const brands = new Map(Object.values(logos).map((item) => [item.brandId, item]))
  function identity(place) {
    const brand = place.brandId && brands.get(place.brandId)
    // A live unknown or missing brand never inherits an older tenant's mark.
    const mark = brand && { ...brand, name: place.name, osm: place.url, osmDate: place.sourceDate }
    applyIdentity(place, photos[place.id], mark)
    return place
  }
  for (const [building, rows] of base || []) {
    for (const place of rows) {
      const node = candidates.get(place.id)
      if (!node) continue
      if (Math.hypot(node.x - place.x, node.z - place.z) > 6) {
        // Recheck a moved business against its new footprint.
        result.set(
          building,
          result.get(building).filter((r) => r !== place),
        )
        continue
      }
      candidates.delete(place.id)
      // A matching node may have a more recent address or trading name.
      // Invalidate the historical photo when its identifying fields change.
      const updated = identity({ ...place, ...node })
      result.set(
        building,
        result.get(building).map((r) => (r === place ? updated : r)),
      )
    }
  }
  if (!candidates.size) return result
  const buildings = result.additionalBuildings?.length
    ? city.buildings.concat(result.additionalBuildings)
    : city.buildings
  const mapped = matchBusinesses({ ...city, buildings }, [...candidates.values()])
  for (const [building, nodes] of mapped) {
    // Only replace a listing after the new node resolves to a footprint.
    // Different addresses of the same chain can be on the same block.
    const rows = [...(result.get(building) || [])].filter(
      (r) => !r.id?.startsWith('overture:') || !nodes.some((node) => sameTenant(r, node)),
    )
    for (const node of nodes) {
      const i = rows.findIndex(
        (r) => sameTenant(r, node) && r.name?.toLowerCase() === node.name.toLowerCase(),
      )
      if (i === -1) rows.push(identity(node))
      // A vector tile point does not carry a stable OSM object ID. Replace
      // only a record without an ID at the same point on the same footprint.
      else if (!rows[i].id && Math.hypot(rows[i].x - node.x, rows[i].z - node.z) < 4)
        rows[i] = identity(node)
    }
    result.set(building, rows)
  }
  return result
}
