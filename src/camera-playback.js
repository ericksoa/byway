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

// Manually checked against the Union Square driver render. Each range is in
// original video seconds. Interpolate screen position only inside a visible span.
const cues = [
  [0, 2.85, 'dewey-monument', 'Dewey Monument', 0.5, 0.83, -122.40752, 37.78794, 'landmark'],
  [0, 4.2, 'union-square', 'Union Square', 0.45, 0.77, -122.40752, 37.78794, 'landmark'],
  [4.2, 10.8, 'st-francis', 'The Westin St. Francis', 0.64, 0.08, -122.40864, 37.788, 'landmark'],
  [5.5, 8.6, 'n12850136757', 'Nintendo San Francisco', 0.75, 0.13, -122.40845, 37.78757, 'business'],
  [7.6, 29.5, 'cable-track', 'Cable car tracks', 0.72, 0.52, -122.4085, 37.78875, 'rail'],
  [21, 22.28, 'n4301580389', 'Sears Fine Food', 0.19, 0.02, -122.4086, 37.78877, 'business'],
  [25.3, 28, 'n1486061262', 'Lori’s Diner', 0.31, 0.04, -122.4088, 37.7893, 'business'],
]
export function filmSights(sheet, time) {
  if (sheet !== 'union-square') return []
  return cues
    .filter(([from, to]) => time >= from && time < to)
    .map(([from, to, key, name, left, right, lon, lat, kind]) => ({
      key,
      name,
      kind,
      point: [lon, lat],
      x: left + ((right - left) * (time - from)) / (to - from),
      y: kind === 'rail' ? 0.82 : 0.46,
      score: key === 'cable-track' && time >= 8.8 ? 2.1 : 1,
    }))
    .sort((a, b) => b.score - a.score)
}
export async function openCamera(host, route, onError, useDepth = false) {
  const source = route.camera
  const clock = videoClock(source, route.distance)
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const output = document.createElement('canvas')
  const ctx = output.getContext('2d', { alpha: false })
  let frameTime,
    callback,
    reconstruction,
    needsFrame = true
  const refresh = () => {
    needsFrame = true
  }
  let lastTime = -1,
    disposed = false,
    credits = false
  function clear() {
    disposed = true
    if (callback != null) video.cancelVideoFrameCallback(callback)
    reconstruction?.dispose()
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
  if (useDepth) {
    try {
      const { neuralDrive } = await import('./neural-drive.js')
      reconstruction = await neuralDrive(video, source, clock, refresh)
    } catch (error) {
      clear()
      throw error
    }
  }
  // Use the decoder's presentation timestamp to keep a depth cell paired
  // with its own RGB frame even on a late frame, replay or a fast seek.

  function presented(_, meta) {
    if (disposed) return
    frameTime = meta.mediaTime
    refresh()
    callback = video.requestVideoFrameCallback(presented)
  }
  if (reconstruction && video.requestVideoFrameCallback)
    callback = video.requestVideoFrameCallback(presented)
  output.width = reconstruction?.canvas.width || video.videoWidth
  output.height = reconstruction?.canvas.height || video.videoHeight
  output.className = 'capturedDrive'
  output.setAttribute('aria-label', source.title)
  host.replaceChildren(output)
  let onSource = false
  function draw() {
    if (
      disposed ||
      video.readyState < 2 ||
      video.seeking ||
      (!needsFrame && lastTime === video.currentTime)
    )
      return
    needsFrame = false
    const timestamp =
      frameTime != null && Math.abs(frameTime - video.currentTime) < 0.15 ? frameTime : video.currentTime
    // A missing atlas must not freeze the image as the car advances. Keep
    // the original frame visible and label it, then recover on the next tile.
    onSource = !!reconstruction && !reconstruction.draw(timestamp)
    ctx.drawImage(onSource ? video : reconstruction?.canvas || video, 0, 0, output.width, output.height)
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
      ...(reconstruction && !onSource
        ? [
            'NVIDIA InstantNuRec · depth reconstruction · adapted Car Concept by Eric Chadwick / Darmstadt Graphics Group · CC BY 4.0',
          ]
        : []),
      source.attribution,
      source.sourceUrl,
      'Map · © OpenStreetMap contributors · ODbL · OSRM',
    ].filter(Boolean)
    lines.forEach((line, i) =>
      ctx.fillText(line, 18, output.height / scale - 18 - 23 * (lines.length - i - 1), 1564),
    )
    ctx.restore()
  }
  video.onseeked = refresh
  video.onerror = () => {
    if (!disposed) onError()
  }
  return {
    clock,
    sights() {
      return video.seeking ? [] : filmSights(source.sightSheet, video.currentTime)
    },
    get onSource() {
      return onSource
    },
    get neural() {
      return !!reconstruction
    },
    get dirty() {
      return needsFrame
    },
    turn(x, y) {
      reconstruction?.turn(x, y)
    },
    cycle() {
      return reconstruction?.cycle()
    },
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
      frameTime = undefined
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
