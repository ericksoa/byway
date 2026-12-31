// Only setup needs the network. Pin whisper.cpp's English base model to
// the exact revision and LFS digest. An interrupted download is never used.
import { execFileSync } from 'node:child_process'
import { access, constants, mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { model, modelReady, modelSize, whisper } from '../server/listening-model.mjs'

const revision = '5359861c739e955e79d9a303bcbc70fb988958b1'
const url = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/' + revision + '/ggml-base.en.bin'

async function prepare() {
  await access(whisper, constants.X_OK).catch(() => {
    throw Error('Install whisper.cpp with Homebrew on Apple Silicon first (brew install whisper-cpp).')
  })
  if (modelReady()) return
  const dir = dirname(model)
  await mkdir(dir, { recursive: true })
  const staging = await mkdtemp(join(dir, '.download-'))
  try {
    const file = join(staging, 'model.bin')
    console.log('Downloading the Whisper English base model (141 MiB)…')
    execFileSync(
      '/usr/bin/curl',
      [
        '-q',
        '--fail',
        '--silent',
        '--show-error',
        '--location',
        '--proto',
        '=https',
        '--proto-redir',
        '=https',
        '--retry',
        '2',
        '--connect-timeout',
        '15',
        '--max-time',
        '180',
        '--max-filesize',
        String(modelSize),
        '--output',
        file,
        url,
      ],
      { stdio: 'inherit' },
    )
    if (!modelReady(file)) throw Error('Whisper download failed SHA-256 verification.')
    await rename(file, model)
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

try {
  await prepare()
  console.log('Verified local Whisper English base model.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
