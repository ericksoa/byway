import { setTimeout as wait } from 'node:timers/promises'

const wiki = 'https://en.wikipedia.org'
const radius = 10000
const themes = {
  history:
    /\b(?:1\d{3}|century|historic\w*|founded|built|opened|renamed|settled|restored|memorial|landmark)\b/i,
  economy:
    /\b(?:industr\w*|econom\w*|bank|port|factory|rail\w*|trade|commercial|employ\w*|manufactur\w*|business|shipping|headquarters|mining)\b/i,
  food: /\b(?:food|restaurants?|markets?|farm\w*|agricultur\w*|fishing|fishery|wine|vineyard|brewery|cuisine|orchards?|bakery|caf[eé]|coffee|dairy)\b/i,
}

function valid([lon, lat]) {
  return Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90
}

// Also handles a route crossing the date line.
function metres([x, y], [lon, lat]) {
  const rad = Math.PI / 180
  const d =
    Math.sin(((lat - y) * rad) / 2) ** 2 +
    Math.cos(y * rad) * Math.cos(lat * rad) * Math.sin(((lon - x) * rad) / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, d)))
}

function article(page) {
  if (
    !Number.isSafeInteger(page?.pageid) ||
    page.pageid <= 0 ||
    page.ns !== 0 ||
    page.pagelanguage !== 'en' ||
    page.pageprops?.disambiguation !== undefined ||
    typeof page.title !== 'string' ||
    typeof page.extract !== 'string'
  )
    return
  const title = page.title.trim()
  if (!title || title.length > 200 || /[<>\p{Cc}]|^(?:List of|Timeline of) /iu.test(title)) return
  if (!Array.isArray(page.coordinates)) return
  const coords = page.coordinates.find((c) => c?.primary === true && c.globe === 'earth')
  const point = [coords?.lon, coords?.lat]
  if (!valid(point)) return
  // Never follow an upstream link. Accept only the article URL for this title.
  const source = page.canonicalurl
  if (typeof source !== 'string' || !source.startsWith(wiki + '/wiki/') || /[?#\\\s]/.test(source))
    return
  try {
    const url = new URL(source)
    if (decodeURIComponent(url.pathname).replaceAll('_', ' ') !== '/wiki/' + title) return
  } catch {
    return
  }
  // TextExtracts can cut a sentence with an ellipsis. Retain only complete
  // prose, without pronunciation keys, footnotes or rendered wiki markup.
  const text = page.extract
    .slice(0, 1200)
    .replace(/\s*\([^()]*(?:pronounc|listen|Hepburn:|IPA:|[\u3040-\u9fff])[^()]*\)/gi, '')
    .replace(/\[\d+\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 750)
    .replace(/(?:\.{2,}|…)$/, '')
    .match(/^.*(?<!\b[A-Z]|\bSt|\bDr|\bMrs?|\bProf)[.!?]["”’']?(?=\s|$)/)?.[0]
  if (!text || text.length < 105 || /[<>{}]|https?:\/\/|\bmay refer to\b/i.test(text)) return
  return { id: page.pageid, title, point, text, source }
}

function select(rows, point, topic) {
  const nearest = rows
    .map((row) => ({ ...row, distanceM: metres(point, row.point) }))
    .filter((r) => r.distanceM <= radius)
    .sort((a, b) => a.distanceM - b.distanceM)
  const seen = new Set()
  const unique = nearest.filter(({ id, title, text }) => {
    const name = title.toLowerCase()
    if (seen.has(id) || seen.has(name) || seen.has(text)) return false
    seen.add(id).add(name).add(text)
    return true
  })
  // Reserve space for the requested theme, preserving distance order even
  // in places without ten articles on this particular topic.
  const chosen = new Set(unique.filter((r) => themes[topic].test(r.title + ' ' + r.text)).slice(0, 6))
  for (const row of unique) {
    if (chosen.size >= 10) break
    chosen.add(row)
  }
  return unique
    .filter((r) => chosen.has(r))
    .map(({ title, text, source, distanceM }) => ({
      title,
      text,
      sources: [source],
      distanceM: Math.round(distanceM),
      wiki: true,
    }))
}

// A local timeout must also end a wait for a stuck response body. A caller
// cancelling a shared request only stops its own wait.
async function subscribe(task, signal) {
  if (!signal) return task
  let cancel
  const abort = new Promise((_, reject) => {
    cancel = () => reject(signal.reason)
    if (signal.aborted) cancel()
    else signal.addEventListener('abort', cancel, { once: true })
  })
  try {
    return await Promise.race([task, abort])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export function createCorridorProvider({
  request = (...args) => fetch(...args),
  timeout = 3200,
  spacing = 850,
} = {}) {
  // Share one bounded GeoSearch request across nearby positions and all
  // themes. Nothing is persisted. Only approximate coordinates go upstream.
  const cache = new Set()
  let nextStart = 0,
    backoff = 0
  async function query([lon, lat], signal) {
    const now = Date.now()
    if (backoff > now || nextStart - now > 2 * spacing) return null
    const start = Math.max(now, nextStart)
    nextStart = start + spacing
    if (start > now) await wait(start - now, undefined, { signal })
    if (backoff > Date.now()) return null
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      formatversion: 2,
      maxlag: 5,
      generator: 'geosearch',
      ggscoord: lat.toFixed(3) + '|' + lon.toFixed(3),
      ggsradius: radius,
      ggslimit: 20,
      ggsnamespace: 0,
      ggsprimary: 'primary',
      prop: 'coordinates|extracts|info|pageprops',
      ppprop: 'disambiguation',
      inprop: 'url',
      exintro: 1,
      explaintext: 1,
      exlimit: 20,
      exchars: 1000,
    })
    const response = await request(wiki + '/w/api.php?' + params, {
      headers: { 'User-Agent': 'BywayScenicDrive/1.0 (local sightseeing app; English roadside guide)' },
      redirect: 'error',
      signal,
    })
    if (!response.ok) {
      const retry = response.headers?.get('retry-after')
      const delay =
        retry && (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now())
      backoff = Math.max(
        backoff,
        Date.now() + Math.max(delay || 0, [403, 429, 503].includes(response.status) ? 60000 : 5000),
      )
      await response.body?.cancel()
      return null
    }
    const data = await response.json()
    if (data.error) {
      backoff = Math.max(backoff, Date.now() + 60000)
      return null
    }
    return (data.query?.pages ?? []).slice(0, 20).map(article).filter(Boolean)
  }

  return async function nearby({ point, topic, signal } = {}) {
    signal?.throwIfAborted()
    if (
      !Array.isArray(point) ||
      point.length !== 2 ||
      !valid(point) ||
      typeof topic !== 'string' ||
      !Object.hasOwn(themes, topic)
    )
      return []
    const now = Date.now()
    let item,
      range = 250
    for (const entry of cache) {
      if (entry.expires <= now) {
        cache.delete(entry)
        continue
      }
      const distance = metres(point, entry.point)
      if (distance < range) {
        range = distance
        item = entry
      }
    }
    if (!item) {
      const controller = new AbortController()
      const deadline = setTimeout(() => controller.abort(), timeout)
      item = { point: [...point], expires: now + timeout, controller, listeners: 0 }
      if (cache.size >= 192) cache.delete(cache.values().next().value)
      cache.add(item)
      item.pending = subscribe(query(item.point, controller.signal), controller.signal)
        .catch(() => null)
        .then((rows) => {
          clearTimeout(deadline)
          if (!rows || controller.signal.aborted) cache.delete(item)
          else item.expires = Date.now() + (rows.length ? 1800000 : 180000)
          item.pending = null
          item.rows = rows || []
        })
    }
    if (item.pending) {
      // A cancelled drive releases its own wait. Other drives sharing the
      // response can finish, and the last departure cancels the HTTP request.
      item.listeners++
      try {
        await subscribe(item.pending, signal)
      } finally {
        if (--item.listeners === 0 && item.pending) {
          cache.delete(item)
          item.controller.abort()
        }
      }
    }
    signal?.throwIfAborted()
    return select(item.rows, point, topic)
  }
}

const nearby = createCorridorProvider()

export async function corridorFacts({ point, topic, signal } = {}) {
  return nearby({ point, topic, signal })
}
