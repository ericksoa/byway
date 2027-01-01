// Match a local Panoramax STAC search to an actual Byway review. Link the
// original viewer and keep attribution. Never infer a sign or publish a report.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gallery } from '../corridor-review/gallery.mjs'
import { metres } from '../../server/scene-records.mjs'
const [dir, ...files] = process.argv.slice(2)
if (!files.length)
  throw Error('Supply the review directory and one or more Panoramax search result files')
const read = async (path) => JSON.parse(await readFile(path))
const frames = await read(join(dir, 'frames.json'))
const coverage = await read(join(dir, 'coverage.json'))
const map = new Map()
for (const path of files) {
  const r = await read(path)
  for (const item of r.features || r) {
    const { id, properties: p, geometry: g } = item
    const author = item.providers?.[0]?.name
    if (
      !/^[a-f0-9-]{36}$/.test(id) ||
      g?.type !== 'Point' ||
      !author ||
      !p?.datetime ||
      !Number.isFinite(p['view:azimuth']) ||
      !['CC-BY-SA-4.0', 'CC-BY-4.0', 'CC0-1.0'].includes(p.license)
    )
      continue
    const [lon, lat] = g.coordinates
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue
    map.set(id, {
      id,
      author,
      lon,
      lat,
      date: p.datetime.slice(0, 10),
      license: p.license,
      yaw: p['view:azimuth'],
    })
  }
}
const views = [],
  jobs = new Map()
for (let i = 0; i < frames.length; i++) {
  const r = frames[i]
  if (!r.file) continue
  const [a, b] = frames[Math.max(0, i - 1)].point,
    [c, d] = frames[Math.min(frames.length - 1, i + 1)].point
  const heading = (Math.atan2((c - a) * Math.cos((b * Math.PI) / 180), d - b) * 180) / Math.PI
  const [x, y] = r.point
  let best = Infinity
  delete r.photo
  for (const { id, author, lon, lat, date, license, yaw } of map.values()) {
    if (
      Math.abs(lat - y) > 0.0006 ||
      Math.abs(lon - x) > 0.0006 / Math.max(0.01, Math.cos((y * Math.PI) / 180))
    )
      continue
    const distance = metres(r.point, [lon, lat]),
      angle = Math.abs(((yaw - heading + 540) % 360) - 180)
    if (distance > 55 || (angle > 32 && angle < 148)) continue
    const opposite = angle > 90,
      score = distance + Math.min(angle, 180 - angle) * 0.26 + (opposite ? 45 : 0)
    if (score >= best) continue
    r.photo = {
      url: 'https://panoramax.xyz/#focus=pic&pic=' + id,
      author,
      date,
      license,
      opposite,
      offset: Math.round(distance),
    }
    best = score
  }
  const block = Math.floor(r.at / 1000)
  if (!jobs.has(block))
    jobs.set(block, { start: block * 1000, views: 0, matched: 0, forward: 0, issues: {} })
  const job = jobs.get(block)
  job.views++
  for (const flag of r.flags) job.issues[flag] = (job.issues[flag] || 0) + 1
  if (!r.photo) continue
  job.matched++
  if (!r.photo.opposite) job.forward++
  const entry = { at: r.at, way: r.way, view: r.file, ...r.photo }
  views.push(entry)
  if (best < (job.priority ?? Infinity)) {
    job.priority = best
    job.lead = entry
  }
}
const queue = [...jobs.values()].map(({ priority, ...job }) => ({
  ...job,
  status: job.matched ? 'check map and sightline' : 'seek photography',
}))
await writeFile(join(dir, 'review-queue.json'), JSON.stringify(queue, null, 2) + '\n')
await writeFile(join(dir, 'photo-links.json'), JSON.stringify(views, null, 2) + '\n')
await writeFile(join(dir, 'index.html'), gallery(frames, { ...coverage, photos: views.length }))
console.log(
  dir,
  views.length,
  'views with candidates',
  views.filter((v) => !v.opposite).length,
  'same direction',
  jobs.size,
  'kilometre sections',
)
