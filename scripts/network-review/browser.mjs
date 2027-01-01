// Browser only. Reuse the context and its texture caches across public runs.
// Rebind a complete route and track between runs, including road events,
// to avoid re-uploading the vehicle and sky materials for each dead end.
// A warmed run tests road geometry. Use --cold to isolate vehicle behavior.
import { makeWorld } from '../../src/world.js'
import { trackFor } from '../../src/trip.js'
import { WebGLRenderer, Cache, Frustum, Matrix4 } from 'three'
Cache.enabled = true

const host = document.querySelector('main')
const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
const gl = renderer.getContext()
const gpu = gl.getExtension('WEBGL_debug_renderer_info')
const device = gpu && gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL)
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))

let world, active, track
export async function run({ route, events, samples, stage, corridor, motionAt }) {
  if (world) {
    Object.assign(active, route)
    Object.assign(track, trackFor(route))
    world.signs.motion.reset()
  } else {
    track = trackFor(route)
    active = route
    world = makeWorld(host, active, track, () => {}, stage, { renderer, onDemand: false })
  }
  const shots = [],
    reports = [],
    frames = []
  try {
    world.setTime(13.75)
    world.events(events)
    world.highways(corridor)
    world.roadMoisture(0.15)
    let next = 0
    for (const { at, key, save } of samples) {
      if (at >= next) {
        await world.prepare(at)
        if (!frames.length) {
          const city = world.nativeView().city
          if (city && !city.tiled) await world.signs.city({ ...city })
        }

        next = at + 155
      }
      world.setElapsed(at / 10, 10)
      world.render(at, 0)
      if (!frames.length) {
        await frame()
        world.render(at, 0)
      }
      const { city, camera, road, points, urban } = world.nativeView()
      if (!city || !city.roads?.length) throw Error('Missing surrounding road data at ' + at)
      if (!road.children.length || !camera.position.toArray().every(Number.isFinite))
        throw Error('Empty road or nonfinite camera at ' + at)
      if (gl.isContextLost()) throw Error('Lost graphics context')
      const p = track.point(at)
      const [x, z] = city.project(p[1], p[0])
      const center = world.sampleRoad(at)
      if (Math.hypot(center.x - x, center.z - z) > 6 || !points?.length)
        throw Error('Road extent does not match the active map')
      if (city.tiled && Math.hypot(x, z) > 650) throw Error('Stale map around ' + at)
      const record = { at, key, point: p, altitude: world.driver?.y }
      if (!Number.isFinite(record.altitude)) throw Error('Invalid road elevation at ' + at)
      const prev = reports.at(-1)
      if (
        prev?.id !== city.id ||
        prev.buildings !== city.buildings.length ||
        prev.geometry !== world.streetStats
      ) {
        const walls = urban.children.flatMap((g) =>
          g.children.filter((mesh) => mesh.name.startsWith('store:/geography/')),
        )
        if (walls.some((m) => !m.material.map?.image)) {
          await Promise.all(walls.map((m) => m.material.map?.userData.ready))
          world.render(at, 0)
        }
        reports.push({
          at,
          id: city.id,
          roads: city.roads.length,
          buildings: city.buildings.length,
          elevated: city.elevated,
          aerial: !!city.aerial,
          wallTextures: walls.filter((m) => m.material.map?.image).map((m) => m.name.slice(6)),
          reliefWalls: urban.children.flatMap((g) => g.userData.photoWalls || []).map((r) => r.id),
          survey: world.surveyStats,
          opposing: world.opposingWays,
          geometry: world.streetStats,
        })
      }
      record.report = reports.length - 1
      if (save && reports.at(-1).wallTextures.length) {
        // A frustum hit is a review candidate. A vehicle or another building
        // can still hide the wall, so leave visual confirmation to the reader.
        const frustum = new Frustum().setFromProjectionMatrix(
          new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        record.wallCandidates = urban.children.flatMap((g) =>
          g.children
            .filter(
              (m) =>
                m.name.startsWith('store:/geography/') &&
                m.material.map?.image &&
                frustum.intersectsObject(m),
            )
            .map((m) => m.name.slice(6)),
        )
      }
      if (save) {
        const image = renderer.domElement.toDataURL('image/jpeg', 0.89).split(',')[1]
        if (!image || image.length < 1000) throw Error('Blank framebuffer')
        shots.push({ ...record, image })
      }
      frames.push(record)
      await frame()
    }
    let motion
    if (Number.isFinite(motionAt)) {
      const frames = []
      await world.prepare(motionAt)
      world.signs.motion.reset()
      world.render(motionAt, 0)
      let at = motionAt
      for (let i = 0; i < 144; i++) {
        const pose = world.signs.motion.advance(at, 1 / 24)
        at = pose.distanceM
        world.setElapsed(motionAt / 10 + i / 24, pose.velocity)
        world.render(at, 0)
        frames.push(renderer.domElement.toDataURL('image/jpeg', 0.95).split(',')[1])
        await frame()
      }
      motion = { frames, start: motionAt, end: at, fps: 24 }
    }
    return { device, shots, frames, reports, motion }
  } catch (error) {
    world.dispose()
    world = null
    throw error
  }
}
