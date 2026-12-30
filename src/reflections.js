import * as T from 'three'
import { Water } from 'three/addons/objects/Water.js'

// Generate a seamless tangent-space normal map from the derivatives of
// wind-driven waves. Integer spatial frequencies line up at the tile edges.
// Water samples this spectrum at four scales with independent time offsets.
function rippleNormals() {
  const size = 256,
    count = size * size
  const dx = new Float32Array(count),
    dz = new Float32Array(count)
  const cosine = Float32Array.from({ length: size }, (_, i) => Math.cos((i * 2 * Math.PI) / size))
  let seed = 773
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 64; i++) {
    const frequency = 3 * Math.pow(24, i / 64)
    const angle = (random() - 0.5) * 2.7
    const a = Math.round(frequency * Math.cos(angle)),
      b = Math.round(frequency * Math.sin(angle))
    const phase = Math.floor(random() * size)
    const slope = (0.016 * (0.65 + 0.7 * random())) / frequency
    for (let y = 0, k = 0; y < size; y++) {
      for (let x = 0; x < size; x++, k++) {
        const amplitude = cosine[(a * x + b * y + phase) & 255] * slope
        dx[k] += a * amplitude
        dz[k] += b * amplitude
      }
    }
  }
  const bytes = new Uint8Array(count * 4)
  for (let i = 0; i < count; i++) {
    const scale = 127.5 / Math.hypot(dx[i], dz[i], 1)
    bytes[4 * i] = Math.round(127.5 - dx[i] * scale)
    bytes[4 * i + 1] = Math.round(127.5 - dz[i] * scale)
    bytes[4 * i + 2] = Math.round(127.5 + scale)
    bytes[4 * i + 3] = 255
  }
  const texture = new T.DataTexture(bytes, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// One mirror camera and target serve the open sea and every lake polygon.
// A depth query from the last frame skips the extra scene pass when streets,
// buildings or land cover the entire water surface.
export function enableReflections({ scene, ground, waterGroup, sun, renderer }) {
  const normals = rippleNormals()
  const size = renderer.domElement.width >= 1400 ? 768 : 512
  const sea = new Water(ground.geometry, {
    textureWidth: size,
    textureHeight: 512,
    waterNormals: normals,
    waterColor: 0x134351,
    fog: true,
    side: T.DoubleSide,
  })
  const uniforms = sea.material.uniforms
  if (
    !renderer.extensions.has('EXT_color_buffer_float') &&
    !renderer.extensions.has('EXT_color_buffer_half_float')
  ) {
    uniforms.mirrorSampler.value.type = T.UnsignedByteType
  }
  const drawMirror = sea.onBeforeRender
  const gl = renderer.getContext()
  const probes = new Map()
  const originalGround = ground.visible
  let lake,
    originalLake,
    mirrored = false,
    coast = false,
    refresh = true,
    lastDistance = -Infinity
  sea.rotation.x = -Math.PI / 2
  sea.renderOrder = 20
  sea.name = 'coastal-water'
  sea.visible = false
  sea.receiveShadow = true
  scene.add(sea)

  function probeFor(mesh) {
    if (!probes.has(mesh)) probes.set(mesh, { query: gl.createQuery(), pending: false, visible: true })
    return probes.get(mesh)
  }
  function releaseProbe(mesh) {
    const probe = probes.get(mesh)
    if (probe?.query) gl.deleteQuery(probe.query)
    probes.delete(mesh)
  }
  function before(_, __, camera) {
    const probe = probeFor(this)
    if (probe.pending && gl.getQueryParameter(probe.query, gl.QUERY_RESULT_AVAILABLE)) {
      probe.visible = gl.getQueryParameter(probe.query, gl.QUERY_RESULT)
      probe.pending = false
    }
    if (!mirrored && (coast || refresh || probe.visible)) {
      mirrored = true
      const visible = sea.visible,
        lakeVisible = lake?.visible
      if (lake) lake.visible = false
      try {
        // Water hides its own mesh, clips geometry below the water plane
        // and temporarily disables shadow-map updates for this camera.
        drawMirror.call(sea, renderer, scene, camera)
      } finally {
        sea.visible = visible
        if (lake) lake.visible = lakeVisible
      }
    }
    if (!coast && probe.query && !probe.pending) {
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, probe.query)
      probe.drawing = true
    }
  }
  function after() {
    const probe = probes.get(this)
    if (probe?.drawing) {
      gl.endQuery(gl.ANY_SAMPLES_PASSED)
      probe.pending = true
      probe.drawing = false
    }
  }
  sea.onBeforeRender = before
  sea.onAfterRender = after
  function useLake(mesh) {
    if (lake) {
      releaseProbe(lake)
      Object.assign(lake, originalLake)
    }
    lake = mesh
    if (!lake) return
    const { material, onBeforeRender, onAfterRender, renderOrder } = lake
    originalLake = { material, onBeforeRender, onAfterRender, renderOrder }
    Object.assign(lake, {
      material: sea.material,
      onBeforeRender: before,
      onAfterRender: after,
      renderOrder: 21,
    })
  }
  return {
    update({ active, coast: open, d, time }) {
      const next = waterGroup.getObjectByName('lake-water')
      // A pending query describes the old view after a seek or city switch.
      refresh = lake !== next || sea.visible !== active || Math.abs(d - lastDistance) > 50
      if (lake !== next) useLake(next)
      lastDistance = d
      mirrored = false
      coast = open
      ground.visible = originalGround && !active
      sea.visible = active
      if (!active && !lake) return
      sea.position.copy(ground.position)
      if (!active) sea.position.y = lake?.geometry.boundingBox?.min.y ?? -0.125
      sea.updateMatrixWorld(true)
      uniforms.time.value = time * (open ? 0.69 : 0.47)
      uniforms.size.value = open ? 4.8 : 9
      uniforms.distortionScale.value = open ? 1.8 : 1.1
      uniforms.sunDirection.value.subVectors(sun.position, sun.target.position).normalize()
      uniforms.sunColor.value.copy(sun.color).multiplyScalar(Math.min(1.1, sun.intensity * 0.24))
    },
    dispose() {
      useLake(null)
      releaseProbe(sea)
      ground.visible = originalGround
      sea.removeFromParent()
      sea.dispose()
      normals.dispose()
    },
  }
}
