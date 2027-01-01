import { WebGLRenderer, Vector3, Raycaster } from 'three'
import { makeWorld } from '../../src/world.js'
import { trackFor, roadAt } from '../../src/trip.js'
import { findCity } from '../../src/cities.js'
import { warmNeighborhood } from '../../src/geography.js'
import { distanceTo } from '../../src/street-data.js'
import { groundAt, findings } from './measure.mjs'

const frame = () => new Promise((r) => requestAnimationFrame(r))
const round = (x) => Math.round(x * 1000) / 1000
const down = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 6)
function panels(scene, camera, at) {
  const rows = []
  scene.traverseVisible((m) => {
    const s = m.userData?.sign
    if (!Number.isFinite(s?.at) || s.at < at || s.at > at + 240) return
    const q = new Vector3().setFromMatrixPosition(m.matrixWorld).project(camera)
    if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1 || q.z < 0 || q.z > 1) return
    rows.push({
      at: round(s.at),
      type: s.type,
      exit: s.exit,
      ref: s.ref || s.routeRef,
      name: s.name,
      dest: s.dest,
      advance: s.advance,
      gore: s.gore,
      screen: [round(q.x), round(q.y)],
    })
  })
  return rows
}

export function open({ route, inventory, stage, hour, speed }) {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  const gl = renderer.getContext(),
    gpu = gl.getExtension('WEBGL_debug_renderer_info')
  const track = trackFor(route)
  const world = makeWorld(document.querySelector('main'), route, track, () => {}, stage, {
    renderer,
    onDemand: false,
  })
  const { signs, supplemental: s = {} } = inventory
  world.events(signs)
  world.signs.roadside(s.rows || [])
  if (s.highways) world.highways(s.highways)
  if (s.objects?.length) world.streetObjects(s.objects)
  if (s.restaurants?.length) world.restaurants(s.restaurants)
  world.setTime(hour)
  world.roadMoisture(0.12)
  let nextMap = 0,
    lastWarm = -1,
    last,
    overlay
  function warm(d) {
    if (d >= route.distance) return
    const [lon, lat] = track.point(d)
    findCity(lat, lon)
      .then((info) => !info && warmNeighborhood(lat, lon))
      .catch(() => {})
  }
  const jpeg = () => renderer.domElement.toDataURL('image/jpeg', 0.9).split(',')[1]
  async function sample({ at, save }) {
    const point = track.point(at)
    const sector = Math.floor(at / 450)
    if (lastWarm !== sector) {
      lastWarm = sector
      warm((sector + 2) * 450)
    }
    const prior = last?.city && last.profile.pose(at)
    const old = prior && last.city.unproject(prior.x, prior.z).reverse()
    if (at >= nextMap) {
      await world.prepare(at)
      nextMap = at + 155
    }
    world.setElapsed(at / speed, speed)
    world.render(at, 0)
    const v = world.nativeView()
    const { city, camera, road, urban, points, profile, materials, scene } = v
    const changed = points !== last?.points
    if (changed) {
      const waiting = []
      urban.traverseVisible((m) => {
        const ready = m.material?.map?.userData?.ready
        if (ready) waiting.push(ready)
      })
      if (waiting.length)
        await Promise.race([Promise.allSettled(waiting), new Promise((r) => setTimeout(r, 1800))])
      await frame()
      world.render(at, 0)
      overlay = {
        pavement: road.children.find((m) => m.material === materials.asphalt),
        terrain: (urban.getObjectByName('terrain') || urban.getObjectByName('earth'))?.geometry
          .attributes.position,
      }
    }
    if (gl.isContextLost()) throw Error('Lost graphics context')
    const p = world.driver
    if (!camera.position.toArray().every(Number.isFinite) || !Number.isFinite(p.y))
      throw Error('Non-finite pose at ' + at)
    // The map's reported opposing ways include everything within 120 m.
    // Record separately which measured run actually spans the camera.
    const run = points?.opposite?.find((group) => group[0].d <= at && group.at(-1).d >= at)
    const paired = run?.find((q) => q.d >= at)
    const row = {
      at,
      point,
      road: roadAt(route, at),
      way: p.row?.id,
      ref: p.row?.ref,
      freeway: p.freeway,
      oneway: p.oneway,
      tunnel: !!p.row?.tunnel,
      bridge: !!p.row?.bridge,
      lanes: p.lanes,
      altitude: round(p.y),
      map: city?.id,
      roads: city?.roads?.length,
      elevation: !!city?.elevated,
      aerial: !!city?.aerial,
      opposite: !!world.opposingWays.length,
      pairedAtCamera: paired?.id,
      laneWidth: round(p.lane),
      opposingLaneWidth: paired && round(paired.lane),
      fittedPair: p.fittedPair,
      survey: world.surveyStats,
    }
    if (changed) {
      row.rebuild = {
        buildings: city?.buildings?.length,
        geometry: world.streetStats,
        survey: world.surveyStats,
      }
      if (old && city) {
        row.stepUp = round(Math.abs(p.y - prior.y))
        row.sideStep = round(distanceTo(old, city.unproject(p.x, p.z).reverse()))
        const angle = prior.dir - p.dir
        row.turnStep = round((Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) * 180) / Math.PI)
      }
    }
    // Project a vertical ray through the driver's lane, choosing its own
    // deck at overpasses. The projection and origin can change at a rebuild.
    down.ray.origin.set(p.x, p.y + 3, p.z)
    const hits = overlay.pavement ? down.intersectObject(overlay.pavement) : []
    const deck = hits.map((h) => h.point.y - p.y).sort((a, b) => Math.abs(a) - Math.abs(b))[0]
    if (deck != null) row.surface = round(deck)
    const y = groundAt(overlay.terrain, p.x, p.z)
    if (Number.isFinite(y) && deck != null) row.intrusion = round(y - p.y - deck)
    row.maxGrade = 0
    for (let d = last?.at ?? at; d <= at; d += 4)
      row.maxGrade = Math.max(row.maxGrade, round(Math.abs(profile.sample(d).grade)))
    row.boards = panels(scene, camera, at)
    row.flags = findings(row)
    const keep =
      save ||
      row.flags.some((k) => !k.startsWith('missing') && !k.startsWith('opposite')) ||
      row.boards.some((s) => s.type === 'exit' && s.at - at < 110)
    const image = keep ? jpeg() : null
    last = { city, profile, points, at }
    await frame()
    return { row, image }
  }
  async function motion(start) {
    await world.prepare(start)
    world.signs.motion.reset()
    world.render(start, 0)
    const images = []
    let at = start
    for (let i = 0; i < 144; i++) {
      const pose = world.signs.motion.advance(at, 1 / 24)
      at = pose.distanceM
      world.setElapsed(start / speed + i / 24, pose.velocity)
      world.render(at, 0)
      images.push(jpeg())
      await frame()
    }
    return { start, end: at, images }
  }
  window.capture = async (samples) => {
    const result = []
    for (const s of samples) result.push(await sample(s))
    return result
  }
  window.motion = motion
  return { device: gpu && gl.getParameter(gpu.UNMASKED_RENDERER_WEBGL) }
}
