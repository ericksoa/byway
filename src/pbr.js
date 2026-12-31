import * as T from 'three'

// Window bounds in the original 627 × 627 facade bays and 1254 × 313 store
// bands. The glass, metal surrounds, and masonry share a single draw call.
function facadeZones(i, w, h) {
  const zones = new Uint8Array(w * h)
  const scale = w / (i < 4 ? 627 : 1254)
  function rect(left, top, right, bottom, value) {
    const x = Math.max(0, Math.round((left - 1) * scale))
    const x1 = Math.min(w, Math.round((right - 1) * scale))
    const y1 = Math.min(h, Math.round((bottom - 2) * scale))
    for (let y = Math.max(0, Math.round((top - 2) * scale)); y < y1; y++)
      zones.fill(value, y * w + x, y * w + x1)
  }
  function bay(l, t, r, b, panes = 1, crossbar = false) {
    const frame = i < 4 ? 4 : 8
    rect(l, t, r, b, 1)
    rect(l + frame, t + frame, r - frame, b - frame, 2)
    for (let n = 1; n < panes; n++) {
      const x = l + ((r - l) * n) / panes
      rect(x - frame / 2, t, x + frame / 2, b, 1)
    }
    if (crossbar) rect(l, (t + b) / 2 - 2, r, (t + b) / 2 + 2, 1)
  }
  if (i === 0) for (const y of [12, 139, 266, 394, 521]) bay(0, y, 627, y + 106, 5)
  if (i === 1)
    for (const y of [30, 170, 308, 462])
      for (const x of [72, 202, 325, 445, 569]) bay(x - 32, y, x + 32, y + 103, 2, true)
  if (i === 2)
    for (const y of [34, 168, 304, 448, 600])
      for (const x of [71, 194, 315, 434, 557]) bay(x - 41, y, x + 41, y + 95, 2, true)
  if (i === 3) for (const y of [32, 164, 298, 432, 565]) bay(0, y, 627, y + 95, 5)
  if (i === 4) {
    bay(25, 14, 450, 290, 3)
    bay(450, 15, 844, 294, 4)
    bay(844, 14, 1227, 290, 3)
    rect(527, 70, 768, 98, 1)
  }
  if (i === 5) {
    bay(62, 77, 473, 260, 3)
    bay(501, 74, 763, 297, 3)
    bay(817, 76, 1193, 259, 3)
    for (const [l, r] of [
      [50, 469],
      [500, 766],
      [819, 1210],
    ])
      rect(l, 21, r, 82, 3)
  }
  if (i === 6)
    for (const [l, r] of [
      [33, 393],
      [474, 790],
      [870, 1217],
    ]) {
      bay(l, 32, r, 82, 3)
      bay(l, 149, r, 296, 3)
      rect(l - 9, 79, r + 8, 154, 3)
    }
  if (i === 7) {
    bay(64, 18, 398, 308, 4)
    bay(479, 18, 787, 308, 4)
    bay(863, 18, 1190, 308, 4)
    rect(480, 89, 787, 98, 1)
  }
  if (i >= 8) {
    // Display atlas has three glazed shop bays per strip, with a recessed
    // entry door and different sill heights depending on the display.
    const ledge = [234, 291, 246, 226][i - 8]
    bay(60, 15, 476, ledge, 4)
    bay(521, 17, 732, 298, 2)
    bay(791, 14, 1198, ledge, 4)
  }
  return zones
}

// Convert the real albedo contrast to fine masonry relief only on opaque
// surfaces. Panes stay smooth, with dark recessed edges and warm lit interiors.
function facadeMaps(image, i) {
  const w = i < 4 ? 384 : 768,
    h = i < 4 ? 384 : 192
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  g.drawImage(image, 0, 0, w, h)
  const rgb = g.getImageData(0, 0, w, h).data
  const zones = facadeZones(i, w, h),
    height = new Float32Array(w * h)
  const normal = new Uint8ClampedArray(w * h * 4),
    arm = new Uint8ClampedArray(w * h * 4)
  for (let k = 0; k < zones.length; k++) {
    const j = k * 4,
      zone = zones[k],
      glass = zone === 2,
      frame = zone === 1
    const luma = (rgb[j] + 2 * rgb[j + 1] + rgb[j + 2]) / 1020
    height[k] = glass ? 0.03 : frame ? 0.24 : zone === 3 ? 0.66 : 0.44 + luma * 0.25
    arm[j] = glass ? 251 : frame ? 192 : 225 + luma * 27
    arm[j + 1] = glass ? 40 + luma * 20 : frame ? 115 - luma * 34 : 226 - luma * 41
    arm[j + 2] = frame ? 178 : 0
    arm[j + 3] = 255
    const lit = glass
      ? Math.max(0, Math.min(1, (rgb[j] - 76) / 130)) *
        Math.min(1, Math.max(0.04, (rgb[j] - rgb[j + 2]) / 54))
      : 0
    rgb[j] *= lit
    rgb[j + 1] *= lit
    rgb[j + 2] *= lit
  }
  for (let y = 0, k = 0; y < h; y++)
    for (let x = 0; x < w; x++, k++) {
      const dx = (height[k - (x ? 1 : 0)] - height[k + (x < w - 1 ? 1 : 0)]) * 2.9
      const dy = (height[k + (y < h - 1 ? w : 0)] - height[k - (y ? w : 0)]) * 2.9
      const z = 127 / Math.sqrt(dx * dx + dy * dy + 1)
      normal.set([128 + dx * z, 128 + dy * z, 128 + z, 255], 4 * k)
    }
  return [normal, arm, rgb].map((data, index) => {
    const map = new T.DataTexture(new Uint8Array(data.buffer), w, h)
    map.colorSpace = index === 2 ? T.SRGBColorSpace : T.NoColorSpace
    map.minFilter = T.LinearMipmapLinearFilter
    map.magFilter = T.LinearFilter
    map.generateMipmaps = true
    map.flipY = true
    map.needsUpdate = true
    return map
  })
}

// Poly Haven's ARM packing matches Three's red ambient occlusion, green
// roughness and blue metalness channels. All data maps use linear sampling.
export function upgradeMaterials({
  manager,
  asphalt,
  concrete,
  soil,
  trim,
  solid,
  pavementInk,
  walls,
  changed,
}) {
  const loader = new T.TextureLoader(manager)
  const textures = new Set(),
    undo = []
  let active = true
  function own(map, repeat = 1) {
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.anisotropy = 12
    map.repeat.setScalar(repeat)
    textures.add(map)
    return map
  }
  function update(material, props) {
    const saved = Object.fromEntries(Object.keys(props).map((k) => [k, material[k]]))
    undo.push(() => {
      Object.assign(material, saved)
      material.needsUpdate = true
    })
    Object.assign(material, props)
    material.needsUpdate = true
  }
  function maps(normalMap, arm, strength, roughness, metalness = 0) {
    return {
      normalMap,
      normalScale: new T.Vector2(strength, strength),
      bumpMap: null,
      roughness,
      roughnessMap: arm,
      metalness,
      metalnessMap: metalness ? arm : null,
      aoMap: arm,
      aoMapIntensity: 0.68,
    }
  }
  async function surface(material, name, normalExt, armExt, repeat, strength, roughness, metalness) {
    const load = async (file) => {
      const map = await loader.loadAsync('/surface/' + name + '_' + file)
      if (!active) {
        map.dispose()
        return
      }
      return own(map, repeat)
    }
    const [normal, arm] = await Promise.all([load('nor_gl.' + normalExt), load('arm.' + armExt)])
    if (!active) return
    if (material.map) {
      const prev = material.map.repeat.clone()
      undo.push(() => material.map.repeat.copy(prev))
      material.map.repeat.setScalar(repeat)
    }
    update(material, maps(normal, arm, strength, roughness, metalness))
    if (material === concrete) update(solid, maps(normal, arm, 0.34, 1))
  }
  // A road UV unit spans six meters. Match the photographed tile sizes in
  // world units, keeping albedo, normals, and roughness exactly registered.
  const jobs = [
    surface(asphalt, 'asphalt_02', 'webp', 'webp', 1.54, 0.8, 0.66),
    surface(pavementInk, 'asphalt_04', 'webp', 'webp', 1.49, 0.32, 0.58),
    surface(concrete, 'concrete_pavement_02', 'webp', 'webp', 3.33, 0.64, 0.96),
    surface(soil, 'forest_ground_04', 'webp', 'webp', 1.9, 0.89, 1),
    surface(trim, 'metal_plate_02', 'jpg', 'webp', 3, 0.55, 0.76, 0.84),
  ]
  Promise.allSettled(jobs).then(() => {
    if (active) changed()
  })

  walls.forEach((wall, i) => {
    const base = wall.map
    const previous = base.onUpdate
    // The simulation uploads an empty canvas first, then the cropped photo.
    // Build the masks exactly once, when this wall's real texture is ready.
    function ready() {
      if (!active || base.image.width < 500) return
      base.onUpdate = previous
      const [normal, arm, emission] = facadeMaps(base.image, i).map((t) => own(t))
      update(wall, {
        ...maps(normal, arm, 0.8, 1, 1),
        emissiveMap: emission,
        emissiveIntensity: i >= 4 ? 0.68 : 0.43,
      })
      changed()
    }
    base.onUpdate = (texture) => {
      previous?.(texture)
      queueMicrotask(ready)
    }
    undo.push(() => {
      base.onUpdate = previous
    })
    ready()
  })
  return () => {
    active = false
    for (const restore of undo.reverse()) restore()
    for (const map of textures) map.dispose()
  }
}
