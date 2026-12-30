import * as T from 'three'

// Several scales of continuous ridged noise break up the skyline and create
// lit facets on distant slopes. These are scenic approximations outside city
// coverage and do not claim to reproduce the actual elevation of a summit.
export function makeRidges(coastal) {
  const hash = (i, j) => {
    const v = Math.sin(i * 51.547 + j * 13.157) * 55378.78
    return v - Math.floor(v)
  }
  const mix = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t)
  function noise(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y)
    return mix(
      mix(hash(i, j), hash(i + 1, j), x - i),
      mix(hash(i, j + 1), hash(i + 1, j + 1), x - i),
      y - j,
    )
  }
  const n = 560,
    depth = 62
  const geo = new T.BufferGeometry(),
    pts = [],
    colors = [],
    index = []
  for (let j = 0; j < depth; j++) {
    const r = 365 + j * 21
    for (let i = 0; i <= n; i++) {
      const angle = (2 * Math.PI * i) / n
      const x = r * Math.sin(angle),
        z = r * Math.cos(angle)
      let height = 0
      for (let scale = 390; scale > 6; scale *= 0.47)
        height += scale * Math.abs(noise(x / scale, z / scale) - 0.5) * 1.34
      const land = coastal ? T.MathUtils.smoothstep(Math.sin(angle), -0.62, 0.14) : 1
      const rise = (0.23 + (0.77 * j) / depth) * T.MathUtils.smoothstep(j, 0, 6) * land
      const y = rise * (height + 12) - 12
      pts.push(x, y, z)
      const rock = T.MathUtils.smoothstep(y, 39, 220)
      const tone = 0.5 + hash(i, j) * 0.32
      colors.push(
        tone * (0.021 + 0.107 * rock),
        tone * (0.048 + 0.08 * rock),
        tone * (0.062 + 0.092 * rock),
      )
      if (j && i) {
        const k = j * (n + 1) + i
        index.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
      }
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  return new T.Mesh(geo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
}
