// Capture only the drive canvas and the app's audio mix. This does not open
// the microphone, request screen sharing or transmit the recording.
export async function beginClip(canvas, audio) {
  if (!canvas?.captureStream || !window.MediaRecorder?.isTypeSupported) {
    throw Error('This browser cannot record the drive. Try a recent Chrome or Safari.')
  }
  if (audio.recording) throw Error('A clip is already recording.')
  const formats = [
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9,opus',
    'video/mp4',
    'video/webm',
  ]
  const format = formats.find((type) => MediaRecorder.isTypeSupported(type))
  if (!format) throw Error('This browser has no supported video encoder.')

  const mimeType = format.split(';')[0]
  const stream = canvas.captureStream(30)
  let output, recorder
  const release = () => {
    for (const track of stream.getVideoTracks()) track.stop()
    output?.close()
  }
  try {
    output = audio.recordingOutput()
    stream.addTrack(output.stream.getAudioTracks()[0])
    recorder = new MediaRecorder(stream, {
      mimeType: format,
      // Budget by drawing-buffer pixels so wet asphalt, foliage and small
      // highway lettering survive motion at Retina and Ultra resolutions.
      videoBitsPerSecond: Math.min(70_000_000, Math.max(12_000_000, canvas.width * canvas.height * 10)),
      audioBitsPerSecond: 128_000,
    })
    const chunks = []
    let failure
    // The final chunk arrives after stop() is called, before the stop event.
    // Resolve here even on errors so a late failure waits for the user to save.
    const finished = new Promise((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onerror = (e) => {
        failure = e.error || Error('The video encoder stopped.')
      }
      recorder.onstop = () => {
        release()
        resolve()
      }
    })
    recorder.start(1000)
    stream.getVideoTracks()[0]?.requestFrame?.()
    return {
      mimeType,
      async stop() {
        if (recorder.state !== 'inactive') recorder.stop()
        await finished
        if (failure) throw failure
        if (!chunks.length)
          throw Error('No video frames were captured. Play the drive for a few seconds.')
        return new Blob(chunks, { type: mimeType })
      },
    }
  } catch (error) {
    release()
    throw error
  }
}
