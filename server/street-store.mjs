import { aerialCheck } from './aerial-check.mjs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFile, writeFile, mkdir, readdir, unlink, rename } from 'node:fs/promises'
import { distanceTo, featureLines, tileKey, streetBounds } from '../src/street-data.js'
import { interpretStreet } from './street-intent.mjs'

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/
function invalid(message = 'Invalid map correction.') {
  throw Object.assign(Error(message), { statusCode: 400 })
}
export function validatePoint(p) {
  if (
    !Array.isArray(p) ||
    p.length !== 2 ||
    !p.every(Number.isFinite) ||
    Math.abs(p[0]) > 180 ||
    Math.abs(p[1]) > 85
  )
    invalid('Invalid map position.')
  return p
}
function checkedLine(path) {
  if (!Array.isArray(path) || path.length < 2 || path.length > 90) invalid()
  let total = 0
  for (const [i, v] of path.entries()) {
    if (!Array.isArray(v) || v.length !== 3 || !Number.isFinite(v[2]) || v[2] < 1 || v[2] > 25) invalid()
    validatePoint(v.slice(0, 2))
    if (i > 0) {
      const dist = distanceTo(v, path[i - 1])
      if (dist < 0.35 || dist > 15 || Math.abs(v[0] - path[i - 1][0]) > 1)
        invalid('Choose a continuous street section.')
      total += dist
    }
  }
  if (total > 270 || total < 5) invalid('Choose between 5 and 250 metres of road.')
  return path
}

// One file per edit. A draft is immutable and expires without writing the
// prompt, road labels, camera feed, address or the rest of the trip to disk.
export const editRoot = () => process.env.BYWAY_STREETS_DIR || join(homedir(), '.byway', 'scenery')
export function streetStore({
  root,
  interpret = interpretStreet,
  check = aerialCheck,
  now = Date.now,
} = {}) {
  const drafts = new Map()
  async function ids(root) {
    try {
      return (await readdir(root)).filter((f) => f.endsWith('.geojson') && uuid.test(f.slice(0, -8)))
    } catch (e) {
      if (e.code === 'ENOENT') return []
      throw Error('Local scenery could not be read.')
    }
  }
  async function nearby(point, reach = 1350) {
    validatePoint(point)
    const rows = []
    // Resolve after the server has loaded .env, as in the native exporter.
    const directory = root ?? editRoot()
    for (const f of await ids(directory)) {
      try {
        const item = JSON.parse(await readFile(join(directory, f), 'utf8'))
        if (
          item.id + '.geojson' === f &&
          item.features?.length &&
          distanceTo(point, item.center) < reach + 160
        )
          rows.push(item)
      } catch {
        /* An interrupted write or a damaged local observation won't block a drive. */
      }
    }
    return rows.sort((a, b) => b.created - a.created)
  }
  async function preview(data, signal) {
    const path = checkedLine(data.path)
    const scan = data.scan === true
    if (!scan && (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 400))
      invalid('Describe the roadside in up to 400 characters.')
    const { features: specs, model } = scan
      ? { features: [{ kind: 'trees', side: 'both', species: 'mixed' }] }
      : await interpret(data.text, { signal })
    signal?.throwIfAborted()
    const center = path[Math.floor(path.length / 2)].slice(0, 2)
    const id = randomUUID()
    const features = featureLines(specs, path, id)
    if (!features.length) invalid('No scenery features were recognized.')
    const draft = {
      type: 'FeatureCollection',
      id,
      created: now(),
      tile: tileKey(center),
      center,
      bbox: streetBounds(features),
      features,
    }
    const aerial = await check(draft).catch(() => null)
    signal?.throwIfAborted()
    if (scan) {
      if (!aerial) invalid('No suitable aerial photograph here. Describe what you see instead.')
      const estimated = []
      for (const f of features) {
        const points = aerial.checks[f.id]?.locations || []
        for (const point of points) {
          if (estimated.some((a) => distanceTo(a.geometry.coordinates, point) < 7.5)) continue
          estimated.push({
            ...f,
            id: id + '-' + estimated.length,
            properties: { ...f.properties, evidence: 'aerial estimate', dataset: aerial.source },
            geometry: { type: 'Point', coordinates: point },
          })
        }
      }
      if (!estimated.length)
        invalid('No strong canopy evidence on this stretch. You can still describe a change.')
      draft.features = estimated
      draft.bbox = streetBounds(estimated)
    }
    for (const [key, value] of drafts) if (value.created + 600000 <= now()) drafts.delete(key)
    if (drafts.size >= 24) drafts.delete(drafts.keys().next().value)
    drafts.set(id, draft)
    return { draft, model, aerial }
  }
  async function save(id) {
    const draft = drafts.get(id)
    if (!draft || draft.created + 600000 <= now())
      invalid('Preview this correction again before saving.')
    drafts.delete(id)
    const directory = root ?? editRoot()
    const path = join(directory, id + '.geojson')
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 })
      await writeFile(path + '.tmp', JSON.stringify(draft) + '\n', { flag: 'wx', mode: 0o600 })
      await rename(path + '.tmp', path)
    } catch {
      throw Error('Could not save this correction locally.')
    }
    return draft
  }
  async function remove(id) {
    if (typeof id !== 'string' || !uuid.test(id)) invalid()
    try {
      await unlink(join(root ?? editRoot(), id + '.geojson'))
    } catch (e) {
      if (e.code !== 'ENOENT') throw Error('Could not remove that correction.')
    }
    return { id }
  }
  return { preview, save, remove, nearby }
}
export const streetEdits = streetStore()
