import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
const wiki = 'https://en.wikipedia.org'
const headers = { 'User-Agent': 'BywayScenicDrive/1.0 (local sightseeing app)' }
const cache = new Map()

// Pick a nearby article using its coordinates instead of a guessed page title.
async function nearby([lon, lat], topic) {
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return
  const key = [lon.toFixed(3), lat.toFixed(3), topic].join('/')
  if (cache.has(key)) return cache.get(key)
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    generator: 'geosearch',
    ggscoord: lat + '|' + lon,
    ggsradius: 10000,
    ggslimit: 12,
    prop: 'extracts|coordinates',
    exintro: 1,
    explaintext: 1,
    exlimit: 12,
    exsentences: 4,
    redirects: 1,
  })
  const response = await fetch(wiki + '/w/api.php?' + params, {
    headers,
    signal: AbortSignal.timeout(8500),
  })
  const pages = Object.values((await response.json()).query?.pages || {}).filter(
    (p) => p.extract?.length > 100,
  )
  const bias = {
    food: /restaurant|food|market|wine|cuisine|fishery|orchard|farm|café|brewery/i,
    history: /historic|founded|built|century|named|\b(1[0-9]{3})\b/i,
    economy: /industry|trade|business|commerce|econom|bank|port of|railway|employ/i,
  }[topic]
  const score = (p) => Number(bias.test(p.title + ' ' + p.extract)) * 20 - (p.index || 0)
  const best = pages.sort((a, b) => score(b) - score(a))[0]
  if (!best) return
  const text = best.extract
    .replace(/\s*\([^()]*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const result = {
    title: best.title,
    text: text.slice(0, 680).replace(/([.!?])[^.!?]*$/, '$1'),
    sources: [wiki + '/?curid=' + best.pageid],
    wiki: true,
  }
  if (cache.size >= 250) cache.delete(cache.keys().next().value)
  cache.set(key, result)
  return result
}

export async function getStories({ id, topic, reverse, points }) {
  if (!['history', 'economy', 'food'].includes(topic)) throw Error('Unknown narration topic.')
  if (['seattle-snoqualmie', 'seattle-rainier', 'sf-monterey', 'sf-oakland'].includes(id)) {
    const stories = JSON.parse(await readFile('data/stories.json', 'utf8'))
    return stories[id]
      .map(({ at, reverseAt, title, sources, ...texts }, i) => {
        const path = '/guide/' + [id, i, topic].join('-') + '.mp3'
        return {
          at: reverse ? (reverseAt ?? Math.min(0.94, 1 - at)) : at,
          title,
          text: texts[topic],
          sources,
          audio: existsSync('public' + path) ? path : null,
        }
      })
      .sort((a, b) => a.at - b.at)
      .map((v, i) => (i ? v : { ...v, at: 0 }))
  }
  if (!Array.isArray(points) || !points.length || points.length > 9)
    throw Error('Invalid guide locations.')
  const results = []
  // Keep request volume modest. Skip places without meaningful source material.
  for (let i = 0; i < points.length; i += 2) {
    await Promise.all(
      points.slice(i, i + 2).map(async ({ at, point }) => {
        const story = await nearby(point, topic).catch(() => null)
        if (story && !results.some((r) => r.title === story.title)) results.push({ at, ...story })
      }),
    )
  }
  return results.sort((a, b) => a.at - b.at)
}
