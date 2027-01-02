// Cal-NExUS is an interchange directory, not a survey of sign positions.
// Match both node and ramp. Never assign an exit number by rounding miles.
import inventory from '../data/districts/redwood-signs.json' with { type: 'json' }
const reviewed = new Map(inventory.exits.map((r) => [r.node, r]))

export function redwoodDecision(node, way, exit) {
  // The northbound route splits at the south end of the Willits bypass.
  // The ramp is itself CA 20. It has no documented exit number.
  if (node === 87043412 && way === 452573310 && !exit)
    return {
      ref: 'CA-20 West',
      dest: 'Willits',
      source: 'https://www.openstreetmap.org/way/25359213',
    }
  const row = reviewed.get(node)
  if (
    !row ||
    way !== row.branch ||
    exit !== (row.mappedUnsigned ? undefined : (row.mapped ?? row.number))
  )
    return
  return {
    ref: row.ref,
    dest: row.dest,
    mappedUnsigned: row.mappedUnsigned,
    source: inventory.source + '#page=' + row.page,
  }
}

// Smaller towns drop out of the international GeoNames population cut.
// Keep their station estimates separate from all posted mileage records
// and from the general city list used for narration and borders.
export function redwoodTowns(route, track) {
  if (!route.corridor?.startsWith('redwood-')) return
  const towns = []
  for (const {
    id,
    name,
    point: [lon, lat],
  } of inventory.places) {
    const scale = 111320 * Math.cos((lat * Math.PI) / 180)
    let best = 2300,
      at
    for (let i = 1; i < route.coordinates.length; i++) {
      const [x, y] = route.coordinates[i - 1]
      if (Math.abs(lat - y) > 0.04 || Math.abs(lon - x) > 0.05) continue
      const [u, v] = route.coordinates[i]
      const dx = (u - x) * scale,
        dy = (v - y) * 111320,
        px = (lon - x) * scale,
        py = (lat - y) * 111320
      const t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1)))
      const dist = Math.hypot(px - dx * t, py - dy * t)
      if (dist >= best) continue
      best = dist
      at = track.vertexAt(i - 1) + t * (track.vertexAt(i) - track.vertexAt(i - 1))
    }
    if (at > 0 && at < route.distance - 5)
      towns.push({ name, at: Math.round(at), source: 'https://www.openstreetmap.org/node/' + id })
  }
  return towns
}
