// The field importer and the live corridor request use the same allowlist.
// A bus stop node may mark the carriageway, so never infer a shelter or pole.
export const objectFilters = [
  '["amenity"~"^(bench|waste_basket|bicycle_parking)$"]',
  '["barrier"="bollard"]',
  '["emergency"="fire_hydrant"]',
  '["man_made"="planter"]',
]
const compass = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
]
export function streetObject({ type, id, lat, lon, tags: t }) {
  if (
    type !== 'node' ||
    !t ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 85.05 ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180
  )
    return
  if (
    t.indoor === 'yes' ||
    t.location === 'underground' ||
    t.disused === 'yes' ||
    t.abandoned === 'yes' ||
    ['private', 'no'].includes(t.access) ||
    (t.level != null && t.level !== '0') ||
    (t.layer != null && t.layer !== '0')
  )
    return
  const row = {}
  if (t.amenity === 'bench') {
    row.kind = 'bench'
    row.back = t.backrest !== 'no'
    const i = compass.indexOf(t.direction)
    if (i >= 0) row.bearing = i * 22.5
    else if (/^\d{1,3}(?:\.\d+)?°?$/.test(t.direction) && parseFloat(t.direction) <= 360)
      row.bearing = parseFloat(t.direction)
  } else if (t.amenity === 'waste_basket') row.kind = 'bin'
  else if (
    t.amenity === 'bicycle_parking' &&
    ['stands', 'hoop', 'post_hoop'].includes(t.bicycle_parking)
  )
    row.kind = t.bicycle_parking === 'post_hoop' ? 'post_hoop' : 'rack'
  else if (t.barrier === 'bollard' && !['removable', 'rising', 'foldable'].includes(t.bollard))
    row.kind = 'bollard'
  else if (t.emergency === 'fire_hydrant' && t['fire_hydrant:type'] === 'pillar') row.kind = 'hydrant'
  else if (t.man_made === 'planter') row.kind = 'planter'
  else return
  if (/^#[a-f\d]{6}$|^(?:red|blue|green|white|black|yellow|orange|silver|brown)$/i.test(t.colour))
    row.paint = t.colour.toLowerCase()
  return row
}
export function streetObjects(osm) {
  const objects = []
  for (const o of osm.elements) {
    const row = streetObject(o)
    if (row) objects.push({ id: 'n' + o.id, lat: o.lat, lon: o.lon, ...row })
  }
  return objects
}
