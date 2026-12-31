// Locations where public imagery establishes colored rail surfacing.
// Keep the marking separate from the car-lane count and rail geometry.
export const trackFinish = new Map([
  [
    674757887,
    {
      ways: [144344606, 144344607],
      color: [0.31, 0.041, 0.039],
      source:
        'https://commons.wikimedia.org/wiki/File:Powell_Street_from_Sutter_Street_(San_Francisco)_July_2022.JPG',
      date: '2022-07',
    },
  ],
])

// A one-way car street can run beside two street railways within the same
// paved right of way. Require a pair of parallel, closely spaced embedded
// tracks. A lone passing alignment or a transverse track is not sufficient.
export function trackBed(p, grid) {
  if (
    !grid?.size ||
    !p.cs.oneway ||
    p.cs.lanes > 2 ||
    p.cs.freeway ||
    p.row?.bridge ||
    p.row?.tunnel ||
    p.row?.width ||
    !p.row
  )
    return
  const dx = Math.cos(p.dir),
    dz = Math.sin(p.dir),
    matches = []
  for (const s of grid.get(Math.floor(p.x / 12) + ',' + Math.floor(p.z / 12)) || []) {
    if (!s.cable) continue
    const det = dx * s.dz - dz * s.dx
    if (Math.abs(det) < 0.94) continue
    const x = s.a[0] - p.x,
      z = s.a[1] - p.z
    const along = (x * dz - z * dx) / det
    const offset = (x * s.dz - z * s.dx) / det
    if (
      along < -0.05 ||
      along > s.length + 0.05 ||
      Math.abs(offset) > p.cs.half + 4.35 ||
      matches.some((n) => Math.abs(n - offset) < 0.2)
    )
      continue
    matches.push(offset)
  }
  if (matches.length !== 2 || Math.min(...matches.map(Math.abs)) > p.cs.half + 1.15) return
  const left = Math.min(...matches),
    right = Math.max(...matches)
  if (right - left < 2.45 || right - left > 4.4) return
  return { left: Math.max(0, 1.41 - left - p.cs.half), right: Math.max(0, right + 1.41 - p.cs.half) }
}
export function fitTrackBeds(samples, grid) {
  if (!grid?.size) return
  const beds = samples.map((s) => trackBed(s, grid))
  if (!beds.some(Boolean)) return
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]
    if (p.cs.freeway || p.row?.tunnel || p.row?.bridge) continue
    let l = 0,
      r = 0
    for (let j = Math.max(0, i - 7); j <= Math.min(samples.length - 1, i + 7); j++) {
      if (!beds[j] || Math.cos(p.dir - samples[j].dir) < 0.91) continue
      const t = Math.max(0, 1 - Math.abs(j - i) / 7)
      const f = t * t * (3 - 2 * t)
      l = Math.max(l, beds[j].left * f)
      r = Math.max(r, beds[j].right * f)
    }
    // Keep driveX and driveZ fixed. Shift only the center of the widened
    // road surface, compensating the distance to the driving lane.
    p.bedShift = (r - l) * 0.5
    p.half += (l + r) * 0.5
    p.offset -= p.bedShift
  }
}
