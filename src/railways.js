export const regions = [
  ['sf', 37.765, -122.44, 37.811, -122.387],
  ['seattle', 47.586, -122.35, 47.636, -122.3],
  ['toronto', 43.641, -79.415, 43.662, -79.366],
  ['lisbon', 38.7, -9.16, 38.723, -9.125],
  ['melbourne', -37.83, 144.94, -37.8, 144.99],
]

const inventories = new Map()
export async function loadTracks(city, lat, lon) {
  const region = regions.find(
    ([, s, w, n, e]) => lat > s - 0.075 && lat < n + 0.075 && lon > w - 0.12 && lon < e + 0.12,
  )
  if (!region || !city?.project) return new Map()
  const id = region[0]
  if (!inventories.has(id))
    inventories.set(
      id,
      fetch('/tracks/' + id + '.json')
        .then(async (response) => {
          if (!response.ok) throw Error('Missing tram data')
          return (await response.json()).ways
        })
        .catch(() => {
          inventories.delete(id)
          return []
        }),
    )
  return projectTracks(await inventories.get(id), city.project)
}

// Index the per-way gauge and center lines in the same projection as the road.
// The track bed must be drawn on road triangles, including at changes of grade.
export function projectTracks(ways, project) {
  const grid = new Map()
  for (const { way, gauge, cable, points } of ways) {
    if (!(gauge >= 600 && gauge <= 1800)) continue
    let a
    for (const coords of points) {
      const b = project(...coords)
      if (a) {
        const x = b[0] - a[0],
          z = b[1] - a[1],
          length = Math.hypot(x, z)
        if (length > 0.005) {
          const segment = {
            way,
            a,
            b,
            spacing: gauge / 2000,
            cable,
            length,
            dx: x / length,
            dz: z / length,
          }
          visit(a, b, cable ? 7.5 : 4.5, (key) => {
            if (!grid.has(key)) grid.set(key, [])
            grid.get(key).push(segment)
          })
        }
      }
      a = b
    }
  }
  return grid
}

function visit(a, b, margin, fn) {
  const cell = (x) => Math.floor(x / 12)
  for (let x = cell(Math.min(a[0], b[0]) - margin); x <= cell(Math.max(a[0], b[0]) + margin); x++)
    for (let z = cell(Math.min(a[1], b[1]) - margin); z <= cell(Math.max(a[1], b[1]) + margin); z++)
      fn(x + ',' + z)
}

// Clip in the track's longitudinal/lateral frame. Interpolate y on the
// original pavement triangle so neither edge floats on a steep cross-slope.
function clip(polygon, axis, threshold, sign) {
  if (!polygon.length) return []
  const cut = []
  let p = polygon.at(-1)
  for (const q of polygon) {
    const a = (p[axis] - threshold) * sign,
      b = (q[axis] - threshold) * sign
    const wasInside = a >= 0
    if (wasInside !== b >= 0) {
      const t = a / (a - b)
      cut.push(p.map((n, i) => n + (q[i] - n) * t))
    }
    if (b >= 0) cut.push(q)
    p = q
  }
  return cut
}

export function embedTracks(batch, surface, grid, finish) {
  const matched = new Set()
  if (!grid?.size) return matched
  for (let i = 0; i < surface.length; i += 9) {
    const tri = [i, i + 3, i + 6].map((j) => [surface[j], surface[j + 1], surface[j + 2]])
    const x = tri.map((v) => v[0]),
      z = tri.map((v) => v[2])
    const candidates = new Set()
    visit([Math.min(...x), Math.min(...z)], [Math.max(...x), Math.max(...z)], 0, (k) => {
      for (const s of grid.get(k) || []) candidates.add(s)
    })
    for (const { way, a, spacing, cable, dx, dz, length } of candidates) {
      let local = tri.map(([x, y, z]) => [
        (x - a[0]) * dx + (z - a[1]) * dz,
        (x - a[0]) * dz - (z - a[1]) * dx,
        y,
      ])
      const colored = finish?.ways.includes(way)
      const radius = colored ? 1.36 : spacing + 0.16
      if (local.every((v) => v[1] > radius) || local.every((v) => v[1] < -radius)) continue
      local = clip(clip(local, 0, 0, 1), 0, length, -1)
      if (local.length < 3) continue
      function band(center, width, level, tone) {
        const face = clip(clip(local, 1, center - width / 2, 1), 1, center + width / 2, -1)
        const emit = ([t, u, y]) =>
          batch.vertex([a[0] + t * dx + u * dz, y + level, a[1] + t * dz - u * dx], u, t, tone)
        for (let j = 2; j < face.length; j++) {
          emit(face[0])
          emit(face[j - 1])
          emit(face[j])
          matched.add(way)
        }
      }
      if (colored) band(0, 2.72, 0.002, finish.color)
      for (const side of [-1, 1]) {
        const edge = spacing * side
        band(edge, 0.246, 0.004, [0.092, 0.078, 0.064])
        band(edge, 0.145, 0.007, [0.016, 0.012, 0.01])
        band(edge + side * 0.032, 0.064, 0.011, [0.51, 0.48, 0.445])
        band(edge - side * 0.056, 0.022, 0.011, [0.23, 0.204, 0.18])
      }
      if (cable) {
        band(0, 0.254, 0.005, [0.117, 0.1, 0.084])
        band(0, 0.153, 0.009, [0.255, 0.225, 0.201])
        band(0, 0.043, 0.012, [0.005, 0.004, 0.003])
      }
    }
  }
  return matched
}

// A mapped streetcar crossing can share an OSM level_crossing tag with
// freight railways. That tag alone does not establish a crossbuck sign.
export function atTramTrack(city, point) {
  if (!city?.tramways?.size || !point) return false
  const [x, z] = city.project(point[1], point[0])
  const nearest = city.tramways.get(Math.floor(x / 12) + ',' + Math.floor(z / 12)) || []
  return nearest.some(({ a, length, dx, dz }) => {
    const t = (x - a[0]) * dx + (z - a[1]) * dz
    return t >= -0.6 && t <= length + 0.6 && Math.abs((x - a[0]) * dz - (z - a[1]) * dx) < 0.65
  })
}

// On two-way cable streets the track pair gives a better divider estimate
// than lane counts, especially where the road gains a third turning lane.
export function cableDivider(p, grid) {
  if (!grid?.size || p.oneway || p.freeway || p.row?.tunnel || p.row?.bridge) return p.divider
  const offsets = []
  for (const { a, dx, dz, length, cable } of grid.get(
    Math.floor(p.x / 12) + ',' + Math.floor(p.z / 12),
  ) || []) {
    if (!cable) continue
    const det = p.dx * dz - p.dz * dx
    if (Math.abs(det) < 0.96) continue
    const x = a[0] - p.x,
      z = a[1] - p.z
    const along = (x * p.dz - z * p.dx) / det
    const offset = (x * dz - z * dx) / det
    if (
      along >= -0.04 &&
      along <= length + 0.04 &&
      Math.abs(offset) < p.half - 0.6 &&
      offsets.every((v) => Math.abs(v - offset) > 0.25)
    )
      offsets.push(offset)
  }
  const gap = Math.abs(offsets[1] - offsets[0])
  return offsets.length === 2 && gap > 2.45 && gap < 4.4 ? (offsets[0] + offsets[1]) / 2 : p.divider
}
