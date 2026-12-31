// Keep a single bounded buffer and detect pauses on the audio thread. Busy
// frames in the drive renderer must not cause speech to stutter or repeat.
class QuestionRecorder extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super()
    this.pcm = new Int16Array(processorOptions.maxSamples)
    this.count = 0
    this.voiced = 0
    this.lastVoice = 0
    this.port.onmessage = () => this.finish()
  }

  finish() {
    if (!this.pcm) return
    const samples = this.pcm.subarray(0, this.voiced >= sampleRate * 0.08 ? this.count : 0)
    this.port.postMessage(samples, [samples.buffer])
    this.pcm = null
  }

  process([input]) {
    if (!this.pcm) return false
    const mono = input[0]
    if (!mono) return true
    const n = Math.min(mono.length, this.pcm.length - this.count)
    let energy = 0
    for (let i = 0; i < n; i++) {
      const value = mono[i]
      energy += value * value
      this.pcm[this.count++] = Math.max(-32768, Math.min(32767, value * 32768))
    }
    if (energy > n * 0.009 ** 2) {
      this.voiced += n
      this.lastVoice = this.count
    }
    const pause = this.voiced >= sampleRate * 0.08 && this.count - this.lastVoice >= sampleRate
    if (pause || this.count === this.pcm.length) this.finish()
    return !!this.pcm
  }
}

registerProcessor('byway-question', QuestionRecorder)
