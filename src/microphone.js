import { maxSamples, questionWav, sampleRate, seconds } from './question-audio.js'

function release(stream) {
  for (const track of stream?.getTracks() ?? []) track.stop()
}

async function recognize(pcm, signal, onState) {
  signal?.throwIfAborted()
  if (!pcm.length) throw Error('I couldn’t hear a question. Try again.')
  onState('transcribing')
  const timeout = AbortSignal.timeout(22000)
  const response = await fetch('/api/listen', {
    method: 'POST',
    mode: 'same-origin',
    redirect: 'error',
    headers: { 'Content-Type': 'audio/wav' },
    body: questionWav(pcm),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const data = await response.json().catch(() => null)
  signal?.throwIfAborted()
  if (!response.ok || !data?.text) throw Error(data?.error || 'Couldn’t transcribe that question.')
  return data.text
}

// Call directly from the mic button. stop() submits speech so far. Aborting
// instead discards it, including when permission is still awaiting a decision.
export function startListening({ signal, onState = () => {} } = {}) {
  const { promise, resolve, reject } = Promise.withResolvers()
  let context, stream, source, recorder, deadline
  let finished = false
  function finish(error, samples) {
    if (finished) return
    finished = true
    clearTimeout(deadline)
    signal?.removeEventListener('abort', cancel)
    window.removeEventListener('pagehide', cancel)
    release(stream)
    source?.disconnect()
    recorder?.disconnect()
    recorder?.port.close()
    context?.close().catch(() => {})
    if (error) reject(error)
    else resolve(samples)
  }
  function cancel() {
    finish(new DOMException('Question cancelled.', 'AbortError'))
  }
  function stop() {
    if (finished) return
    if (!recorder) return cancel()
    clearTimeout(deadline)
    release(stream)
    recorder.port.postMessage('stop')
    deadline = setTimeout(() => finish(Error('Recording interrupted. Try again.')), 1500)
  }
  async function begin() {
    signal?.throwIfAborted()
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext || !window.AudioWorkletNode)
      throw Error('This browser can’t record a question. Try typing it instead.')
    if (!navigator.userActivation?.isActive) throw Error('Tap the microphone to ask a question.')
    onState('requesting')
    signal?.throwIfAborted()
    signal?.addEventListener('abort', cancel, { once: true })
    window.addEventListener('pagehide', cancel, { once: true })
    deadline = setTimeout(() => finish(Error('Microphone permission timed out.')), 45000)
    context = new AudioContext({ sampleRate })
    const permission = navigator.mediaDevices
      .getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      .then((mic) => {
        if (finished) return release(mic)
        clearTimeout(deadline)
        stream = mic
        deadline = setTimeout(stop, seconds * 1000)
        for (const track of stream.getTracks()) track.addEventListener('ended', cancel, { once: true })
      })
    await Promise.all([
      permission,
      context.resume(),
      context.audioWorklet.addModule(new URL('./microphone-processor.js', import.meta.url)),
    ])
    if (finished) return
    source = context.createMediaStreamSource(stream)
    recorder = new AudioWorkletNode(context, 'byway-question', {
      channelCount: 1,
      channelCountMode: 'explicit',
      numberOfOutputs: 0,
      processorOptions: { maxSamples },
    })
    recorder.port.onmessage = ({ data }) => finish(null, data)
    recorder.onprocessorerror = () => finish(Error('Recording failed. Try again.'))
    source.connect(recorder)
    onState('listening')
  }
  begin().catch((error) => finish(error))
  return { stop, result: promise.then((pcm) => recognize(pcm, signal, onState)) }
}
