import * as T from 'three'

// Rasterize land boundaries once per neighborhood. At street level a much
// denser mesh samples the DEM, including through slopes on either curb.
export function terrainPatch({ group, city, x, z, roadPoints, soil, concrete, plant, coastal }) {
  if (!city) return
  const canvas = document.createElement('canvas')
  const size = 1024,
    reach = city.tiled ? 1300 : 2350
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  g.setTransform(
    size / (reach * 2),
    0,
    0,
    size / (reach * 2),
    size / 2 - (x * size) / (reach * 2),
    size / 2 - (z * size) / (reach * 2),
  )
  const fill = (rows, color) => {
    g.fillStyle = color
    for (const ring of rows || []) {
      g.beginPath()
      for (const point of ring) g.lineTo(...point)
      g.fill()
    }
  }
  if (!city.land.length) {
    g.fillStyle = '#ff0000'
    g.fillRect(x - reach, z - reach, 2 * reach, 2 * reach)
  }
  fill(city.land, '#ff0000')
  fill(city.parks, '#ffff00')
  fill(city.woods, '#ffffff')
  fill(city.water, '#000000')
  fill(city.islands, '#ff0000')
  fill(city.piers, '#ff0000')
  const bits = g.getImageData(0, 0, size, size).data
  function type(a, b) {
    const i = Math.floor(((a - x + reach) * size) / (2 * reach)),
      j = Math.floor(((b - z + reach) * size) / (2 * reach))
    const k = (i + j * size) * 4
    return !bits[k] ? 0 : bits[k + 2] ? 3 : bits[k + 1] ? 2 : 1
  }
  // Use separate 2.5 m cells near the driver to grade the land below the
  // actual roadbed. A broad flyover must not drag the street below it up.
  const grid = new Map(),
    key = (u, v) => Math.floor(u / 20) * 65536 + Math.floor(v / 20)
  for (const p of roadPoints) {
    const k = key(p.x, p.z)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(p)
  }
  function closest(a, b) {
    const k = key(a, b)
    let best = 1e5,
      hit
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const rows = grid.get(k + i * 65536 + j)
        if (!rows) continue
        for (const p of rows) {
          const d = (a - p.x) ** 2 + (b - p.z) ** 2
          if (d < best) {
            best = d
            hit = p
          }
        }
      }
    return hit
  }
  const intervals = [0]
  while (intervals.at(-1) < reach) {
    const n = intervals.at(-1)
    intervals.push(n + (n < 137 ? 2.5 : n < 350 ? 6 : n < 840 ? 16 : 42))
  }
  const axis = [
    ...intervals
      .slice(1)
      .reverse()
      .map((a) => -a),
    ...intervals,
  ]
  const pos = [],
    uv = [],
    colors = [],
    index = []

  for (const b of axis)
    for (const a of axis) {
      const u = x + a,
        v = z + b,
        kind = type(u, v)
      const ground = city.ground(u, v)
      let y = ground - 0.32
      if (!kind) y = ground < 2 ? Math.min(-3, ground - 0.65) : ground - 0.65
      // The mapped connector provides its own tunnel shell and island mesh.
      if (coastal && city.id === 'us/san-francisco') {
        const [lat, lon] = city.unproject(u, v)
        if (lat >= 37.805 && lat <= 37.834 && lon >= -122.381 && lon <= -122.356) y = -5
      }
      if (Math.abs(a) < 480 && Math.abs(b) < 480) {
        const p = closest(u, v)
        if (p && !p.bay) {
          const off = Math.abs((u - p.x) * p.dx + (v - p.z) * p.dz)
          const along = (u - p.x) * p.dz - (v - p.z) * p.dx
          if (off < p.half + 13 && Math.abs(along) < 8) {
            const target = p.y + along * p.grade - 0.24
            if (y > target)
              y = target + (y - target) * T.MathUtils.smoothstep(off, p.half + 2, p.half + 13)
          }
        }
      }
      pos.push(u, y, v)
      uv.push(u / 6, v / 6)
      if (kind === 1) colors.push(0.74, 0.7, 0.64)
      else colors.push(0.17, 0.35, 0.085)
      const k = pos.length / 3 - 1
      if (k >= axis.length && k % axis.length)
        index.push(k - axis.length - 1, k - 1, k, k - axis.length - 1, k, k - axis.length)
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, city.aerial?.material || (city.buildings.length ? concrete : soil))
  // Keep geometry resident if an aerial image arrives after the mesh.
  // Only the material and its coordinate attributes need to be updated.
  function applyPhoto(aerial) {
    const { position, uv, color } = geo.attributes
    const { radius, x = 0, z = 0 } = aerial
    for (let i = 0; i < position.count; i++) {
      uv.setXY(
        i,
        0.5 + (position.getX(i) - x) / (2 * radius),
        0.5 - (position.getZ(i) - z) / (2 * radius),
      )
      color.setXYZ(i, 0.91, 0.9, 0.88)
    }
    color.needsUpdate = uv.needsUpdate = true
    mesh.material = aerial.material
  }
  if (city.aerial) applyPhoto(city.aerial)
  mesh.receiveShadow = true
  group.add(mesh)
  if (city.tiled && city.woods.length) {
    // Populate only mapped forest polygons, using stable world positions.
    for (let a = Math.floor((x - 340) / 9); a < (x + 340) / 9; a++)
      for (let b = Math.floor((z - 340) / 9); b < (z + 340) / 9; b++) {
        const u = a * 9 + 4 * Math.cos(b + 7 * a),
          v = b * 9 + 4 * Math.sin(a * 7 - b)
        if (type(u, v) !== 3) continue
        const p = closest(u, v)
        if (p && Math.hypot(p.x - u, p.z - v) < p.half + 3) continue
        plant(u, v, 9 + Math.sin(a + b * 8) * 5)
      }
  }
  return applyPhoto
}
