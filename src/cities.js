import { isTransitCenter, transitCenter, transitShell } from './transit-center.js'
import { withBuildings } from './building-atlas.js'
import * as THREE from 'three'
import { deweyMonument } from './dewey-monument.js'

// OpenCities snapshot, including OpenStreetMap, licensed under the ODbL.
// See /cities/credits.html for attribution, downloads and original sources.
// Coordinate frame is fixed per city. Positive X points east, positive Z
// south, positive Y up. All geometry, heights, widths and reach are meters.
const metersPerDegree = 111320
const root = '/cities/'
const cache = new Map()
let catalog, sources

async function request(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error(`OpenCities request failed (${res.status}) at ${url}`)
  return res
}

function readCatalog() {
  return (catalog ??= request(root + 'catalog.json').then((r) => r.json()))
}

export async function listCities() {
  return (await readCatalog()).places
}

function projection([lat0, lon0], reach) {
  const east = metersPerDegree * Math.cos((lat0 * Math.PI) / 180)
  const project = (lat, lon) => [(lon - lon0) * east, (lat0 - lat) * metersPerDegree]
  const unproject = (x, z) => [lat0 - z / metersPerDegree, lon0 + x / east]
  const contains = (lat, lon) => {
    const [x, z] = project(lat, lon)
    return Math.max(Math.abs(x), Math.abs(z)) <= reach
  }
  return { project, unproject, contains }
}

// At overlapping map edges, keep room for the next district rebuild
// (166 m) plus the street-level scenery around it (~400 m). Once both
// maps supply that margin, retain the nearest center. No history is
// needed, so a seek or a return trip chooses the same map.
export async function findCity(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  let nearest = null
  let best = Infinity,
    margin = -1
  for (const place of await listCities()) {
    const { center, reach } = place
    if (Math.abs(lat - center[0]) * metersPerDegree > reach) continue
    const [x, z] = projection(center, reach).project(lat, lon)
    const distance = x * x + z * z
    const room = Math.min(600, reach - Math.max(Math.abs(x), Math.abs(z)))
    if (room >= 0 && (room > margin || (room === margin && distance < best))) {
      nearest = place
      margin = room
      best = distance
    }
  }
  return nearest
}

async function geometry({ id, local, trees }) {
  if (local) {
    const response = await request(root + id.replace('/', '-') + '.json.gz')
    // Some static hosts set Content-Encoding, so the browser may unzip first.
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes[0] !== 0x1f) return JSON.parse(new TextDecoder().decode(bytes))
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).json()
  }
  const { revision } = await readCatalog()
  const base = `https://raw.githubusercontent.com/william-wei-zhu/opencities/${revision}/places/${id}/`
  const [scene, grove] = await Promise.all([
    request(base + 'scene.json').then((r) => r.json()),
    trees ? request(base + 'trees.bin').then((r) => r.arrayBuffer()) : null,
  ])
  scene.trees = new Int16Array(grove)
  return scene
}

// The heights grid is encoded as decimeter deltas, starting in the northwest.
export function terrain(hills) {
  if (!hills) return () => 0
  const { half, across, steps } = hills
  const scale = (across - 1) / (2 * half)
  let sum = 0
  const heights = Float32Array.from(steps, (delta) => (sum += delta) / 10)
  const clamp = (value) => Math.min(across - 1, Math.max(0, (value + half) * scale))
  return (x, z) => {
    const u = clamp(x),
      v = clamp(z)
    const i = Math.min(across - 2, Math.floor(u)),
      j = Math.min(across - 2, Math.floor(v))
    const index = i + j * across
    const top = heights[index] * (1 - u + i) + heights[index + 1] * (u - i)
    const bottom = heights[index + across] * (1 - u + i) + heights[index + across + 1] * (u - i)
    return top * (1 - v + j) + bottom * (v - j)
  }
}

// Source geometry is measured east and north in half-meter units. Deck
// centerlines add a third coordinate, their height above the map datum.
function points(values, start = 0, deck = false) {
  const result = []
  for (let i = start; i < values.length; i += deck ? 3 : 2) {
    const point = [values[i] / 2, -values[i + 1] / 2]
    if (deck) point.push(values[i + 2] / 2)
    result.push(point)
  }
  return result
}

async function decode(place) {
  sources ??= request(root + 'sources.json').then((r) => r.json())
  const [data, credits] = await Promise.all([geometry(place), sources])
  const polygons = (rows) => (rows ?? []).map((row) => points(row))
  const buildings = (data.buildings ?? []).map((row) => ({
    id: row[0],
    height: row[1] / 2,
    base: 0,
    outline: points(row, 2),
  }))
  // A building with multiple blocks has one entry per footprint. Each
  // block rises from "base" above the ground to "base + height".
  for (const row of data.parts ?? []) {
    buildings.push({
      id: row[9],
      height: (row[0] - row[1]) / 2,
      base: row[1] / 2,
      outline: points(row, 10),
      roofShape: row[2],
      rise: row[3] / 2,
      turn: row[4],
      look: row[5],
      color: row[6] || undefined,
      roofColor: row[7] || undefined,
    })
  }
  for (const { levels, color } of data.tapers ?? []) {
    buildings.push({
      id: null,
      height: levels.at(-1)[0] / 2,
      base: 0,
      outline: points(levels[0], 1),
      tapers: levels.map((level) => ({ height: level[0] / 2, outline: points(level, 1) })),
      color,
    })
  }
  const trees = []
  for (let i = 0; i < data.trees.length; i += 3) {
    trees.push({
      x: data.trees[i] / 2,
      z: -data.trees[i + 1] / 2,
      shape: Math.floor(data.trees[i + 2] / 1000),
      height: (data.trees[i + 2] % 1000) / 10,
    })
  }
  return {
    ...place,
    ...projection(place.center, place.reach),
    sources: credits[place.id],
    hills: data.hills,
    ground: terrain(data.hills),
    elevated: !!data.hills,
    buildings,
    trees,
    models: data.models ?? [],
    roads: (data.roads ?? []).map((row) => ({ width: row[0], line: points(row, 1) })),
    bridges: (data.decks ?? [])
      .filter((row) => row[0] >= 2)
      .map((row) => ({ width: row[0], line: points(row, 1, true) })),
    parks: polygons(data.green),
    water: polygons(data.water),
    // Coastal maps have ocean everywhere outside land. Inland maps use
    // just the water polygons for rivers and lakes.
    land: data.inland ? [] : polygons(data.land),
    islands: polygons(data.islands),
    piers: polygons(data.piers),
  }
}

// Share in-flight requests and retain at most two maps across a city boundary.
// No request to GitHub occurs for bundled cities or outside mapped coverage.
export async function loadCity(lat, lon) {
  const place = await findCity(lat, lon)
  if (!place) return null
  const { id } = place
  if (!cache.has(id)) {
    if (cache.size >= 2) cache.delete(cache.keys().next().value)
    const pending = decode(place)
      .then(withBuildings)
      .catch((error) => {
        if (cache.get(id) === pending) cache.delete(id)
        throw error
      })
    cache.set(id, pending)
  }
  return cache.get(id)
}

/**
 * Detail meshes at absolute city coordinates, flattened to street datum 0.
 * Exclude any matching IDs in skip when extruding the ordinary footprints.
 * Face colors are combined in one draw call per landmark.
 */
export function landmarks(city, canopy, glazing) {
  const group = new THREE.Group()
  const skip = new Set()
  group.name = city.name + ' landmarks'
  for (const model of city.models) {
    const { corners, foot = 0 } = model
    // Corner deltas are decimeters in [east, up, north] order.
    const vertices = new Float32Array(corners.length)
    let x = 0,
      y = -foot,
      z = 0
    for (let i = 0; i < corners.length; i += 3) {
      vertices[i] = (x += corners[i]) / 10
      vertices[i + 1] = (y += corners[i + 1]) / 10
      vertices[i + 2] = (z -= corners[i + 2]) / 10
    }
    const portal = model.id === 'w542375290' && isTransitCenter(city)
    const faces = portal && canopy ? transitShell(model, vertices) : model.faces
    const count = faces.reduce((n, f) => n + f.length - 2, 0)
    if (!count) continue
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    let target = 0
    for (const face of faces) {
      const color = new THREE.Color(face[0] || '#d0c8ba')
      for (let i = 2; i < face.length; i++) {
        const at = face[i] * 3
        positions[target] = vertices[at]
        positions[target + 1] = vertices[at + 1]
        positions[target + 2] = vertices[at + 2]
        color.toArray(colors, target)
        target += 3
      }
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.74,
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = model.name
    mesh.userData.id = model.id
    if (portal) transitCenter(mesh, vertices, group, canopy, glazing)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    if (model.id) skip.add(model.id)
  }
  if (city.id === 'us/san-francisco') deweyMonument(city, group)
  return { group, skip }
}
