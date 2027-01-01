import { streetEdits } from './street-store.mjs'
import { trackFor } from '../src/trip.js'
import { withCitySigns } from './route-cities.mjs'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import {
  copyFile,
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'

export const sectionLength = 300
export const sectionCount = 12
const maxBytes = 2 * 1024 ** 3
const keyPattern = /^[a-f0-9]{64}$/
const assetPattern = /^(?:scene\.(bin|json)|horizon\.png|textures\/\d+\.(png|jpg|webp))$/
const expiry = 7 * 24 * 3600000 // Remote elevation and map tiles can change independently.

// Fingerprint once per launch. Include actual input bytes so edits to a tile,
// a texture, an imported source file or an uncommitted fixture invalidate hits.
// Camera playback, narration and neural outputs do not feed the scene exporter.
export async function sceneVersion(root, signal) {
  const files = [
    'package-lock.json',
    'scripts/native-scene.mjs',
    'scripts/native-horizon.mjs',
    'server/signs.mjs',
    'server/roadside.mjs',
    'server/routes.mjs',
  ]
  for (const dir of ['src', 'public', 'data']) {
    const entries = await readdir(join(root, dir), { recursive: true, withFileTypes: true })
    for (const entry of entries) {
      if (!entry.isFile()) continue
      const name = relative(root, join(entry.parentPath, entry.name))
      if (/^(data\/camera|public\/(guide|neural|atlas))\//.test(name) || entry.name.startsWith('.'))
        continue
      files.push(name)
    }
  }
  const hash = createHash('sha256')
  for (const name of files.sort()) {
    signal.throwIfAborted()
    const bytes = await readFile(join(root, name), { signal })
    hash.update(JSON.stringify([name, bytes.length])).update(bytes)
  }
  return hash.digest('hex')
}

function eligible(route, offset) {
  return (
    /^(sf-oakland|sf-monterey|seattle-rainier|seattle-snoqualmie)$/.test(route.preset) &&
    Number.isInteger(offset / sectionLength) &&
    offset >= 0 &&
    offset < sectionCount * sectionLength
  )
}

async function transfer(from, to, files, signal) {
  await mkdir(join(to, 'textures'))
  for (const [name, size] of files) {
    signal.throwIfAborted()
    if (!assetPattern.test(name)) throw Error('Invalid cache member')
    const src = join(from, name),
      dest = join(to, name)
    const info = await lstat(src)
    if (!info.isFile() || info.size !== size) throw Error('Incomplete cache member')
    try {
      await link(src, dest)
    } catch (e) {
      if (!['EXDEV', 'EPERM', 'EMLINK', 'EOPNOTSUPP'].includes(e.code)) throw e
      await copyFile(src, dest, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
    }
  }
  signal.throwIfAborted()
}

async function restore(entry, out, signal) {
  const state = await lstat(entry).catch((e) => {
    if (e.code !== 'ENOENT') throw e
  })
  if (!state?.isDirectory()) return false
  try {
    return await restoreFiles(entry, out, signal)
  } catch (error) {
    signal.throwIfAborted()
    // Invalidate a partial or expired entry, but never remove a concurrent
    // replacement that was installed while this reader was staging files.
    if ((await lstat(entry).catch(() => null))?.ino === state.ino)
      await rm(entry, { recursive: true, force: true })
    return false
  }
}

async function restoreFiles(entry, out, signal) {
  if (!(await lstat(join(entry, 'inventory.json'))).isFile()) throw Error('No inventory')
  const meta = JSON.parse(await readFile(join(entry, 'inventory.json'), { encoding: 'utf8', signal }))
  if (
    !Number.isFinite(meta.created) ||
    Date.now() - meta.created > expiry ||
    !meta.files['scene.json'] ||
    !meta.files['scene.bin'] ||
    !(await lstat(join(entry, 'textures'))).isDirectory()
  )
    throw Error('Invalid cached section')
  // A concurrently evicted or interrupted hit must not leave links in a
  // directory where an exporter could later overwrite the shared source.
  const stage = await mkdtemp(join(dirname(out), '.section-'))
  try {
    await transfer(entry, stage, Object.entries(meta.files), signal)
    await validateScene(stage, meta.files, signal)
    const now = new Date()
    await utimes(entry, now, now)
    signal.throwIfAborted()
    await rename(stage, out)
    return true
  } finally {
    await rm(stage, { force: true, recursive: true })
  }
}

async function prune(base, limit) {
  const entries = []
  for (const d of await readdir(base, { withFileTypes: true })) {
    if (!d.isDirectory()) continue
    if (/^\.packing-[a-zA-Z0-9]{6}$/.test(d.name)) {
      const stage = join(base, d.name)
      const info = await lstat(stage).catch(() => null)
      if (info && Date.now() - info.mtimeMs > 24 * 3600000)
        await rm(stage, { recursive: true, force: true })
    }
    if (!keyPattern.test(d.name)) continue
    const path = join(base, d.name)
    try {
      const info = await lstat(path)
      const contents = await readFile(join(path, 'inventory.json'))
      const meta = JSON.parse(contents)
      const size = Object.values(meta.files).reduce((total, n) => total + n, contents.length)
      if (!Number.isSafeInteger(size) || size <= 0 || Date.now() - meta.created > expiry)
        throw Error('Expired')
      entries.push({ path, size, used: info.mtimeMs })
    } catch (e) {
      if (e.code !== 'ENOENT') await rm(path, { recursive: true, force: true })
    }
  }
  let total = entries.reduce((n, e) => n + e.size, 0)
  for (const entry of entries.sort((a, b) => a.used - b.used)) {
    if (total <= limit) break
    await rm(entry.path, { recursive: true, force: true })
    total -= entry.size
  }
}

async function validateScene(out, files, signal) {
  const scene = JSON.parse(await readFile(join(out, 'scene.json'), { encoding: 'utf8', signal }))
  if (scene.privateScenery) throw Error('Private scenery is never cached with public presets.')
  if (scene.schema !== 'byway.native.v1' || scene.byteLength !== files['scene.bin'])
    throw Error('Incomplete scene')
  for (const material of scene.materials)
    for (const map of Object.values(material)) {
      if (map?.path && !files[map.path]) throw Error('Missing texture')
    }
  if (scene.horizon && !files['horizon.png']) throw Error('Missing horizon')
  if (scene.plates?.map?.path && !files[scene.plates.map.path]) throw Error('Missing plate texture')
}

async function publish(base, entry, out, limit, signal) {
  const files = {}
  let size = 0
  for (const name of await readdir(out, { recursive: true })) {
    if (name === 'textures') continue
    if (!assetPattern.test(name)) throw Error('Unexpected scene asset')
    const info = await lstat(join(out, name))
    if (!info.isFile() || !info.size) throw Error('Incomplete scene asset')
    size += info.size
    files[name] = info.size
  }
  await validateScene(out, files, signal)
  const inventory = JSON.stringify({ created: Date.now(), files })
  if (size + Buffer.byteLength(inventory) > limit) return false
  await mkdir(base, { recursive: true, mode: 0o700 })
  const stage = await mkdtemp(join(base, '.packing-'))
  try {
    await transfer(out, stage, Object.entries(files), signal)
    await writeFile(join(stage, 'inventory.json'), inventory, { signal })
    signal.throwIfAborted()
    try {
      await rename(stage, entry)
    } catch (e) {
      if (!['EEXIST', 'ENOTEMPTY'].includes(e.code)) throw e
    }
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
  await prune(base, limit)
  return true
}

// One instance per resolved route, shared across the opening sections.
// Never persist a user address, even if somebody attaches a preset name to it.
export function sectionCache(
  root,
  route,
  { limit = maxBytes, base = join(root, '.cache/native-sections') } = {},
) {
  let version
  async function identify(signal) {
    const preset = route.preset,
      reverse = !!route.reverse
    const file = join(root, 'data/routes/' + preset + (reverse ? '-reverse' : '') + '.json')
    const canonical = {
      preset,
      reverse,
      ...JSON.parse(await readFile(file, { encoding: 'utf8', signal })),
    }
    // The planner adds distance boards to the immutable preset. Rebuild
    // those fields independently before admitting any route to disk.
    const expected = route.cities ? withCitySigns(canonical) : canonical
    if (JSON.stringify(expected) !== JSON.stringify(route)) return null
    return sceneVersion(root, signal)
  }
  return async function section(settings, out, signal, build) {
    signal.throwIfAborted()
    let entry
    if (eligible(route, settings.offset)) {
      try {
        version ??= identify(signal)
        const digest = await version
        // A private correction must never be lost to an old shared clip
        // or copied into a reusable public-preset cache.
        if (
          digest &&
          !(
            await streetEdits.nearby(
              trackFor(route)
                .point(settings.offset + settings.length / 2)
                .map((n) => +n.toFixed(3)),
            )
          ).length
        ) {
          const key = createHash('sha256')
            .update(JSON.stringify([1, digest, route, settings]))
            .digest('hex')
          entry = join(base, key)
          if (await restore(entry, out, signal)) return 'hit'
        }
      } catch (e) {
        signal.throwIfAborted()
        if (e.code !== 'ENOENT') console.warn('Byway will rebuild an unavailable cached section.')
      }
    }
    signal.throwIfAborted()
    await build()
    signal.throwIfAborted()
    if (entry) {
      try {
        if (await publish(base, entry, out, limit, signal)) return 'stored'
      } catch {
        signal.throwIfAborted()
        console.warn('Byway could not retain this section for replay.')
      }
    }
    return 'uncached'
  }
}
