import { execFile } from 'node:child_process'
import { headerBytes, maxBytes, sampleRate, wavHeader } from '../src/question-audio.js'
import { listeningAvailable, model, whisper } from './listening-model.mjs'

export { listeningAvailable }

const problem = (statusCode, message) => Object.assign(Error(message), { statusCode })
const invalid = () => problem(400, 'Expected a mono 16 kHz PCM question.')
const tooLong = () => problem(413, 'Questions are limited to 15 seconds.')
const unheard = () => problem(422, 'I couldn’t hear a question. Try again.')

async function readQuestion(req) {
  if (req.headers['content-type'] !== 'audio/wav') throw problem(415, 'Expected WAV audio.')
  const length = Number(req.headers['content-length'])
  if (length > maxBytes) throw tooLong()
  if (!Number.isInteger(length) || length < headerBytes + 2 * sampleRate || length % 2) throw invalid()

  const audio = Buffer.alloc(length)
  const deadline = setTimeout(() => req.destroy(), 5000)
  try {
    let offset = 0
    for await (const chunk of req) {
      if (offset + chunk.length > length) throw tooLong()
      audio.set(chunk, offset)
      offset += chunk.length
    }
    if (offset !== length) throw invalid()
  } finally {
    clearTimeout(deadline)
  }

  const frames = (length - headerBytes) / 2
  if (!audio.subarray(0, headerBytes).equals(wavHeader(frames))) throw invalid()
  // Avoid invoking Whisper on silence, where it can invent a transcript.
  for (let i = headerBytes; i < length; i += 2) {
    if (Math.abs(audio.readInt16LE(i)) > 200) return audio
  }
  throw unheard()
}

function transcribe(audio, socket) {
  return new Promise((resolve, reject) => {
    // Fixed executable and arguments. '-' on both ends keeps questions in
    // memory, out of filenames, process arguments, logs and the voice cache.
    const args = ['-m', model, '-l', 'en', '-np', '-nt', '-nf', '-otxt', '-of', '-', '-f', '-']
    const options = { timeout: 15000, killSignal: 'SIGKILL', maxBuffer: 65536, env: { LANG: 'C' } }
    const child = execFile(whisper, args, options, (error, stdout) => {
      socket?.off('close', cancel)
      if (error) return reject(problem(503, 'Local transcription failed. Please try again.'))
      const text = stdout
        .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (!/[a-z0-9]/i.test(text)) return reject(unheard())
      resolve({ text: text.slice(0, 500) })
    })
    const cancel = () => child.kill('SIGKILL')
    socket?.once('close', cancel)
    child.stdin?.on('error', cancel)
    child.stdin?.end(audio)
  })
}

// Never build a queue of recordings, even while another tab is uploading.
let busy = false
export async function transcribeRequest(req) {
  if (busy) throw problem(429, 'Finish the current question first.')
  busy = true
  try {
    const socket = req.socket
    const audio = await readQuestion(req)
    if (socket?.destroyed) throw problem(400, 'Question cancelled.')
    if (!listeningAvailable()) throw problem(503, 'Local speech recognition is unavailable.')
    return await transcribe(audio, socket)
  } finally {
    busy = false
  }
}
