// Routers traverse a dead-end centerline twice, with a single vertex at the
// turning circle. Keep that station for the map, road data and narration.
// The car follows an arc inside the asphalt instead of pivoting at the vertex.
const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const ease = (t) => t * t * (3 - 2 * t)
const mix = (a, b, t) => a + (b - a) * t
const fillet = 4 // inside curb return, leaving room for a 2.65 m walk

export function turningCircles(track, sample, start, end) {
  const turns = []
  for (const { at, radius = 11 } of track.turnarounds || []) {
    if (!Number.isFinite(at) || !Number.isFinite(radius) || at < start || at > end) continue
    const center = sample(at)
    if (center.freeway || center.oneway || center.row?.bridge || center.row?.tunnel) continue
    const room = Math.min(at, track.distance - at)
    const size = clamp(radius, 7.5, 20)
    const half = sample(at + size).half
    if (half > size - 2) continue
    // A small tangent fillet on either side joins the stem to the bulb.
    const throat = Math.sqrt((size + fillet) ** 2 - (half + fillet) ** 2)
    if (room < throat) continue
    const entry = sample(at - throat)
    const exit = sample(at + throat)
    if (Math.hypot(entry.x - exit.x, entry.z - exit.z) > 1.2) continue
    const span = Math.hypot(center.x - exit.x, center.z - exit.z)
    if (span < throat * 0.9 || span > throat * 1.1) continue
    const dx = (exit.z - center.z) / span
    const dz = (center.x - exit.x) / span
    // The router reverses at the center. Symmetric grade samples there
    // flatten an uphill approach, so continue the slope at the throat.
    const grade = clamp(-exit.grade, -0.12, 0.12)
    const r = Math.hypot(exit.half + fillet, span) - fillet
    // Find the repeated stretch before the next real junction. This is
    // common to the two passes, even if the render window clips one end.
    let shared = throat
    const limit = Math.min(room, 610)
    for (let d = throat + 2; d <= limit + 2; d += 2) {
      const u = Math.min(d, limit)
      const [lon, lat] = track.point(at - u)
      const [x, y] = track.point(at + u)
      if (111320 * Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat) > 0.6) break
      shared = u
    }
    turns.push({
      shared,
      at,
      reach: Math.min(room, throat + 15),
      throat,
      span,
      dx,
      dz,
      x: center.x,
      z: center.z,
      y: exit.y + grade * span,
      grade,
      half: exit.half,
      lane: Math.abs(exit.offset),
      direction: exit.direction,
      radius: r,
      wheel: clamp(r * 0.49, 4.4, 6.8),
    })
  }
  return turns
}

function position(t, lateral, forward) {
  return {
    x: t.x + t.dx * lateral + t.dz * forward,
    z: t.z + t.dz * lateral - t.dx * forward,
    y: t.y + t.grade * forward,
  }
}

export function turningPose(t, pose, lane) {
  // Redistribute the additional wheel travel smoothly on both approaches.
  // The derivative is one at either end and continuous through the apex.
  function path(d) {
    const u = Math.abs(d - t.at)
    const side = d < t.at ? -1 : 1
    const along = u - ((Math.PI * t.wheel) / 2) * (1 - u / t.reach) ** 2
    const sideOfRoad = -side * t.direction
    if (along < 0) {
      const a = along / t.wheel
      return position(t, sideOfRoad * t.wheel * Math.cos(a), -t.wheel * Math.sin(a))
    }
    const offset = mix(t.wheel, t.lane, ease(Math.min(1, along / t.throat)))
    const p = position(t, sideOfRoad * offset, (-along * t.span) / t.throat)
    // Blend the road bend before crossing the lip of the circle. Starting
    // this correction at the lip can overshoot a curved approach.
    const start = t.throat * 0.62
    if (along <= start) return p
    const join = Math.min(6, t.reach - t.throat)
    const f = ease(clamp((along - start) / (t.throat + join - start), 0, 1))
    const grade = join ? ease(clamp((along - t.throat) / Math.min(2.5, join), 0, 1)) : f
    const q = lane(t.at + side * along)
    return { x: mix(p.x, q.x, f), y: mix(p.y, q.y, grade), z: mix(p.z, q.z, f) }
  }
  const a = path(pose.d - 0.1)
  const b = path(pose.d + 0.1)
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const heading = Math.atan2(b.x - a.x, a.z - b.z)
  const blend = ease(clamp((t.reach - Math.abs(pose.d - t.at)) / 6, 0, 1))
  const delta = heading - pose.dir
  const dir = pose.dir + Math.atan2(Math.sin(delta), Math.cos(delta)) * blend
  return {
    ...pose,
    ...path(pose.d),
    pathScale: Math.max(1, length / 0.2),
    pitch: mix(pose.pitch, Math.atan2(b.y - a.y, length), blend),
    dir,
    dx: Math.cos(dir),
    dz: Math.sin(dir),
    turning: blend,
  }
}

// Sweep the mouth, both tangent returns and the circular curb in one
// frame. The same cross sections reserve room in the terrain and the
// building/vegetation pass, including the pavement past the map endpoint.
function bulb(t) {
  const rows = []
  const shoulder = t.half + fillet
  const angle = Math.atan2(t.span, shoulder)
  function add(a, w, f) {
    rows.push({
      ...position(t, 0, f),
      dx: t.dx,
      dz: t.dz,
      grade: t.grade,
      half: w,
      along: f,
      rim: a,
    })
  }
  for (let i = 0; i <= 12; i++) {
    const a = (i * angle) / 12
    add(-a, shoulder - fillet * Math.cos(a), -t.span + fillet * Math.sin(a))
  }
  const pieces = Math.ceil(((angle + Math.PI / 2) * t.radius) / 0.68)
  for (let i = 1; i <= pieces; i++) {
    const a = mix(-angle, Math.PI / 2, i / pieces)
    add(a, i === pieces ? 0 : t.radius * Math.cos(a), t.radius * Math.sin(a))
  }
  return rows
}

export function prepareBulbs(points, track, sample) {
  if (!track.turnarounds?.length || !points.length) return
  const first = points[0].d,
    last = points.at(-1).d
  const turns = turningCircles(track, sample, first, last)
  if (!turns.length) return
  points.bulbs = []
  for (const t of turns) {
    // Keep the outgoing stroke on the shared stem. Drawing both directions
    // puts two asphalt meshes and two different curb layouts on one road.
    const mouth = t.at + t.throat
    if (mouth <= last) {
      const outlet = sample(mouth)
      points.push({ ...outlet, dx: -t.dx, dz: -t.dz, mouth: true })
    }
    const lo = t.at - Math.max(t.throat, Math.min(t.shared, last - t.at))
    for (const p of points) if (p.d >= lo - 0.001 && p.d < mouth - 0.001) p.omitStroke = true
    if (
      !points.bulbs.some(([p]) => Math.hypot(p.x - t.x + t.dz * t.span, p.z - t.z - t.dx * t.span) < 0.5)
    )
      points.bulbs.push(bulb(t))
  }
  points.sort((a, b) => a.d - b.d)
}

// The same edge positions tie paths to the rounded walk, including where
// its two concave curb returns meet the circular section.
function point(p, side, w, h) {
  const f = w * Math.sin(p.rim)
  const across = side * (p.half + w * Math.cos(p.rim))
  return [p.x + p.dx * across + p.dz * f, p.y + h + p.grade * f, p.z + p.dz * across - p.dx * f]
}

export function bulbConnection(rows, x, z, dx, dz, limit) {
  let hit
  if (Math.hypot(rows[0].x - x, rows[0].z - z) > limit + 50) return
  for (const side of [-1, 1]) {
    let a
    for (const p of rows) {
      const b = point(p, side, 2.51, 0.135)
      if (a) {
        const u = b[0] - a[0],
          v = b[2] - a[2]
        const det = dx * v - dz * u
        if (Math.abs(det) > 0.0001) {
          const len = ((a[0] - x) * v - (a[2] - z) * u) / det
          const t = ((a[0] - x) * dz - (a[2] - z) * dx) / det
          if (t >= -1e-8 && t <= 1 + 1e-8 && len >= 0 && len < limit && (!hit || len < hit.length))
            hit = { length: len, y: mix(a[1], b[1], t) }
        }
      }
      a = b
    }
  }
  return hit
}

// The terrain normally sits below the street to leave room for the deck.
// Bring the grass back up to the outside of the curved walk, still
// leaving clearance under the asphalt and the top of the concrete.
export function bulbVerge(bulbs) {
  const runs = bulbs.map((rows) =>
    rows.flatMap((p) => [-1, 1].map((side) => point(p, side, 2.65, 0.143))),
  )
  return (x, z, y) => {
    for (const run of runs) {
      if (Math.abs(x - run[0][0]) > 60 || Math.abs(z - run[0][2]) > 60) continue
      let nearest = 25,
        height
      for (const [u, h, v] of run) {
        const d = (u - x) ** 2 + (v - z) ** 2
        if (d < nearest) {
          nearest = d
          height = h
        }
      }
      if (height == null || Math.abs(y - height) > 1.6) continue
      const w = ease(clamp((5 - Math.sqrt(nearest)) / 3.8, 0, 1))
      y = mix(y, height - 0.095, w)
    }
    return y
  }
}

export function drawBulbs(bulbs, pavement, asphaltInfo, curb, walk) {
  const shade = (n) => [n, n, n]
  function place(p, side) {
    pavement.vertex(point(p, side, 0, 0), (side * p.half) / 6, p.along / 6, shade(0.4))
    asphaltInfo.push(0, 0, 0, 0)
  }
  for (const rows of bulbs) {
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      place(a, -1)
      place(a, 1)
      place(b, 1)
      if (b.half > 0) {
        place(b, 1)
        place(b, -1)
        place(a, -1)
      }
      for (const side of [-1, 1]) {
        const from = side > 0 ? a : b,
          to = side > 0 ? b : a
        const length = Math.hypot(a.half - b.half, a.along - b.along)
        function strip(batch, w, h, u, k, tone) {
          batch.quad(
            point(from, side, w, h),
            point(from, side, u, k),
            point(to, side, u, k),
            point(to, side, w, h),
            Math.hypot(u - w, k - h) / 6,
            length / 6,
            shade(tone),
          )
        }
        // Continue the asphalt shader's gutter around the rounded curb.
        strip(walk, -0.25, 0.004, 0, 0.004, 0.39)
        strip(curb, 0, -0.85, 0, 0.119, 0.37)
        strip(curb, 0, 0.119, 0.024, 0.143, 0.54)
        strip(walk, 0.024, 0.143, 0.218, 0.143, 0.94)
        strip(walk, 0.218, 0.143, 2.65, 0.143, 0.74)
        strip(curb, 2.65, 0.143, 2.65, -0.85, 0.31)
      }
    }
  }
}
