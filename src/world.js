import { offlineRoads } from './offline-roads.js'
import { offlineWater } from './offline-water.js'
import { openingView, overlookAt } from './overlooks.js'
import { districtSurvey, installSurvey } from './district-survey.js'
import { streetLayers, streetMap } from './street-layers.js'
import { setCorridor, oncoming } from './carriageways.js'
import { enteringTraffic } from './deck-approaches.js'
import { batteryRathbone } from './rathbone.js'
import { addGoldenGate } from './golden-gate.js'
import { createParking } from './parking.js'
import { horizon } from './horizon.js'
import { wheelSpray } from './wheel-spray.js'
import { vanLivery } from './livery.js'
import { touringCar } from './touring-car.js'
import { mergeDetail, sceneWindows } from './scene-detail.js'
import { facadeSession } from './photographed-walls.js'
import { restaurantRecords } from './restaurant-records.js'
import { reflectionProbe } from './reflection-probe.js'
import { applyIdentities } from './storefronts.js'
import { createPedestrians } from './pedestrians.js'
import { surveyTiles } from './survey-tiles.js'
import { finishes } from './finishes.js'
import { Batch, polygon } from './batch.js'
import { createClearance } from './clearance.js'
import { districtStream } from './district-stream.js'
import { combineFurniture, loadFurniture, addFurniture } from './furniture.js'
import { loadBusinesses } from './businesses.js'
import { loadTracks } from './railways.js'
import { roadProfile } from './profile.js'
import { roadRibbon, roadPoints, pos } from './roadway.js'
import {
  supplementCityRoads,
  projection,
  loadNeighborhood,
  loadHeights,
  aerialPatch,
  warmNeighborhood,
} from './geography.js'
import { onBayBridge, addBayBridge } from './bay-bridge.js'
import { daylight } from './daylight.js'
import { iceStorm } from './ice-storm.js'
import { makeRidges } from './ridges'
import { enableReflections } from './reflections'
import { upgradeMaterials } from './pbr'
import { photography } from './photography'
import { sightDepth, sightTargets, visibleSights } from './sight.js'
import { signLayer } from './signs'
import { createTraffic } from './traffic.js'
import { vegetationMaterials } from './vegetation.js'
import { roadSurfaces } from './road-surface.js'

import * as T from 'three'
import { findCity, loadCity, landmarks } from './cities'

const PI = Math.PI
function mesh(group, geo, mat, cast = true) {
  const m = new T.Mesh(geo, mat)
  m.castShadow = cast
  m.receiveShadow = true
  group.add(m)
  return m
}
function clear(group, materials = false) {
  group.traverse((o) => {
    if (o.isMesh) {
      if (o.isInstancedMesh) o.dispose()
      o.geometry.dispose()
      if (materials) o.material.dispose()
    }
  })
  group.clear()
}
// Select a facade bay in the photographic material atlas. Its UV repeats
// are sized in meters by the wall geometry, independent of the window image.
function facadeMap(atlas, i, store = false) {
  const map = new T.CanvasTexture(document.createElement('canvas'))
  const canvas = map.image
  const copy = () => {
    const img = atlas.image
    const cols = store ? 1 : 2,
      rows = store ? 4 : 2
    canvas.width = img.width / cols
    canvas.height = img.height / rows
    canvas
      .getContext('2d')
      .drawImage(
        img,
        (i % cols) * canvas.width + 1,
        Math.floor(i / cols) * canvas.height + 2,
        canvas.width - 2,
        canvas.height - 4,
        0,
        0,
        canvas.width,
        canvas.height,
      )
    map.needsUpdate = true
  }
  if (atlas.image) copy()
  else atlas.userData.onLoad.push(copy)
  map.anisotropy = 8
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.colorSpace = T.SRGBColorSpace
  return map
}
// Position the spring arm on the lane behind the vehicle, so a sharp
// corner cannot swing the camera out through the wall of a building.
function chaseView(camera, profile, p, d, orbit) {
  const back = 6.72,
    az = orbit.x,
    dy = orbit.y
  const behind = back * Math.cos(az)
  const q = profile.pose(Math.max(0, d - behind)),
    pad = Math.max(0, behind - d)
  // Bound orbit to the current carriageway and stay clear of street furniture.
  const x = T.MathUtils.clamp(back * Math.sin(az), -q.half - q.offset + 0.54, q.half - q.offset - 0.54)
  const steer = Math.sin(p.dir - q.dir)
  camera.position.set(
    q.x - pad * q.dz + x * q.dx,
    q.y + 2.38 - pad * q.grade + dy,
    q.z + pad * q.dx + x * q.dz,
  )
  const separation = Math.hypot(p.x - camera.position.x, p.z - camera.position.z)
  const heading = Math.atan2(p.x - camera.position.x, camera.position.z - p.z)
  const tilt = Math.atan2(p.y - camera.position.y + 0.56, Math.max(2, separation))
  camera.rotation.set(tilt + 0.128, -heading - 0.084 * steer, 0.018 * steer, 'YXZ')
}

export function makeWorld(host, route, track, status, stage = 5, scenery = null) {
  const renderer =
    scenery?.renderer ?? new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(62, 1, 0.31, 5800)
  const exporting = !!scenery?.nativeExport
  const mapsReady = Promise.withResolvers()
  const manager = new T.LoadingManager(mapsReady.resolve)
  const sky = new T.TextureLoader(manager)
  function map(name, folder = 'surface') {
    const texture = sky.load('/' + folder + '/' + name + '.webp', (t) => {
      t.userData.onLoad.forEach((fn) => fn())
      redraw = true
    })
    texture.userData.onLoad = []
    texture.colorSpace = T.SRGBColorSpace
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.anisotropy = 12
    return texture
  }
  const backdrop = map('sky')
  backdrop.mapping = T.EquirectangularReflectionMapping
  scene.background = backdrop
  scene.backgroundRotation.y = 2.51
  scene.environment = backdrop
  scene.environmentIntensity = 0.45
  scene.fog = stage >= 4 ? new T.FogExp2(0xa3b3cd, 0.00066) : new T.FogExp2(0xe5c9aa, 0.00149)
  const hemi = new T.HemisphereLight(0xd6e7ff, 0xc19e7c, 1.02)
  const sun = new T.DirectionalLight(0xffce91, 3.95)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(stage >= 5 ? 4096 : 2048)
  Object.assign(sun.shadow.camera, { left: -104, right: 104, top: 104, bottom: -104, near: 1, far: 610 })
  sun.shadow.bias = -0.000075
  sun.shadow.normalBias = 0.023
  sun.shadow.radius = 2
  scene.add(sun, sun.target, hemi)
  const mat = (options) =>
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...options })
  const surface = map('asphalt')

  const wallAtlas = map('facades'),
    storeAtlas = map('stores'),
    displayAtlas = map('shops')
  const walls = Array.from({ length: 12 }, (_, i) => {
    const texture = facadeMap(i < 4 ? wallAtlas : i < 8 ? storeAtlas : displayAtlas, i % 4, i >= 4)
    return mat({
      map: texture,
      roughness: i === 0 ? 0.24 : 0.58,
      metalness: i === 0 ? 0.31 : 0.13,
      emissiveMap: texture,
      emissive: 0xffddbe,
      emissiveIntensity: i >= 4 ? 0.25 : 0.05,
    })
  })
  const concrete = mat({ map: map('concrete_pavement_02') })
  const soil = mat({ map: map('forest') })
  const marks = map('asphalt_04')
  const pavementInk = mat({ map: marks, roughness: 0.56 })
  const trim = mat({ metalness: 0.45, roughness: 0.36 })
  const railSteel = mat({ metalness: 0.62, roughness: 0.32 })

  const trees = mat({ map: map('trees'), alphaTest: 0.46, roughness: 0.9 })
  const asphalt = mat({
    map: surface,
    roughness: 0.52,
    roughnessMap: marks,
    bumpMap: surface,
    bumpScale: 0.04,
    metalness: 0.11,
  })
  const solid = mat({ roughness: 0.85 }),
    water = mat({ roughness: 0.19, metalness: 0.55 })
  const backdropLand = new T.Group(),
    landmarksGroup = new T.Group(),
    urban = new T.Group(),
    road = new T.Group()
  scene.add(backdropLand, landmarksGroup, urban, road)
  const ground = mesh(
    scene,
    new T.PlaneGeometry(5000, 5000),
    new T.MeshStandardMaterial({ color: 0x656340, roughness: 0.42 }),
    false,
  )
  ground.rotation.x = -PI / 2
  let dirty = true,
    redraw = false
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (stage >= 6) {
      // Supersample ordinary displays, bounded by a 4K pixel budget on Retina.
      const device = Math.max(window.devicePixelRatio, Math.min(1.65, 2200 / w))
      const scale = Math.min(device, 2, Math.sqrt(8294400 / Math.max(1, w * h)))
      if (renderer.getPixelRatio() !== scale) renderer.setPixelRatio(scale)
    }
    renderer.setSize(w, h, false)
    redraw = true
    camera.aspect = w / h
    camera.fov = w < h ? 79 : 60
    camera.updateProjectionMatrix()
  }
  host.replaceChildren(renderer.domElement)
  resize()
  window.addEventListener('resize', resize)
  let city,
    skip,
    requested,
    alive = true,
    serial = 0,
    lastBuild = -1e6,
    lastCity = -1e6,
    anchor,
    project
  const damp = { value: stage >= 4 ? 0.8 : 0 }
  const gravel = stage >= 2 ? map('fine-asphalt') : null
  roadSurfaces({ asphalt, paint: pavementInk, stage, damp, detail: gravel })
  const vegetation = vegetationMaterials({ trees, soil, stage, renderer })
  const masonry = ['brick_wall_001', 'concrete_wall_007'].map((name) =>
    mat({ map: map(name), roughness: 0.89 }),
  )
  const architecture = finishes(map, walls, stage, [storeAtlas, displayAtlas])
  const retailerPhotos = Promise.all(
    ['/storefronts/index.json', '/brands/index.json', '/storefronts/online.json'].map((path) =>
      fetch(path)
        .then((r) => r.json())
        .catch(() => ({})),
    ),
  ).then(([photos, brands, online]) => [{ ...photos, ...online }, brands])
  const stream = () =>
    districtStream({
      group: urban,
      architecture,
      refresh: () => {
        redraw = true
      },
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
    })
  let districts = stream(),
    staging,
    stagedAt,
    wayData = [],
    dataVersion = 0
  const skyCycle = daylight({ scene, camera, renderer, sun, hemi, walls, backdrop })
  let hour = 17.3,
    night = 0
  const releasePBR =
    stage >= 2
      ? upgradeMaterials({
          manager,
          asphalt,
          concrete,
          soil,
          trim,
          solid,
          pavementInk,
          walls,
          changed: () => {
            redraw = true
          },
        })
      : null
  const reflections =
    stage >= 3 ? enableReflections({ scene, ground, waterGroup: backdropLand, sun, renderer }) : null
  const cameraFx = stage >= 1 ? photography(renderer, scene, camera, sun, stage) : null
  let storm
  let targets, frameSights, depth
  function currentTargets() {
    return (targets ??= sightTargets({
      scene,
      landmarksGroup,
      urban,
      road,
      brick: architecture.materials.kilnRed,
      frontages: districts.frontages,
      unproject: city?.unproject ?? projection(anchor[1], anchor[0]).unproject,
    }))
  }
  const profile = roadProfile(route, track)
  let lastPoints
  const traffic = createTraffic(scene, track, profile)
  const parking = createParking(scene, traffic)
  const probe = reflectionProbe(renderer, scene, architecture.materials.glazing, traffic, stage)
  const horizonLayer =
    stage >= 4
      ? horizon(scene, () => {
          redraw = true
        })
      : null
  const spray = wheelSpray(scene)
  const livery = vanLivery(scene, () => {
    redraw = true
  })
  const touring =
    !exporting && stage >= 2
      ? touringCar(
          scene,
          probe,
          () => {
            redraw = true
          },
          track,
        )
      : null
  const pedestrians = createPedestrians(scene)
  const orbit = new T.Vector2()
  let velocity
  let openingAt
  let elapsed = 0,
    survey,
    surveyReady,
    landmarkSkip,
    lookAt
  const sample = profile.sample
  let furniture = [],
    mapFurniture = [],
    corridorFurniture = [],
    removeFurniture = () => {},
    records,
    localRecords,
    restaurants = [],
    assets,
    cleanupLights = () => {},
    bay,
    gateLight,
    driver,
    coastal = false,
    nearBay = false
  const signs = signLayer(
    scene,
    route,
    track,
    sample,
    () => {
      needsSignRefresh = true
    },
    profile,
  )
  let needsSignRefresh = false
  const aerialIndex = fetch('/aerial/catalog.json')
    .then((r) => r.json())
    .catch(() => ({}))
  const originFor = (lon, lat) => lat >= 37.75 && lat <= 37.86 && lon >= -122.43 && lon <= -122.285

  // Work in route-distance windows even inside a multi-kilometre city.
  // Keep the base map immutable so seeks and revisits always get clean data.
  const windows =
    scenery?.windows ?? (scenery && scenery.onDemand !== false ? sceneWindows(track, 6) : null)
  const photograph = scenery?.photos && facadeSession(windows.signal)
  let layer,
    report,
    refreshRequest,
    previewStreet,
    streetRevision = 0,
    recentEdits
  const streetWindows = new WeakMap()
  async function detailFor(base, windowTask, current = () => true) {
    if (!windows) return
    const window = await windowTask
    if (!alive || !current()) return
    try {
      const data = mergeDetail(base.map, base.shops, window, route, track)
      applyIdentities(data.records, ...assets)
      if (photograph) {
        if (data.records === base.shops) {
          data.records = new Map(base.shops)
          data.records.materials = new Map(base.shops?.materials)
          data.records.additionalBuildings = base.shops?.additionalBuildings
        }
        data.report.facades = await photograph(base.map, data.records, track, window.at, current)
      }
      return { ...data, window }
    } catch {
      return {
        window,
        records: base.shops,
        report: { partial: true, buildings: 0, details: 0, shops: 0, trees: 0, facades: 0 },
      }
    }
  }
  function applyLayer(next, base, data) {
    if (!data) return
    const { window } = data
    data.report.city = !next.tiled
    next.sources = [...(base.map.sources || []), ...window.sources]
    if (!base.map.trees.length)
      next.trees = window.trees.map(([lon, lat, height]) => {
        const [x, z] = next.project(lat, lon)
        return { x, z, height, shape: 1, inferred: true }
      })
    else data.report.trees = 0
  }
  function refreshDetail(d) {
    if (!windows || !layer || !city) return
    const active = layer,
      map = city
    const trees = !active.map.trees.length
    const task = windows.load(d, trees)
    if (task === active.task) {
      refreshRequest = null
      return
    }
    if (task === refreshRequest) return
    refreshRequest = task
    const seek = Math.abs(d - lastBuild) > 245
    detailFor(active, task, () => layer === active && refreshRequest === task).then((data) => {
      if (!alive || !data || layer !== active || city !== map || task !== refreshRequest) return
      active.task = task
      applyLayer(map, active, data)
      localRecords = data.records
      report = data.report
      records = restaurantRecords(map, localRecords, restaurants, ...assets)
      districts.invalidate()
      creditFor = null
      // The following district uses the new records. Force a rebuild after
      // a long seek even if the car is now paused.
      if (seek) dirty = true
    })
  }
  const unavailable = new Set()
  function checkCity(d) {
    const [lon, lat] = track.point(d),
      token = ++serial
    return findCity(lat, lon).then(async (info) => {
      if (!alive || token !== serial) return
      const connector =
        !info &&
        onBayBridge(lon, lat, track.bearing(d, 3), route.roads.findLast((r) => r.at <= d)?.name || '')
      if (connector) {
        if (requested !== 'connector') {
          requested = 'connector'
          install(null)
          status('Bay Bridge · OpenCities')
        }
        return
      }
      if (info && unavailable.has(info.id)) info = null
      if (
        info &&
        city?.id === info.id &&
        (!city.streetCenter ||
          Math.hypot(...city.project(lat, lon).map((v, i) => v - city.streetCenter[i])) < 620) &&
        (!city.roadCenter ||
          Math.hypot(...city.project(lat, lon).map((v, i) => v - city.roadCenter[i])) < 540)
      ) {
        refreshDetail(d)
        requested = info.id
        if (city?.id === info.id && city.aerial?.dynamic) {
          const [x, z] = city.project(lat, lon)
          if (Math.hypot(x - city.aerial.x, z - city.aerial.z) > 1450) loadGroundPhoto(city, lat, lon)
        }
        return
      }
      if (!info && city?.tiled && Math.hypot(...city.project(lat, lon)) < 420) {
        refreshDetail(d)
        requested = city.id
        status('OpenStreetMap · ' + (city.elevated ? 'Terrain Tiles' : 'Elevation unavailable'))
        return
      }
      refreshRequest = null
      const key =
        (info?.id && city?.id === info.id ? info.id + '/roads' : info?.id) ||
        'tile-' + Math.floor(lon * 230) + '-' + Math.floor(lat * 265)
      if (requested === key) return
      requested = key
      if (city && Math.hypot(...city.project(lat, lon)) > (city.reach || 1200) + 250) install(null)
      status(info ? info.name + ' · Loading map' : 'Loading mapped surroundings')
      try {
        const localSurvey = districtSurvey(lat, lon)
        let task = windows?.load(d, !info?.trees)
        let next = info ? await loadCity(lat, lon).catch(() => null) : null
        if (!next) {
          if (info) unavailable.add(info.id)
          if (info?.trees) task = windows?.load(d, true)
          next = await loadNeighborhood(lat, lon, localSurvey)
        }
        if (!alive || requested !== key) return
        if (!next.tiled && !next.elevated) {
          const dem = await loadHeights(lat, lon).catch(() => null)
          if (dem) {
            next.dem = dem.grid
            next.ground = (x, z) => dem(...next.unproject(x, z))
            next.elevated = true
          }
        }
        // Share the immutable city model. Only this neighborhood gets the
        // supplemental OSM geometry, never the cached catalog itself.
        const overlay =
          !next.tiled && windows ? supplementCityRoads(next, lat, lon).catch(() => next) : null
        const streetVersion = streetRevision
        const [catalogItems, catalogShops, images, tramways, streets, survey] = await Promise.all([
          loadFurniture(next).catch(() => []),
          loadBusinesses(next).catch(() => null),
          aerialIndex,
          loadTracks(next, lat, lon).catch(() => null),
          streetLayers(lat, lon),
          localSurvey,
        ])
        if (overlay) next = await overlay
        if (survey.some((tile) => tile.offlineRoads)) {
          next = { ...next, roads: offlineRoads(next, survey) }
          offlineWater(next, survey)
        }
        const district = installSurvey(next, catalogShops, survey, lat, lon, streets)
        next = district.city
        const shops = district.shops
        const items = combineFurniture(
          next,
          next.tiled && survey.some((row) => row.parkItems?.length)
            ? await loadFurniture(next).catch(() => catalogItems)
            : catalogItems,
          next.streetObjects,
        )
        next = {
          ...next,
          streetCenter: next.project(lat, lon),
          tramways,
          sources: [...(next.sources || []), ...streets.sources],
          streetscape: streetMap(next, streets, previewStreet),
        }
        if (!alive || requested !== key) return
        assets = await retailerPhotos
        if (!alive || requested !== key) return
        applyIdentities(shops, ...assets)
        const base = windows ? { map: next, shops, task } : null
        const extra = windows && (await detailFor(base, task, () => requested === key))
        if (!alive || requested !== key) return
        if (extra) {
          next = { ...next }
          applyLayer(next, base, extra)
        }
        const corridor = restaurants
        const detailRecords = extra?.records ?? shops
        const enriched = restaurantRecords(next, detailRecords, corridor, ...assets)
        const img = images[next.id]
        // Keep the previous scenery live while preparing the next patch and
        // its cutouts in the new projection. Never accept stale preloads.
        let prepared = false
        if (next.tiled && city?.tiled && Math.abs(d - lastBuild) < 350) {
          staging?.dispose()
          const following = (staging = stream())
          const version = dataVersion
          const road = roadProfile(route, track)
          road.setMap(next, next.project)
          road.events(wayData)
          road.build(d)
          const loaded = await following.stage(
            { city: next, records: enriched, skip: new Set() },
            {
              p: road.sample(d),
              points: roadPoints(track, road.sample, d, {
                events: wayData,
                city: next,
                extra: enriched?.additionalBuildings,
                project: next.project,
              }),
              coastal: next.ocean || originFor(lon, lat),
            },
          )
          if (!alive || requested !== key || staging !== following) {
            following.dispose()
            return
          }
          staging = null
          if (
            loaded &&
            restaurants === corridor &&
            dataVersion === version &&
            Math.abs(d - lastCity) < 160
          ) {
            districts.dispose()
            districts = following
            prepared = true
            stagedAt = d
          } else following.dispose()
        }
        if (streetVersion !== streetRevision) {
          if (recentEdits) streets.edits = recentEdits
          next.streetscape = streetMap(next, streets, previewStreet)
          prepared = false
        }
        streetWindows.set(next, streets)
        const signReady = install(next, prepared, lat, lon)
        layer = base
        report = extra?.report
        localRecords = detailRecords
        records =
          restaurants === corridor
            ? enriched
            : restaurantRecords(next, detailRecords, restaurants, ...assets)
        mapFurniture = items
        furniture = combineFurniture(next, items, corridorFurniture)
        requested = next.id
        await signReady
        if (!alive || city !== next) return
        if (!img && alive && city === next) return loadGroundPhoto(next, lat, lon)
        if (img && alive && city === next) {
          return sky
            .loadAsync('/aerial/' + img.file)
            .then((texture) => {
              if (!alive || city !== next) {
                texture.dispose()
                return
              }
              texture.colorSpace = T.SRGBColorSpace
              texture.anisotropy = 12
              next.aerial = {
                texture,
                radius: img.radius,
                material: mat({ map: texture, roughness: 0.88 }),
              }
              districts.applyPhoto(next.aerial)
              redraw = true
            })
            .catch(() => {})
        }
      } catch (e) {
        if (alive && requested === key) {
          install(null)
          requested = null
          status('OSM route · Surroundings unavailable')
        }
      }
    })
  }
  let aerialRequest
  function loadGroundPhoto(next, lat, lon) {
    if (aerialRequest === next) return
    aerialRequest = next
    return aerialPatch(lat, lon, next)
      .then((img) => {
        if (!img || !alive || city !== next) return
        const texture = new T.CanvasTexture(img.canvas)
        texture.colorSpace = T.SRGBColorSpace
        texture.anisotropy = 12
        freeAerial()
        city.aerial = {
          ...img,
          dynamic: true,
          texture,
          material: mat({ map: texture, roughness: 0.93 }),
        }
        creditFor = null
        districts.applyPhoto(city.aerial)
        redraw = true
      })
      .catch(() => {})
      .finally(() => {
        if (aerialRequest === next) aerialRequest = null
      })
  }
  function freeAerial() {
    if (city?.aerial) {
      city.aerial.texture.dispose()
      city.aerial.material.dispose()
      delete city.aerial
    }
  }
  function install(next, prepared = false, lat, lon) {
    survey?.dispose()
    survey = null
    surveyReady = null
    freeAerial()
    gateLight = null
    clear(landmarksGroup, true)
    clear(backdropLand)
    city = next
    vegetation.origin(city)
    if (!prepared) {
      districts.reset()
      stagedAt = undefined
    }
    layer = report = refreshRequest = null
    localRecords = records = null
    mapFurniture = furniture = []
    anchor = null
    dirty = true
    const signReady = signs.city(city)
    if (!city) return
    status(
      city.tiled
        ? 'OpenStreetMap · ' + (city.elevated ? 'Terrain Tiles' : 'Elevation unavailable')
        : city.name + ' · OpenCities',
    )
    const detailed = landmarks(city, vegetation.materials.canopies, architecture.materials.glazing)
    for (const model of detailed.group.children) {
      model.geometry.computeBoundingBox()
      architecture.clad(model)
      const center = model.geometry.boundingBox.getCenter(new T.Vector3())
      if (!/bridge|pier/i.test(model.name)) model.position.y = city.ground(center.x, center.z)
    }
    batteryRathbone(city, detailed.group, detailed.skip, masonry[1].map)
    landmarksGroup.add(detailed.group)
    if (
      (city.id === 'us/san-francisco' ||
        (city.tiled && Math.hypot(...city.project(37.825502555, -122.479233575)) < 4300)) &&
      route.coordinates.some(
        ([lon, lat]) => lon > -122.51 && lon < -122.45 && lat > 37.795 && lat < 37.85,
      )
    )
      gateLight = addGoldenGate(landmarksGroup, city, detailed.skip)
    landmarkSkip = detailed.skip
    skip = landmarkSkip
    const blue = new Batch()
    for (const outline of city.water) {
      // Every coastal vector tile is cut at a different point on the bluff.
      // Its lowest polygon vertex is not the sea level. Use the continuous
      // ocean plane, reserving raised water for inland lakes and rivers.
      if (!outline.length || city.seas?.has(outline)) continue
      let h = Infinity
      for (const point of outline) h = Math.min(h, city.ground(...point))
      polygon(
        blue,
        outline,
        city.ocean || city.land.length ? Math.max(-0.12, h - 0.09) : h - 0.09,
        [0.11, 0.28, 0.38],
      )
    }
    const lake = blue.draw(backdropLand, water)
    if (lake) {
      lake.name = 'lake-water'
      lake.geometry.computeBoundingBox()
    }
    if (lon >= 120 && lon <= 158 && lat >= 15 && lat <= 49) {
      const layer = (survey = surveyTiles(city, {
        lat,
        lon,
        track,
        changed() {
          if (!alive || survey !== layer) return
          creditFor = null
          if (layer.credits.length) status(city.name + ' · PLATEAU · OpenCities')
          districts.invalidate()
          dirty = true
        },
      }))
      scene.add(layer.group)
      surveyReady = layer.load().catch(() => {})
    }
    return signReady
  }
  function resetOrigin(d) {
    const [lon, lat] = track.point(d)
    anchor = [lon, lat]
    project = city?.project ?? projection(lat, lon).project
    profile.setMap(city, project)
    bay?.()
    bay = null
    nearBay = originFor(lon, lat)
    if (nearBay) bay = addBayBridge(scene, project, city)
    coastal = !!city?.land.length || nearBay || !!city?.ocean
    ground.material.color.set(coastal ? 0x48647a : 0x555143)
  }
  function streets(p, points) {
    removeFurniture(!!city)
    if (!city) {
      pedestrians.build(null)
      return
    }
    const clearance = createClearance(points, city)
    if (survey) {
      survey.applyClearance(clearance)
      const nextSkip = new Set([...landmarkSkip, ...survey.skip])
      if (nextSkip.size !== skip.size || [...skip].some((k) => !nextSkip.has(k))) {
        skip = nextSkip
        districts.invalidate()
      }
    }
    for (const landmark of landmarksGroup.children[0]?.children || []) {
      landmark.visible = !survey?.skip.has(landmark.userData.id) && !clearance.landmark(landmark)
    }
    pedestrians.build({ city, records, points, clearance, p, signs, furniture })
    districts.show({ city, records, skip }, { p, points, coastal })
    removeFurniture = addFurniture(urban, city, furniture, p, points, {
      road,
      concrete,
      asphalt,
      clearance,
      records,
    })
    creditFor = null
  }
  const ridges = makeRidges(false)
  scene.add(ridges)

  // CaptureStream reads only the WebGL canvas. Include source attribution
  // inside exported frames even though navigation controls stay off camera.
  const overlay = new T.Scene(),
    ortho = new T.OrthographicCamera(0, 1, 1, 0, 0, 2)
  let creditOn = false,
    creditFor
  function creditLayer() {
    const key = [
      city?.id,
      !!touring?.group.visible,
      Math.floor((driver?.d ?? 0) / 300),
      ...livery.group.children.filter((m) => m.visible).map((m) => m.userData.campaign.id),
    ].join('/')
    if (creditFor !== key || !overlay.children.length) {
      const previous = overlay.children[0]
      if (previous) {
        previous.material.map.dispose()
        previous.material.dispose()
        overlay.clear()
      }
      creditFor = key
      const label = document.createElement('canvas')
      const names = (city?.sources || []).map((s) => s.name).filter((n) => !n.includes('OpenStreetMap'))
      if (city?.aerial?.source) names.push(city.aerial.source)
      if (survey) names.push(...survey.credits)

      const lines = [
        'Map: OpenCities · © OpenStreetMap contributors · ODbL 1.0',
        'Climate zones adapted from Beck et al. (2023) · CC BY 4.0',
        'City distances · GeoNames · CC BY 4.0 · Advertising is illustrative',
      ]
      if (names.length) lines.push(names.join(' · '))
      if (report?.release)
        lines.push('Overture Maps ' + report.release + ' · ODbL 1.0 · Places credits in Map data')
      if (report?.trees)
        lines.push('High Resolution Canopy Height Maps · WRI and Meta 2024 · adapted · CC BY 4.0')
      if (city?.observations?.length) {
        const authors = new Set(
          city.observations.flatMap((b) => b.photos.map((p) => p.author + ' · ' + p.license)),
        )
        lines.push(
          'Building interpretations · /geography/credits.html',
          ...[...authors].reduce((out, name, i) => {
            if (i % 3 === 0) out.push(name)
            else out[out.length - 1] += ' / ' + name
            return out
          }, []),
        )
      }
      if (city?.id === 'us/san-francisco')
        lines.push(
          'Westin St. Francis · Dietmar Rabich, Evan0512 · adapted · CC BY-SA 4.0 · /landmarks/credits.html',
        )
      if (touring?.group.visible)
        lines.push('Car Concept · Eric Chadwick / Darmstadt Graphics Group · adapted · CC BY 4.0')
      const featured = signs.roadsideDetails(driver?.d ?? 0).map((r) => r.campaign)
      for (const m of livery.group.children) if (m.visible) featured.push(m.userData.campaign)
      for (const ad of new Set(featured))
        if (ad?.license.includes('BY'))
          lines.push([ad.author, ad.license, 'adapted', ad.source].join(' · '))
      for (const r of districts.images()) {
        const p = r.photo
        if (p) lines.push([p.name, p.author, p.license, 'adapted', p.url].filter(Boolean).join(' · '))
      }
      label.width = 1400
      label.height = lines.length * 34 + 10
      const ctx = label.getContext('2d')
      ctx.font = '24px Arial'
      ctx.shadowColor = 'black'
      ctx.shadowBlur = 4
      ctx.fillStyle = 'white'
      lines.forEach((line, i) => ctx.fillText(line, 5, 30 + i * 34, 1390))
      const tex = new T.CanvasTexture(label)
      tex.colorSpace = T.SRGBColorSpace
      const sprite = new T.Sprite(
        new T.SpriteMaterial({ map: tex, transparent: true, opacity: 0.88, depthTest: false }),
      )
      overlay.add(sprite)
    }
    const sprite = overlay.children[0]
    const label = sprite.material.map.image
    const w = Math.min(0.95, 700 / host.clientWidth),
      h = (w * camera.aspect * label.height) / label.width
    sprite.scale.set(w, h, 1)
    sprite.position.set(w / 2 + 0.012, h / 2 + 0.012, -1)
    renderer.autoClear = false
    renderer.render(overlay, ortho)
    renderer.autoClear = true
  }
  let lastWarm
  function prefetch(d, rate) {
    if (!scenery?.prefetch || !windows || !alive) return
    const block = Math.floor(d / 300),
      steps = rate >= 2 ? 2 : 1
    const tag = block + ':' + steps
    if (lastWarm === tag) return
    lastWarm = tag
    for (let n = 1; n <= steps; n++) {
      const at = (block + n) * 300
      if (at >= track.distance) break
      const [lon, lat] = track.point(Math.min(at + 150, track.distance))
      findCity(lat, lon)
        .then((info) => {
          if (!alive || lastWarm !== tag) return
          windows.load(at, !info?.trees, true)
          if (!info) warmNeighborhood(lat, lon).catch(() => {})
        })
        .catch(() => {})
    }
  }
  function render(d, mode = 0, rate = 1) {
    if (!alive) return
    frameSights = null
    prefetch(d, rate)
    const [lon, lat] = track.point(d)
    if (Math.abs(lastCity - d) > 155 || (d === 0 && lastCity !== 0)) {
      checkCity(d)
      lastCity = d
    }
    if (!anchor || (!city && Math.abs(lat - anchor[1]) > 0.06) || nearBay !== originFor(lon, lat)) {
      resetOrigin(d)
      dirty = true
    }
    if (dirty || Math.abs(d - lastBuild) > 165) {
      needsSignRefresh = false
      // Prefetch and install on the same fixed station even when playback
      // crosses the boundary at fractional meters or a different frame rate.
      const station =
        stagedAt != null && Math.abs(d - stagedAt) < 165
          ? stagedAt
          : !dirty && d - lastBuild > 165 && d - lastBuild < 245
            ? Math.min(track.distance, lastBuild + 166)
            : d
      dirty = false
      stagedAt = undefined
      profile.build(station)
      const center = sample(station)
      cleanupLights(true)
      clear(road)
      const { points, lights } = roadRibbon({
        Batch,
        exporting,
        group: road,
        parking,
        records,
        furniture,
        track,
        sample,
        signs,
        d: station,
        events: wayData,
        extra: records?.additionalBuildings,
        project,
        city,
        route,
        materials: {
          ...architecture.materials,
          ...vegetation.materials,
          soil,
          asphalt,
          paint: pavementInk,
          solid,
          trim,
          concrete,
          railSteel,
        },
      })
      cleanupLights = lights
      lastPoints = points
      profile.opposing = (at) => oncoming(points.opposite, at)
      profile.feed = (at) => enteringTraffic(points.feeders, at, sample)
      streets(center, points)
      targets = null
      ground.position.set(
        center.x,
        coastal ? -0.22 : city ? Math.min(-350, center.y - 450) : -0.22,
        center.z,
      )
      lastBuild = station
    }
    if (city && d - lastBuild > 42 && d - lastBuild < 162 && lastBuild + 166 < track.distance) {
      const target = lastBuild + 166
      districts.prefetch({ city, records, skip }, target, () => ({
        p: sample(target),
        points: roadPoints(track, sample, target, {
          events: wayData,
          city,
          extra: records?.additionalBuildings,
          project,
        }),
        coastal,
      }))
    }
    if (needsSignRefresh) {
      needsSignRefresh = false
      signs.draw(d, sample(d).half)
    }
    districts.advance()
    survey?.update(lon, lat)
    const p = (driver = profile.pose(d))
    p.elevationKnown = p.bay || !!city?.elevated
    const dir = p.dir
    const back = mode === 2 ? 61 : 0
    const [x, y, z] = pos(p, 0, mode === 2 ? 120 : 1.64)
    const slope = p.pitch
    camera.position.set(x - back * Math.sin(dir), y, z + back * Math.cos(dir))
    camera.rotation.set(mode === 2 ? -1.075 : slope - 0.024 - orbit.y * 0.22, -dir + orbit.x, 0, 'YXZ')
    const fov = lookAt
      ? Math.min(70, Math.max(16, 400 / Math.max(5, lookAt.distance)))
      : host.clientWidth < host.clientHeight
        ? 79
        : mode === 1
          ? 54
          : mode === 3
            ? 62
            : 60
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    if (lookAt && city) {
      camera.position.set(p.x, p.y + 1.67, p.z)
      camera.lookAt(lookAt.frontX, city.ground(lookAt.frontX, lookAt.frontZ) + 1.87, lookAt.frontZ)
    }
    ridges.visible = !coastal && !city?.elevated && !horizonLayer?.visible
    ridges.position.set(p.x, p.y - 3, p.z)
    night = skyCycle.update(hour, lat, lon, { ...p, offset: 0 }, dir, !!storm)
    horizonLayer?.update(lon, lat, p, night, !!storm, city?.aerial)
    bay?.night(night)
    gateLight?.(night)
    signs.update(night)
    cleanupLights.night?.(night)
    architecture.night(night)
    districts.night(night)
    const chasing = mode === 1 && !lookAt
    const hood = mode === 3 && !lookAt && touring?.ready
    const detailed = (chasing || hood) && touring?.ready
    const cars = traffic.update(
      d,
      lookAt || (mode === 3 && !hood) ? 0 : mode,
      night,
      detailed,
      signs.motion.brake,
      signs.motion.flow,
    )
    touring?.update(cars[0], detailed, night)
    livery.update(cars, night)
    const speed = velocity ?? (p.freeway ? 25 : 10)
    spray.update(cars, d, night, storm ? 1 : damp.value, mode, speed)
    if (chasing) chaseView(camera, profile, p, d, orbit)
    if (hood) {
      const car = cars[0]
      camera.position
        .set(0, car.torino ? 1.31 : 1.12, -0.85)
        .applyQuaternion(touring.group.quaternion)
        .add(touring.group.position)
      camera.rotation.set(car.pitch - 0.033 - orbit.y * 0.15, -car.yaw + orbit.x, 0, 'YXZ')
    }
    if (openingAt !== undefined) {
      if (elapsed >= 6 || mode !== 0 || lookAt || Math.abs(d - openingAt) > 170) openingAt = undefined
      else {
        const opening = openingView(route, openingAt, city)
        if (opening) {
          const normal = camera.quaternion.clone()
          camera.lookAt(...opening.position)
          const blend = T.MathUtils.smoothstep(elapsed, 1.7, 6)
          camera.quaternion.slerp(normal, blend)
          camera.rotation.set(camera.rotation.x, camera.rotation.y, 0, 'YXZ')
          camera.fov = T.MathUtils.lerp(opening.fov, camera.fov, blend)
          camera.updateProjectionMatrix()
        }
      }
    }
    pedestrians.update(d, mode, night, elapsed)
    vegetation.update(d, elapsed)
    reflections?.update({ active: coastal, coast: nearBay && p.bay, d, time: performance.now() / 1000 })
    // The external player draws this geometry and computes its own lighting.
    // Avoid competing for GPU time with the active Metal drive.
    if (exporting) return
    storm?.update(camera, p, elapsed, speed, night, city?.aerial, touring?.ready && touring.group)
    if (!dirty) probe.tick(p, d, hour, touring?.group, livery.group, spray.mesh, storm?.drops)
    const windshield = storm && mode === 0 && !lookAt
    if (windshield) storm.beginGlass()
    if (cameraFx)
      cameraFx.draw(lookAt?.distance ?? (mode === 2 ? 122 : mode === 1 ? 12 : city ? 22 : 33), night)
    else renderer.render(scene, camera)
    if (windshield) storm.drawGlass()
    if (creditOn) creditLayer()
    redraw = !!probe.pending
  }
  return {
    render,
    sights() {
      if (!alive || !driver || !anchor) return []
      depth ??= sightDepth(renderer, scene, camera, cameraFx)
      return (frameSights ??= visibleSights(currentTargets(), camera, depth.test))
    },
    // The native exporter snapshots one stable coordinate frame between
    // district rebuilds and extracts the other camera poses in that frame.
    nativeView() {
      return {
        sightTargets: driver && anchor ? currentTargets() : [],
        scene,
        camera,
        traffic,
        touring,
        livery,
        road,
        city,
        ground,
        backdropLand,
        urban,
        landmarksGroup,
        profile,
        records,
        furniture,
        points: lastPoints,
        materials: {
          ...architecture.materials,
          ...vegetation.materials,
          asphalt,
          paint: pavementInk,
          concrete,
          solid,
          trim,
          railSteel,
          trees,
          water,
          walls,
          masonry,
          soil,
        },
      }
    },
    sampleRoad: sample,
    get surveyStats() {
      return city?.districtStats
    },
    get streetStats() {
      return districts.kinds
    },
    updateStreets(edits, preview) {
      streetRevision++
      recentEdits = edits
      previewStreet = preview
      const current = streetWindows.get(city)
      if (!current) return false
      if (edits) current.edits = edits
      city.streetscape = streetMap(city, current, preview)
      dataVersion++
      districts.invalidate()
      dirty = true
      return true
    },
    get scenery() {
      return report
    },
    get licensed() {
      return !!photograph
    },
    async prepare(at = 0, requireMap = false) {
      if (!exporting && overlookAt(route, at)?.lookAt) openingAt = at
      lastCity = at
      const loading = checkCity(at)
      if (requireMap) {
        await loading
        if (!city?.elevated || !city.aerial)
          throw Error('Map or aerial imagery unavailable at benchmark position')
      } else
        await Promise.race([
          loading,
          new Promise((resolve) => setTimeout(resolve, windows ? 23500 : 14500)),
        ])
      if (exporting) {
        let timer
        try {
          await Promise.race([
            mapsReady.promise,
            new Promise((resolve) => {
              timer = setTimeout(resolve, 8000)
            }),
          ])
        } finally {
          clearTimeout(timer)
        }
        // WebGL normally fires these PBR mask callbacks on texture upload.
        for (const wall of walls) wall.map.onUpdate?.(wall.map)
      } else if (alive) await Promise.all([vegetation.prepare(scene, camera), touring?.load])
    },
    signs,
    highways(data) {
      if (!data?.ways || !data.lamps) return
      setCorridor(track, data)
      dataVersion++
      districts.invalidate()
      dirty = true
    },
    get opposingWays() {
      const d = driver?.d
      return [
        ...new Set(
          (lastPoints?.opposite || [])
            .flat()
            .filter((r) => Math.abs(r.d - d) < 120)
            .map((p) => p.id),
        ),
      ]
    },
    streetObjects(nodes) {
      if (!Array.isArray(nodes)) return
      corridorFurniture = nodes
      if (!city) return
      furniture = combineFurniture(city, mapFurniture, nodes)
      dataVersion++
      districts.invalidate()
      dirty = true
    },
    restaurants(nodes) {
      restaurants = nodes
      if (!city || !assets) return
      const next = restaurantRecords(city, localRecords, nodes, ...assets)
      if (next === records) return
      records = next
      districts.invalidate()
      dirty = true
    },
    events(rows) {
      wayData = rows
      dataVersion++
      districts.invalidate()
      profile.events(rows)
      signs.events(rows)
      dirty = true
    },
    setWeather(value) {
      if (exporting || !alive || !!storm === (value === 'ice')) return
      if (value === 'ice') {
        const { canopies, broadleaf, verge, boughs, herbs, blades, bark, crags, terrain, earth } =
          vegetation.materials
        const { glazing, shadow, ...opaque } = architecture.materials
        storm = iceStorm(
          scene,
          renderer,
          {
            asphalt: [asphalt],
            paint: [pavementInk],
            traffic: [traffic.material],
            leaves: [canopies, broadleaf, verge, boughs, herbs, blades],
            terrain: [crags, terrain, earth, soil, ground.material],
            structure: [
              trees,
              bark,
              concrete,
              trim,
              railSteel,
              solid,
              ...masonry,
              ...Object.values(opaque),
            ],
          },
          !!cameraFx,
        )
      } else {
        storm.dispose()
        storm = null
      }
      probe.invalidate?.()
      redraw = true
    },
    roadMoisture(value) {
      damp.value = stage >= 4 ? Math.max(0, Math.min(1, value)) : 0
      redraw = true
    },
    turn(x, y) {
      if (x || y) openingAt = undefined
      orbit.set(x, y)
      redraw = true
    },
    setElapsed(seconds, speed) {
      velocity = speed
      elapsed = seconds
    },
    lookAt(place) {
      lookAt = place
      redraw = true
    },
    get focused() {
      return lookAt
    },
    get storefronts() {
      return districts.images()
    },
    nearbyBuildings() {
      if (!driver || !city?.observations) return []
      return city.observations
        .map((b) => {
          const [x, z] = city.project(b.location[1], b.location[0])
          return { ...b, distance: Math.hypot(x - driver.x, z - driver.z) }
        })
        .filter((b) => b.distance <= 190)
        .sort((a, b) => a.distance - b.distance)
    },
    get surveyCredits() {
      return survey?.credits || []
    },
    get surveyReady() {
      return surveyReady
    },
    setTime(value) {
      hour = value
    },
    get driver() {
      return driver
    },
    nearby() {
      return driver && city ? districts.nearby(driver) : []
    },
    credit(value) {
      creditOn = value
      dirty = true
    },
    get dirty() {
      return dirty || redraw || needsSignRefresh
    },
    dispose() {
      if (overlay.children.length) {
        overlay.children[0].material.map.dispose()
        overlay.children[0].material.dispose()
      }
      alive = false
      if (!scenery?.windows) windows?.dispose()
      removeFurniture()
      staging?.dispose()
      districts.dispose()
      survey?.dispose()
      pedestrians.dispose()
      horizonLayer?.dispose()
      storm?.dispose()
      spray.dispose()
      livery.dispose()
      touring?.dispose()
      probe.dispose()
      parking.dispose()
      traffic.dispose()
      vegetation.dispose()
      architecture.dispose()
      skyCycle.dispose()
      freeAerial()
      bay?.()
      signs.dispose()
      cameraFx?.dispose()
      depth?.dispose()
      window.removeEventListener('resize', resize)
      cleanupLights()
      reflections?.dispose()
      releasePBR?.()
      wallAtlas.dispose()
      storeAtlas.dispose()
      displayAtlas.dispose()
      for (const m of [
        ...walls,
        ...masonry,
        solid,
        trees,
        asphalt,
        water,
        concrete,
        soil,
        trim,
        railSteel,
        pavementInk,
      ]) {
        m.map?.dispose()
        m.dispose()
      }
      gravel?.dispose()
      backdrop.dispose()
      sun.shadow.dispose()
      clear(scene, true)
      if (!scenery?.renderer) renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export { face } from './signs'
