// Retain the full travel direction and geometry, including roads which do
// not share a node with the route. No reversal guess for undivided trunks.
export function corridorRoads(osm) {
  const ways = [],
    lamps = []
  const numeric = (value, limit) => {
    const m = /^(\d+(?:\.\d+)?)\s*(ft|m)?$/.exec(value)
    if (m) {
      const n = +m[1] * (m[2] === 'ft' ? 0.3048 : 1)
      if (n > 0 && n < limit) return n
    }
  }
  const valid = (p) =>
    p &&
    Number.isFinite(p.lon) &&
    Number.isFinite(p.lat) &&
    Math.abs(p.lon) <= 180 &&
    Math.abs(p.lat) <= 85
  for (const e of osm.elements || []) {
    const t = e.tags || {}
    if (!Number.isSafeInteger(e.id) || e.id <= 0) continue
    if (e.type === 'node' && t.highway === 'street_lamp' && valid(e)) {
      lamps.push({
        id: e.id,
        point: [e.lon, e.lat],
        height: numeric(t.height, 40),
        type: t['lamp_type'] || t['lamp:type'],
        mount: t['lamp_mount'],
      })
      continue
    }
    const arterial = ['primary', 'secondary', 'tertiary'].includes(t.highway)
    // An Interstate can briefly run on a signed, multilane interchange
    // link in just one direction. A branch to that route is not enough.
    const connector =
      t.highway === 'motorway_link' &&
      t.ref &&
      t.destination &&
      /^[2-9]$/.test(t.lanes) &&
      !t['oneway:conditional'] &&
      !['private', 'no'].includes(t.motorcar ?? t.motor_vehicle ?? t.vehicle ?? t.access)
    if (
      e.type !== 'way' ||
      (!arterial && !connector && !['motorway', 'trunk'].includes(t.highway)) ||
      (arterial &&
        ((!t.name && !t.ref) ||
          t.access === 'private' ||
          t.motor_vehicle === 'private' ||
          t.junction === 'roundabout' ||
          t['oneway:conditional'] ||
          (t.bridge && t.bridge !== 'no'))) ||
      (t.tunnel && t.tunnel !== 'no') ||
      t.access === 'no' ||
      t.motor_vehicle === 'no' ||
      t.hov === 'designated' ||
      t.reversible === 'yes' ||
      !Array.isArray(e.geometry) ||
      e.geometry.length < 2 ||
      !e.geometry.every(valid)
    )
      continue
    const one = t.oneway ?? (t.highway === 'motorway' ? 'yes' : '')
    if (!['yes', '1', 'true', '-1'].includes(one)) continue
    const line = e.geometry.map((p) => [p.lon, p.lat])
    if (one === '-1') line.reverse()
    const lanes = /^[1-9]$/.test(t.lanes) ? +t.lanes : undefined
    if (arterial && !lanes) continue
    ways.push({
      id: e.id,
      line,
      highway: t.highway,
      ...(arterial && { oneway: true }),
      ref: t.ref,
      name: t.name,
      lanes,
      width: numeric(t.width, 46),
      layer: Number(t.layer) || 0,
      bridge: (t.bridge && t.bridge !== 'no') || undefined,
      lit: ['yes', 'no'].includes(t.lit) ? t.lit : undefined,
      surface: t.surface,
    })
  }
  return { ways, lamps }
}
