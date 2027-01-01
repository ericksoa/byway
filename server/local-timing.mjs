import { driveMotion } from '../src/drive-motion.js'
import { projection } from '../src/geography.js'
import { roadProfile } from '../src/profile.js'
import { trackFor } from '../src/trip.js'
import { extractSigns } from './signs.mjs'

// Keep the same bends, turning circles, stops and posted speed spans as the
// players. Only the cruise ceiling changes between trials. Reuse each sample
// and keep the steering calculation away from the ends of profile windows.
function timingProfile(route, track, signs) {
  const profile = roadProfile(route, track)
  const [lon, lat] = route.coordinates[0]
  profile.setMap(null, projection(lat, lon).project)
  profile.events(signs)
  const samples = new Map()
  let through = -Infinity
  function pose(d) {
    if (!samples.has(d)) {
      if (d > through) {
        profile.build(Math.max(0, d))
        through = d + 1200
      }
      samples.set(d, profile.pose(d))
    }
    return samples.get(d)
  }
  return { pose, events: profile.motionEvents }
}

export function paceLoop(route, osm, seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) throw Error('Choose a positive drive duration.')
  const track = trackFor({ ...route, driveSchedule: undefined })
  const profile = timingProfile(route, track, osm ? extractSigns(route, osm) : [])
  function solve(cruise) {
    const { duration } = driveMotion(profile, track, 0, track.distance, cruise, profile.events, false)
    return {
      ...route,
      routingDuration: route.routingDuration ?? route.duration,
      driveSchedule: { cruise, seconds },
      duration,
    }
  }

  // With the same braking and acceleration constraints, raising the speed
  // ceiling can only reduce the time or leave it unchanged. Report the actual
  // travel time even if the requested duration is outside the reachable range.
  let slow = solve(2.5)
  if (seconds >= slow.duration) return slow
  let fast = solve(10)
  if (seconds <= fast.duration) return fast
  for (let i = 0; i < 18; i++) {
    const trial = solve((slow.driveSchedule.cruise + fast.driveSchedule.cruise) / 2)
    if (Math.abs(trial.duration - seconds) < 0.03) return trial
    if (trial.duration > seconds) slow = trial
    else fast = trial
  }
  return seconds - fast.duration < slow.duration - seconds ? fast : slow
}
