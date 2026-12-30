// Pinned official macOS arm64 release. Download nothing if Byway already
// has a local engine. The application bundle stays outside source control.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, createReadStream, existsSync, lstatSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const folder = join(root, '.cache/godot')
const app = join(folder, 'Godot.app')
const binary = 'Contents/MacOS/Godot'
const release =
  'https://github.com/godotengine/godot-builds/releases/download/4.8-stable/Godot_v4.8-stable_macos.arm64.zip'
const sha256 = 'dfeed8673bc0795672fd895cec7ec0b0a7fe11185b1bff75cfe9883af6f1868a'

function executable(path) {
  if (!isAbsolute(path)) return false
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

async function install() {
  if (process.platform !== 'darwin' || process.arch !== 'arm64')
    throw Error('Native Metal drives require macOS and Apple Silicon. Run Node in arm64 mode.')
  const env = join(root, '.env')
  if (existsSync(env)) process.loadEnvFile(env)
  if (process.env.BYWAY_GODOT) {
    if (!executable(process.env.BYWAY_GODOT))
      throw Error(
        'Set BYWAY_GODOT to the absolute path of the Godot executable or unset it to install the bundled version.',
      )
    console.log('Using the Godot executable selected by BYWAY_GODOT.')
    return
  }
  if (executable(join(app, binary))) {
    console.log('Byway already has a local Godot installation.')
    return
  }
  if (lstatSync(app, { throwIfNoEntry: false }))
    throw Error('Existing .cache/godot/Godot.app is incomplete or not executable. Left it unchanged.')
  await mkdir(folder, { recursive: true })
  const staging = await mkdtemp(join(folder, '.install-'))
  try {
    const archive = join(staging, 'engine.zip')
    console.log('Downloading Godot 4.8 stable for Apple Silicon…')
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
        '66346009',
        '--output',
        archive,
        release,
      ],
      { stdio: 'inherit' },
    )
    const hash = createHash('sha256')
    for await (const bytes of createReadStream(archive)) hash.update(bytes)
    if (hash.digest('hex') !== sha256)
      throw Error('Godot download failed SHA-256 verification. Nothing was extracted.')
    execFileSync('/usr/bin/ditto', ['-x', '-k', archive, staging], { stdio: 'inherit' })
    const bundle = join(staging, 'Godot.app')
    if (!executable(join(bundle, binary)))
      throw Error('The verified archive did not yield an executable Godot bundle.')
    // The exclusive mkdir also guards against a second simultaneous install.
    // Commit all bundled resources and the executable in one same-disk move.
    await mkdir(app)
    await rename(join(bundle, 'Contents'), join(app, 'Contents'))
    console.log('Installed Godot 4.8 stable in .cache/godot/Godot.app.')
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}

install().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
