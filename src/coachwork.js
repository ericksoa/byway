import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// Project trim onto the actual rear deck of the CC BY 4.0 concept body.
// X is across the car, Y is up, and the driver faces negative Z.
export function rearTrim(root, shell) {
  const panel = shell.children.find((m) => m.name === 'Paint 1 Carmine')
  if (!panel) return
  const cast = new T.Raycaster(),
    start = new T.Vector3(),
    forward = new T.Vector3(0, 0, -1)
  const mats = new Map()
  const dark = new T.MeshStandardMaterial({
    color: 0x101419,
    metalness: 0.31,
    roughness: 0.47,
    side: T.DoubleSide,
  })
  const carbon = new T.MeshStandardMaterial({
    color: 0x1a1c20,
    roughness: 0.35,
    metalness: 0.58,
    side: T.DoubleSide,
  })
  const exhaust = new T.MeshBasicMaterial({ color: 0x0b0908 })
  const alloy = new T.MeshStandardMaterial({
    color: 0x929798,
    roughness: 0.25,
    metalness: 0.83,
    side: T.DoubleSide,
  })
  const strip = new T.MeshStandardMaterial({
    color: 0x830407,
    roughness: 0.15,
    emissive: 0xff1105,
    emissiveIntensity: 1,
    side: T.DoubleSide,
  })
  function piece(g, m) {
    if (!mats.has(m)) mats.set(m, [])
    // Trim is small and static, so use one draw per finish.
    const geometry = g.index ? g.toNonIndexed() : g
    if (geometry !== g) g.dispose()
    mats.get(m).push(geometry)
  }
  function surface(x, y, lift) {
    cast.set(start.set(x, y, 2.22), forward)
    const hit = cast.intersectObject(panel, false)[0]
    return new T.Vector3(x, y, (hit?.point.z ?? 1.85) + lift)
  }
  function rail(l, r, y, h, lift, m, curve = 0) {
    const n = Math.max(4, Math.ceil((r - l) * 17))
    const geo = new T.PlaneGeometry(1, 1, n, 2)
    const position = geo.attributes.position
    for (let i = 0; i < position.count; i++) {
      const x = T.MathUtils.lerp(l, r, position.getX(i) + 0.5)
      const p = surface(x, y + position.getY(i) * h + curve * x * x, lift)
      position.setXYZ(i, p.x, p.y, p.z)
    }
    geo.computeVertexNormals()
    piece(geo, m)
  }
  const block = (x, y, z, w, h, d, r, m) =>
    piece(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), m)
  // Continuous dark lamp housing and two levels of red light guides.
  rail(-0.98, 0.98, 0.692, 0.133, 0.012, dark, 0.052)
  rail(-0.98, 0.98, 0.62, 0.009, 0.009, carbon, 0.052)
  rail(-0.966, 0.966, 0.726, 0.016, 0.021, strip, 0.052)
  for (const sign of [-1, 1]) {
    const side = (lo, hi) => (sign > 0 ? [lo, hi] : [-hi, -lo])
    rail(...side(0.45, 0.96), 0.681, 0.028, 0.021, strip, 0.052)
    for (let j = 0; j < 12; j++)
      rail(...side(0.47 + 0.04 * j, 0.494 + 0.04 * j), 0.651, 0.013, 0.021, strip, 0.052)
    // Lower intake louvres and the recessed exhaust outlets.
    rail(...side(0.59, 0.925), 0.501, 0.111, 0.008, dark, 0.03)
    for (let j = 0; j < 4; j++)
      rail(...side(0.607, 0.912), 0.462 + j * 0.024, 0.009, 0.016, carbon, 0.03)
    block(0.823 * sign, 0.31, 1.868, 0.17, 0.022, 0.037, 0.01, strip)
    for (let j = 0; j < 2; j++) {
      const x = (0.546 + j * 0.138) * sign
      const z = 1.917 - j * 0.011
      piece(
        new T.CylinderGeometry(0.067, 0.069, 0.14, 24, true)
          .rotateX(Math.PI / 2)
          .translate(x, 0.228, z - 0.057),
        alloy,
      )
      piece(new T.CircleGeometry(0.058, 24).translate(x, 0.228, z + 0.014), exhaust)
      piece(new T.RingGeometry(0.058, 0.067, 24).translate(x, 0.228, z + 0.014), alloy)
    }
    for (let j = 0; j < 3; j++)
      block(sign * (0.199 + 0.126 * j), 0.218, 1.888, 0.019, 0.147, 0.217, 0.008, carbon)
    block(sign * 0.702, 0.885, 1.786, 0.036, 0.15, 0.144, 0.01, carbon)
  }
  block(0, 0.954, 1.805, 1.85, 0.038, 0.222, 0.017, carbon)
  block(0, 0.976, 1.9, 1.85, 0.032, 0.032, 0.014, dark)
  // A fictional plate avoids assigning a real registration to a driver.
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 384
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f9f7e7'
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#a51919'
  ctx.font = 'italic bold 67px Georgia'
  ctx.fillText('Byway', 384, 81)
  ctx.fillStyle = '#112b48'
  ctx.font = 'bold 181px monospace'
  ctx.fillText('BYWAY', 384, 280, 660)
  ctx.font = 'bold 33px Arial'
  ctx.fillText('SCENIC DRIVE', 384, 347)
  for (const x of [88, 680])
    for (const y of [37, 347]) {
      ctx.beginPath()
      ctx.arc(x, y, 14, 0, Math.PI * 2)
      ctx.fill()
    }
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  const plate = new T.MeshStandardMaterial({
    map: tex,
    emissive: 0xffefdb,
    emissiveMap: tex,
    emissiveIntensity: 0.18,
    roughness: 0.44,
  })
  block(0, 0.478, 1.942, 0.383, 0.199, 0.044, 0.019, dark)
  piece(new T.PlaneGeometry(0.347, 0.17).translate(0, 0.478, 1.966), plate)
  let originalPlate
  for (const [m, items] of mats) {
    const mesh = new T.Mesh(mergeGeometries(items), m)
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    if (m === plate) originalPlate = mesh
    for (const item of items) item.dispose()
  }
  return {
    set(braking, night, regionalPlate = false) {
      // The standalone reconstructed video keeps its original generic plate.
      originalPlate.visible = !regionalPlate
      strip.emissiveIntensity = 0.93 + 1.4 * night + 4.9 * braking
      plate.emissiveIntensity = 0.14 + 0.43 * night
    },
    dispose() {
      tex.dispose()
      for (const m of mats.keys()) m.dispose()
    },
  }
}
