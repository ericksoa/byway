import { makeRidges } from './ridges'
import { enableReflections } from './reflections'
import { upgradeMaterials } from './pbr'
import { photography } from './photography'
import { signLayer } from './signs'
import { car } from './car'
import { addLights } from './lighting'
import * as T from 'three'
import { findCity, loadCity, landmarks } from './cities'
import { roadAt } from './trip'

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
function line(batch, a, b, width, y, color) {
  const [x, z] = a,
    [u, v] = b
  const len = Math.hypot(x - u, z - v)
  if (len < 0.01) return
  const dz = ((u - x) * width) / len / 2,
    dx = ((z - v) * width) / len / 2
  batch.quad(
    [x + dx, y, z + dz],
    [u + dx, y, v + dz],
    [u - dx, y, v - dz],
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
function tileTree(batch, x, z, h, broad, tint = 1) {
  const size = h * (broad ? 0.87 : 0.64)
  const a = hash(x + z) * PI
  for (let k = 0; k < 3; k++) {
    const dx = (size * Math.cos(a + (k * PI) / 3)) / 2,
      dz = (size * Math.sin(a + (k * PI) / 3)) / 2
    batch.quad(
      [x - dx, -0.18, z - dz],
      [x + dx, -0.18, z + dz],
      [x + dx, h, z + dz],
      [x - dx, h, z - dz],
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
  const signs = signLayer(scene, route, track, sample, () => {
    dirty = true
  })
  function checkCity(d) {
    const [lon, lat] = track.point(d)
    const token = ++serial
    findCity(lat, lon).then(async (info) => {
      if (!alive || token !== serial || info?.id === requested) return
      requested = info?.id
      if (!info) {
        install(null)
        return
      }
      if (city) install(null)
      status(info.name + ' · Loading 3D map')
      try {
        const next = await loadCity(lat, lon)
        if (alive && requested === info.id) install(next)
      } catch {
        if (alive && requested === info.id) {
          install(null)
          status('Scenic simulation · City data unavailable')
        }
      }
    })
  }
  function install(next) {
    clear(landmarksGroup, true)
    clear(backdropLand)
    city = next
    anchor = null
    dirty = true
    signs.city(city)
    if (!city) {
      status('Scenic simulation')
      return
    }
    status(city.name + ' · OpenCities')
    const detailed = landmarks(city)
    landmarksGroup.add(detailed.group)
    skip = detailed.skip
    const land = new Batch(),
      blue = new Batch()
    for (const p of city.land) polygon(land, p, -0.16, [0.29, 0.267, 0.215])
    for (const p of city.water) polygon(blue, p, -0.125, [0.11, 0.28, 0.38])
    for (const p of [...city.islands, ...city.piers]) polygon(land, p, -0.1, [0.29, 0.267, 0.215])
    for (const p of city.parks) polygon(land, p, -0.09, [0.11, 0.18, 0.048])
    land.draw(backdropLand, concrete)
    const lake = blue.draw(backdropLand, water)
    if (lake) lake.name = 'lake-water'
  }
  function streets(x, z) {
    clear(urban)
    if (!city) return
    const near = (u, v, r) => (u - x) ** 2 + (v - z) ** 2 < r * r
    const facadeBatches = walls.map(() => new Batch())
    const roofs = new Batch(),
      side = new Batch(),
      leaves = new Batch(),
      cornice = new Batch()
    for (const b of city.buildings) {
      if (b.height < 1 || !b.outline.length || skip.has(b.id)) continue
      const [u, v] = b.outline[0]
      const close = near(u, v, 380)
      if (!close && !(b.height > 13 && near(u, v, b.height > 45 ? 1350 : 590))) continue
      const top = b.base + b.height,
        rnd = hash(u + v * 0.67)
      const type = b.height > 38 && rnd < 0.65 ? 0 : 1 + Math.floor(hash(u - v * 2) * 3)
      const tint = gray(0.64 + 0.6 * rnd)
      const batch = facadeBatches[type]
      const bottom = b.base ? b.base : -0.4
      for (let i = 0; i < b.outline.length; i++) {
        const [a, c] = b.outline[i],
          [e, f] = b.outline[(i + 1) % b.outline.length]
        const width = Math.hypot(a - e, c - f)
        if (width < 0.05) continue
        const shop = close && !b.base && b.height > 5 && width > 4.8
        const lobby = shop ? Math.min(top - 1.7, 4.25) : bottom
        const floors = Math.max(1, Math.round((top - lobby) / 3.45))
        batch.quad(
          [a, lobby, c],
          [e, lobby, f],
          [e, top, f],
          [a, top, c],
          Math.max(1, Math.round(width / 3)) / 5,
          floors / 5,
          tint,
          Math.round(rnd * 5) / 5,
        )
        if (shop) {
          facadeBatches[type + 4].quad(
            [a, bottom, c],
            [e, bottom, f],
            [e, lobby, f],
            [a, lobby, c],
            Math.max(1, Math.round(width / 16)),
            1,
            tint,
          )
          for (const sign of [-1, 1]) {
            const dx = ((f - c) / width) * sign * 0.32,
              dz = ((a - e) / width) * sign * 0.32
            cornice.quad(
              [a, lobby, c],
              [e, lobby, f],
              [e + dx, lobby + 0.12, f + dz],
              [a + dx, lobby + 0.12, c + dz],
              1,
              1,
              gray(0.12),
            )
            cornice.quad(
              [a + dx, lobby - 0.12, c + dz],
              [e + dx, lobby - 0.12, f + dz],
              [e + dx, lobby + 0.13, f + dz],
              [a + dx, lobby + 0.13, c + dz],
              1,
              1,
              gray(0.08),
            )
          }
        }
      }
      polygon(roofs, b.outline, top, gray(0.14 + 0.17 * rnd))
    }
    for (const { width, line: points } of city.roads) {
      if (!points.length) continue
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1],
          b = points[i]
        if (near(...a, 410) || near(...b, 410))
          line(side, a, b, clamped(width, 3, 17), -0.045, gray(0.52))
      }
    }
    for (const t of city.trees)
      if (near(t.x, t.z, 350))
        tileTree(leaves, t.x, t.z, clamped(t.height, 3, 21), true, 0.64 + hash(t.x) * 0.35)
    facadeBatches.forEach((b, i) => b.draw(urban, walls[i], true))
    cornice.draw(urban, trim, true)
    roofs.draw(urban, solid, true)
    side.draw(urban, asphalt)
    leaves.draw(urban, trees, true)
  }
  function xy(d) {
    const [lon, lat] = track.point(d)
    const [x, z] = project(lat, lon)
    if (d >= 0 && d <= route.distance) return [x, z]
    const beyond = d < 0 ? d : d - route.distance
    const a = (track.bearing(d < 0 ? 0 : route.distance) * PI) / 180
    return [x + beyond * Math.sin(a), z - beyond * Math.cos(a)]
  }
  function sample(d) {
    const [u, v] = xy(d - 5),
      [x, z] = xy(d),
      [a, b] = xy(d + 5)
    const dir = Math.atan2(a - u, v - b)
    return {
      x: x * 0.54 + (a + u) * 0.23,
      z: z * 0.54 + (b + v) * 0.23,
      dx: Math.cos(dir),
      dz: Math.sin(dir),
      dir,
    }
  }
  const pos = (p, w, y = 0) => [p.x + p.dx * w, y, p.z + p.dz * w]
  let cleanupLights = () => {}
  function corridor(d) {
    cleanupLights()
    const lights = [],
      sidewalk = new Batch(),
      rails = new Batch()
    clear(road)
    const pavement = new Batch(),
      paint = new Batch(),
      forest = new Batch(),
      detail = new Batch(),
      land = new Batch()
    const start = Math.floor((d - 320) / 4) * 4
    let before = sample(start)
    const highway = /^(I-|US-|A\d|M\d|Freeway|CA-)/i.test(roadAt(route, d))
    const wide = highway && !/CA-1$/.test(roadAt(route, d)) ? 7.95 : 4.32
    signs.draw(d, wide)
    const coast = route.from.name.includes('Monterey') || route.to.name.includes('Monterey')
    const reverse = route.from.name.includes('Monterey')
    for (let s = start + 4; s <= d + 860; s += 4) {
      const p = sample(s),
        k = s / 4
      const strip = (batch, left, right, h, color, h2 = h) =>
        batch.quad(
          pos(before, left, h),
          pos(before, right, h2),
          pos(p, right, h2),
          pos(p, left, h),
          (right - left) / 6,
          0.66667,
          color,
          0,
          (s - 4) / 6,
        )
      strip(pavement, -wide, wide, 0, gray(0.35 + 0.024 * hash(k)))
      const junction = signs.junction(s - 2)
      for (const side of [-1, 1]) {
        if (junction) continue
        strip(paint, side * 0.06, side * 0.19, 0.017, [2.4, 1.29, 0.11])
        strip(paint, side * (wide - 0.42), side * (wide - 0.28), 0.014, gray(2.55))
        if (wide > 5 && k % 3 === 0) strip(paint, side * 3.75, side * 3.89, 0.02, gray(2.7))
        const rand = hash(k * 4 + side)
        const openWater = !city && coast && side === (reverse ? -1 : 1)
        const rail = highway || openWater
        const edge = side * (wide + 0.12)
        if (rail) {
          strip(rails, edge, edge, 0.35, gray(0.28), 0.65)
          strip(rails, edge, edge + side * 0.18, 0.66, gray(0.58))
          detail.quad(
            pos(p, edge, 0),
            pos(p, edge + side * 0.1, 0),
            pos(p, edge + side * 0.1, 0.66),
            pos(p, edge, 0.66),
            1,
            1,
            gray(0.26),
          )
        } else {
          strip(detail, edge, edge + side * 0.22, 0, gray(0.27), 0.12)
          strip(sidewalk, edge + side * 0.22, edge + side * 2.7, 0.12, gray(0.85))
        }
        if (!city && !openWater) {
          for (let m = 0; m < 3; m++) {
            const size = hash(k * 7 + m + side * 3)
            const [tx, , tz] = pos(p, side * (wide + 3 + rand * 4 + m * 8 + size * 5))
            tileTree(forest, tx, tz, 5 + size * 15 + m * 3, rand > 0.79, 0.42 + size * 0.52)
          }
          strip(land, side * 6, side * 33, -0.28, [0.39, 0.52, 0.29], 0.9)
        }
        if (k % 10 === 0 && city) {
          const [tx, , tz] = pos(p, edge + side * 1)
          lights.push({ x: tx, z: tz, dx: p.dx, dz: p.dz, side })
          if (!rail && rand > 0.32)
            tileTree(forest, tx + 4 * p.dz, tz - 4 * p.dx, 6 + rand * 4, true, 0.81)
        }
      }
      before = p
    }
    cleanupLights = addLights(road, lights)
    rails.draw(road, trim, true)
    sidewalk.draw(road, concrete)
    land.draw(road, soil)
    pavement.draw(road, asphalt)
    paint.draw(road, pavementInk)
    detail.draw(road, solid, true)
    forest.draw(road, trees, true)
  }
  // Distant ridgelines are silhouettes, never connected triangles across
  // tight road bends. Coastal drives keep the seaward horizon open.
  const ridges = new T.Group()
  scene.add(ridges)
  const coastal = /Monterey/.test(route.from.name + route.to.name)
  if (stage >= 4) ridges.add(makeRidges(coastal))
  else
    for (let j = 0; j < 3; j++) {
      const hills = new Batch(),
        r = 550 + j * 185
      const crest = (i) => {
        const a = (2 * PI * i) / 1024
        const h =
          36 +
          j * 31 +
          22 * Math.sin(8 * a + j * 4) +
          20 * Math.cos(4 * a - j) +
          6 * Math.sin(a * 49) +
          hash(i % 1024) * 6
        return [r * Math.sin(a), coastal && Math.sin(a) < -0.62 ? -2 : h, r * Math.cos(a)]
      }
      for (let i = 0; i < 1024; i++) {
        const [x, y, z] = crest(i),
          [u, v, w] = crest(i + 1)
        const tone = [0.04, 0.067, 0.064].map((k) => k * (1 + 0.2 * Math.cos(i * 0.31)))
        hills.quad([x, -10, z], [u, -10, w], [u, v, w], [x, y, z], 1, 1, tone)
      }
      hills.draw(ridges, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }))
    }
  function resetOrigin(d) {
    const [lon, lat] = track.point(d)
    const xScale = Math.cos((lat * PI) / 180) * 111320
    anchor = [lon, lat]
    project = city?.project ?? ((y, x) => [(x - lon) * xScale, (lat - y) * 111320])
    ground.material.color.set(
      city
        ? city.land.length
          ? 0x456678
          : 0x958b77
        : /Monterey/.test(route.from.name + route.to.name)
          ? 0x416986
          : 0x626438,
    )
  }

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
    if (Math.abs(lastCity - d) > 320 || (d === 0 && lastCity !== 0)) {
      checkCity(d)
      lastCity = d
    }
    if (!anchor || (!city && Math.abs(track.point(d)[1] - anchor[1]) > 0.08)) {
      resetOrigin(d)
      dirty = true
    }
    const p = sample(d)
    if (dirty || Math.abs(d - lastBuild) > 155) {
      streets(p.x, p.z)
      corridor(d)
      ground.position.set(p.x, -0.22, p.z)
      lastBuild = d
      dirty = false
    }
    ridges.position.set(p.x, 0, p.z)
    const dir = (track.bearing(d + 2, 9) * PI) / 180
    const eyeHeight = [1.69, 4.6, 105][mode]
    const back = [0, 9.5, 61][mode]
    const [x, y, z] = pos(p, 1.94, eyeHeight)
    camera.position.set(x - back * Math.sin(dir), y, z + back * Math.cos(dir))
    const pitch = [-0.015, -0.18, -0.93][mode]
    camera.rotation.set(pitch, -dir, 0, 'YXZ')
    sun.position.set(p.x + 122, 147, p.z - 182)
    sun.target.position.set(p.x, 0, p.z)
    const carAt = (i, along, lane, opposite = false) => {
      const c = cars[i],
        q = sample(along)
      c.userData.roll(opposite ? -along : along)
      c.position.set(...pos(q, lane, 0.018))
      c.rotation.y = -q.dir + (opposite ? PI : 0)
    }
    cars[0].visible = mode !== 0
    if (mode !== 0) carAt(0, d, 1.94)
    carAt(1, d + 34 + Math.sin(d * 0.012) * 4, 1.94)
    for (let i = 2; i < 4; i++) carAt(i, d + 210 - ((d * 1.88 + 137 * i) % 312), -1.94, true)
    reflections?.update({
      active: !!city?.land.length || (!city && coastal),
      coast: !city && coastal,
      d,
      time: performance.now() / 1000,
    })
    if (cameraFx) cameraFx.draw(mode === 2 ? 122 : mode === 1 ? 12 : city ? 22 : 33)
    else renderer.render(scene, camera)
    if (creditOn) creditLayer()
  }
  return {
    render,
    signs,
    credit(value) {
      creditOn = value
      dirty = true
    },
    get dirty() {
      return dirty
    },
    dispose() {
      if (overlay.children.length) {
        overlay.children[0].material.map.dispose()
        overlay.children[0].material.dispose()
      }
      alive = false
      signs.dispose()
      cameraFx?.dispose()
      window.removeEventListener('resize', resize)
      cleanupLights()
      reflections?.dispose()
      releasePBR?.()
      wallAtlas.dispose()
      storeAtlas.dispose()
      for (const m of [...walls, solid, trees, asphalt, water, concrete, soil, trim, pavementInk]) {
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
