// All narration runs in the same Web Audio mix as the road ambience. This
// keeps mute, pause and clip recording identical across voice providers.
export class DriveAudio {
  constructor(notice) {
    this.notice = notice
    this.level = 40
    this.muted = false
    this.paused = false
  }
  start() {
    if (!window.AudioContext) return
    const ctx = (this.ctx ??= new AudioContext())
    ctx.resume()
    if (this.gain) return
    const source = ctx.createBufferSource(),
      buf = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate)
    const samples = buf.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    source.buffer = buf
    source.loop = true
    this.gain = ctx.createGain()
    this.gain.gain.value = 0
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 440
    this.mix = ctx.createGain()
    this.mix.connect(ctx.destination)
    this.voiceGain = ctx.createGain()
    this.voiceGain.gain.value = this.muted ? 0 : 1
    this.voiceGain.connect(this.mix)
    source.connect(filter).connect(this.gain).connect(this.mix)
    source.start()
  }
  // A curtain of wind, with individual ice pellets hitting the roof.
  // Route through road gain so narration ducking, recordings and mute agree.
  setWeather(mode) {
    if (!this.gain || !!this.precipitation === (mode === 'ice')) return
    if (mode !== 'ice') {
      this.precipitation.stop()
      this.precipitation.disconnect()
      this.precipitation = null
      return
    }
    const ctx = this.ctx
    const rate = ctx.sampleRate
    const buf = ctx.createBuffer(2, rate * 12, rate)
    for (let c = 0; c < 2; c++) {
      const samples = buf.getChannelData(c)
      let low = 0,
        high = 0,
        strike = 0
      const decay = Math.exp(-350 / rate)
      const slow = 1 - Math.exp(-620 / rate)
      const fast = 1 - Math.exp(-4200 / rate)
      for (let i = 0; i < samples.length; i++) {
        const n = Math.random() * 2 - 1
        low += (n - low) * slow
        high += (n - high) * fast
        strike *= decay
        if (Math.random() < 70 / rate) strike = Math.random() * 0.37
        const phase = (i / samples.length) * Math.PI * 2
        const gust = 0.64 + 0.23 * Math.sin(phase * 3) + 0.12 * Math.sin(phase * 7 + c)
        samples[i] = gust * (low * 1.26 + high * 0.15 + (n - high) * strike)
      }
    }
    const source = ctx.createBufferSource()
    source.buffer = buf
    source.loop = true
    source.connect(this.gain)
    source.start()
    this.precipitation = source
  }
  recordingOutput() {
    if (!this.mix || !this.ctx.createMediaStreamDestination) {
      throw Error('This browser cannot record drive audio.')
    }
    const output = this.ctx.createMediaStreamDestination()
    this.mix.connect(output)
    this.recording = true
    let closed = false
    return {
      stream: output.stream,
      close: () => {
        if (closed) return
        closed = true
        this.mix.disconnect(output)
        for (const track of output.stream.getTracks()) track.stop()
        this.recording = false
      },
    }
  }
  volume(level) {
    this.level = level
    this.gain?.gain.setTargetAtTime(
      this.muted || this.paused
        ? 0
        : level * (this.interruption ? 0 : this.current?.source ? 0.00115 : 0.003),
      this.ctx.currentTime,
      0.08,
    )
  }
  mute(value) {
    this.muted = value
    if (value) this.finishWelcome()
    this.volume(this.level)
    if (this.voiceGain)
      this.voiceGain.gain.value = value ? 0 : (this.interruption?.gain ?? this.current?.gain ?? 1)
  }
  pause(value) {
    this.paused = value
    this.volume(this.level)
    if (value) this.hold()
    else this.playNext()
  }
  hold() {
    const current = this.current
    if (!current?.source) return
    current.offset += Math.max(0, this.ctx.currentTime - current.started)
    const node = current.source
    current.source = null
    node.onended = null
    node.stop()
    node.disconnect()
  }
  playNext() {
    const current = this.current
    if (!current || this.paused || current.source || this.interruption) return
    while (current.queue.length && current.offset >= current.queue[0].duration) {
      current.queue.shift()
      current.offset = 0
    }
    if (!current.queue.length) {
      if (current.onEnd) {
        const done = current.onEnd
        current.onEnd = null
        done()
      }
      return
    }
    const node = this.ctx.createBufferSource()
    node.buffer = current.queue[0]
    this.voiceGain.gain.value = this.muted ? 0 : (current.gain ?? 1)
    node.connect(this.voiceGain)
    node.onended = () => {
      node.disconnect()
      if (this.current !== current || current.source !== node) return
      current.source = null
      current.queue.shift()
      current.offset = 0
      this.volume(this.level)
      this.playNext()
    }
    current.source = node
    this.volume(this.level)
    current.started = this.ctx.currentTime + (current.delay || 0)
    node.start(current.delay ? current.started : 0, current.offset)
    current.delay = 0
  }
  playCast(clips, gain, delay, onEnd) {
    this.cancel()
    this.current = { abort: new AbortController(), queue: [...clips], offset: 0, gain, delay, onEnd }
    this.playNext()
  }
  // A welcome is a temporary part of the cast, below questions in the
  // mix. It shares ordinary pause/resume and never advances the held clip.
  playWelcome(clips, gain, restored) {
    this.hold()
    this.current = {
      saved: this.current,
      restored,
      abort: new AbortController(),
      queue: [...clips],
      offset: 0,
      gain,
      onEnd: () => this.finishWelcome(),
    }
    this.playNext()
  }
  finishWelcome(replay) {
    const turn = this.current
    if (!turn?.restored) return
    this.hold()
    if (replay) {
      turn.queue = [...replay]
      turn.offset = 0
    } else {
      this.current = turn.saved
      turn.restored()
    }
    this.playNext()
  }
  cancel() {
    this.hold()
    this.current?.abort.abort()
    this.current?.saved?.abort.abort()
    this.current = null
    this.volume(this.level)
  }
  async read(chapter, eleven, report = this.notice) {
    this.cancel()
    if (!chapter) return
    const unavailable = () => this.notice('Narration unavailable. Open the chapter to read it.')
    if (!this.ctx) return unavailable()
    const current = (this.current = { abort: new AbortController(), queue: [], offset: 0 })
    const { signal } = current.abort
    let started = false
    const load = async (url, id) => {
      const options = id
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id }),
          }
        : {}
      const response = await fetch(url, { ...options, signal })
      if (!response.ok) throw Error('Voice request failed.')
      const bytes = await response.arrayBuffer()
      if (signal.aborted) return
      const buffer = await this.ctx.decodeAudioData(bytes)
      if (signal.aborted) return
      current.queue.push(buffer)
      started = true
      this.playNext()
    }
    if (eleven) {
      if (chapter.voice) {
        try {
          return await load('/api/voice', chapter.voice)
        } catch {
          if (signal.aborted) return
        }
      }
      if (chapter.configuredNarrator)
        return report('ElevenLabs chapter unavailable. Select Kokoro in Settings for local speech.')
      this.notice('ElevenLabs unavailable. Using Kokoro for this chapter.')
    }
    if (chapter.audio) {
      try {
        return await load(chapter.audio)
      } catch {
        if (signal.aborted) return
      }
    }
    if (!chapter.localVoice?.length) return unavailable()
    // Fetch one sentence at a time, allowing the first to play while the
    // next renders. A seek cancels all remaining work immediately.
    const timer = setTimeout(
      () => {
        if (!signal.aborted && !started) this.notice('Preparing local Kokoro narration…')
      },
      eleven ? 5500 : 2000,
    )
    try {
      for (const id of chapter.localVoice) {
        if (signal.aborted) return
        await load('/api/voice', id)
      }
    } catch {
      if (!signal.aborted) unavailable()
    } finally {
      clearTimeout(timer)
    }
  }
  // Park the main queue at its exact sample offset. Questions use the
  // same mix and recording destination but can speak over a paused view.
  interrupt() {
    this.hold()
    this.finishAnswer(false)
    this.interruption = {}
    this.volume(this.level)
  }
  speakAnswer(clips, gain, onEnd) {
    const turn = this.interruption
    if (!turn || !this.ctx) return
    turn.gain = gain
    let i = 0
    const play = () => {
      if (this.interruption !== turn) return
      if (i === clips.length) {
        this.finishAnswer()
        onEnd()
        return
      }
      const node = this.ctx.createBufferSource()
      turn.node = node
      node.buffer = clips[i++]
      this.voiceGain.gain.value = this.muted ? 0 : gain
      node.connect(this.voiceGain)
      node.onended = () => {
        node.disconnect()
        turn.node = null
        play()
      }
      node.start()
    }
    play()
  }
  finishAnswer(resume = true) {
    if (!this.interruption) return
    const { node } = this.interruption
    if (node) {
      node.onended = null
      node.stop()
      node.disconnect()
    }
    this.interruption = null
    if (resume) {
      this.volume(this.level)
      this.playNext()
    }
  }
  stop() {
    this.setWeather('clear')
    this.finishAnswer(false)
    this.cancel()
    this.pause(true)
    this.ctx?.suspend()
  }
}
