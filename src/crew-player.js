export async function decodeLine(audio, line, signal, request, notice) {
  const post = (body) =>
    request('/api/voice', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
  const decode = async (response) => {
    if (!response.ok) throw Error('Unable to load speech.')
    const data = await response.arrayBuffer()
    signal.throwIfAborted()
    return audio.ctx.decodeAudioData(data)
  }
  if (line.audio) return [await decode(await request(line.audio, { signal }))]
  if (line.voice) {
    try {
      return [await decode(await post({ id: line.voice, speaker: line.speaker }))]
    } catch {
      signal.throwIfAborted()
    }
  }
  if (!line.localVoice?.length) throw Error('No voice available')
  notice?.()
  const clips = []
  for (const id of line.localVoice) clips.push(await decode(await post({ id })))
  return clips
}

// RoadLore in both players. Distance selects nearby material. The audio end
// event passes the mic, so a long stretch between map stops never gates speech.
export class CrewPlayer {
  constructor({
    audio,
    route,
    track,
    topic,
    onLine,
    notice,
    clock,
    request = globalThis.fetch.bind(globalThis),
  }) {
    Object.assign(this, { audio, route, track, topic, onLine, notice, clock, request })
    this.at = 0
    this.rate = 1
    this.velocity = route.distance / route.duration || 12
    this.recent = []
    this.pending = []
    this.controller = new AbortController()
    this.paused = true
    this.number = 0
    this.introduced = new Set()
  }
  update(at, paused, rate = 1, velocity) {
    if (this.closed) return
    this.at = at
    if (rate !== this.rate) this.noFit = false
    this.rate = rate
    if (Number.isFinite(velocity) && velocity > 0) this.velocity = velocity
    this.paused = paused || at >= this.route.distance
    if (!this.paused) {
      this.advance()
      this.fill()
    }
  }
  get secondsLeft() {
    if (this.clock) return (this.clock.end - this.clock.time(this.at)) / this.rate
    return (this.route.distance - this.at) / Math.max(0.1, this.velocity * this.rate)
  }
  async post(path, body, signal) {
    const r = await this.request('/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })
    if (!r.ok) throw Error('Narration unavailable')
    return r
  }
  runway() {
    const clips = this.pending.flatMap((item) => item.clips)
    const current = this.audio.current
    const now =
      this.playing && current
        ? Math.max(
            0,
            current.queue.reduce((n, b) => n + b.duration, 0) -
              current.offset -
              (current.source ? this.audio.ctx.currentTime - current.started : 0),
          )
        : 0
    return clips.reduce((s, b) => s + b.duration, now)
  }
  async fill() {
    if (
      this.closed ||
      this.paused ||
      this.audio.interruption ||
      this.loading ||
      this.retry ||
      this.exhausted ||
      this.noFit
    )
      return
    const buffered = this.runway()
    if (buffered > 32 || (this.number > 0 && buffered + 4.0 >= this.secondsLeft)) return
    if (this.pending.length >= 6) return
    this.loading = true
    const signal = this.controller.signal
    try {
      // Only prime the next exchange, and use its predicted location rather
      // than the block we will have left by the time it starts.
      const projected = this.clock
        ? this.clock.meters(this.clock.time(this.at) + buffered * this.rate)
        : Math.min(this.route.distance, this.at + buffered * this.velocity * this.rate)
      const tail = this.pending.at(-1) || this.current
      const result = await this.post(
        'crew',
        {
          id: this.route.preset,
          reverse: !!this.route.reverse,
          at: projected / this.route.distance,
          point: this.track.point(projected),
          seq: this.number,
          topic: this.topic,
          seen: this.recent.slice(-150),
          last: tail?.line.speaker,
          introduced: [...new Set([...this.introduced, ...this.pending.map((q) => q.line.speaker)])],
          more: this.moreKey,
          observed: this.observed,
        },
        signal,
      )
      const story = await result.json()
      signal.throwIfAborted()
      if (!story) {
        this.exhausted = true
        this.retry = setTimeout(() => {
          this.retry = null
          this.exhausted = false
          this.fill()
        }, 12000)
        return
      }
      this.moreKey = undefined
      this.number++
      this.recent = this.recent.filter((key) => key !== story.key)
      this.recent.push(story.key)
      for (const [index, line] of story.lines.entries()) {
        if (this.runway() + 3.6 >= this.secondsLeft && (this.playing || this.pending.length)) break
        const clips = await decodeLine(this.audio, line, signal, this.request, () => {
          if (!this.localNotice) this.notice('Using local character voices for unsaved stories.')
          this.localNotice = true
        })
        signal.throwIfAborted()
        if (
          this.clock &&
          this.runway() + clips.reduce((n, c) => n + c.duration, 0) > this.secondsLeft + 0.3 &&
          (this.playing || this.pending.length)
        ) {
          this.noFit = true
          break
        }
        this.pending.push({ story, line, index, clips })
        this.advance()
      }
    } catch {
      if (signal.aborted) return
      if (!this.playing) this.notice('The next voice is taking longer than expected. Retrying…')
      this.retry = setTimeout(() => {
        this.retry = null
        this.fill()
      }, 2400)
    } finally {
      if (!signal.aborted) {
        this.loading = false
        this.fill()
      }
    }
  }
  advance() {
    if (this.closed || this.playing || this.paused || this.audio.interruption || !this.pending.length)
      return
    const item = this.pending.shift()
    const { story, line, clips, index } = item
    const prior = this.current
    this.current = item
    this.playing = true
    const gap = prior ? (index === 0 && prior.story !== story ? 1.25 : 0.19) : 0
    this.introduced.add(line.speaker)
    this.onLine(story, line, index)
    this.audio.playCast(clips, line.gain, gap, () => {
      if (this.closed || this.current !== item) return
      this.playing = false
      this.advance()
      this.fill()
    })
  }
  reset() {
    this.controller.abort()
    this.controller = new AbortController()
    clearTimeout(this.retry)
    this.retry = null
    this.loading = this.playing = this.exhausted = this.noFit = false
    this.pending = []
    this.current = this.moreKey = undefined
    this.audio.cancel()
  }
  replay() {
    const saved = this.current
    if (!saved) return
    this.audio.cancel()
    this.pending.unshift(saved)
    this.current = undefined
    this.playing = false
    this.advance()
  }
  skip(more = false) {
    const prior = this.current
    if (!prior || this.closed) return
    const next = this.pending.findIndex((row) => row.story !== prior.story)
    if (!more && next !== -1) {
      this.audio.cancel()
      this.pending.splice(0, next)
      this.playing = false
      this.current = undefined
      this.advance()
      this.fill()
      return
    }
    this.reset()
    this.moreKey = more ? prior.story.key : undefined
    this.fill()
  }
  seek(at) {
    this.reset()
    this.at = at
    this.recent = []
    this.number = at < 1 ? 0 : 1
    if (at < 1) this.introduced.clear()
    this.retry = setTimeout(() => {
      this.retry = null
      this.fill()
    }, 150)
  }
  stop() {
    this.closed = true
    this.reset()
  }
}
