import { trackFor, roadAt } from './trip.js'

// A scan covers a continuous subset of an existing camera trajectory.
// Attach its bounds to the source stations, never to a guessed street.
export function scanRoute(route, scan) {
  const camera = route.camera
  const a = camera.frames[scan.first][1],
    b = camera.frames[scan.last][1]
  if (!(a >= 0 && a < b && b <= route.distance + 0.01)) throw Error('Invalid reconstruction bounds')
  const track = trackFor(route)
  const pin = (d, name) => {
    const [lon, lat] = track.point(d)
    return { name, lon, lat, detail: scan.title }
  }
  return {
    ...route,
    from: pin(a, scan.start),
    to: pin(b, scan.end),
    roads: [
      { at: 0, name: roadAt(route, a) },
      ...route.roads.filter((r) => r.at > a && r.at < b).map((r) => ({ ...r, at: r.at - a })),
    ],
    distance: b - a,
    duration: scan.seconds,
    coordinates: [
      track.point(a),
      ...track
        .stations(a, b, b - a)
        .filter((d) => d > a && d < b)
        .map(track.point),
      track.point(b),
    ],
    camera: { ...camera, title: scan.title, startM: a, endM: b, scan },
  }
}

export async function openScan(host, route) {
  const { gaussianDrive } = await import('./gaussian-drive.js')
  const { scan, neural, frames } = route.camera
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const scene = await gaussianDrive(canvas, neural.root + '/' + scan.slug)
  if (
    scene.meta.indices[0] !== scan.first ||
    scene.meta.indices.at(-1) !== scan.last ||
    scene.meta.source !== route.camera.id
  ) {
    scene.dispose()
    throw Error('Capture and scan do not match')
  }
  const output = document.createElement('canvas')
  output.className = 'capturedDrive'
  output.width = canvas.width
  output.height = canvas.height
  const ctx = output.getContext('2d', { alpha: false })
  host.replaceChildren(output)
  let progress = 0,
    playing = false,
    rate = 1,
    now = performance.now(),
    dx = 0,
    dy = 0,
    zoom = 1.15,
    credits = false,
    dirty = true
  const stations = frames
    .slice(scan.first, scan.last + 1)
    .map((r) => (r[1] - route.camera.startM) / route.distance)
  function timeAt(u) {
    let i = 1
    while (i < stations.length - 1 && u > stations[i]) i++
    const f = (u - stations[i - 1]) / (stations[i] - stations[i - 1] || 1)
    return (i - 1 + f) / (stations.length - 1)
  }
  return {
    neural: true,
    scan: true,
    get dirty() {
      return dirty
    },
    play(value) {
      playing = value
      now = performance.now()
    },
    rate(value) {
      rate = value
    },
    seek(m) {
      progress = m / route.distance
      dirty = true
      now = performance.now()
    },
    turn(x, y) {
      dx = Math.max(-1, Math.min(1, x))
      dy = Math.max(-1, Math.min(1, y))
      dirty = true
    },
    cycle() {
      zoom = zoom === 1.15 ? 1.59 : 1.15
      dirty = true
      return zoom === 1.15 ? 'Wide view' : 'Detail view'
    },
    credit(value) {
      credits = value
      dirty = true
    },
    sample() {
      const t = performance.now()
      if (playing)
        progress = Math.min(1, progress + (Math.min(0.1, (t - now) * 0.001) * rate) / route.duration)
      now = t
      return { at: progress * route.distance, velocity: route.distance / route.duration }
    },
    render() {
      if (!dirty && !playing) return
      dirty = false
      scene.draw(timeAt(progress), dx * 0.3, -dy * 0.04, -dx * 0.045, zoom)
      ctx.drawImage(canvas, 0, 0)
      if (credits) {
        ctx.font = '18px sans-serif'
        ctx.fillStyle = 'white'
        ctx.shadowColor = 'black'
        ctx.shadowBlur = 5
        ctx.fillText(
          '3D Gaussian reconstruction · NVIDIA InstantNuRec · camera data © 2018 comma.ai · MIT',
          18,
          871,
        )
      }
    },
    dispose() {
      scene.dispose()
      output.remove()
    },
  }
}
