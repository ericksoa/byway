import { monumentCenter, unionSquare } from './union-square.js'
import * as T from 'three'
import { Batch } from './batch.js'

// Union Square. All heights are above plaza level, with the same terrain
// placement and clearance check as the other OpenCities landmarks. This
// interpretation of the 1903 work uses no photographic textures or text.
export function deweyMonument(city, group) {
  unionSquare(city, group)
  const [x, z] = monumentCenter(city)
  const batch = new Batch()
  const granite = [0.64, 0.62, 0.58],
    shadow = [0.37, 0.35, 0.33],
    bronze = [0.057, 0.149, 0.118]
  function add(g, color) {
    g.translate(x, 0, z)
    const p = new T.Vector3()
    for (let i = 0; i < g.index.count; i++) {
      p.fromBufferAttribute(g.attributes.position, g.index.getX(i))
      batch.vertex([p.x, p.y, p.z], 0, 0, color)
    }
    g.dispose()
  }
  // The base follows the Powell grid. Overshoot slightly below the ground
  // so its uphill and downhill corners both rest on the terrain.
  for (const [w, y, h] of [
    [5.7, -0.5, 0.69],
    [5, 0.19, 0.16],
    [3.15, 0.35, 0.22],
    [2.81, 0.57, 3.22],
    [2.94, 3.79, 0.17],
    [2.58, 3.96, 0.22],
  ]) {
    add(new T.BoxGeometry(w, h, w).rotateY(0.16).translate(0, y + h / 2, 0), granite)
  }
  function round(y, h, b, t = b, c = granite) {
    add(new T.CylinderGeometry(t, b, h, 24).translate(0, y + h / 2, 0), c)
  }
  round(4.18, 0.23, 1.31, 1.21)
  round(4.41, 0.16, 1.04, 0.94)
  // Narrow joints separate the six gently tapering stone drums.
  for (let i = 0; i < 6; i++) {
    const y = 4.57 + i * 3.1,
      r = 0.91 - i * 0.023
    round(y, 0.025, r, r, shadow)
    round(y + 0.025, 3.075, r, r - 0.023)
  }
  round(23.17, 0.17, 0.8, 0.94)
  round(23.34, 1.46, 0.86, 1.36)
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6
    add(new T.TorusGeometry(0.215, 0.085, 6, 12).translate(0, 24.61, 1.34).rotateY(a), granite)
    add(
      new T.SphereGeometry(1, 8, 5)
        .scale(0.13, 0.55, 0.15)
        .rotateX(0.3)
        .translate(0, 24.04, 1.12)
        .rotateY(a),
      granite,
    )
  }
  add(new T.BoxGeometry(2.69, 0.17, 2.69).rotateY(0.16).translate(0, 24.88, 0), granite)
  round(24.965, 0.595, 0.71, 0.42)
  add(new T.SphereGeometry(0.19, 10, 8).translate(0, 25.72, 0), bronze)

  // Aitken's Victory, identified in silhouette by the wreath and trident.
  const up = new T.Vector3(0, 1, 0)
  function segment(a, b, r, t = r) {
    const start = new T.Vector3(...a),
      delta = new T.Vector3(...b).sub(start)
    const g = new T.CylinderGeometry(t, r, delta.length(), 8)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, delta.clone().normalize()))
    add(g.translate(...start.addScaledVector(delta, 0.5).toArray()), bronze)
  }
  segment([0, 25.88, 0], [0, 26.5, 0], 0.058, 0.13)
  segment([-0.35, 26.05, 0], [0, 26.7, 0], 0.057, 0.14)
  segment([-0.19, 26.35, -0.13], [0, 27.34, 0], 0.33, 0.15)
  segment([0, 27.34, 0], [0, 27.73, 0], 0.15, 0.24)
  add(new T.SphereGeometry(0.14, 10, 6).scale(1, 1.3, 1).translate(0, 27.86, 0), bronze)
  segment([-0.1, 27.65, 0], [-0.49, 27.5, 0], 0.093, 0.066)
  segment([-0.49, 27.5, 0], [-0.79, 27.78, 0], 0.066, 0.042)
  add(new T.TorusGeometry(0.21, 0.037, 6, 14).translate(-0.84, 27.96, 0), bronze)
  segment([0.14, 27.64, 0], [0.23, 28.33, 0], 0.085, 0.045)
  segment([0.94, 27.14, 0], [0.12, 28.51, 0], 0.025)
  for (const dx of [-0.095, 0, 0.095]) {
    segment([0.12, 28.51, 0], [0.12 + dx, 28.53 + dx * 0.6, 0], 0.018)
    segment([0.12 + dx, 28.53 + dx * 0.6, 0], [dx, 28.73 + dx * 0.6, 0], 0.019, 0.009)
  }
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.68,
    side: T.DoubleSide,
  })
  const mesh = batch.draw(group, material, true)
  mesh.name = 'Dewey Monument · Union Square'
}
