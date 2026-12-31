// One wire format on the loopback API. The server compares the entire header
// with this template before passing any bytes to the local decoder.
export const sampleRate = 16000
export const seconds = 15
export const maxSamples = seconds * sampleRate
export const headerBytes = 44
export const maxBytes = headerBytes + maxSamples * 2

export function wavHeader(samples) {
  const header = new DataView(new ArrayBuffer(headerBytes))
  const write = (offset, text) => {
    for (let i = 0; i < text.length; i++) header.setUint8(offset + i, text.charCodeAt(i))
  }
  write(0, 'RIFF')
  header.setUint32(4, 36 + samples * 2, true)
  write(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true) // PCM
  header.setUint16(22, 1, true) // mono
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  write(36, 'data')
  header.setUint32(40, samples * 2, true)
  return new Uint8Array(header.buffer)
}

export function questionWav(pcm) {
  if (!pcm.length || pcm.length > maxSamples) throw Error('Invalid recording length.')
  // Whisper needs at least one second, even on a quick manual stop.
  const count = Math.max(sampleRate, pcm.length)
  const bytes = new Uint8Array(headerBytes + count * 2)
  bytes.set(wavHeader(count))
  const data = new DataView(bytes.buffer, headerBytes)
  for (let i = 0; i < pcm.length; i++) data.setInt16(i * 2, pcm[i], true)
  return bytes
}
