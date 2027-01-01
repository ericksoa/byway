import { openingView } from './overlooks.js'
import { tunnelSection } from './headlands.js'
import { isTransitCenter } from './transit-center.js'
import { sceneWindows } from './scene-detail.js'
import { findCity } from './cities.js'
import { warmNeighborhood } from './geography.js'
import { trackFor } from './trip.js'
import { regionAt } from './regions.js'
import { signStandard } from './sign-standards.js'
import { driveMotion } from './drive-motion.js'
import { trafficPlan } from './traffic.js'
import * as T from 'three'
import { walkingPaths } from './pedestrians.js'
import { createClearance } from './clearance.js'

// A route can cross a border inside a 300 m scene. Sample its own road
// positions, independent of the origin address or the surrounding city tile.
// Puerto Rico, for example, uses km on distance signs but mph for speed.
export function nativeRoadUnits(track, start, end) {
  function at(d) {
    const region = regionAt(...track.point(d))
    const { miles, unit } = signStandard(region)
    return { region, distanceUnit: miles ? 'mi' : 'km', speedUnit: unit }
  }
  const initial = at(start)
  let current = initial
  const unitChanges = []
  for (let d = start + 10; d < end; d += 10) {
    const next = at(d)
    if (
      !next.region ||
      (next.distanceUnit === current.distanceUnit && next.speedUnit === current.speedUnit)
    )
      continue
    unitChanges.push({ at: d, ...next })
    current = next
  }
  return { ...initial, unitChanges }
}

// Interpolate the actual concrete triangles. The walking planner checks
// parked lanes, storefronts, traffic shoulders and street furniture, but a
// side street may also interrupt an otherwise usable straight sidewalk.
export function sidewalkPaths(view, signs, start, end) {
  const { points, city, records, furniture, profile, road, materials } = view
  if (!points?.length || !city || !records?.size) return []
  const walk = road.children.find((o) => o.material === materials.concrete && !o.castShadow)
  if (!walk) return []
  const triangles = walk.geometry.attributes.position.array
  function ground(x, z, y) {
    for (let i = 0; i < triangles.length; i += 9) {
      const a = triangles[i],
        b = triangles[i + 2],
        u = x - a,
        v = z - b
      if (Math.abs(u) > 9 || Math.abs(v) > 9) continue
      const p = triangles[i + 3] - a,
        q = triangles[i + 5] - b,
        r = triangles[i + 6] - a,
        s = triangles[i + 8] - b
      const det = p * s - q * r
      if (Math.abs(det) < 1e-6) continue
      const j = (s * u - r * v) / det,
        k = (p * v - q * u) / det
      if (j < 0 || k < 0 || j + k > 1) continue
      const h = (1 - j - k) * triangles[i + 1] + j * triangles[i + 4] + k * triangles[i + 7]
      if (Math.abs(h - y) < 0.09) return h
    }
  }
  const clearance = createClearance(points, city)
  const paths = walkingPaths({
    points,
    city,
    records,
    furniture,
    p: profile.sample(start),
    span: { start: start - 96, end: end + 196 },
    signs,
    clearance,
  })
  const walkers = []
  for (const { path, scale, speed, id } of paths) {
    let run = []
    const finish = () => {
      if (run.length >= 6) {
        const n = Math.max(1, Math.floor(run.length / 11))
        for (let k = 0; k < n; k++) {
          const track = run.slice(
            Math.floor((k * run.length) / n),
            Math.floor(((k + 1) * run.length) / n),
          )
          walkers.push({
            id: id * 1000 + track[0][3],
            startM: track[0][3],
            endM: track.at(-1)[3],
            scale,
            speed,
            path: track.map(([x, y, z]) => [x, y, z]),
          })
        }
      }
      run = []
    }
    for (const p of path) {
      const y = ground(p.x, p.z, p.y)
      if (y === undefined || Math.abs((run.at(-1)?.[1] ?? y) - y) > 0.18) finish()
      if (y !== undefined) run.push([p.x, y, p.z, p.d])
    }
    finish()
  }
  return walkers
}

// The road ribbon extends well past both camera endpoints. Sample its
// centreline on a route-wide grid so the fixtures remain attached to the
// roof even as the car changes lane, and are lit on the approach.
export function tunnelFixtures(points, start, end, city) {
  const transit = isTransitCenter(city)
  const fixtures = []
  for (const p of points || []) {
    const canopy = city?.coveredWays?.has(p.row?.id) && !p.freeway && !p.row.tunnel
    if ((!p.row?.tunnel && !canopy) || p.bay || p.row.lit === 'no' || p.d % 10 !== 0) continue
    if (p.d < start - 180 || p.d > end + 180) continue
    if (p.d < p.row.at + 1.5 || p.d > p.row.until - 1.5) continue
    const vaulted = tunnelSection(p.row)
    fixtures.push({
      at: p.d,
      ...(vaulted && { mount: vaulted.mount, centered: true }),
      center: [p.x, p.y, p.z],
      forward: [p.dz, p.grade, -p.dx],
      width: p.half * 2,
      ...(canopy ? { mount: 5.67 } : transit && p.row.id === 175507524 ? { mount: 10.4 } : {}),
    })
  }
  return fixtures
}

// All binary spans are [byte offset, byte count]. Three and Godot share the
// X-east, Y-up, Z-south frame. Godot expects clockwise front faces.
const fields = { position: 3, normal: 3, color: 3, uv: 2, roadSection: 4 }

export function geometryArrays(g) {
  const arrays = {}
  for (const [name, size] of Object.entries(fields)) {
    const a = g.attributes[name]
    if (!a) continue
    if (!a.isInterleavedBufferAttribute && a.itemSize === size && a.array instanceof Float32Array)
      arrays[name] = a.array
    else {
      const values = new Float32Array(a.count * size)
      for (let j = 0; j < values.length; j++) values[j] = a.getComponent(Math.floor(j / size), j % size)
      arrays[name] = values
    }
  }
  const count = g.index?.count ?? g.attributes.position.count
  if (count % 3) throw Error('Expected a triangle mesh')
  const index = new Int32Array(count)
  if (g.index) {
    for (let i = 0; i < count; i++) index[i] = g.index.getX(i)
  } else {
    // The district worker emits two triangles per quad, duplicating two
    // corners. Share only exact duplicates, retaining hard normals, paint
    // boundaries, atlas seams and HDR vertex colors.
    const data = Object.entries(arrays).map(([key, values]) => [values, fields[key]])
    function equal(i, j) {
      for (const [values, size] of data)
        for (let k = 0; k < size; k++) if (values[i * size + k] !== values[j * size + k]) return false
      return true
    }
    const used = new Uint32Array(count)
    let vertices = 0
    for (let i = 0; i < count; i++) {
      const candidate = i % 6 === 3 ? i - 1 : i % 6 === 5 ? i - 5 : -1
      if (candidate >= 0 && equal(candidate, i)) index[i] = index[candidate]
      else {
        used[vertices] = i
        index[i] = vertices++
      }
    }
    if (vertices < count)
      for (const [key, values] of Object.entries(arrays)) {
        const size = fields[key]
        const compact = new Float32Array(vertices * size)
        for (let i = 0; i < vertices; i++)
          for (let k = 0; k < size; k++) compact[i * size + k] = values[used[i] * size + k]
        arrays[key] = compact
      }
  }
  for (let i = 0; i < count; i += 3) {
    const b = index[i + 1]
    index[i + 1] = index[i + 2]
    index[i + 2] = b
  }
  return { ...arrays, index }
}

export function nativeInstances(obj, box) {
  const g = obj.geometry
  const count = obj.isInstancedMesh ? obj.count : 1
  const matrix = new T.Matrix4(),
    instances = [],
    colors = []
  if (!g.boundingBox) g.computeBoundingBox()
  const bounds = new T.Box3()
  for (let j = 0; j < count; j++) {
    if (obj.isInstancedMesh) {
      obj.getMatrixAt(j, matrix)
      matrix.premultiply(obj.matrixWorld)
    } else matrix.copy(obj.matrixWorld)
    if (box && !bounds.copy(g.boundingBox).applyMatrix4(matrix).intersectsBox(box)) continue
    instances.push(...matrix.elements)
    const tint = obj.instanceColor || g.attributes.enamel
    if (tint) colors.push(tint.getX(j), tint.getY(j), tint.getZ(j))
  }
  return {
    instances: new Float32Array(instances),
    instanceColors: colors.length ? new Float32Array(colors) : null,
  }
}

// Godot installs these materials from its own pavement and foliage libraries.
// Preserve the complete material schema, without copying the browser atlases.
const nativeLibrary = new Set([
  'asphalt',
  'paint',
  'concrete',
  'canopies',
  'boughs',
  'herbs',
  'bark',
  'trees',
  'blades',
  'broadleaf',
  'verge',
  'treeShade',
])
export async function materialTextures(data, material, texture) {
  const local = nativeLibrary.has(data.name)
  for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'])
    data[k] = local ? null : await texture(material[k])
}

// A session worker hands us the content IDs it actually received for the last
// section. Even procedurally drawn signs can be reused if every byte matches.
export function sectionUploader(token, prior = [], request = fetch) {
  const available = new Set(prior)
  return async (file, body) => {
    if (available.size && file.startsWith('textures/') && body.size >= 16384) {
      const digest = await crypto.subtle.digest('SHA-256', await body.arrayBuffer())
      const id = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
      if (available.has(id)) {
        const copy = await request(token + file, { method: 'POST', headers: { 'X-Byway-Copy': id } })
        if (copy.ok) return
        if (copy.status !== 409) throw Error('Copy failed ' + file)
      }
    }
    const r = await request(token + file, { method: 'POST', body })
    if (!r.ok) throw Error('Write failed ' + file)
  }
}

// An empty survey is a completed lookup too. Do not make every section with
// no local survey (or no visible models) wait for a credit to appear.
export async function waitForSurvey(ready, timeout = 22000) {
  if (!ready) return
  let timer
  try {
    await Promise.race([
      ready,
      new Promise((resolve) => {
        timer = setTimeout(resolve, timeout)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

function textureWriter(post) {
  const images = new Map()
  return async function texture(t) {
    const img = t?.image
    if (!img?.width || !img?.height || t.isRenderTargetTexture) return null
    if (!images.has(img)) {
      let blob
      if (img.src?.startsWith(location.origin + '/') && /\.(png|webp|jpe?g)$/i.test(img.src)) {
        const response = await fetch(img.src)
        if (!response.ok) throw Error('Texture unavailable ' + img.src)
        blob = await response.blob()
      } else {
        const canvas = document.createElement('canvas')
        canvas.width = img.width
        canvas.height = img.height
        const ctx = canvas.getContext('2d')
        if (img.data) {
          if (img.data.length !== img.width * img.height * 4 || img.data.BYTES_PER_ELEMENT !== 1)
            return null
          ctx.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0)
        } else ctx.drawImage(img, 0, 0)
        // The registered photographs are opaque. Keep alpha and exact
        // channel values on maps, data textures and generated sign atlases.
        blob = await new Promise((resolve) =>
          t.userData.facade ? canvas.toBlob(resolve, 'image/jpeg', 0.96) : canvas.toBlob(resolve),
        )
      }
      const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/jpeg' ? 'jpg' : 'png'
      const path = 'textures/' + images.size + '.' + ext
      images.set(img, path)
      await post(path, blob)
    }
    // Original glTF UVs for PLATEAU, canvas UVs for signs. Consumers must
    // apply flipY after repeat/offset and only when the texture asks for it.
    return {
      path: images.get(img),
      repeat: t.repeat.toArray(),
      offset: t.offset.toArray(),
      flipY: t.flipY,
      wrap: t.wrapS === T.RepeatWrapping,
    }
  }
}
// A neighboring vehicle can fail a clearance check for several frames at a
// corner. Omit unsafe encounters before they enter the shot, instead of
// letting a car blink out beside the camera and reappear after the corner.
function continuousTraffic(frames) {
  const omit = new Set()
  let prior
  for (const frame of frames) {
    const current = new Map(frame.cars.map((c) => [c.id, c]))
    if (prior) {
      for (const [before, after] of [
        [prior, current],
        [current, prior],
      ]) {
        for (const [id, c] of before) {
          const ahead = c.station - frame.distanceM
          if (id !== 0 && !after.has(id) && ahead > -9 && ahead < 31 && c.opacity > 0.15) omit.add(id)
        }
      }
    }
    prior = current
  }
  for (const f of frames) f.cars = f.cars.filter((c) => !omit.has(c.id))
}

export function sampleFrames(profile, track, start, end, speed, fps, events = profile.motionEvents) {
  return framesForMotion(profile, track, fps, driveMotion(profile, track, start, end, speed, events))
}

function framesForMotion(profile, track, fps, motion) {
  const frames = []
  const q = new T.Quaternion()
  const duration = motion.duration
  const steps = Math.max(1, Math.ceil(duration * fps - 1e-8))
  for (let i = 0; i <= steps; i++) {
    const time = duration * (i / steps)
    const { distanceM, brake, velocity, flow } = motion.sample(time)
    const p = profile.pose(distanceM)
    const position = [p.x, p.y + 1.64, p.z]
    const quaternion = q.setFromEuler(new T.Euler(p.pitch - 0.024, -p.dir, 0, 'YXZ')).toArray()
    const cars = trafficPlan(distanceM, track, profile, flow)
    const ego = cars.find((c) => c.id === 0)
    if (ego) ego.brake = Math.max(ego.brake, brake)
    frames.push({
      distanceM,
      timeS: i / fps,
      position,
      quaternion,
      cars,
      tunnel: !!p.row?.tunnel || undefined,
      stopped: velocity === 0 || undefined,
    })
  }
  continuousTraffic(frames)
  return frames
}
// A session has its own short-lived page and exactly one route. Warm the
// next two windows while the renderer builds this one. Never share a
// window between drives or issue lookup requests beyond the destination.
let prepared, renderer
export function primeRoad(route, station, length) {
  if (!prepared) {
    const track = trackFor(route)
    prepared = { track, windows: sceneWindows(track, 6) }
  }
  const { track, windows } = prepared
  for (let n = 0; n < 3; n++) {
    const d = station + n * length
    if (d >= track.distance) break
    const [lon, lat] = track.point(d)
    findCity(lat, lon)
      .then((info) => {
        windows.load(d, !info?.trees, n > 0)
        if (!info) warmNeighborhood(lat, lon).catch(() => {})
      })
      .catch(() => {})
  }
}
export async function capture({
  route,
  start,
  end,
  fps,
  speed,
  hour,
  signs,
  supplemental,
  radius,
  token,
  priorTextures,
  scenery = false,
  session = false,
}) {
  const { makeWorld } = await import('./world.js')
  // The road/sign window extends at least 165m behind the current station.
  // Keep the complete clip in a single, stable projection for the native app.
  const station = (start + end) / 2
  const track = trackFor(route)
  const world = makeWorld(document.querySelector('main'), route, track, console.log, 5, {
    nativeExport: true,
    renderer: session
      ? (renderer ??= new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }))
      : null,
    windows: session && scenery ? prepared?.windows : null,
    onDemand: scenery,
  })
  try {
    await world.prepare(station)
    world.events(signs)
    world.signs.roadside(supplemental.rows)
    if (supplemental.objects) world.streetObjects(supplemental.objects)
    if (supplemental.highways) world.highways(supplemental.highways)
    if (supplemental.restaurants) world.restaurants(supplemental.restaurants)
    world.setTime(hour)
    const [lon, lat] = track.point(station)
    await waitForSurvey(world.surveyReady)
    await document.fonts.ready
    world.render(station, 0)
    const view = world.nativeView()
    const {
      scene,
      profile,
      city,
      traffic,
      touring,
      livery,
      road,
      urban,
      backdropLand,
      landmarksGroup,
      ground,
    } = view
    // Wait for the actual image decodes, including signs added by the last
    // survey update. A fixed number of WebGL frames could race the network.
    const pending = new Set()
    scene.traverseVisible((obj) => {
      const ready = obj.material?.map?.userData?.ready
      if (ready) pending.add(ready)
    })
    if (pending.size) await waitForSurvey(Promise.allSettled(pending), 8000)
    scene.updateMatrixWorld(true)
    const motion = driveMotion(profile, track, start, end, speed, signs, session)
    const frames = framesForMotion(profile, track, fps, motion)
    const timeScale = frames.at(-1).timeS / motion.duration
    const signalPhases = motion.signals.map(({ id, amber, red, green }) => ({
      id,
      amber: amber * timeScale,
      red: red * timeScale,
      green: green * timeScale,
    }))
    const box = new T.Box3()
      .setFromPoints(frames.map((f) => new T.Vector3(...f.position)))
      .expandByScalar(radius)
    const post = sectionUploader(token, priorTextures)
    const meshes = [],
      materials = [],
      parts = [],
      materialIds = new Map(),
      keys = new Map()
    let byteLength = 0
    function store(data) {
      if (!data) return null
      const field = [byteLength, data.byteLength]
      parts.push(data)
      byteLength += data.byteLength
      return field
    }
    for (const [k, m] of Object.entries(view.materials)) {
      if (Array.isArray(m)) m.forEach((el, i) => keys.set(el, k + i))
      else keys.set(m, k)
    }
    const texture = textureWriter(post)
    async function material(m, name) {
      if (!materialIds.has(m)) {
        const data = {
          name: keys.get(m) || m.name || name,
          color: m.color?.toArray() || [1, 1, 1],
          emissive: m.emissive?.toArray() || [0, 0, 0],
          emissiveIntensity: m.emissiveIntensity ?? 0,
          opacity: m.opacity,
          roughness: m.roughness ?? 0.85,
          metalness: m.metalness ?? 0,
          alphaTest: m.alphaTest,
          doubleSided: m.side === T.DoubleSide,
          vertexColors: !!m.vertexColors,
          transparent: m.transparent,
          normalScale: m.normalScale?.toArray(),
          aoMapIntensity: m.aoMapIntensity,
        }
        await materialTextures(data, m, texture)
        if (m.userData?.tower) {
          data.towerStone = await texture(view.materials.walls[2].map)
          data.towerGlass = await texture(view.materials.walls[0].map)
        }
        materialIds.set(m, materials.length)
        materials.push(data)
      }
      return materialIds.get(m)
    }
    const layers = new Map([
      [urban, 'urban'],
      [road, 'road'],
      [landmarksGroup, 'landmarks'],
      [backdropLand, 'backdrop'],
    ])
    const omit = new Set([traffic.group, touring?.group, livery.group, ground])
    // Keep the entire structure when the drive crosses it. Other routes
    // use the same distance culling as buildings for distant infrastructure.
    const onBridge = [start, station, end].some((d) => profile.sample(d).bay)
    const todo = []
    scene.traverseVisible((obj) => {
      if (
        !obj.isMesh ||
        !obj.geometry.attributes.position ||
        !obj.material.visible ||
        obj.material.isShaderMaterial
      )
        return
      let layer = 'other'
      for (let p = obj; p; p = p.parent) {
        if (omit.has(p) || p.name === 'Sidewalk pedestrians' || p.name === 'Sky') return
        if (layers.has(p)) layer = layers.get(p)
        if (p.name === 'MLIT PLATEAU') layer = 'plateau'
        if (p.name === 'San Francisco–Oakland Bay Bridge') layer = 'bridge'
        if (p.name === 'Mapped curb parking') layer = 'parking'
      }
      if (layer === 'other' && obj.material.map?.image instanceof HTMLCanvasElement) layer = 'signs'
      todo.push({ obj, layer })
    })
    for (const { obj, layer } of todo) {
      const g = obj.geometry,
        m = obj.material
      const unlimited =
        (layer === 'bridge' && onBridge) ||
        layer === 'landmarks' ||
        layer === 'backdrop' ||
        ['terrain', 'earth'].includes(obj.name)
      const { instances, instanceColors } = nativeInstances(obj, unlimited ? null : box)
      if (!instances.length) continue
      const arrays = geometryArrays(g)
      const spans = {}
      for (const key of [...Object.keys(fields), 'index']) spans[key] = store(arrays[key])
      const name = obj.name || keys.get(m) || (layer === 'plateau' ? obj.parent.name : layer)
      meshes.push({
        name,
        layer,
        source: obj.parent.userData.source,
        material: await material(m, name),
        ...spans,
        instances: store(instances),
        instanceColors: store(instanceColors),
        castShadow: obj.castShadow,
      })
    }
    console.log('Native mesh bytes', byteLength)
    await post('scene.bin', new Blob(parts))
    return {
      schema: 'byway.native.v1',
      ...nativeRoadUnits(track, start, end),
      scenery: world.scenery,
      privateScenery: city?.streetscape?.some((f) => f.source === 'local') || undefined,
      opposingWays: world.opposingWays,
      openingView: openingView(route, start, city),
      sightTargets: view.sightTargets ?? [],
      walkers: sidewalkPaths(view, world.signs, start, end),
      tunnelFixtures: tunnelFixtures(view.points, start, end, city),
      mapRoads: (city?.roads || [])
        .filter((r) =>
          r.line.some(
            ([x, z]) => Math.hypot(x - frames[0].position[0], z - frames[0].position[2]) < 825,
          ),
        )
        .map(({ line, width }) => ({ line, width })),
      signalPhases,
      timeOffsetS: start / speed,
      route,
      city: city?.id,
      coastal: !!(city?.ocean || city?.land?.length || onBridge),
      center: city?.center || [lat, lon],
      frames,
      plates: await traffic.plates.export(texture, frames),
      // Chase camera history stays in this section's own map projection.
      approach: Array.from({ length: Math.min(28, Math.floor(start * 4)) + 1 }, (_, i) => {
        const p = profile.pose(start - 0.25 * (Math.min(28, Math.floor(start * 4)) - i))
        return [p.x, p.y + 1.64, p.z]
      }),
      startM: start,
      endM: end,
      hour,
      fps,
      fov: view.camera.fov,
      materials,
      meshes,
      byteLength,
      mappedContext: city?.contextStats,
      curbParking: (view.points.parking || []).map((s) => ({
        at: s.d,
        side: s.side,
        observation: s.observation,
      })),
      streetObjects: urban.children.flatMap((o) =>
        (o.userData.osmIds || []).map((id) => ({ id, kind: o.name.slice(6) })),
      ),
      buildingObservations: city?.observations || [],
      buildingModels: urban.children.find((g) => g.userData.kinds)?.userData.kinds || {},
      photoWalls: urban.children
        .flatMap((g) => g.userData.photoWalls || [])
        .filter((f) => meshes.some((m) => m.name === f.material)),
      surveyCredits: world.surveyCredits,
      sources: [
        ...(route.attribution || []),
        {
          name: 'Köppen–Geiger climate zones, adapted',
          author: 'Beck et al. (2023)',
          license: 'CC BY 4.0',
          licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
          url: 'https://doi.org/10.6084/m9.figshare.21789074.v2',
        },
        {
          name: 'GeoNames city index, adapted',
          author: 'GeoNames',
          license: 'CC BY 4.0',
          licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
          url: 'https://www.geonames.org/',
        },
        {
          name: 'US Census Bureau state boundaries (2024)',
          url: 'https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html',
          license: 'Public domain',
        },
        { name: 'Natural Earth', url: 'https://www.naturalearthdata.com/', license: 'Public domain' },
        ...(city?.sources || []),
        ...(city?.aerial?.attribution ? [city.aerial.attribution] : []),
        ...(city?.observations || []).flatMap((o) =>
          o.photos.map((p) => ({ ...p, name: o.name + ' · ' + p.title })),
        ),
        ...world.storefronts.filter((r) => r.photo).map((r) => r.photo),
      ],
      signs: signs.filter((s) => (s.until ?? s.at) >= start - 120 && s.at <= end + 350),
    }
  } finally {
    world.dispose()
  }
}
