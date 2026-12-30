// Video time drives distance during playback, while scrubbing inverts that
// mapping. A car waiting at a light must stay at the same road position.
export function videoClock({ frames, startM, endM }, distance) {
  const last = frames.at(-1)
  if (!(distance > 0 && endM > startM && frames.length > 1 && startM >= 0 && endM <= last[1] + 0.01))
    throw Error('Invalid camera coverage')
  function sample(x, j) {
    if (x <= frames[0][j]) return frames[0][1 - j]
    if (x >= last[j]) return last[1 - j]
    let a = 0,
      b = frames.length - 1
    while (b > a + 1) {
      const i = (a + b) >> 1
      if (frames[i][j] < x) a = i
      else b = i
    }
    const frac = (x - frames[a][j]) / (frames[b][j] - frames[a][j])
    return frames[a][1 - j] * (1 - frac) + frames[b][1 - j] * frac
  }
  const scale = (endM - startM) / distance
  const time = (d) => sample(startM + Math.min(distance, Math.max(0, d)) * scale, 1)
  const meters = (t) => Math.min(distance, Math.max(0, (sample(t, 0) - startM) / scale))
  const start = time(0),
    end = time(distance)
  return {
    start,
    end,
    time,
    meters,
    speed(t) {
      const a = Math.max(start, t - 0.35),
        b = Math.min(end, t + 0.35)
      return b > a ? (meters(b) - meters(a)) / (b - a) : 0
    },
  }
}

export async function openCamera(host, route, onError) {
  const source = route.camera
  const clock = videoClock(source, route.distance)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const output = document.createElement('canvas')
  const ctx = output.getContext('2d', { alpha: false })
  let lastTime = -1,
    disposed = false,
    credits = false
  function clear() {
    disposed = true
    video.pause()
    video.removeAttribute('src')
    video.load()
    output.remove()
  }
  async function waitFor(event, action) {
    const controller = new AbortController()
    const signal = controller.signal
    try {
      await new Promise((resolve, reject) => {
        video.addEventListener(event, resolve, { once: true, signal })
        video.addEventListener('error', reject, { once: true, signal })
        AbortSignal.timeout(16000).addEventListener('abort', reject, { signal })
        action()
      })
    } finally {
      controller.abort()
    }
  }
  try {
    await waitFor('loadeddata', () => {
      video.src = source.url
    })
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration + 0.1 < clock.end)
      throw Error('Video duration does not match its route.')
    if (clock.start > 0.001)
      await waitFor('seeked', () => {
        video.currentTime = clock.start
      })
  } catch (error) {
    clear()
    throw error
  }
  output.width = video.videoWidth
  output.height = video.videoHeight
  output.className = 'capturedDrive'
  output.setAttribute('aria-label', source.title)
  host.replaceChildren(output)
  function draw() {
    if (disposed || video.readyState < 2 || video.seeking || lastTime === video.currentTime) return
    ctx.drawImage(video, 0, 0)
    lastTime = video.currentTime
    if (!credits) return
    ctx.save()
    const scale = output.width / 1600
    ctx.scale(scale, scale)
    ctx.font = '17px sans-serif'
    ctx.shadowBlur = 5
    ctx.shadowColor = 'black'
    ctx.fillStyle = 'white'
    const lines = [
      source.attribution,
      source.sourceUrl,
      'Map · © OpenStreetMap contributors · ODbL · OSRM',
    ].filter(Boolean)
    lines.forEach((line, i) =>
      ctx.fillText(line, 18, output.height / scale - 18 - 23 * (lines.length - i - 1), 1564),
    )
    ctx.restore()
  }
  video.onseeked = draw
  video.onerror = () => {
    if (!disposed) onError()
  }
  return {
    clock,
    play(playing) {
      if (!playing) video.pause()
      else
        video.play().catch((err) => {
          if (!disposed && err.name !== 'AbortError') onError()
        })
    },
    rate(n) {
      video.playbackRate = n
    },
    seek(d) {
      video.currentTime = clock.time(d)
    },
    sample() {
      const t = video.currentTime
      const done = video.ended || t >= clock.end
      return { at: done ? route.distance : clock.meters(t), velocity: clock.speed(t) }
    },
    credit(value) {
      credits = value
      lastTime = -1
      draw()
    },
    render: draw,
    dispose: clear,
  }
}
