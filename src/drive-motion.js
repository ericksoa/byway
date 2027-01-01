import { crookedWay } from './lombard.js'

// Positions are measured on the route centerline in metres. A way's
// maxspeed covers exactly its tagged span, never the road beyond a point
// sign. Without a tag we keep the simulator's cruise speed.
const brake = 3.2
const accelerate = 2.15
const margin = 410

function controlStops(events, track) {
  const result = []
  for (const row of events) {
    if (row.type !== 'signal' && row.type !== 'stop') continue
    // Deterministic simulated phase, keyed to the mapped signal node so
    // that seeking and a new section don't change its programmed approach.
    const signal = row.type === 'signal'
    const id = Number(row.sources?.[0]?.split('/').at(-1))
    if (signal && Number.isSafeInteger(id) && id % 3 !== 0) continue
    // The mast is set back seven metres from the node. Stop with room for
    // the front of the car and the driver's sightline to the signal head.
    const d = row.at - (signal ? 14.5 : 4.2)
    if (d < 5 || row.at >= track.distance || d - result.at(-1)?.d < 25) continue
    result.push({ at: row.at, d, signal, hold: signal ? 3.35 : 1.35 })
  }
  return result
}

function segment(path, key, target) {
  let a = 0,
    b = path.length - 1
  while (a + 1 < b) {
    const i = (a + b) >>> 1
    if (path[i][key] <= target) a = i
    else b = i
  }
  return a
}

// Solve braking, acceleration, and stops on the same road for both players.
// Solve past each section boundary to include approaching bends and speed
// changes outside the current view. Fixed knots make adjacent exports agree.
export function driveMotion(profile, track, start, end, cruise, events = [], followLimits = true) {
  // A timed local drive has a cruise target fitted against the actual bends
  // and controls. A posted maximum may lower that speed, never raise it.
  if (track.driveSchedule?.cruise > 0) {
    cruise = track.driveSchedule.cruise
    followLimits = false
  }
  const lo = Math.max(0, Math.floor(start - margin))
  const hi = Math.min(track.distance, Math.ceil(end + margin))
  const limits = events.filter(
    (s) =>
      s.type === 'speed' &&
      s.evidence === 'maxspeed' &&
      s.until > lo &&
      s.at < hi &&
      s.limit > 0 &&
      ['mph', 'km/h'].includes(s.unit),
  )
  const stops = controlStops(events, track).filter((s) => s.d >= lo && s.d <= hi)
  const holds = new Map(stops.map((s) => [s.d, s]))
  const knots = new Set([lo, start, end, hi])
  for (let d = lo + 1; d < hi; d++) knots.add(d)
  for (const stop of stops) knots.add(stop.d)
  for (const limit of limits)
    for (const d of [limit.at, limit.until]) if (d >= lo && d <= hi) knots.add(d)
  const path = [...knots]
    .sort((a, b) => a - b)
    .map((d) => {
      const a = profile.pose(d - 4),
        b = profile.pose(d + 4)
      const curvature = Math.abs(Math.atan2(Math.sin(b.dir - a.dir), Math.cos(b.dir - a.dir))) / 8
      let cap = Infinity
      for (const limit of limits)
        if (d >= limit.at && d <= limit.until) {
          cap = Math.min(cap, limit.limit * (limit.unit === 'mph' ? 0.44704 : 1 / 3.6))
        }
      const target = Number.isFinite(cap) ? Math.min(followLimits ? 36 : cruise, cap * 0.98) : cruise
      const crooked = a.row?.id === crookedWay || b.row?.id === crookedWay
      const corner =
        a.turning || b.turning
          ? 3.15 ** 2
          : crooked
            ? 2.2 ** 2
            : Math.max(3.2 ** 2, 2.3 / Math.max(0.00001, curvature))
      const stretch = Math.max(a.pathScale || 1, b.pathScale || 1)
      return { d, v2: holds.has(d) ? 0 : Math.min(target ** 2, corner) / stretch ** 2 }
    })
  for (let i = path.length - 2; i >= 0; i--) {
    const a = path[i],
      b = path[i + 1]
    a.v2 = Math.min(a.v2, b.v2 + 2 * brake * (b.d - a.d))
  }
  let t = 0
  for (let i = 0; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    if (i) {
      b.v2 = Math.min(b.v2, a.v2 + 2 * accelerate * (b.d - a.d))
      t += (2 * (b.d - a.d)) / (Math.sqrt(a.v2) + Math.sqrt(b.v2))
    }
    b.t = t
    const stop = holds.get(b.d)
    if (stop) {
      stop.arrival = t
      t += stop.hold
    }
    b.depart = t
  }
  function timeAt(d) {
    const i = segment(path, 'd', d)
    const a = path[i],
      b = path[i + 1]
    if (d <= a.d) return a.t
    if (d >= b.d) return b.t
    const v2 = a.v2 + (b.v2 - a.v2) * ((d - a.d) / (b.d - a.d))
    return a.depart + (2 * (d - a.d)) / (Math.sqrt(a.v2) + Math.sqrt(v2))
  }
  const origin = timeAt(start)
  const duration = timeAt(end) - origin
  const signals = stops
    .filter((s) => s.signal)
    .map((s) => ({
      id: Math.round(s.at * 10),
      amber: s.arrival - origin - 4.1,
      red: s.arrival - origin - 1.1,
      green: s.arrival - origin + s.hold - 0.5,
    }))
  function poseAt(t) {
    const i = segment(path, 't', t)
    const a = path[i],
      b = path[i + 1]
    if (t < a.depart) return { distanceM: a.d, velocity: 0, brake: 1 }
    const dt = t - a.depart
    const accel = (b.v2 - a.v2) / (2 * (b.d - a.d))
    const v = Math.sqrt(a.v2)
    const distanceM = Math.min(b.d, a.d + v * dt + 0.5 * accel * dt * dt)
    return {
      distanceM,
      velocity: Math.max(0, v + accel * dt),
      brake: Math.max(0, Math.min(1, -accel / brake)),
    }
  }
  function sample(time) {
    const t = origin + Math.max(0, Math.min(duration, time))
    const pose = poseAt(t)
    if (time >= duration) pose.distanceM = end
    else if (time <= 0) pose.distanceM = start
    // Vehicles that cleared the junction should coast while the driver
    // waits. Smooth their progress in time using the extended trajectory,
    // including samples on the other side of an exported section boundary.
    const d = pose.distanceM
    for (let i = 0; i < stops.length; i++) {
      const stop = stops[i]
      if (Math.abs(stop.d - d) >= 42) continue
      const radius = Math.min(
        42,
        (stop.d - (stops[i - 1]?.d ?? -Infinity)) / 2,
        ((stops[i + 1]?.d ?? Infinity) - stop.d) / 2,
      )
      const u = Math.abs(stop.d - d) / radius
      if (u >= 1) continue
      const before = poseAt(Math.max(0, t - 4.5)).distanceM
      const after = poseAt(Math.min(path.at(-1).t, t + 4.5)).distanceM
      const bound = Math.min(6, radius * 0.16)
      const shift = Math.max(-bound, Math.min(bound, 0.19 * (before + after - 2 * d)))
      pose.flow = { at: stop.at, shift: shift * (1 - u * u * (3 - 2 * u)) }
      break
    }
    return pose
  }
  return { duration, signals, sample, timeAt: (d) => timeAt(d) - origin }
}

export function aspect(signal, time) {
  if (!signal || time < signal.amber || time >= signal.green) return 2
  return time < signal.red ? 1 : 0
}

// The interactive browser uses the same bounded timing windows as the
// renderer. Keep time through stationary frames. Deriving it afresh from
// distance while stopped would restart the red interval forever.
export function liveMotion(track, profile) {
  let events = [],
    plan,
    seconds = 0,
    position,
    flow,
    end,
    pedal = 0
  function open(d) {
    const start = Math.floor(d / 300) * 300
    end = Math.min(start + 300, track.distance)
    plan = driveMotion(profile, track, start, end, 12, events)
    seconds = plan.timeAt(d)
  }
  return {
    events(rows) {
      events = rows
      plan = null
      flow = undefined
    },
    reset() {
      plan = null
      flow = undefined
      pedal = 0
    },
    get brake() {
      return pedal
    },
    get flow() {
      return flow
    },
    light(id) {
      return aspect(
        plan?.signals.find((s) => s.id === id),
        seconds,
      )
    },
    advance(d, dt) {
      if (d >= track.distance) return { distanceM: track.distance, velocity: 0, brake: 1 }
      if (!plan || d !== position) open(d)
      seconds += dt
      while (seconds >= plan.duration && end < track.distance) {
        const spill = seconds - plan.duration
        open(end)
        seconds += spill
      }
      const pose = plan.sample(seconds)
      pedal = pose.brake
      flow = pose.flow
      position = pose.distanceM
      return pose
    },
  }
}
