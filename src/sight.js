import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const names = {
  transamerica: 'Transamerica Pyramid',
  'de-young': 'de Young Museum',
  'city-hall': 'City Hall',
  'conservatory-of-flowers': 'Conservatory of Flowers',
  alcatraz: 'Alcatraz Island',
  'dewey-monument': 'Dewey Monument',
  'union-square': 'Union Square',
}
const range = { landmark: 2500, bridge: 2500, business: 75, rail: 32 }
const weight = { landmark: 1.25, bridge: 1.35, business: 1, rail: 0.65 }

// Take points on actual faces, never in the empty space inside a bounding
// box. Retain the largest triangle per cell so tiny details don't crowd out
// different floors, sides or ends of a long structure.
const surfaces = new WeakMap()
function faceSamples(mesh, kind) {
  if (surfaces.has(mesh)) return surfaces.get(mesh)
  const { geometry: g } = mesh
  const { position, uv } = g.attributes
  const { index } = g
  if (!g.boundingBox) g.computeBoundingBox()
  const { min } = g.boundingBox
  const step = g.boundingBox
    .getSize(new T.Vector3())
    .divide(new T.Vector3(4, 6, 4))
    .addScalar(0.001)
  if (kind === 'bridge') step.set(35, 20, 35)
  if (kind === 'rail') step.set(2, 2, 2)
  if (kind === 'paving') step.set(3, 3, 3)
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    center = new T.Vector3()
  const cells = new Map()
  const count = index?.count ?? position.count
  for (let i = 0; i < count; i += 3) {
    // embedTracks writes lateral offset in metres to u. Only the cable
    // slot occupies the central 43 mm. Streetcar running rails never do.
    if (
      kind === 'rail' &&
      (Math.abs(uv.getX(i)) > 0.022 ||
        Math.abs(uv.getX(i + 1)) > 0.022 ||
        Math.abs(uv.getX(i + 2)) > 0.022)
    )
      continue
    a.fromBufferAttribute(position, index ? index.getX(i) : i)
    b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1)
    c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2)
    center
      .copy(a)
      .add(b)
      .add(c)
      .multiplyScalar(1 / 3)
    const area = b.sub(a).cross(c.sub(a)).lengthSq()
    if (!area) continue
    const id =
      Math.floor((center.x - min.x) / step.x) +
      2048 * (Math.floor((center.y - min.y) / step.y) + 2048 * Math.floor((center.z - min.z) / step.z))
    if ((cells.get(id)?.area ?? 0) < area) cells.set(id, { area, p: center.clone() })
  }
  mesh.updateWorldMatrix(true, false)
  const samples = Array.from(cells.values(), ({ p }) => p.applyMatrix4(mesh.matrixWorld).toArray())
  surfaces.set(mesh, samples)
  return samples
}

function gateSamples(mesh) {
  if (surfaces.has(mesh)) return surfaces.get(mesh)
  mesh.updateWorldMatrix(true, false)
  const matrix = new T.Matrix4(),
    p = new T.Vector3()
  const samples = []
  const panels = new Set()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    // Sample both approaches to the portal and the outside of each
    // tower leg. Exclude the thin trim, lane paint and lamp fixtures.
    const m = matrix.elements
    // The tower can pass over the camera while the orange sidewalk rails
    // are still in view. Keep one inward face per 15 m on each side.
    if (m[10] > 3 && m[0] < 0.2 && m[5] > 0.1 && m[5] < 0.15) {
      const side = Math.sign(m[12])
      const panel = 2 * Math.floor(m[14] / 15) + (side > 0 ? 1 : 0)
      if (!panels.has(panel)) {
        panels.add(panel)
        samples.push(
          p
            .set(-side * 0.5, 0, 0)
            .applyMatrix4(matrix)
            .applyMatrix4(mesh.matrixWorld)
            .toArray(),
        )
      }
      continue
    }
    if (m[5] < 4 || m[0] < 2 || m[10] < 3 || m[13] < 70) continue
    matrix.premultiply(mesh.matrixWorld)
    for (const [x, z] of [
      [0.5, 0],
      [-0.5, 0],
      [0, 0.5],
      [0, -0.5],
    ])
      samples.push(p.set(x, 0, z).applyMatrix4(matrix).toArray())
  }
  surfaces.set(mesh, samples)
  return samples
}

function shopTarget({ id, name, address, category, location, nx, nz, sign }) {
  const { center, width, height } = sign
  const [x, y, z] = center
  const samples = [center]
  for (const u of [-0.38, 0.38])
    for (const v of [-0.32, 0.32]) samples.push([x + nz * u * width, y + v * height, z - nx * u * width])
  return {
    key: id,
    name,
    kind: 'business',
    point: location,
    category,
    address: address || undefined,
    normal: [nx, nz],
    samples,
  }
}

export function sightTargets({ scene, landmarksGroup, urban, road, brick, frontages, unproject }) {
  const targets = []
  function add(key, name, kind, samples, address) {
    if (!samples.length) return
    const bounds = new T.Box3(),
      p = new T.Vector3()
    for (const sample of samples) bounds.expandByPoint(p.fromArray(sample))
    const { x, z } = bounds.getCenter(p)
    const point = unproject(x, z).reverse()
    targets.push({ key, name, kind, point, samples, address })
  }
  for (const mesh of landmarksGroup.children[0]?.children ?? []) {
    if (!mesh.visible || !mesh.name) continue
    const key = mesh.name.split(' · ')[0].toLowerCase().replaceAll(' ', '-')
    const name = names[key] || mesh.name.replaceAll('-', ' ').replace(/(^| )\w/g, (c) => c.toUpperCase())
    add(key, name, 'landmark', faceSamples(mesh, 'landmark'))
  }
  const gate = landmarksGroup.getObjectByName('Golden Gate · towers and roadway')
  if (gate) add('golden-gate', gate.parent.name, 'bridge', gateSamples(gate))
  const bay = scene.children.find((m) => m.name === 'San Francisco–Oakland Bay Bridge')
  if (bay)
    add('bay-bridge', bay.name, 'bridge', faceSamples(bay.getObjectByName('Structural steel'), 'bridge'))
  const tracks = road.getObjectByName('Mapped street rails')
  if (tracks) add('cable-track', 'Cable car tracks', 'rail', faceSamples(tracks, 'rail'))
  // Only crookedStreet emits the brick road mesh, for the interior of
  // OSM way 402111597. Nearby buildings may share the same material.
  const turns = brick && road.children.find((mesh) => mesh.material === brick)
  if (turns) add('lombard', 'Lombard Street', 'landmark', faceSamples(turns, 'paving'))
  const hotel = urban.getObjectByName('store:/landmarks/st-francis-upper.jpg')
  if (hotel) {
    const record = frontages.find((r) => r.id === 'w332378158')
    const arcade = urban.getObjectByName('store:/landmarks/st-francis-arcade.jpg')
    add(
      'st-francis',
      'The Westin St. Francis',
      'landmark',
      [...faceSamples(hotel, 'landmark'), ...(arcade ? faceSamples(arcade, 'landmark') : [])],
      record?.address,
    )
  }
  for (const r of frontages) {
    if (
      r.sign &&
      r.name &&
      /^(?:[nwr]\d+|overture:[a-f0-9-]{36})$/.test(r.id) &&
      !(hotel && r.id === 'w332378158')
    )
      targets.push(shopTarget(r))
  }
  return targets
}

// Read the camera once, and use a single batched depth query for all
// eligible points. Keep the projected bounds of *visible* samples only.
export function visibleSights(targets, camera, depthTest) {
  camera.updateWorldMatrix(true, false)
  const eye = new T.Vector3().setFromMatrixPosition(camera.matrixWorld)
  const p = new T.Vector3()
  const pending = [],
    probes = []
  for (const target of targets) {
    const { samples, normal, kind } = target
    if (normal) {
      const dx = eye.x - samples[0][0],
        dz = eye.z - samples[0][2]
      if (normal[0] * dx + normal[1] * dz <= 0.15 * Math.hypot(dx, dz)) continue
    }
    const start = probes.length
    for (const sample of samples) {
      p.fromArray(sample)
      const distanceSq = eye.distanceToSquared(p)
      if (distanceSq > range[kind] ** 2) continue
      p.applyMatrix4(camera.matrixWorldInverse)
      const depth = -p.z
      if (depth <= camera.near || depth >= camera.far) continue
      p.applyMatrix4(camera.projectionMatrix)
      if (Math.abs(p.x) >= 1 || Math.abs(p.y) >= 1) continue
      probes.push({ x: 0.5 + p.x * 0.5, y: 0.5 - p.y * 0.5, depth, distanceM: Math.sqrt(distanceSq) })
    }
    if (probes.length - start < 2) probes.length = start
    else pending.push({ target, start, end: probes.length })
  }
  if (!pending.length) return []
  const hits = depthTest(probes)
  const rows = []
  for (const { target, start, end } of pending) {
    let n = 0,
      x = 0,
      y = 0,
      left = 1,
      right = 0,
      top = 1,
      bottom = 0,
      distanceM = Infinity
    for (let i = start; i < end; i++) {
      if (!hits[i]) continue
      const probe = probes[i]
      left = Math.min(left, probe.x)
      right = Math.max(right, probe.x)
      top = Math.min(top, probe.y)
      bottom = Math.max(bottom, probe.y)
      distanceM = Math.min(distanceM, probe.distanceM)
      x += probe.x
      y += probe.y
      n++
    }
    const extent = Math.max((right - left) * camera.aspect, bottom - top)
    if (n < 2 || extent < 0.012) continue
    x /= n
    y /= n
    const { samples, normal, ...identity } = target
    // A wide storefront in the middle of the image should win over
    // upper floors of a taller building visible behind it.
    const centeredSign =
      target.kind === 'business' && extent > 0.1 && Math.abs(x - 0.5) < 0.23 && Math.abs(y - 0.5) < 0.23
    const score =
      (centeredSign ? 1.5 : 1) *
      (1 - 0.7 * Math.abs(x - 0.5)) *
      (1 + Math.min(1, extent * (centeredSign ? 8 : 4))) *
      (1 - (0.5 * distanceM) / range[target.kind]) *
      weight[target.kind]
    rows.push({ ...identity, x, y, distanceM, score })
  }
  return rows.sort((a, b) => b.score - a.score)
}

// No extra scene render for the photographic modes. Compare the measured
// and expected surface depths in metres. Neighbouring pixels accommodate
// subpixel motion along a sloping road or a thin detail at a silhouette.
const fragmentShader = `
uniform sampler2D depthMap, probes;
uniform vec2 clip;
void main() {
  vec3 probe = texelFetch(probes,ivec2(gl_FragCoord.xy),0).xyz;
  ivec2 size = textureSize(depthMap,0);
  ivec2 pixel = ivec2(probe.xy * vec2(size));
  gl_FragColor = vec4(0.);
  for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) {
    ivec2 p = clamp(pixel+ivec2(x,y),ivec2(0),size-1);
    float raw = texelFetch(depthMap,p,0).r;
    float z = clip.x*clip.y/(clip.y-raw*(clip.y-clip.x));
    if(raw<1. && abs(z-probe.z)<=.10+.004*probe.z) {
      gl_FragColor = vec4(1.);
      return;
    }
  }
}
`
export function sightDepth(renderer, scene, camera, cameraFx) {
  const width = 1024
  const probes = new T.DataTexture(new Float32Array(width * 4), width, 1, T.RGBAFormat, T.FloatType)
  const hits = new T.WebGLRenderTarget(width, 1, { depthBuffer: false })
  const pixels = new Uint8Array(width * 4)
  const uniforms = {
    depthMap: { value: null },
    probes: { value: probes },
    clip: { value: new T.Vector2(camera.near, camera.far) },
  }
  const quad = new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader,
    }),
  )
  let fallback, opaque
  // Performance mode draws to the window. A question needs a separate
  // depth pass, but never the cost of recompiling every lighting shader.
  function captureDepth() {
    fallback ??= new T.WebGLRenderTarget(1, 1, { depthTexture: new T.DepthTexture(1, 1) })
    opaque ??= new T.MeshDepthMaterial({ side: T.DoubleSide })
    const scale = Math.min(1, 960 / renderer.domElement.width)
    fallback.setSize(
      Math.ceil(renderer.domElement.width * scale),
      Math.ceil(renderer.domElement.height * scale),
    )
    const materials = new Map(),
      cutouts = new Map()
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(fallback)
    try {
      scene.traverseVisible((mesh) => {
        const m = mesh.material
        if (!mesh.isMesh || !m.visible || !m.depthWrite) return
        materials.set(mesh, m)
        if (m.alphaTest && m.map && !cutouts.has(m))
          cutouts.set(m, new T.MeshDepthMaterial({ map: m.map, alphaTest: m.alphaTest, side: m.side }))
        mesh.material = mesh.customDepthMaterial ?? cutouts.get(m) ?? opaque
      })
      renderer.render(scene, camera)
    } finally {
      for (const [mesh, m] of materials) mesh.material = m
      for (const m of cutouts.values()) m.dispose()
    }
  }
  return {
    test(points) {
      const previous = renderer.getRenderTarget()
      const shadows = renderer.shadowMap.autoUpdate
      const seen = new Uint8Array(points.length)
      try {
        if (!cameraFx) captureDepth()
        uniforms.depthMap.value = (cameraFx ?? fallback).depthTexture
        renderer.setRenderTarget(hits)
        for (let i = 0; i < points.length; i += width) {
          const n = Math.min(width, points.length - i)
          for (let j = 0; j < n; j++) {
            const { x, y, depth } = points[i + j]
            probes.image.data.set([x, 1 - y, depth], j * 4)
          }
          probes.needsUpdate = true
          quad.render(renderer)
          renderer.readRenderTargetPixels(hits, 0, 0, n, 1, pixels)
          for (let j = 0; j < n; j++) seen[i + j] = pixels[4 * j]
        }
        return seen
      } finally {
        renderer.setRenderTarget(previous)
        renderer.shadowMap.autoUpdate = shadows
      }
    },
    dispose() {
      quad.dispose()
      quad.material.dispose()
      probes.dispose()
      hits.dispose()
      fallback?.dispose()
      opaque?.dispose()
    },
  }
}
