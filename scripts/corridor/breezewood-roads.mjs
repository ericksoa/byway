// Rebuild both itineraries from the locally retained OSM ways. The signed
// numbers give traversal order, not a series of interpolated waypoints.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { trackFor } from '../../src/trip.js'

const root = resolve(process.argv[2] ?? 'data/corridors')
const read = (file) => readFileSync(resolve(root, file))
const index = JSON.parse(read('index.json'))
const ways = new Map()
for (const {
  key,
  bbox: [w, s, e, n],
} of index.chunks) {
  if (w > -78.21 || e < -78.28 || s > 40.01 || n < 39.98) continue
  const { elements } = JSON.parse(gunzipSync(read(key + '/roads.json.gz')))
  for (const way of elements) if (way.type === 'way') ways.set(way.id, way)
}
const osm = 'https://www.openstreetmap.org/'
const tenth = (value) => Math.round(value * 10) / 10
const round = (coords) => coords.map((n) => +n.toFixed(7))
function build(id, origin, end, itinerary, views) {
  const coordinates = [],
    nodes = [],
    parts = []
  let distance = 0,
    duration = 0
  for (const key of itinerary) {
    const { tags, geometry, nodes: ids } = ways.get(Math.abs(key))
    const dir = Math.sign(key)
    assert(
      !['no', 'private'].includes(tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access),
    )
    assert(
      dir === 1
        ? tags.oneway !== '-1'
        : !(tags.highway === 'motorway' || ['1', 'true', 'yes'].includes(tags.oneway)),
    )
    const first = nodes.length ? (dir > 0 ? 0 : ids.length - 1) : ids.indexOf(origin[0])
    const last = key === itinerary.at(-1) ? ids.indexOf(end[0]) : dir > 0 ? ids.length - 1 : 0
    assert(first >= 0 && last >= 0 && (last - first) * dir > 0)
    if (nodes.length) assert.equal(nodes.at(-1), ids[first])
    // Estimated moving times, with allowance for tight ramps and signals
    // through the strip. Speed signs still come only from mapped tags.
    const mph =
      tags.highway === 'trunk'
        ? 20
        : tags.highway === 'motorway_link'
          ? 25
          : tags.maxspeed === '70 mph'
            ? 60
            : +tags.lanes >= 4
              ? 20
              : 45
    const name = tags.name ?? (id === 'breezewood' ? 'I-70 West ramp' : 'I-70 East ramp')
    const freeway = tags.highway.startsWith('motorway')
    parts.push({ at: tenth(distance), way: Math.abs(key), name, freeway })
    for (let i = nodes.length ? first + dir : first; i !== last + dir; i += dir) {
      const { lon, lat } = geometry[i]
      if (coordinates.length) {
        const [x, y] = coordinates.at(-1)
        const length = 111195 * Math.hypot((lon - x) * Math.cos(((lat + y) * Math.PI) / 360), lat - y)
        distance += length
        duration += length / (mph * 0.44704)
      }
      coordinates.push([lon, lat])
      nodes.push(ids[i])
    }
  }
  assert.equal(new Set(nodes).size, nodes.length)
  const trip = trackFor({ coordinates, distance: tenth(distance) })
  const pin = ([node, name, detail]) => {
    const [lon, lat] = coordinates[nodes.indexOf(node)]
    return { name, lon, lat, detail: detail + ', Pennsylvania' }
  }
  const roads = []
  for (const { name, at, freeway } of parts) {
    if (roads.at(-1)?.name !== name) roads.push({ name, at, ...(freeway && { freeway }) })
  }
  const overlooks = views.map(([at, name, source, lookAt, fovDegrees]) => {
    const point = round(trip.point(at))
    const { way } = parts.findLast((q) => q.at <= at)
    return {
      at,
      name,
      point,
      way,
      ...(lookAt && {
        lookAt: typeof lookAt === 'number' ? round(trip.point(lookAt)) : lookAt,
        fovDegrees,
      }),
      source: osm + (source ?? 'way/' + way),
    }
  })
  const route = {
    from: pin(origin),
    to: pin(end),
    distance: tenth(distance),
    duration: tenth(duration),
    roads,
    exits: [],
    coordinates,
    drivingSides: [{ at: 0, side: 'right' }],
    attribution: [{ name: '© OpenStreetMap contributors', url: osm + 'copyright' }],
    overlooks,
    access: {
      name: 'Pennsylvania Turnpike',
      toll: true,
      source: 'https://www.paturnpike.com/all-electronic-tolling',
    },
  }
  writeFileSync(resolve(root, id + '.json'), JSON.stringify(route) + '\n')
  console.log(id, route.distance, 'm', coordinates.length - 1, 'edges')
}

// US 30 east runs opposite the signed direction of I-70 on the shared strip.
build(
  'breezewood',
  [10155054904, 'Breezewood, PA', 'Lincoln Highway eastbound at the west approach to Breezewood'],
  [202058917, 'Turnpike toward Bedford', 'I-70 and I-76 west of Breezewood'],
  [
    1110050864, 19436928, 941904682, 68730816, 397975231, 397975234, 397975241, -45574575, -198400084,
    -49582359, -49582361, 19409080, 1547599313, 49582356, 68578278, 643584395, 643584394, 374896886,
    121237557, 19600696, 19429736,
  ],
  [
    [760, 'The Strip', 'way/49582361', 1296, 14],
    [910, 'Sheetz', 'way/153005173', [-78.23927, 39.9998], 32],
    [1055, 'Lincoln Highway', 'node/202138470', 1355, 24],
    [1301, 'Gateway Travel Plaza', 'way/152998490', [-78.23417, 40.00029], 36],
    [1419, 'Turnpike connector'],
    [3685, 'Pittsburgh split', 'node/202053989'],
    [4540, 'Pennsylvania Turnpike'],
  ],
)
build(
  'breezewood-east',
  [202054306, 'Turnpike toward Breezewood', 'I-70 and I-76 eastbound before Exit 161'],
  [202059184, 'I-70 toward Hancock', 'Dwight D. Eisenhower Highway southeast of Breezewood'],
  [
    267706445, 1484881262, 19371648, 374896919, 68578294, 19429195, 1487160159, 1487160158, 1487160157,
    643584397, 643584396, 1487160512, 643584398, 374896912, 1487161388, 49582360, 19391493, 45277598,
    397975233, 397975232, 397975239, 397975238, 49582361, 49582359, 198400084, 45574575, 643584393,
    1487165379, 68578284, 68578275,
  ],
  [
    [685, 'Exit 161', 'node/201405687'],
    [1430, 'The loop'],
    [3960, 'US 30 split', 'node/202054174'],
    [4808, 'The Strip westbound', 'way/45574575', 5270, 14],
    [5242, 'Baltimore and Washington', 'way/643584393'],
  ],
)
