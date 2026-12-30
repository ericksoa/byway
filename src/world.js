import { loadFurniture, addFurniture } from './furniture.js'
import { loadBusinesses } from './businesses.js'
import { createFrontages } from './frontages.js'
import { roadProfile } from './profile.js'
import { roadRibbon, pos } from './roadway.js'
import { terrainPatch } from './terrain.js'
import { projection, loadNeighborhood, loadHeights, aerialPatch } from './geography.js'
import { inBay, addBayBridge } from './bay-bridge.js'
import { daylight } from './daylight.js'
import { makeRidges } from './ridges'
import { enableReflections } from './reflections'
import { upgradeMaterials } from './pbr'
import { photography } from './photography'
import { signLayer } from './signs'
import { car } from './car'

import * as T from 'three'
import { findCity, loadCity, landmarks } from './cities'

const PI = Math.PI
const hash = (n) => {
  const u = Math.sin(n * 47.4731) * 43758.5453
  return u - Math.floor(u)
}
const gray = (n) => [n, n, n]
const clamped = (v, min, max) => Math.max(min, Math.min(max, v))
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
      o.geometry.dispose()
      if (materials) o.material.dispose()
    }
  })
  group.clear()
}
// Collect triangles by surface. One draw call for an entire street's windows,
// another for all the lane markings, rather than a scene node per feature.
class Batch {
  p = []
  uv = []
  c = []
  vertex(v, u, t, color) {
    this.p.push(...v)
    this.uv.push(u, t)
    this.c.push(...color)
  }
  quad(a, b, c, d, w = 1, h = 1, color = gray(1), offset = 0, v = 0) {
    this.vertex(a, offset, v, color)
    this.vertex(b, offset + w, v, color)
    this.vertex(c, offset + w, v + h, color)
    this.vertex(c, offset + w, v + h, color)
    this.vertex(d, offset, v + h, color)
    this.vertex(a, offset, v, color)
  }
  draw(group, mat, cast = false) {
    if (!this.p.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    geo.computeVertexNormals()
    return mesh(group, geo, mat, cast)
  }
}
function polygon(batch, outline, y, tone) {
  if (outline.length < 3) return
  const points = outline.map(([x, z]) => new T.Vector2(x, z))
  for (const face of T.ShapeUtils.triangulateShape(points, [])) {
    for (const i of face) {
      const [x, z] = outline[i]
      batch.vertex([x, y, z], x / 5, z / 5, tone)
    }
  }
}
function line(batch, a, b, width, y, color, h = y) {
  const [x, z] = a,
    [u, v] = b
  const len = Math.hypot(x - u, z - v)
  if (len < 0.01) return
  const dz = ((u - x) * width) / len / 2,
    dx = ((z - v) * width) / len / 2
  batch.quad(
    [x + dx, y, z + dz],
    [u + dx, h, v + dz],
    [u - dx, h, v - dz],
    [x - dx, y, z - dz],
    len / 6,
    width / 6,
    color,
  )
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
function tileTree(batch, x, z, h, broad, tint = 1, ground = 0) {
  const size = h * (broad ? 0.87 : 0.64)
  const a = hash(x + z) * PI
  for (let k = 0; k < 3; k++) {
    const dx = (size * Math.cos(a + (k * PI) / 3)) / 2,
      dz = (size * Math.sin(a + (k * PI) / 3)) / 2
    batch.quad(
      [x - dx, ground - 0.18, z - dz],
      [x + dx, ground - 0.18, z + dz],
      [x + dx, h + ground, z + dz],
      [x - dx, h + ground, z - dz],
      broad ? 0.565 : 0.426,
      1,
      gray(tint),
      broad ? 0.433 : 0.002,
    )
  }
}
export function makeWorld(host, route, track, status, stage = 5) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(62, 1, 0.13, 5800)
  const sky = new T.TextureLoader()
  function map(name) {
    const texture = sky.load('/surface/' + name + '.webp', (t) => {
      t.userData.onLoad.forEach((fn) => fn())
      dirty = true
    })
    texture.userData.onLoad = []
    texture.colorSpace = T.SRGBColorSpace
    texture.wrapS = texture.wrapT = T.RepeatWrapping
    texture.anisotropy = 8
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
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -104, right: 104, top: 104, bottom: -104, near: 1, far: 610 })
  sun.shadow.bias = -0.00018
  sun.shadow.normalBias = 0.045
  sun.shadow.radius = 2
  scene.add(sun, sun.target, hemi)
  const mat = (options) =>
    new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, ...options })
  const surface = map('asphalt')

  const wallAtlas = map('facades'),
    storeAtlas = map('stores')
  const walls = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const texture = facadeMap(i < 4 ? wallAtlas : storeAtlas, i % 4, i >= 4)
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
  const cars = [0x8a4e37, 0xbcc4c7, 0x263343, 0xcccbc5].map(car)
  scene.add(...cars)
  const ground = mesh(
    scene,
    new T.PlaneGeometry(5000, 5000),
    new T.MeshStandardMaterial({ color: 0x656340, roughness: 0.42 }),
    false,
  )
  ground.rotation.x = -PI / 2
  let dirty = true
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    renderer.setSize(w, h, false)
    dirty = true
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
  // Mix a second scale and angle of the same surveyed asphalt surface
  // so a single tar seam cannot run down an entire road.
  asphalt.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `
      #include <map_fragment>
      vec2 grainUV=mat2(.798,-.612,.612,.798)*vMapUv*1.37;
      float variation=sin(vMapUv.y*.67+vMapUv.x*.31)*.15;
      vec3 second=texture2D(map,grainUV).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,second*vColor.rgb,.49+variation);
    `,
    )
  }
  const masonry = ['brick_wall_001', 'concrete_wall_007'].map((name) =>
    mat({ map: map(name), roughness: 0.89 }),
  )
  const frontages = createFrontages({ Batch, group: urban, walls, masonry, trim, solid })
  const skyCycle = daylight({ scene, camera, renderer, sun, hemi, walls, backdrop })
  let hour = 17.3,
    night = 0
  const releasePBR =
    stage >= 2
      ? upgradeMaterials({
          asphalt,
          concrete,
          soil,
          trim,
          solid,
          pavementInk,
          walls,
          changed: () => {
            dirty = true
          },
        })
      : null
  const reflections =
    stage >= 3 ? enableReflections({ scene, ground, waterGroup: backdropLand, sun, renderer }) : null
  const cameraFx = stage >= 1 ? photography(renderer, scene, camera, sun, stage) : null
  const profile = roadProfile(route, track)
  const sample = profile.sample
  let furniture = [],
    removeFurniture = () => {},
    records,
    cleanupLights = () => {},
    bay,
    driver,
    coastal = false,
    nearBay = false
  const signs = signLayer(scene, route, track, sample, () => {
    dirty = true
  })
  const aerialIndex = fetch('/aerial/catalog.json')
    .then((r) => r.json())
    .catch(() => ({}))
  const originFor = (lon, lat) => lat >= 37.75 && lat <= 37.86 && lon >= -122.43 && lon <= -122.285
  const betweenCities = (lon, lat) => inBay(lon, lat) && lon > -122.378 && lon < -122.315 && lat > 37.79

  const unavailable = new Set()
  function checkCity(d) {
    const [lon, lat] = track.point(d),
      token = ++serial
    return findCity(lat, lon).then(async (info) => {
      if (!alive || token !== serial) return
      const connector =
        betweenCities(lon, lat) &&
        !info &&
        /^I[- ]80/.test(route.roads.findLast((r) => r.at <= d)?.name || '')
      if (connector) {
        if (requested !== 'connector') {
          requested = 'connector'
          install(null)
          status('Bay Bridge · OpenCities')
        }
        return
      }
      if (info && unavailable.has(info.id)) info = null
      if (info && city?.id === info.id) {
        requested = info.id
        if (city?.id === info.id && city.aerial?.dynamic) {
          const [x, z] = city.project(lat, lon)
          if (Math.hypot(x - city.aerial.x, z - city.aerial.z) > 1450) loadGroundPhoto(city, lat, lon)
        }
        return
      }
      if (!info && city?.tiled && Math.hypot(...city.project(lat, lon)) < 420) {
        requested = city.id
        status('OpenStreetMap · ' + (city.elevated ? 'Terrain Tiles' : 'Elevation unavailable'))
        return
      }
      const key = info?.id || 'tile-' + Math.floor(lon * 230) + '-' + Math.floor(lat * 265)
      if (requested === key) return
      requested = key
      if (city && Math.hypot(...city.project(lat, lon)) > (city.reach || 1200) + 250) install(null)
      status(info ? info.name + ' · Loading map' : 'Loading mapped surroundings')
      try {
        let next = info ? await loadCity(lat, lon).catch(() => null) : null
        if (!next) {
          if (info) unavailable.add(info.id)
          next = await loadNeighborhood(lat, lon)
        }
        if (!alive || requested !== key) return
        install(next)
        requested = next.id
        if (!next.tiled && !next.elevated) {
          loadHeights(lat, lon)
            .then((dem) => {
              if (dem && alive && city === next) {
                next.ground = (x, z) => dem(...next.unproject(x, z))
                next.elevated = true
                dirty = true
              }
            })
            .catch(() => {})
        }
        loadFurniture(next)
          .then((rows) => {
            if (alive && city === next) {
              furniture = rows
              dirty = true
            }
          })
          .catch(() => {})
        loadBusinesses(next)
          .then((rows) => {
            if (alive && city === next) {
              records = rows
              dirty = true
            }
          })
          .catch(() => {})
        const img = (await aerialIndex)[next.id]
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
              texture.anisotropy = 8
              next.aerial = {
                texture,
                radius: img.radius,
                material: mat({ map: texture, roughness: 0.88 }),
              }
              applyPhoto?.(next.aerial)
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
  let applyPhoto,
    redraw = false
  let aerialRequest
  function loadGroundPhoto(next, lat, lon) {
    if (aerialRequest === next) return
    aerialRequest = next
    return aerialPatch(lat, lon, next)
      .then((img) => {
        if (!img || !alive || city !== next) return
        const texture = new T.CanvasTexture(img.canvas)
        texture.colorSpace = T.SRGBColorSpace
        texture.anisotropy = 8
        freeAerial()
        city.aerial = {
          ...img,
          dynamic: true,
          texture,
          material: mat({ map: texture, roughness: 0.93 }),
        }
        creditFor = null
        applyPhoto?.(city.aerial)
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
  function install(next) {
    freeAerial()
    clear(landmarksGroup, true)
    clear(backdropLand)
    city = next
    applyPhoto = undefined
    records = null
    furniture = []
    anchor = null
    dirty = true
    signs.city(city)
    if (!city) return
    status(
      city.tiled
        ? 'OpenStreetMap · ' + (city.elevated ? 'Terrain Tiles' : 'Elevation unavailable')
        : city.name + ' · OpenCities',
    )
    const detailed = landmarks(city)
    for (const model of detailed.group.children) {
      model.geometry.computeBoundingBox()
      const center = model.geometry.boundingBox.getCenter(new T.Vector3())
      if (!/bridge|pier/i.test(model.name)) model.position.y = city.ground(center.x, center.z)
    }
    landmarksGroup.add(detailed.group)
    skip = detailed.skip
    const blue = new Batch()
    for (const outline of city.water) {
      if (!outline.length) continue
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
  }
  function resetOrigin(d) {
    const [lon, lat] = track.point(d)
    anchor = [lon, lat]
    project = city?.project ?? projection(lat, lon).project
    profile.setMap(city, project)
    bay?.()
    bay = null
    nearBay = originFor(lon, lat)
    if (nearBay) bay = addBayBridge(scene, project)
    coastal = !!city?.land.length || nearBay || !!city?.ocean
    ground.material.color.set(coastal ? 0x48647a : 0x555143)
  }
  function streets(p, points) {
    removeFurniture()
    clear(urban)
    if (!city) return
    const roofs = new Batch(),
      side = new Batch(),
      leaves = new Batch()
    removeFurniture = addFurniture(urban, city, furniture, p, points)
    frontages.build(city, records, skip, p.x, p.z, roofs, polygon)
    const height = (x, z) => city.ground(x, z)
    const near = (x, z, r) => (x - p.x) ** 2 + (z - p.z) ** 2 < r * r
    for (const road of city.roads) {
      const linePts = road.line
      if (!linePts.length || road.brunnel === 'tunnel') continue
      for (let i = 1; i < linePts.length; i++) {
        const a = linePts[i - 1],
          b = linePts[i]
        if (!near(...a, 460) && !near(...b, 460)) continue
        const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 11))
        let last = a
        for (let j = 1; j <= n; j++) {
          const next = [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n]
          line(
            side,
            last,
            next,
            clamped(Number(road.width) || 5, 2, 18),
            height(...last) - 0.135,
            greyRoad,
            height(...next) - 0.135,
          )
          last = next
        }
      }
    }
    for (const t of city.trees)
      if (near(t.x, t.z, 335))
        tileTree(
          leaves,
          t.x,
          t.z,
          clamped(t.height, 3, 21),
          true,
          0.61 + hash(t.x) * 0.44,
          height(t.x, t.z),
        )
    applyPhoto = terrainPatch({
      group: urban,
      city,
      x: p.x,
      z: p.z,
      roadPoints: points,
      soil,
      concrete,
      coastal,
      plant: (u, v, h) => tileTree(leaves, u, v, h, false, 0.5 + hash(u) * 0.4, height(u, v)),
    })
    roofs.draw(urban, solid, true)
    side.draw(urban, asphalt)
    leaves.draw(urban, trees, true)
  }
  const greyRoad = gray(0.49)
  const ridges = makeRidges(false)
  scene.add(ridges)

  // CaptureStream reads only the WebGL canvas. Include source attribution
  // inside exported frames even though navigation controls stay off camera.
  const overlay = new T.Scene(),
    ortho = new T.OrthographicCamera(0, 1, 1, 0, 0, 2)
  let creditOn = false,
    creditFor
  function creditLayer() {
    if (creditFor !== city?.id || !overlay.children.length) {
      const previous = overlay.children[0]
      if (previous) {
        previous.material.map.dispose()
        previous.material.dispose()
        overlay.clear()
      }
      creditFor = city?.id
      const label = document.createElement('canvas')
      const names = (city?.sources || []).map((s) => s.name).filter((n) => !n.includes('OpenStreetMap'))
      if (city?.aerial?.source) names.push(city.aerial.source)
      const lines = ['Map: OpenCities · © OpenStreetMap contributors · ODbL 1.0']
      if (names.length) lines.push(names.join(' · '))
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
  function render(d, mode = 0) {
    if (!alive) return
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
      dirty = false
      profile.build(d)
      const center = sample(d)
      cleanupLights()
      clear(road)
      const { points, lights } = roadRibbon({
        Batch,
        group: road,
        track,
        sample,
        signs,
        d,
        city,
        route,
        materials: { asphalt, paint: pavementInk, solid, trim, concrete },
      })
      cleanupLights = lights
      streets(center, points)
      ground.position.set(
        center.x,
        coastal ? -0.22 : city ? Math.min(-350, center.y - 450) : -0.22,
        center.z,
      )
      lastBuild = d
    }
    const p = (driver = sample(d))
    p.elevationKnown = p.bay || !!city?.elevated
    const dir = (track.bearing(d + 2, 9) * PI) / 180
    const back = [0, 9.5, 61][mode]
    const [x, y, z] = pos(p, p.offset, [1.64, 4.65, 120][mode])
    const slope = Math.atan((profile.height(d + 14) - profile.height(d - 4)) / 18)
    camera.position.set(
      x - back * Math.sin(dir),
      y - (mode === 1 ? back * p.grade : 0),
      z + back * Math.cos(dir),
    )
    camera.rotation.set([slope - 0.024, slope - 0.18, -1.075][mode], -dir, 0, 'YXZ')
    ridges.visible = !coastal && !city?.elevated
    ridges.position.set(p.x, p.y - 3, p.z)
    night = skyCycle.update(hour, lat, lon, p, dir)
    bay?.night(night)
    signs.update(night)
    cleanupLights.night?.(night)
    frontages.night(night)
    const carAt = (i, along, kind) => {
      const c = cars[i],
        q = sample(along)
      const parallel = kind === 'passing'
      const opposite = kind === 'opposite'
      const offset = opposite
        ? q.divider - q.direction * q.lane * 0.5
        : parallel
          ? q.offset + (q.lanes % 2 ? 1 : -1) * q.direction * q.lane
          : q.offset
      c.visible =
        along >= 0 &&
        along <= track.distance &&
        (!opposite || (!q.oneway && q.lanes > 1)) &&
        Math.abs(offset) < q.half - 0.72
      if (!c.visible) return
      c.userData.roll(opposite ? -along : along)
      c.position.set(...pos(q, offset, 0.018))
      c.rotation.set((opposite ? -1 : 1) * Math.atan(q.grade), -q.dir + (opposite ? PI : 0), 0, 'YXZ')
    }
    cars[0].visible = mode !== 0
    if (mode !== 0) carAt(0, d, 'driver')
    carAt(1, d + 34 + Math.sin(d * 0.012) * 4, 'ahead')
    for (let i = 2; i < 4; i++) {
      if (p.oneway) carAt(i, d + 125 - ((d * 0.13 + 101 * i) % 195), 'passing')
      else carAt(i, d + 210 - ((d * 1.88 + 137 * i) % 312), 'opposite')
    }
    reflections?.update({ active: coastal, coast: nearBay && p.bay, d, time: performance.now() / 1000 })
    if (cameraFx) cameraFx.draw(mode === 2 ? 122 : mode === 1 ? 12 : city ? 22 : 33, night)
    else renderer.render(scene, camera)
    if (creditOn) creditLayer()
    redraw = false
  }
  return {
    render,
    async prepare(at = 0, requireMap = false) {
      lastCity = at
      const loading = checkCity(at)
      if (requireMap) {
        await loading
        if (!city?.elevated || !city.aerial)
          throw Error('Map or aerial imagery unavailable at benchmark position')
      } else await Promise.race([loading, new Promise((resolve) => setTimeout(resolve, 7500))])
    },
    signs,
    events(rows) {
      profile.events(rows)
      signs.events(rows)
      dirty = true
    },
    setTime(value) {
      hour = value
    },
    get driver() {
      return driver
    },
    nearby() {
      return driver && city ? frontages.nearby(driver) : []
    },
    credit(value) {
      creditOn = value
      dirty = true
    },
    get dirty() {
      return dirty || redraw
    },
    dispose() {
      if (overlay.children.length) {
        overlay.children[0].material.map.dispose()
        overlay.children[0].material.dispose()
      }
      alive = false
      removeFurniture()
      frontages.dispose()
      skyCycle.dispose()
      freeAerial()
      bay?.()
      signs.dispose()
      cameraFx?.dispose()
      window.removeEventListener('resize', resize)
      cleanupLights()
      reflections?.dispose()
      releasePBR?.()
      wallAtlas.dispose()
      storeAtlas.dispose()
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
        pavementInk,
      ]) {
        m.map?.dispose()
        m.dispose()
      }
      backdrop.dispose()
      sun.shadow.dispose()
      clear(scene, true)
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}

export { face } from './signs'
