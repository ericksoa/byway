import { borderDrive } from './border-drive.mjs'
import { routeBetween, searchPlaces } from './routes.mjs'
import { chooseTour, discoverPlaces, describePlaces, gap } from './tour-places.mjs'
import { trackFor } from '../src/trip.js'
import { inferDrive, rankSights } from './drive-inference.mjs'
import { localLoop } from './local-loop.mjs'

const help = 'Try “Drive around Portland, Oregon” or “Drive from Seattle to Tacoma via Renton”.'
const clean = (s) =>
  s
    .trim()
    .replace(/^["“]|["”?!.,;]+$/g, '')
    .trim()
const food =
  /\b(?:food|foodie|cuisine|culinary|eat|restaurants?|dining|markets?|beer|coffee|caf[eé]s?|baker(?:y|ies)|wine)\b/i
const economy =
  /\b(?:econom\w*|commercial|industrial|industry|trade|business|commerce|finance|manufacturing)\b/i
const scenic = /\b(?:scenic|scenery|sights?|views?|landscapes?|waterfront|coastal|picturesque|nature)\b/i
const notable =
  /\b(?:notable|landmarks?|points of interest|sightseeing|highlights?|attractions?|must.see|famous)\b/i
// Keep city/state and coordinate pairs together. Only split at a clause
// that actually requests commentary or specifies the kinds of stops.
const clauses = [
  /tell(?:ing)? (?:me|us)|narrat\w*|learn(?:ing)? about|explain\w*|teach(?:ing)? (?:me|us)/,
  /(?:going|taking (?:me|us)) to (?:all|the|some|notable|historic|famous)/,
  /(?:with|including|stopping at) \d+ (?:stops?|sights?|places?|landmarks?)/,
  /(?:show(?:ing)?(?: (?:me|us))?|visit(?:ing)?|see(?:ing)?|pass(?:ing)?|stop(?:ping)? at) (?:(?:all|some|the|its|of|local|best) )*(?:notable|historic|famous|major|landmarks?|sites?|sights?|highlights?|points of interest|food|markets?|restaurants?|baker(?:y|ies)|coffee|caf[eé]s?|scenic|views?|waterfront|industrial|commercial)/,
  /(?:with|about|for|focused on) (?:(?:the|local|its) )?(?:history|stories|historical|food|cuisine|economy|economic|scenic|narration|commentary)/,
]
const instructions = new RegExp(
  '(?:[,;] *| )(?:(?:and|while|then) )?(?:' + clauses.map((r) => r.source).join('|') + ')\\b',
  'i',
)

function place(label) {
  const name = clean(label)
  if (
    !name ||
    name.length > 180 ||
    !/[\p{L}\d]/u.test(name) ||
    // Keep unsupported directions out of place searches. A conjunction by
    // itself is valid in place names such as Trinidad and Tobago.
    /(?:^|[,; ]+)(?:(?:and|while|then) )?(?:avoid(?:ing)?|skip(?:ping)?|show (?:me|us)|tell (?:me|us)|stopping at|stop at|do not|don't|please|take (?:me|us)|without|my (?:home|workplace|house))\b/i.test(
      name,
    ) ||
    /^(?:somewhere|anywhere|here|there|me|my location|the city|town|home|a drive|drive|around|through|tour|to|from|near)$/i.test(
      name,
    )
  )
    throw Error(help)
  return name
}

function borderNames(text) {
  const pair =
    /(?:border|frontier)\s+(?:between|of|from)\s+(.+)$/i.exec(text)?.[1] ??
    text
      .replace(/\s+(?:border|frontier)\b.*$/i, '')
      .replace(
        /^.*\b(?:through|across|along|over|crossing|cross|around|visit|see|at|to|drive|show me)\s+(?:the\s+)?/i,
        '',
      )
  const sides = pair.replace(/^the\s+/i, '').split(/\s*[/–—-]\s*|\s+(?:and|to|into|with)\s+/i)
  if (sides.length !== 2)
    throw Error('Name both countries, for example “Drive across the Canada / US border”.')
  return sides.map((side) => place(side.replace(/^the\s+/i, '')))
}

// Parse locally. Only explicit place names go to geocoding, and only numeric
// coordinates go to routing. No model, arbitrary URL or client script needed.
export function parseDrive(instruction) {
  if (
    typeof instruction !== 'string' ||
    instruction.length > 500 ||
    /[<>{}\p{Cf}]|https?:|www\./iu.test(instruction)
  )
    throw Error(help)
  const text = clean(
    instruction
      .replace(/\s+/g, ' ')
      .replace(/^(?:please |can you |could you )+/i, '')
      .replace(/,?\s+please[.?!]*$/i, ''),
  )
  const body = clean(text.split(instructions, 1)[0])
  const theme =
    body.split(/\b(?:around|near|from|through|in|of)\b/i, 1)[0] + ' ' + text.slice(body.length)
  const prefs = {
    topic: food.test(theme) ? 'food' : economy.test(theme) ? 'economy' : 'history',
    markets: /\bmarkets?\b/i.test(theme),
    scenic: scenic.test(theme),
    highlights: notable.test(theme),
  }
  if (
    /\b(?:border|frontier)\b/i.test(body) &&
    (!/\bfrom\b.+\bto\b/i.test(body) || /\bborder from\b/i.test(body))
  ) {
    const [from, to] = borderNames(body)
    return { ...prefs, kind: 'border', from, to }
  }
  const direct =
    body.match(/\bfrom\s+(.+?)\s+(?:to|toward|towards)\s+(.+)/i) ||
    body.match(/^(?:(?:drive|take)\s+(?:(?:me|us)\s+)?)?(.+?)\s+to\s+(.+)/i)
  if (direct) {
    const [from, ...before] = direct[1].split(/\s+(?:via|through|by way of)\s+/i)
    const [to, ...after] = direct[2].split(/\s+(?:via|through|by way of|stopping at)\s+/i)
    const via = [...before, ...after]
      .flatMap((v) => v.split(/\s+(?:and then|and|then)\s+|\s*;\s*/i))
      .map(place)
    if (via.length > 6) throw Error('Choose up to six stops between the start and finish.')
    return { ...prefs, kind: 'trip', from: place(from), to: place(to), via }
  }
  const area =
    body.match(
      /\b(?:around|through|near|explore|show me(?: (?:the )?(?:highlights|landmarks|sights|history) (?:of|in))?|tour of|tour in|drive in|loop in|sightseeing in|landmarks in|highlights of)\s+(.+)$/i,
    ) ||
    body.match(
      /^(?:take (?:me|us) on |plan |give (?:me|us) )?(?:an? )?(?:history |historical |food |culinary |scenic |driving |economy )*(?:drive|tour|loop)\s+(?:in |of )?(.+)$/i,
    )
  if (!area) throw Error(help)
  const requested = Number(text.match(/\b(\d{1,2})\s+(?:stops?|sights?|landmarks?|places?)\b/i)?.[1])
  const short = /\b(?:short|quick|brief)\b/i.test(text)
  return {
    ...prefs,
    kind: 'tour',
    area: place(area[1]),
    count: requested ? Math.max(3, Math.min(8, requested)) : short ? 4 : prefs.highlights ? 7 : 6,
    radius: short ? 3000 : prefs.scenic ? 8000 : 6000,
  }
}

const mapLink = ({ lat, lon }) =>
  'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=17/' + lat + '/' + lon
function stopAt(p, at) {
  return {
    name: p.name,
    lat: p.lat,
    lon: p.lon,
    at,
    source: p.source || mapLink(p),
    ...(p.summary && { summary: p.summary }),
  }
}
const labels = { history: 'History', food: 'Food', economy: 'Economy' }
function checked(p, route, i) {
  const snap = route.snaps?.[i]
  // An elevated highway can be closer in plan view than the street by a
  // waterfront landmark. Don't call the bridge deck a sightseeing stop.
  const segment = route.roads.findLast((r) => r.at <= snap?.at)
  if (segment?.freeway || /^I[- ]\d+\b/.test(segment?.name)) return false
  return (
    snap &&
    Number.isFinite(snap.at) &&
    snap.point &&
    gap(p, { lon: snap.point[0], lat: snap.point[1] }) <= 450
  )
}

async function planTour(request, { signal, find, discover, describe, route, rank }) {
  const center = await find(request.area)
  const candidates = await discover(center, { ...request, signal })
  signal?.throwIfAborted()
  const ranked = rank ? await rank(candidates) : candidates
  const choices = await describe(chooseTour(ranked, request.count + 2), signal)
  let order = chooseTour(choices, request.count)
  if (order.length < 3)
    throw Error(
      'I couldn’t verify three separate landmarks nearby. Try a larger town or name the stops.',
    )
  for (let attempt = 0; attempt < 2; attempt++) {
    signal?.throwIfAborted()
    let road
    try {
      road = await route(order[0], order[0], order.slice(1))
    } catch (error) {
      if (attempt || order.length <= 3 || !/No connected road|did not reach every/.test(error.message))
        throw error
      order = order.slice(0, Math.max(3, Math.floor(order.length / 2)))
      continue
    }
    const reached = order.filter((p, i) => checked(p, road, i))
    if (reached.length !== order.length || road.distance > 65000) {
      if (attempt || reached.length < 3) break
      const rejected = order.filter((p) => !reached.includes(p))
      order =
        road.distance > 65000
          ? reached.slice(0, Math.max(3, reached.length - 2))
          : chooseTour(
              choices.filter((p) => !rejected.includes(p)),
              request.count,
            )
      continue
    }
    signal?.throwIfAborted()
    const places = order
    return {
      route: road,
      topic: request.topic,
      title: center.name + ' · ' + (request.scenic ? 'Scenic' : labels[request.topic]) + ' loop',
      stops: places.map((p, i) => stopAt(p, road.snaps[i].at)),
      note:
        'A selection of ' +
        places.length +
        ' places. The loop follows mapped roads near each stop and returns to ' +
        places[0].name +
        '.',
    }
  }
  throw Error('I couldn’t connect those landmarks on nearby roads. Try a different starting area.')
}

async function planTrip(request, { signal, find, discover, describe, route }) {
  const from = await find(request.from)
  const to = await find(request.to)
  let via = []
  for (const label of request.via) via.push(await find(label))
  signal?.throwIfAborted()
  let road = await route(from, to, via)
  let note
  if (!via.length && (request.scenic || request.highlights)) {
    const [lon, lat] = trackFor(road).point(road.distance * 0.5)
    const radius = Math.min(6500, Math.max(500, Math.round(road.distance / 5)))
    const nearby = await discover({ lat, lon }, { ...request, radius, signal }).catch(() => [])
    signal?.throwIfAborted()
    const places = await describe(nearby.slice(0, 4), signal)
    const stop = places.find((p) => gap(p, from) > 250 && gap(p, to) > 250)
    if (stop) {
      const detour = await route(from, to, [stop]).catch(() => null)
      if (detour && checked(stop, detour, 1) && detour.distance < road.distance * 1.5 + 2500) {
        road = detour
        via = [stop]
      }
    }
    if (!via.length)
      note = 'I couldn’t verify a short sightseeing detour. This is the direct road route.'
  }
  signal?.throwIfAborted()
  return {
    route: road,
    topic: request.topic,
    title: from.name + ' → ' + to.name,
    stops: [
      stopAt(from, 0),
      ...via.map((p, i) => stopAt(p, road.snaps[i + 1].at)),
      stopAt(to, road.distance),
    ],
    ...(note && { note }),
  }
}

// The chat box always asks the local model first. Only keep the simple
// two-city and landmark shortcuts on installations without a planner.
export async function planChat(instruction, options = {}) {
  let inferred
  try {
    inferred = await inferDrive(instruction, options)
  } catch (error) {
    if (
      error.code !== 'NO_PLANNER' ||
      /\d|\b(?:start|end|home|minutes?|hours?|neighbou?rhood|cul|around the|talking|discuss|my|avoid)\b/i.test(
        instruction,
      )
    )
      throw error
    const plan = await planDrive(instruction, options)
    return { ...plan, planner: 'Basic matching' }
  }
  const plan = await planDrive(instruction, {
    ...options,
    intent: inferred.intent,
    rank: (candidates) => rankSights(candidates, inferred, options),
  })
  return { ...plan, planner: 'Local AI · ' + inferred.model }
}

export async function planDrive(instruction, options = {}) {
  const request = options.intent ?? parseDrive(instruction)
  const {
    signal,
    search = searchPlaces,
    route = routeBetween,
    discover = discoverPlaces,
    describe = describePlaces,
  } = options
  signal?.throwIfAborted()
  async function find(name) {
    signal?.throwIfAborted()
    const [result] = await search(name, { source: true })
    if (!result) throw Error('No match for “' + name + '”. Include the city, state or country.')
    return result
  }
  const deps = { signal, find, route, discover, describe, rank: options.rank }
  if (request.kind === 'local') return localLoop(request, { signal, search, route, map: options.map })
  if (request.kind === 'tour') return planTour(request, deps)
  if (request.kind === 'trip') return planTrip(request, deps)
  const border = options.border || borderDrive
  const road = await border(request.from, request.to)
  signal?.throwIfAborted()
  const { from, to, notice, at, sources } = road.border
  const [lon, lat] = trackFor(road).point(at)
  const title = from + ' / ' + to + ' border'
  return {
    route: road,
    title,
    topic: request.topic,
    stops: [
      stopAt(road.from, 0),
      stopAt({ name: title, lat, lon, source: sources?.[0]?.url }, at),
      stopAt(road.to, road.distance),
    ],
    note: notice,
  }
}
