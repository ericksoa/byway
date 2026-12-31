import { Quaternion } from 'three'
import { rowAt, section } from './profile.js'
import { separation } from './traffic.js'

const mix = (a, b, t) => a + (b - a) * t
const ego = (frame) => frame.cars.find((c) => c.id === 0)

// Match Godot's frame interpolation, including the direction of turns at
// ±pi. Each sample owns its cars because several new frames share one pair.
function sample(a, b, t, timeS) {
  const cars = a.cars.map((car) => {
    const next = b.cars.find((other) => other.id === car.id)
    const c = { ...car }
    if (!next) return c
    for (const key of ['x', 'y', 'z', 'pitch', 'station', 'brake', 'steer', 'opacity'])
      c[key] = mix(car[key], next[key], t)
    const angle = next.yaw - car.yaw
    c.yaw += t * Math.atan2(Math.sin(angle), Math.cos(angle))
    c.dx = Math.cos(c.yaw)
    c.dz = Math.sin(c.yaw)
    return c
  })
  return {
    ...a,
    timeS,
    distanceM: mix(a.distanceM, b.distanceM, t),
    position: a.position.map((v, i) => mix(v, b.position[i], t)),
    quaternion: new Quaternion()
      .fromArray(a.quaternion)
      .slerp(new Quaternion().fromArray(b.quaternion), t)
      .toArray(),
    cars,
  }
}

// Cinematic curbside arrival on the final straight. Stay on the asphalt,
// without creating a parking bay or claiming a legally parkable space.
export function parkAtEnd(scene) {
  const { frames, fps, route } = scene
  const last = frames.length - 1,
    end = frames[last].distanceM
  if (Math.abs(route.distance - end) > 0.01) return scene
  const rows = (scene.signs ?? []).filter((r) => r.type === 'road').sort((a, b) => a.at - b.at)
  const lane = section(route, end, rowAt(rows, end), false)
  const width = ego(frames[last])?.width
  const shift = lane.half - lane.offset - width - 0.24
  if (!(shift > 0) || lane.left || lane.freeway || !fps || last < 2)
    throw Error('The final street has no safe right curb approach.')

  // Double the time on the braking interval. Integrating a cubic speed
  // ramp matches the incoming speed and brings acceleration to zero at rest.
  // Keep distance strictly increasing for the native camera's station lookup.
  const speed = (end - frames[last - 1].distanceM) * fps
  // Reserve at least 18 m for steering, even at low residential speeds.
  const ticks = Math.min(last, Math.ceil(fps * Math.max(18 / speed, (0.75 * speed) / 2.8)))
  const first = last - ticks
  const run = Math.min(24, end - frames[first].distanceM) - 3
  if (run < 10) throw Error('Insufficient approach distance for curbside arrival.')
  const tail = []
  const omit = new Set()
  for (let i = 0; i <= 2 * ticks; i++) {
    const t = i / (2 * ticks)
    const source = first + ticks * (2 * t - 2 * t ** 3 + t ** 4)
    const k = Math.min(last - 1, Math.floor(source))
    const frame =
      i === 2 * ticks
        ? sample(frames[last], frames[last], 0, (first + i) / fps)
        : sample(frames[k], frames[k + 1], source - k, (first + i) / fps)
    const car = ego(frame)
    // Quintic lateral placement has zero slope and curvature at both
    // joins. Finish parallel to the curb before rolling the final metres.
    const u = Math.min(1, Math.max(0, 1 - (end - frame.distanceM - 3) / run))
    const offset = shift * u ** 3 * (10 - 15 * u + 6 * u * u)
    const slope = (30 * shift * u * u * (1 - u) ** 2) / run
    const bend = (60 * shift * u * (1 - u) * (1 - 2 * u)) / run ** 2
    const turn = Math.atan(slope)
    const x = offset * Math.cos(car.yaw),
      z = offset * Math.sin(car.yaw)
    car.x += x
    car.z += z
    car.yaw += turn
    car.dx = Math.cos(car.yaw)
    car.dz = Math.sin(car.yaw)
    car.steer += Math.atan((2.65 * bend) / (1 + slope * slope) ** 1.5)
    car.brake = Math.max(car.brake, Math.min(1, t * 4))
    frame.position[0] += x
    frame.position[2] += z
    const rot = new Quaternion(0, -Math.sin(turn / 2), 0, Math.cos(turn / 2))
    frame.quaternion = rot.multiply(new Quaternion().fromArray(frame.quaternion)).toArray()
    for (const other of frame.cars)
      if (other.id !== 0 && separation(car, other) < 0.15) omit.add(other.id)
    tail.push(frame)
  }
  frames.splice(first, ticks + 1, ...tail)
  // A conflicting traffic actor is excluded for the entire shot, not
  // just for the samples where it would blink out beside the car.
  if (omit.size) for (const f of frames) f.cars = f.cars.filter((c) => !omit.has(c.id))
  return scene
}
