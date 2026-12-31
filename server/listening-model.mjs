import { createHash } from 'node:crypto'
import { accessSync, closeSync, constants, lstatSync, openSync, readSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const whisper = '/opt/homebrew/bin/whisper-cli'
export const model = fileURLToPath(new URL('../.cache/whisper/ggml-base.en.bin', import.meta.url))
export const modelSize = 147964211
const sha256 = 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002'

// Check once per installation, including after replacing the file while the
// server is running. Avoid holding a second 141 MiB copy alongside the engine.
let verified
export function modelReady(path = model) {
  const file = lstatSync(path, { throwIfNoEntry: false })
  if (!file?.isFile() || file.size !== modelSize) return false
  const identity = [file.dev, file.ino, file.ctimeMs].join('/')
  if (identity === verified) return true
  const hash = createHash('sha256')
  const buffer = Buffer.allocUnsafe(256 * 1024)
  const fd = openSync(path, 'r')
  try {
    for (let remaining = modelSize; remaining > 0;) {
      const n = readSync(fd, buffer, 0, Math.min(buffer.length, remaining))
      if (!n) return false
      hash.update(buffer.subarray(0, n))
      remaining -= n
    }
  } finally {
    closeSync(fd)
  }
  if (hash.digest('hex') !== sha256) return false
  verified = identity
  return true
}

export function listeningAvailable() {
  try {
    accessSync(whisper, constants.X_OK)
    return modelReady()
  } catch {
    return false
  }
}
