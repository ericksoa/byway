// Road and wind noise use filtered random samples, with a short gain ramp
// so pausing and muting never introduce a click.
export class DriveAudio {
  constructor(notice) {
    this.notice = notice
    this.sequence = 0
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
    // Keep listening and recording on separate outputs of the same mix.
    this.mix = ctx.createGain()
    this.mix.connect(ctx.destination)
    source.connect(filter).connect(this.gain).connect(this.mix)
    source.start()
  }
  recordingOutput() {
    if (!this.mix || !this.ctx.createMediaStreamDestination) {
      throw Error('This browser cannot record drive audio.')
    }
    const output = this.ctx.createMediaStreamDestination()
    this.mix.connect(output)
    this.recording = true
    if (this.speech) this.notice('Device speech cannot be recorded. The clip will include road sounds.')
    return {
      stream: output.stream,
      close: () => {
        this.mix.disconnect(output)
        for (const track of output.stream.getTracks()) track.stop()
        this.recording = false
      },
    }
  }
  volume(level) {
    this.level = level
    this.gain?.gain.setTargetAtTime(
      this.muted || this.paused ? 0 : level * 0.003,
      this.ctx.currentTime,
      0.08,
    )
  }
  mute(value) {
    this.muted = value
    this.volume(this.level)
    if (this.player) this.player.muted = value
    this.update()
  }
  pause(value) {
    this.paused = value
    this.volume(this.level)
    this.update()
  }
  update() {
    if (this.player) {
      if (this.paused) this.player.pause()
      else if (!this.player.ended) this.player.play().catch(() => {})
    }
    if (this.speech) {
      if (this.paused || this.muted) speechSynthesis.pause()
      else speechSynthesis.resume()
    }
  }
  cancel() {
    this.sequence++
    if (this.player) {
      this.player.pause()
      this.player = null
    }
    if (this.guideNode) {
      this.guideNode.disconnect()
      this.guideNode = null
    }
    if (this.speech) {
      speechSynthesis.cancel()
      this.speech = null
    }
    if (this.blob) {
      URL.revokeObjectURL(this.blob)
      this.blob = null
    }
  }
  async read(chapter, eleven) {
    this.cancel()
    if (!chapter) return
    const seq = this.sequence
    let url = chapter.audio
    if (eleven && chapter.voice) {
      try {
        const r = await fetch('/api/voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: chapter.voice }),
        })
        if (!r.ok) throw Error()
        const blob = await r.blob()
        if (seq !== this.sequence) return
        url = this.blob = URL.createObjectURL(blob)
      } catch {
        if (seq !== this.sequence) return
        this.notice('ElevenLabs unavailable. Using the standard guide.')
      }
    }
    if (url) {
      this.player = new Audio(url)
      this.player.muted = this.muted
      if (this.mix) {
        this.guideNode = this.ctx.createMediaElementSource(this.player)
        this.guideNode.connect(this.mix)
      }
      if (this.paused) return
      try {
        await this.player.play()
        return
      } catch {
        if (seq !== this.sequence) return
      }
    }
    if (!('speechSynthesis' in window))
      return this.notice('Audio unavailable. Open the chapter to read it.')
    // Device speech bypasses the Web Audio graph. It stays audible locally.
    if (this.recording) this.notice('Device speech cannot be included in a recorded clip.')
    const speech = (this.speech = new SpeechSynthesisUtterance(chapter.text))
    speech.onend = () => {
      if (this.speech === speech) this.speech = null
    }
    speech.lang = 'en-US'
    speech.rate = 0.94
    speech.onerror = () => {
      if (seq === this.sequence) this.notice('No device voice available. Open the chapter to read it.')
    }
    speechSynthesis.speak(speech)
    this.update()
  }
  stop() {
    this.cancel()
    this.pause(true)
    this.ctx?.suspend()
  }
}
