import { mapService } from './routes.mjs'
import { sourceSentences } from './spoken-location.mjs'
import { safeEvidence } from './evidence.mjs'

// One bounded request per public service, with a separate queue and cache.
// These are geographic searches. Never send the user's sentence to either.
const articles = mapService('Wikipedia', 24, 6500)
const features = mapService('OpenStreetMap', 24, 7500)
// A building on Market Street or a station named after it isn't a market.
// Use venue categories and specific phrases instead of an isolated "market".
const foodMarket = /\b(?:farmers?['’]?|produce|food|fish|public|fresh|fruit|vegetable) markets?\b/i
const culinary =
  /\b(?:restaurants?|caf[eé]s?|food|marketplaces?|brewery|baker(?:y|ies)|winer(?:y|ies)|vineyards?|cuisine|coffee|diner|delicatessen|distillery|farmers?['’]? markets?)\b/i
const commerce =
  /\b(?:bank|market|industr\w*|commercial|port|harbo[u]?r|factories|factory|exchange|commerce|headquarters|rail\w*|warehouse|shipyard|business|stock|mill|docks?|wharf|skyscraper)\b/i
const nature =
  /\b(?:viewpoint|overlook|park|gardens?|beach|coast|waterfront|bridge|river|lakes?|lighthouse|falls|mountain|harbou?r|bay|pier|esplanade|promenade|cliffs?)\b/i
const culture =
  /\b(?:history|historic\w*|museums?|cathedral|memorial|castle|palace|heritage|fort|landmark|monument|townhall|city hall|temple|abbey|basilica|ruins|church|plaza|square)\b/i
const excluded =
  /\b(?:former|demolished|closed|defunct|destroyed|abandoned|disused|proposed|battle of|death of|killing of|murder|shooting|election|disaster|accident|bombing|massacre|riots?|protests?|residence|private house)\b/i
const principal =
  /\b(?:castle|cathedral|museum|palace|city hall|basilica|viewpoint|attraction|waterfront|tower|theatre|theater|garden|opera house|national park|marketplace|landmark|monument)\b/i

export function gap(a, b) {
  const r = Math.PI / 180
  const u =
    Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, u)))
}

async function wikiPlaces(center, radius) {
  const url = new URL('https://en.wikipedia.org/w/api.php')
  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: 2,
    generator: 'geosearch',
    ggscoord: center.replace(',', '|'),
    ggsradius: radius,
    ggslimit: 220,
    ggsnamespace: 0,
    ggsprimary: 'primary',
    prop: 'coordinates|description|pageprops|langlinkscount',
    colimit: 'max',
    coprimary: 'primary',
    ppprop: 'wikibase_item|disambiguation',
  })
  const data = await articles(url)
  if (!Array.isArray(data.query?.pages)) throw Error('No articles')
  return data.query.pages.flatMap((p) => {
    const loc = p.coordinates?.find((c) => c.primary && c.globe === 'earth')
    if (
      !loc ||
      p.ns !== 0 ||
      !Number.isSafeInteger(p.pageid) ||
      p.pageid <= 0 ||
      p.pageprops?.disambiguation != null ||
      typeof p.title !== 'string' ||
      /^(?:List of|Timeline of) /i.test(p.title)
    )
      return []
    const summary = typeof p.description === 'string' && p.description.length <= 250 ? p.description : ''
    return [
      {
        lat: loc.lat,
        lon: loc.lon,
        name: p.title,
        article: p.title,
        summary,
        id: p.pageprops?.wikibase_item,
        source: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(p.title.replaceAll(' ', '_')),
        significance: Math.min(14, Math.log2(2 + (p.langlinkscount || 0)) * 2.5),
      },
    ]
  })
}

async function osmPlaces(center, radius, topic) {
  const filters = [
    '["tourism"~"^(museum|attraction|viewpoint|gallery)$"]',
    '["historic"~"^(castle|fort|monument|ruins|memorial|archaeological_site)$"]["wikidata"]',
    '["amenity"~"^(marketplace|theatre|townhall)$"]',
    '["leisure"~"^(park|garden)$"]["wikidata"]',
  ]
  if (topic === 'food')
    filters.unshift(
      '["amenity"~"^(restaurant|cafe|pub|bar|food_court)$"]["wikidata"]',
      '["craft"~"^(brewery|distillery|winery)$"]',
    )
  if (topic === 'economy')
    filters.unshift('["building"~"^(industrial|commercial|office|retail|train_station)$"]["wikidata"]')
  const query = filters
    .map((f) => 'nwr["name"]' + f + '(around:' + radius + ',' + center + ');')
    .join('')
  const url = new URL(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter')
  url.searchParams.set('data', '[out:json][timeout:7];(' + query + ');out center tags 450;')
  const data = await features(url)
  if (data.remark || !Array.isArray(data.elements)) throw Error('No map results')
  return data.elements.flatMap((f) => {
    const t = f.tags
    if (
      !t ||
      !['node', 'way', 'relation'].includes(f.type) ||
      !Number.isSafeInteger(f.id) ||
      f.id <= 0 ||
      ['private', 'no', 'military'].includes(t.access) ||
      t.disused === 'yes' ||
      t.abandoned === 'yes'
    )
      return []
    const loc = f.center || f
    return [
      {
        lat: loc.lat,
        lon: loc.lon,
        name: t['name:en'] || t.name,
        article: t.wikipedia?.match(/^en:([^|:#]{1,160})$/)?.[1].replaceAll('_', ' '),
        id: t.wikidata,
        source: 'https://www.openstreetmap.org/' + f.type + '/' + f.id,
        category: [t.amenity, t.historic, t.tourism, t.leisure, t.building, t.craft]
          .filter(Boolean)
          .join(' ')
          .replaceAll('_', ' '),
        significance: (t.wikipedia ? 6 : t.wikidata ? 3 : 0) + (t.heritage ? 3 : 0),
      },
    ]
  })
}

export async function discoverPlaces(center, { radius, topic, scenic, markets, signal }) {
  const point = center.lat.toFixed(4) + ',' + center.lon.toFixed(4)
  const results = await Promise.allSettled([wikiPlaces(point, radius), osmPlaces(point, radius, topic)])
  signal?.throwIfAborted()
  if (results.every((r) => r.status === 'rejected'))
    throw Error('Place guides are unavailable. Try again or enter specific stops.')
  const theme = scenic ? nature : topic === 'food' ? culinary : topic === 'economy' ? commerce : culture
  const places = []
  for (const row of results.flatMap((r) => r.value || [])) {
    const { name, lat, lon, category, summary, significance } = row
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180 ||
      typeof name !== 'string' ||
      !name.trim() ||
      name.length > 160 ||
      !safeEvidence({ title: name, text: summary || '' }) ||
      /[\p{Cc}\p{Cf}]/u.test(name + (summary || ''))
    )
      continue
    const description = [name, category, summary].join(' ')
    const market = foodMarket.test(description)
    if (
      excluded.test(description) ||
      gap(center, row) > radius ||
      (!market && ![principal, culinary, nature, commerce, culture].some((r) => r.test(description)))
    )
      continue
    const kind = [culinary, nature, commerce, culture].findIndex((r) => r.test(description))
    const score =
      significance +
      (theme.test(description) || (theme === culinary && market) ? 26 : 0) +
      (markets && market ? 12 : 0) +
      (principal.test(description) ? 5 : 0) +
      (/\b(?:city hall|townhall|opera house|cathedral|palace|landmark|courthouse|castle|historic district|national park|waterfront|historical society)\b/i.test(
        description,
      )
        ? 4
        : 0) -
      (gap(center, row) * 6) / radius
    places.push({ ...row, score, kind, article: row.article || name, summary: undefined })
  }
  return places.sort((a, b) => b.score - a.score)
}

// Prefer distinct neighborhoods and varied stops. The best-ranked site
// anchors the loop. Cheapest insertion reduces backtracking before OSRM
// resolves actual streets, turns and one-way restrictions.
export function chooseTour(candidates, count) {
  const chosen = []
  for (const separation of [420, 170]) {
    while (chosen.length < count) {
      let pick,
        best = -Infinity
      for (const place of candidates) {
        if (
          chosen.some(
            (p) => (p.id && p.id === place.id) || p.name.toLowerCase() === place.name.toLowerCase(),
          )
        )
          continue
        const nearest = Math.min(...chosen.map((p) => gap(p, place)))
        if (nearest < separation) continue
        const score =
          place.score +
          Math.min(6, nearest / 350) -
          chosen.filter((p) => p.kind === place.kind).length * 2
        if (score > best) {
          pick = place
          best = score
        }
      }
      if (!pick) break
      chosen.push(pick)
    }
    if (chosen.length >= 3) break
  }
  const order = []
  for (const place of chosen) {
    let best = Infinity,
      index = 0
    order.forEach((a, i) => {
      const b = order[(i + 1) % order.length]
      const cost = gap(a, place) + gap(place, b) - gap(a, b)
      if (cost < best) {
        index = i + 1
        best = cost
      }
    })
    order.splice(index, 0, place)
  }
  return order
}

// A map tag is a title hint, never narration. Require the same page title
// and a geotag at the stop, then retain only complete sourced sentences.
export async function describePlaces(stops, signal) {
  const titles = stops
    .map((p) => p.article)
    .filter((s) => typeof s === 'string' && !/[|:#\p{Cc}]/u.test(s) && s.length <= 160)
  if (!titles.length) return stops
  const url = new URL('https://en.wikipedia.org/w/api.php')
  url.search = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: 2,
    titles: titles.join('|'),
    prop: 'extracts|coordinates|pageprops',
    ppprop: 'disambiguation',
    coprimary: 'primary',
    colimit: 'max',
    exintro: 1,
    explaintext: 1,
    exchars: 660,
    exlimit: titles.length,
  })
  const data = await articles(url).catch(() => null)
  signal?.throwIfAborted()
  const pages = data?.query?.pages
  if (!Array.isArray(pages)) return stops
  return stops
    .map((stop) => {
      const page = pages.find(
        (p) => p.ns === 0 && p.title === stop.article && p.pageprops?.disambiguation == null,
      )
      const point = page?.coordinates?.find((c) => c.primary && c.globe === 'earth')
      if (!point || !(gap(stop, point) <= 275) || typeof page.extract !== 'string') return stop
      const intro = page.extract
        .slice(0, 750)
        .replace(/\s*\([^()]*\b(?:listen|pronunciation|IPA|pronounced)\b[^()]*\)/gi, '')
        .replace(/\[\d+\]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      if (!safeEvidence({ title: page.title, text: intro }) || /\bmay refer to\b/i.test(intro))
        return stop
      if (
        /\b(?:permanently closed|was (?:an? )?(?:\w+ ){0,3}(?:museum|restaurant|cafe|bakery|venue)|(?:was |has |is )?closed in \d{4}|was demolished)\b/i.test(
          intro,
        )
      )
        return null
      let summary = ''
      for (const sentence of sourceSentences(intro).slice(0, 2)) {
        const text = (summary + ' ' + sentence).trim()
        if (text.length > 395 || !/[.!?]["”]?$/.test(text) || /\.{2,}$/.test(text)) break
        summary = text
      }
      if (summary.length < 30) return stop
      return {
        ...stop,
        summary,
        source: 'https://en.wikipedia.org/wiki/' + encodeURIComponent(page.title.replaceAll(' ', '_')),
      }
    })
    .filter(Boolean)
}
