import { additionalRoads } from './visible-roads.js'

// A route can cross either side of a tile boundary, then come back. Join
// by source edge index, never by proximity or shared street names.
function surveyLines(city, surveyLayers, bridgesOnly) {
  const ways = new Map()
  for (const layer of surveyLayers) {
    const roads = layer.offlineRoads || []
    for (const run of bridgesOnly ? roads : [...roads, ...(layer.trails || [])]) {
      if (bridgesOnly && !run[3]?.bridge) continue
      const [id] = run
      if (!ways.has(id)) ways.set(id, [])
      ways.get(id).push(run)
    }
  }
  const roads = []
  for (const [id, runs] of [...ways].sort(([a], [b]) => a - b)) {
    let line,
      until = -1
    for (const [, start, points, props] of runs.sort((a, b) => a[1] - b[1])) {
      const end = start + points.length - 1
      if (end <= until || points.length < 2) continue
      if (start > until) {
        line = []
        roads.push({ path: false, ...props, id, line })
      }
      // Endpoint shared by adjoining runs is included only once.
      for (let i = Math.max(0, until + 1 - start); i < points.length; i++) {
        const [lon, lat] = points[i]
        line.push(city.project(lat, lon))
      }
      until = end
    }
  }
  return roads
}

// A simplified vector tile may cover the same pavement without preserving
// the bridge ID or abutments. Keep the exact surveyed line for the upper
// deck even when display-road deduplication discards its ground-level copy.
export function surveyedBridges(city, surveyLayers) {
  return surveyLines(city, surveyLayers, true)
}

export function offlineRoads(city, surveyLayers) {
  const existing = city.roads || []
  const roads = surveyLines(city, surveyLayers, false)
  if (!roads.length) return existing
  if (!existing.length) return roads
  const [x, z] = city.roadCenter || [0, 0]
  // Use an independent overlap index for footpaths. A trail beside a road
  // is still visible, but a copy of the same trail from a vector tile is not.
  const trails = existing.filter((r) => r.path).map((r) => ({ ...r, path: false }))
  const foot = roads.filter((r) => r.path).map((r) => ({ ...r, path: false }))
  return existing.concat(
    additionalRoads(
      existing,
      roads.filter((r) => !r.path),
      x,
      z,
      1300,
    ),
    additionalRoads(trails, foot, x, z, 500).map((r) => ({ ...r, path: true })),
  )
}
