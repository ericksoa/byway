import { roadPoints } from '../src/roadway.js'
// Audit only local map data. A window is included if its center lies in a
// bundled area. Other neighborhoods can change with remote data revisions.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadCity, listCities, landmarks } from '../src/cities.js'
import { loadBusinesses } from '../src/businesses.js'
import { createClearance } from '../src/clearance.js'
import { isBaySupport } from '../src/bay-bridge.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { signsFor } from '../server/signs.mjs'

globalThis.fetch = async (path) => {
  assert.match(path, /^\/(cities|businesses)\//)
  return new Response(await readFile('public' + path))
}

const places = (await listCities()).filter((p) => p.local)
const before = new Set(),
  after = new Set(),
  partial = new Set()
const landmarkConflicts = new Set()
let windows = 0
for (const id of ['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland']) {
  for (const reverse of [false, true]) {
    const file = 'data/routes/' + id + (reverse ? '-reverse' : '') + '.json'
    const route = JSON.parse(await readFile(file, 'utf8'))
    const track = trackFor(route),
      profile = roadProfile(route, track)
    profile.events(await signsFor(id, reverse))
    let city, buildings, records, models
    for (let d = 0; d < route.distance; d += 300) {
      const [lon, lat] = track.point(d)
      if (
        !places.some(
          (p) =>
            Math.abs(lat - p.center[0]) * 111320 <= p.reach &&
            Math.abs(lon - p.center[1]) * 111320 * Math.cos((p.center[0] * Math.PI) / 180) <= p.reach,
        )
      )
        continue
      const next = await loadCity(lat, lon)
      if (!next?.local) continue
      if (next !== city) {
        city = next
        profile.setMap(city, city.project)
        records = await loadBusinesses(city)
        const { group, skip } = landmarks(city)
        models = group.children
        for (const mesh of models) {
          mesh.geometry.computeBoundingBox()
          const { min, max } = mesh.geometry.boundingBox
          if (!/bridge|pier/i.test(mesh.name))
            mesh.position.y = city.ground((min.x + max.x) / 2, (min.z + max.z) / 2)
        }
        buildings = city.buildings
          .concat(records.additionalBuildings || [])
          .filter(
            (b) => b.height >= 1 && b.outline.length >= 3 && !skip.has(b.id) && !isBaySupport(city, b),
          )
      }
      profile.build(d)
      const points = roadPoints(track, profile.sample, d)
      const clearance = createClearance(points, city)
      const [cx, cz] = city.project(lat, lon)
      windows++
      for (const mesh of models)
        if (clearance.landmark(mesh)) landmarkConflicts.add(city.id + '/' + mesh.name)
      for (const b of buildings) {
        const [u, v] = b.outline[0]
        if (Math.hypot(u - cx, v - cz) > (b.height > 60 ? 2600 : b.height > 18 ? 840 : 470)) continue
        const key = city.id + '/' + b.id + '/' + b.outline[0].join(',')
        const collision = clearance.intersects(b)
        if (collision && !before.has(key)) {
          console.log('Overlap before trimming', id, reverse ? 'reverse' : 'forward', d, key)
          before.add(key)
        }
        const pieces = clearance.clip(b, records.get(b))
        if (collision && pieces.length) partial.add(key)
        for (const p of pieces) if (clearance.intersects(p.building)) after.add(key)
      }
    }
  }
}
console.log({
  windows,
  before: before.size,
  after: after.size,
  trimmed: partial.size,
  landmarksHidden: landmarkConflicts.size,
})
assert.equal(after.size, 0, 'Unresolved footprint intrusions: ' + [...after].join(', '))
