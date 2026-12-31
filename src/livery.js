import * as T from 'three'
import { profiles } from './car.js'
import { campaignFor, campaignTexture } from './campaigns.js'

// Lay out small runs of vinyl on the curved, pressed panels of the van.
// Use the same axle extension as vehicleBody(). The door seals, plate,
// tracks and lamp lenses remain uncovered.
const mix = (a, b, t) => a + (b - a) * t
const bow = (t) => 4 * t * (1 - t)
const van = profiles.van
function reach(z) {
  const extent = z < 0 ? 1.36 : 1.38
  return z + (van.length - 1) * Math.sign(z) * Math.min(Math.abs(z) * 1.5, extent)
}
function height(z) {
  if (z < 0.7) return mix(0.913, 0.978, (z + 1.08) / 1.78)
  if (z < 1.65) return mix(0.978, 1.041, (z - 0.7) / 0.95)
  if (z < 1.99) return mix(1.041, 1.043, (z - 1.65) / 0.34)
  return mix(1.043, 1.005, (z - 1.99) / 0.19)
}
function cabin(side, u, v, film = 0) {
  const z = mix(mix(-1.56, 2.154, u), mix(-0.73, 2.105, u), v)
  const w = mix(0.852 - 0.015 * u, 0.798 + 0.024 * bow(u), v) + 0.018 * bow(v)
  return [side * (w + film) * van.width, mix(height(z), 2.071 + 0.018 * bow(u), v), reach(z)]
}
function tail(u, v) {
  const [x, y, z] = cabin(1, 1, v)
  return [
    x * (2 * u - 1),
    y + mix(0.043, 0.06, v) * bow(u) + 0.029,
    z + mix(0.008, 0.012, v) * bow(u) + 0.032,
  ]
}

export function wrapGeometry() {
  const points = [],
    uv = [],
    index = []
  function patch(n, m, point, coords) {
    const start = points.length / 3
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const u = i / n,
          v = j / m
        points.push(...point(u, v))
        uv.push(...coords(u, v))
        if (!i || !j) continue
        const d = start + j * (n + 1) + i
        index.push(d - n - 2, d - n - 1, d, d, d - 1, d - n - 2)
      }
  }
  for (const side of [-1, 1]) {
    const panel = (u, v) => cabin(side, 0.382 + 0.536 * (side > 0 ? 1 - u : u), 0.137 + 0.592 * v, 0.017)
    // Project onto the van's longitudinal axis so the typography stays
    // upright even at the sloping forward edge of the cargo panel.
    const start = panel(0, side < 0 ? 1 : 0)[2]
    const span = panel(1, 0)[2] - start
    patch(24, 8, panel, (u, v) => {
      const t = (panel(u, v)[2] - start) / span
      return [T.MathUtils.clamp(t, 0.001, 0.999), 0.503 + 0.494 * v]
    })
    // Carry the campaign color over the narrow border around the recess.
    for (const [low, high] of [
      [0.012, 0.102],
      [0.763, 0.925],
    ]) {
      patch(
        18,
        2,
        (u, v) => cabin(side, 0.362 + 0.568 * u, mix(low, high, v), 0.006),
        (u, v) => [0.002 + u * 0.01, 0.01 + 0.08 * v],
      )
    }
  }
  for (const side of [-1, 1]) {
    // The center door gap is real geometry, not a painted black rule.
    const left = side < 0 ? 0.093 : 0.509
    const right = side < 0 ? 0.491 : 0.907
    patch(
      12,
      6,
      (u, v) => tail(mix(left, right, u), 0.122 + 0.657 * v),
      (u, v) => [side < 0 ? 0.001 + 0.491 * u : 0.508 + 0.491 * u, 0.003 + 0.494 * v],
    )
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

const colors = {
  cola: '#e40118',
  bigmac: '#bf111e',
  fries: '#bf111e',
  drive: '#fff9e9',
  coffee: '#00623e',
  chicken: '#fefcf4',
}
function materialFor(creative, changed) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 672
  const g = canvas.getContext('2d')
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 8
  const mat = new T.MeshStandardMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: 0xffffff,
    emissiveIntensity: 0.083,
    roughness: 0.38,
    metalness: 0.06,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute float visibility; varying float coverage;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ncoverage=visibility;',
      )
    shader.fragmentShader =
      'varying float coverage;\n' +
      shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        `
    #include <alphatest_fragment>
    if(coverage<.999 && coverage<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
  `,
      )
  }
  // Top half for the long sides, bottom half for a shorter two-door mark.
  const site = { id: creative }
  const item = campaignFor(site)
  g.fillStyle = colors[item.id]
  g.fillRect(0, 0, 1024, 672)
  const image = new Image()
  image.src = item.logo
  let disposed = false
  let art = campaignTexture(site, () => {
    if (disposed) return
    g.drawImage(art.image, 0, 0, 1024, 336)
    art.dispose()
    art = null
    texture.needsUpdate = true
    changed()
  })
  image
    .decode()
    .then(() => {
      if (disposed) return
      const pale = item.id === 'cola' || item.id === 'coffee'
      // Use 704x336 as the physical aspect of the two doors, then correct
      // for horizontal packing into the lower texture rectangle.
      g.save()
      g.translate(512, 504)
      g.scale(1024 / 704, 1)
      const scale = Math.min(633 / image.width, 293 / image.height)
      const width = image.width * scale,
        h = image.height * scale
      if (pale) g.filter = 'brightness(0) invert(1)'
      if (item.id === 'bigmac' || item.id === 'fries') {
        // Set the photographic marque to the left of the seam and leave
        // room for lettering on the right panel.
        g.drawImage(image, -275, -h / 2, width, h)
        g.fillStyle = '#fff5d2'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.font = '900 91px Arial'
        g.fillText(item.id === 'fries' ? 'Fries' : 'Big Mac', 166, 0, 297)
      } else g.drawImage(image, -width / 2, -h / 2, width, h)
      g.restore()
      texture.needsUpdate = true
      changed()
    })
    .catch(() => {})
  mat.addEventListener('dispose', () => {
    disposed = true
    art?.dispose()
    texture.dispose()
  })
  return mat
}

export function vanLivery(scene, changed = () => {}) {
  const group = new T.Group()
  group.name = 'Illustrative delivery graphics'
  scene.add(group)
  const batches = new Map()
  function batch(id) {
    if (batches.has(id)) return batches.get(id)
    const geo = wrapGeometry()
    geo.setAttribute(
      'visibility',
      new T.InstancedBufferAttribute(new Float32Array(21), 1).setUsage(T.DynamicDrawUsage),
    )
    const mat = materialFor(id, changed)
    const mesh = new T.InstancedMesh(geo, mat, 21)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.userData.campaign = campaignFor({ id })
    batches.set(id, mesh)
    group.add(mesh)
    return mesh
  }
  const euler = new T.Euler(0, 0, 0, 'YXZ'),
    pose = new T.Matrix4()
  return {
    group,
    update(cars, night) {
      for (const mesh of group.children) mesh.count = 0
      for (const car of cars) {
        if (car.kind !== 'van' || car.opacity <= 0.001) continue
        const id = car.livery ?? Math.abs(Math.imul(car.id, 31) + 3) % 6
        if (id < 0) continue
        const mesh = batch(id)
        if (mesh.count >= mesh.instanceMatrix.count) continue
        pose
          .makeRotationFromEuler(euler.set(car.pitch, -car.yaw, 0, 'YXZ'))
          .setPosition(car.x, car.y, car.z)
        mesh.setMatrixAt(mesh.count, pose)
        mesh.geometry.attributes.visibility.setX(mesh.count++, car.opacity)
      }
      for (const mesh of group.children) {
        mesh.visible = mesh.count > 0
        if (!mesh.visible) continue
        mesh.instanceMatrix.needsUpdate = true
        mesh.geometry.attributes.visibility.needsUpdate = true
        mesh.material.emissiveIntensity = 0.084 + night * 0.076
      }
    },
    dispose() {
      group.removeFromParent()
      for (const mesh of group.children) {
        mesh.dispose()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      batches.clear()
      group.clear()
    },
  }
}
