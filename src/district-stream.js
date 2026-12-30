import * as T from 'three'
import { bakeDistrict } from './district-mesh.js'
import { applyPhoto } from './terrain.js'

// The current district stays live until a complete replacement is ready.
// Seeks outside it and browsers lacking worker canvas use the same builder.
export function districtStream({
  group,
  architecture,
  walls,
  masonry,
  trim,
  solid,
  asphalt,
  concrete,
  trees,
  soil,
  renderer,
}) {
  const materials = {
    ...architecture.materials,
    trim,
    solid,
    asphalt,
    concrete,
    trees,
    soil,
    terrain: concrete,
    earth: soil,
    brick: masonry[0],
    stone: masonry[1],
    roof: solid,
  }
  walls.forEach((m, i) => (materials['wall' + i] = m))
  const placards = new T.MeshStandardMaterial({
    emissive: 0xffffff,
    emissiveIntensity: 0.22,
    roughness: 0.55,
    side: T.DoubleSide,
  })
  materials.placards = placards
  let found = [],
    generation = 0,
    ready,
    pending,
    worker,
    active,
    terrain,
    currentSource
  // Upload just one queued mesh per animation frame while the current
  // geometry is still visible. Three processes invisible materials without
  // submitting fragments, so this does not alter lighting or depth.
  const hidden = new T.MeshBasicMaterial({ visible: false })
  let preparing
  function advance() {
    if (preparing) {
      group.remove(preparing)
      preparing = null
    }
    const obj = ready?.batch.children[ready.cursor++]
    if (!obj) return
    preparing = new T.Mesh(obj.geometry, hidden)
    preparing.frustumCulled = false
    group.add(preparing)
    if (obj.name === 'placards') renderer.initTexture(ready.batch.userData.map)
  }
  let staged
  let disabled = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined'
  function invalidate() {
    staged?.(false)
    staged = null
    generation++
    if (preparing) {
      group.remove(preparing)
      preparing = null
    }
    if (ready) release(ready.batch)
    ready = pending = null
  }
  function release(batch) {
    if (!batch) return
    group.remove(batch)
    batch.children.forEach((mesh) => {
      mesh.geometry.dispose()
    })
    batch.userData.map?.dispose()
    batch.clear()
  }
  function disable(error) {
    if (error) console.warn('Scenery worker unavailable. Continuing in the main window.', error)
    worker?.terminate()
    worker = null
    disabled = true
    invalidate()
  }
  function reset() {
    invalidate()
    release(active)
    active = terrain = currentSource = null
    found = []
  }
  function read({ parts, lettering }, aerial) {
    const batch = new T.Group()
    if (lettering) {
      const { width, height, data } = lettering
      const map = new T.DataTexture(new Uint8Array(data.buffer), width, height)
      map.colorSpace = T.SRGBColorSpace
      map.flipY = true
      map.generateMipmaps = true
      map.anisotropy = 8
      map.magFilter = T.LinearFilter
      map.minFilter = T.LinearMipmapLinearFilter
      map.needsUpdate = true
      batch.userData.map = map
    }
    let groundMesh
    for (const part of parts) {
      const geo = new T.BufferGeometry()
      for (const key of ['position', 'normal', 'uv', 'color']) {
        geo.setAttribute(key, new T.BufferAttribute(part[key], key === 'uv' ? 2 : 3))
      }
      if (part.index) geo.setIndex(new T.BufferAttribute(part.index, 1))
      geo.boundingSphere = new T.Sphere(new T.Vector3(...part.sphere), part.sphere[3])
      const mesh = new T.Mesh(geo, materials[part.material])
      mesh.castShadow = !!part.castShadow
      mesh.receiveShadow = true
      mesh.name = part.material
      if (mesh.name === 'terrain' || mesh.name === 'earth') {
        groundMesh = mesh
        if (aerial) applyPhoto(mesh, aerial)
      }
      batch.add(mesh)
    }
    batch.userData.ground = groundMesh
    return batch
  }
  function sync(source) {
    if (
      currentSource?.city === source.city &&
      currentSource.records === source.records &&
      currentSource.dem === source.city.dem
    )
      return
    currentSource = { ...source, dem: source.city.dem }
    invalidate()
    if (disabled) return
    try {
      if (!worker) {
        worker = new Worker(new URL('./district-worker.js', import.meta.url), { type: 'module' })
        worker.onerror = disable
        worker.onmessage = ({ data }) => {
          if (data.generation !== generation || pending !== data.at) return
          ready = {
            at: data.at,
            found: data.found,
            cursor: 0,
            batch: read(data, currentSource.city.aerial),
          }
          staged?.(true)
          staged = null
        }
      }
      const { project, unproject, contains, ground, aerial, models, sources, ...city } = source.city
      const { records, skip } = source
      worker.postMessage({
        source: {
          city,
          records,
          skip,
          additionalBuildings: records?.additionalBuildings,
          materials: records?.materials,
        },
      })
    } catch (error) {
      disable(error)
    }
  }
  return {
    advance,
    async stage(source, view) {
      sync(source)
      if (disabled) return false
      pending = view.p.d
      return new Promise((resolve) => {
        staged = resolve
        worker.postMessage({ generation, view })
      })
    },
    prefetch(source, target, view) {
      sync(source)
      if (disabled || pending === target) return
      pending = target
      worker.postMessage({ generation, view: view() })
    },
    show(source, view) {
      sync(source)
      let next
      if (ready && Math.abs(ready.at - view.p.d) < 1e-4) {
        next = ready.batch
        found = ready.found
        ready = null
      } else {
        const result = bakeDistrict(source, view)
        next = read(result, source.city.aerial)
        found = result.found
      }
      if (next.userData.map) {
        placards.map = placards.emissiveMap = next.userData.map
      }
      terrain = next.userData.ground
      release(active)
      group.add(next)
      active = next
      invalidate()
    },
    nearby(p) {
      const nearby = []
      for (const r of found) {
        const x = r.frontX - p.x,
          z = r.frontZ - p.z,
          distance = Math.hypot(x, z),
          ahead = x * p.dz - z * p.dx
        if (distance <= 90 && ahead > -24)
          nearby.push({ ...r, distance, ahead, right: x * p.dx + z * p.dz > 0 })
      }
      return nearby.sort((a, b) => a.distance - b.distance)
    },
    applyPhoto(image) {
      if (terrain) applyPhoto(terrain, image)
      if (ready?.batch.userData.ground) applyPhoto(ready.batch.userData.ground, image)
    },
    night(level) {
      const labels = active?.getObjectByName('placards')
      if (labels) labels.material.emissiveIntensity = 0.22 + 1.1 * level
    },
    invalidate,
    reset,
    dispose() {
      reset()
      disable()
      hidden.dispose()
      placards.dispose()
    },
  }
}
