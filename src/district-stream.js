import { applyWallPhoto, configureWallMaterial } from './photo-relief.js'
import { recordChanges } from './district-changes.js'
import * as T from 'three'
import { bakeDistrict } from './district-mesh.js'
import { applyPhoto } from './terrain.js'

// The current district stays live until a complete replacement is ready.
// Seeks outside it and browsers lacking worker canvas use the same builder.
export function districtStream({
  group,
  architecture,
  refresh,
  vegetation,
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
  const retailers = new Map()
  function store(name, photoWindow) {
    if (!retailers.has(name)) {
      const path = name.slice('store:'.length)
      if (
        !path.startsWith('blob:' + location.origin + '/') &&
        !/^\/geography\/16\/\d{1,5}\/\d{1,5}\/[a-z0-9-]+\.jpg$/.test(path) &&
        !/^\/(?:storefronts|brands|landmarks)\/[a-zA-Z0-9._-]+$/.test(path)
      )
        throw Error('Unexpected storefront image')
      const map = new T.Texture()
      const image = new Image()
      const loaded = Promise.withResolvers()
      map.userData.ready = loaded.promise
      image.onerror = loaded.resolve
      image.onload = () => {
        const fullSize =
          path.startsWith('/landmarks/') || path.startsWith('/geography/') || path.startsWith('blob:')
        applyWallPhoto(map, image, photoWindow, fullSize ? 4096 : 1536)
        loaded.resolve()
        refresh()
      }
      image.src = path
      map.colorSpace = T.SRGBColorSpace
      map.anisotropy = 8
      const material = new T.MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: 0xfff4e4,
        emissiveIntensity:
          path.startsWith('/landmarks/') || path.startsWith('/geography/') ? 0.025 : 0.24,
        roughness: 0.64,
        side: T.DoubleSide,
        alphaTest: 0.32,
      })
      if (path.startsWith('/geography/')) configureWallMaterial(material)
      retailers.set(name, material)
    }
    return retailers.get(name)
  }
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
    ...vegetation.materials,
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
  function read({ parts, lettering, photoWalls, kinds }, aerial) {
    const batch = new T.Group()
    batch.userData.photoWalls = photoWalls
    batch.userData.kinds = kinds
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
      const mesh = new T.Mesh(
        geo,
        part.material.startsWith('store:')
          ? store(part.material, part.photoWindow)
          : materials[part.material],
      )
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
      currentSource.streetscape === source.city.streetscape &&
      currentSource.trees === source.city.trees &&
      currentSource.records === source.records &&
      currentSource.skip === source.skip &&
      currentSource.dem === source.city.dem
    )
      return
    const prior = currentSource
    currentSource = {
      ...source,
      streetscape: source.city.streetscape,
      dem: source.city.dem,
      trees: source.city.trees,
    }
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
      const { records, skip } = source
      if (
        prior?.city === source.city &&
        prior.streetscape === source.city.streetscape &&
        prior.dem === source.city.dem &&
        prior.records &&
        records
      ) {
        // The map itself may hold a hundred thousand trees. Reuse the worker's
        // copy and send just changed tenant/material rows by footprint index.
        const patch = recordChanges(source.city.buildings, prior.records, records)
        if (prior.trees !== source.city.trees) patch.trees = source.city.trees
        worker.postMessage({ patch, skip })
        return
      }
      const { project, unproject, contains, ground, aerial, models, sources, ...city } = source.city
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
    images() {
      return found.filter((r) => r.photo || r.logo)
    },
    get kinds() {
      return active?.userData.kinds || {}
    },
    get frontages() {
      return found
    },
    nearby(p) {
      const nearby = []
      for (const r of found) {
        const x = r.frontX - p.x,
          z = r.frontZ - p.z,
          distance = Math.hypot(x, z),
          ahead = x * p.dz - z * p.dx,
          // The front of the wall must face the driver. Looking through a
          // corner of the building would reveal the wrong storefront.
          viewable = distance < 32 && -(x * r.nx + z * r.nz) > Math.max(0.5, distance * 0.12)
        if (distance <= 90 && ahead > -24)
          nearby.push({ ...r, distance, ahead, viewable, right: x * p.dx + z * p.dz > 0 })
      }
      return nearby.sort((a, b) => a.distance - b.distance)
    },
    applyPhoto(image) {
      if (terrain) applyPhoto(terrain, image)
      if (ready?.batch.userData.ground) applyPhoto(ready.batch.userData.ground, image)
    },
    night(level) {
      for (const [name, m] of retailers)
        m.emissiveIntensity =
          name.startsWith('store:/landmarks/') || name.startsWith('store:/geography/')
            ? 0.025 + level * 0.036
            : 0.15 + level * 0.64
      const labels = active?.getObjectByName('placards')
      if (labels) labels.material.emissiveIntensity = 0.22 + 1.1 * level
    },
    invalidate,
    reset,
    dispose() {
      reset()
      disable()
      for (const m of retailers.values()) {
        m.map.dispose()
        m.dispose()
      }
      retailers.clear()
      hidden.dispose()
      placards.dispose()
    },
  }
}
