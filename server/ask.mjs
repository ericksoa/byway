import { sourceSentences, spokenPlace } from './spoken-location.mjs'
import { randomUUID } from 'node:crypto'
import { cast, unclear, missing } from './ensemble.mjs'
import { corridorFacts } from './corridor.mjs'
import { chooseEvidence, safeEvidence } from './evidence.mjs'
import { featured, foodNear, landmarks, metres, resolveTarget, validPoint } from './scene-records.mjs'
const norm = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const match = (s, t) => (' ' + s + ' ').includes(' ' + norm(t) + ' ')
const foods =
  /\b(eat|eating|lunch|dinner|breakfast|hungry|food|restaurant|bakery|snack|coffee|pancakes|order|cafe)\b/
const identify =
  /^(?:hey |please |ok |so |and )*(?:whats|what is|what are|whats that|what was|who is|which|what|can you identify|identify|tell me about|describe|what do i see|what am i looking at)\b/
const again = /\b(what else|another|tell me more|go on|more about|keep going|next fact|anything else)\b/
const dimensions = [
  [
    /\b(?:open now|still open|closed now|hours|open today|open tonight|is it open|are they open)\b/,
    'hours',
  ],
  [/\b(close|closed|closing|shut)\b/, 'closing'],
  [/\b(tall|height|high|feet|metres)\b/, 'tall'],
  [/\b(fast|speed|mph)\b/, 'fast'],
  [/\b(long|length|span|distance)\b/, 'long'],
  [/\b(orange|color|colour|painted)\b/, 'orange'],
  [/\b(earthquake|survive|fire)\b/, 'earthquake'],
  [/\b(address|where is|which street|location)\b/, 'address'],
  [/\b(designed|sculpted|architect|who built|artist)\b/, 'designed'],
  [/\b(cost|money|expensive)\b/, 'cost'],
  [/\b(named|honor|commemorate|dedicated|who was|why is it called)\b/, 'named'],
  [/\b(open|opened|opening|service begin)\b/, 'opening'],
  [/\b(built|construction|constructed|completed|erected)\b/, 'construction'],
  [/\b(when|year|old|date)\b/, 'when'],
  [/\b(inside|interior|murals)\b/, 'inside'],
  [/\b(work|mechanism|pulls|grip)\b/, 'work'],
]
function intent(q) {
  return dimensions.find(([pattern]) => pattern.test(q))?.[1]
}
function siteIntent(q, site) {
  const d = intent(q)
  return site.answers.findIndex(
    (a) => norm(a.question) === q || (d && (intent(norm(a.question)) === d || a.also?.includes(d))),
  )
}
function visibleHint(v) {
  return (
    typeof v?.key === 'string' &&
    v.key.length > 0 &&
    v.key.length <= 256 &&
    (v.name == null || typeof v.name === 'string') &&
    validPoint(v.point) &&
    Number.isFinite(v.x) &&
    v.x >= 0 &&
    v.x <= 1 &&
    Number.isFinite(v.y) &&
    v.y >= 0 &&
    v.y <= 1
  )
}
// Descriptions like “red sign” may disambiguate things on screen. Only
// actual names can identify a place outside the camera's field of view.
const properNames = Object.entries(landmarks)
  .flatMap(([key, site]) => [site.title, ...(site.names || [])].map((name) => ({ key, name })))
  .sort((a, b) => b.name.length - a.name.length)
function named(q, p) {
  for (const { key, name } of properNames) {
    if (!match(q, name)) continue
    const site = featured(key, p)
    if (site) return site
  }
}
const split = (row) =>
  sourceSentences(row.text)
    .map((s) => ({ ...row, text: s.trim() }))
    .filter((s) => s.text.length >= 30 && s.text.length <= 520)
    .slice(0, 5)

function isIdentity(q) {
  if (!identify.test(q) || intent(q)) return false
  return (
    /\b(that|there|this|these|those|looking at|seeing|ahead|left|right|view|screen|sign|tower|hotel|bridge|monument|building|statue)\b/.test(
      q,
    ) || q.startsWith('tell me about ')
  )
}
function chooseSight(q, views, selected) {
  const left = /\b(on|to|at) (the |my |our )?left\b/.test(q)
  const right = /\b(on|to|at) (the |my |our )?right\b/.test(q)
  const area = views.filter((v) => (!left || v.x < 0.45) && (!right || v.x > 0.55))
  if (selected) return area.find((v) => v.key === selected)
  const described = Object.entries(landmarks).filter(([, site]) =>
    site.aliases.some((a) => match(q, a) && a.includes(' ')),
  )
  if (described.length) return area.find((v) => described.some(([key]) => v.key === key))
  const specific = /\b(hotel|tower|island|monument|statue|column|plaza|square)\b/.exec(q)?.[1]
  const types = [
    [/\b(rails?|tracks?|slot|cable cars?|tram)\b/, (v) => v.kind === 'rail'],
    [/\b(bridge|span)\b/, (v) => v.kind === 'bridge'],
    [/\b(hotel)\b/, (v) => v.key === 'st-francis' || v.category === 'hotel'],
    [/\b(sign|shop|store|business|restaurant|cafe|bakery)\b/, (v) => v.kind === 'business'],
    [
      /\b(hotel|tower|statue|plaza|square|monument|column|building|island)\b/,
      (v) => v.kind === 'landmark' || v.kind === 'bridge',
    ],
  ]
  const rule = types.find(([pattern]) => pattern.test(q))?.[1]
  const candidates = rule ? area.filter(rule) : area
  const byName = candidates.find((v) => (landmarks[v.key]?.aliases || []).some((a) => match(q, a)))
  if (byName) return byName
  if (specific)
    return candidates.find(
      (v) =>
        match(norm(v.name || ''), specific) ||
        (specific === 'hotel' && v.category === 'hotel') ||
        (specific === 'tower' && v.kind === 'bridge'),
    )
  return candidates[0]
}

export function createConversation({
  ensemble,
  nearby = corridorFacts,
  area,
  choose = chooseEvidence,
  now = Date.now,
}) {
  const memory = new Map()
  const articles = async (options) => (await nearby(options)).filter(safeEvidence)
  function response(subject, line, used = [], scope = 'view', wiki = false) {
    const token = randomUUID()
    if (memory.size >= 128) memory.delete(memory.keys().next().value)
    used = [...new Set(used)]
    memory.set(token, { subject, used, expires: now() + 300000 })
    return {
      title: subject.title,
      key: subject.key,
      token,
      scope,
      wiki,
      sources: subject.sources,
      suggestions: (subject.answers || [])
        .filter((_, i) => !used.includes(i))
        .slice(0, 2)
        .map((r) => r.question),
      lines: [line],
    }
  }
  const failure = (line, title) => ({
    title,
    scope: 'unknown',
    sources: [],
    suggestions: [],
    lines: [line],
  })
  async function resolve(raw, signal) {
    signal?.throwIfAborted()
    const { question, point, views = [], target, previous, topic = 'history' } = raw || {}
    if (
      typeof question !== 'string' ||
      !question.trim() ||
      question.length > 500 ||
      !validPoint(point) ||
      !Array.isArray(views) ||
      views.length > 8 ||
      !views.every(visibleHint) ||
      !['history', 'food', 'economy'].includes(topic) ||
      (target != null && typeof target !== 'string')
    )
      throw Error('Check the question and camera position.')
    const prior = memory.get(previous)
    const context = prior?.expires > now() ? prior : null
    const q0 = norm(question)
    const addressing = Object.entries(cast).find(([, a]) => match(q0, a.short))
    const q = addressing ? q0.replace(norm(addressing[1].short), '').trim() : q0
    const direction = /\b(left|right(?! (?:now|here)\b)|ahead|screen|looking at)\b/.test(q)
    const suggested =
      !target &&
      context?.subject.answers?.some(
        (a) => norm(a.question) === q && (!isIdentity(q) || raw.suggestion === true),
      )
    const explicit = direction || suggested ? null : named(q, point)
    const view = chooseSight(q, views, target)
    const follow =
      !!context &&
      !target &&
      !explicit &&
      !direction &&
      (suggested ||
        again.test(q) ||
        /\b(it|its|they|them|he|she|him|that one)\b/.test(q) ||
        (/\b(order|menu|serve)\b/.test(q) && context.subject.kind === 'business') ||
        (!!intent(q) && !/\b(that|this|these|those|tower|hotel|bridge|sign|monument|tracks?)\b/.test(q)))
    const person = (speaker, text) => ({ speaker: addressing?.[0] || speaker, text })
    // Historical drives have no period business directory or linked census.
    // Do this before both the area guide and the independent storefront lookup.
    if (
      raw.historical &&
      (foods.test(q) ||
        /\b(restaurants|cafes|business|store|shop|hours|demographics?|population|people|residents|inhabitants|households?|income|median age|rent|home value|house value)\b/.test(
          q,
        ) ||
        explicit?.kind === 'business' ||
        view?.kind === 'business' ||
        (follow && context.subject.kind === 'business'))
    )
      return failure(
        person(
          'harold',
          'This is a historical simulation. I can’t verify local businesses or population figures for that period.',
        ),
        'Historical simulation',
      )
    if (
      area &&
      !raw.historical &&
      !target &&
      !direction &&
      !explicit &&
      (!follow || (!suggested && /\b(here|nearby|area|neighbou?rhood)\b/.test(q)))
    ) {
      const guide = await area(q, point, signal)
      if (guide)
        return {
          title: guide.title,
          scope: 'nearby',
          sources: guide.sources,
          suggestions: [],
          lines: [person(guide.speaker, guide.text)],
        }
    }
    let subject = follow ? context.subject : target ? null : explicit
    const refersToView =
      !!target ||
      isIdentity(q) ||
      direction ||
      !!intent(q) ||
      /why.*(turn|crook|curv|bend)/.test(q) ||
      /\b(that|this|those|these|it|they|monument|slot|tower|hotel|bridge|statue|column|tracks?)\b/.test(
        q,
      )
    const aboutArea =
      /\b(here|area|around|neighborhood|neighbourhood|nearby)\b/.test(q) &&
      /\b(history|happened|story|about)\b/.test(q)
    let matchedArticle
    if (!subject && view && (refersToView || again.test(q)) && !aboutArea) {
      subject = await resolveTarget(view, point, signal)
      // Downloaded city models may be outside the six offline catalogs.
      // Require a nearby geotag AND an exact title match. Never narrate
      // the label or any prose received from the browser.
      if (
        !subject &&
        view.kind === 'landmark' &&
        !Object.hasOwn(landmarks, view.key) &&
        metres(point, view.point) < 2600 &&
        norm(view.key).length >= 4
      ) {
        const rows = await articles({ point: view.point, topic, signal })
        matchedArticle = rows.find((r) => r.distanceM <= 150 && norm(r.title) === norm(view.key))
        if (matchedArticle)
          subject = {
            key: view.key,
            title: matchedArticle.title,
            point: view.point,
            sources: matchedArticle.sources,
            kind: 'landmark',
          }
      }
    }
    if (target && !subject) return failure(unclear, 'Nothing identified')
    let scope = follow
      ? 'follow-up'
      : subject && views.some((v) => v.key === subject.key)
        ? 'view'
        : 'nearby'
    const askFood = foods.test(q) && !direction && !/\b(this|that|these|those)\b/.test(q)
    if (askFood && !target && !explicit && !follow) {
      const shop = (await foodNear(point, signal)).find(
        (r) => !/\bcoffee\b/.test(q) || /cafe|coffee/.test(r.category),
      )
      if (shop) {
        scope = 'nearby'
        subject = featured(shop.key, point) || shop
      } else subject = null
    }
    const used = subject?.key && context?.subject.key === subject.key ? context.used : []
    if (!subject && aboutArea) {
      const [row] = await articles({ point, topic, signal })
      const spoken =
        row &&
        split(row)
          .slice(0, 2)
          .map((s) => s.text)
      if (spoken?.length)
        return response(
          { ...row, point, key: row.sources[0] },
          person('amanda', row.title + '. ' + spoken.join(' ')),
          spoken,
          'nearby',
          true,
        )
    }
    if (subject?.lookup) return failure(missing, 'Unverified storefront')
    if (intent(q) === 'hours') {
      if (subject?.kind !== 'business') return failure(missing, 'No verified hours')
      return response(
        subject,
        person('deez', 'I can’t verify today’s hours. Check the listing before making a stop.'),
        used,
        scope,
      )
    }
    const terms = subject?.answers
    if (terms) {
      let index = siteIntent(q, subject)
      if (again.test(q)) index = terms.findIndex((_, i) => !used.includes(i))
      else if (
        index < 0 &&
        (isIdentity(q) ||
          (askFood && subject.key === 'n4301580389' && !intent(q)) ||
          (subject.key === 'lombard' && /why.*(turn|crook|curv|bend)/.test(q)) ||
          (/what.*(pulls|under|slot|rails)/.test(q) && subject.kind === 'rail') ||
          (explicit && (identify.test(q) || q === norm(explicit.title)) && !intent(q)))
      )
        index = 0
      if (index < 0 && !again.test(q) && !intent(q))
        index = await choose({
          question: q,
          candidates: terms.map((r) => ({ ...r, title: subject.title })),
          signal,
        })
      if (index >= 0 && terms[index]) {
        const line = terms[index]
        return response(
          subject,
          person(line.speaker, line.text),
          [...used, index],
          scope,
          subject.sources.some((s) => s.includes('wikipedia.org')),
        )
      }
    }
    if (subject?.kind === 'business' && !subject.answers) {
      if (isIdentity(q) || askFood || intent(q) === 'address' || again.test(q)) {
        const distance =
          scope === 'nearby' && subject.distance != null
            ? ' About ' +
              Math.max(10, Math.round(subject.distance / 10) * 10) +
              ' meters from this spot.'
            : ''
        const detail = subject.address ? ', at ' + subject.address : ''
        const kind =
          {
            electronics: 'electronics store',
            clothes: 'clothing store',
            video_games: 'video game store',
            shoes: 'shoe store',
            books: 'bookstore',
            jewelry: 'jewelry store',
            fast_food: 'fast food restaurant',
            mobile_phone: 'phone store',
            ice_cream: 'ice cream shop',
            coffee: 'coffee shop',
            grocery: 'grocery store',
            hardware: 'hardware store',
            sports: 'sporting goods store',
            furniture: 'furniture store',
          }[subject.category] ?? subject.category?.replaceAll('_', ' ')
        const description = kind ? (/^[aeiou]/i.test(kind) ? 'an ' : 'a ') + kind : ''
        const line = person(
          'deez',
          subject.title +
            detail +
            '.' +
            distance +
            (description ? ' The map lists it as ' + description + '.' : ''),
        )
        const address = /\baddress\b/.test(q)
        const place = spokenPlace(subject, address)
        line.spoken = address
          ? place + '.'
          : place + '.' + (description ? ' It’s ' + description + '.' : '') + distance
        return response(subject, line, [], scope)
      }
    }
    if (
      !subject &&
      (direction || isIdentity(q) || /\b(that|this|these|those|it|its|they)\b/.test(q)) &&
      !askFood
    )
      return failure(unclear, 'Nothing identified')
    if (
      subject?.answers &&
      again.test(q) &&
      used.filter(Number.isInteger).length >= subject.answers.length
    )
      return failure(missing, 'No further details')
    const candidates = matchedArticle
      ? [matchedArticle]
      : await articles({
          point: subject?.point || point,
          topic: askFood ? 'food' : topic,
          signal,
        })
    signal?.throwIfAborted()
    const relevant = candidates.filter((c) => {
      if (!subject && askFood)
        return /restaurant|food|cafe|market|bakery|coffee|eatery|diner/i.test(c.title + ' ' + c.text)
      if (!subject) return true
      const a = norm(subject.title),
        b = norm(c.title)
      return (
        a === b || (a.length > 5 && b.startsWith(a + ' ')) || (b.length > 5 && a.startsWith(b + ' '))
      )
    })
    const evidence = relevant
      .flatMap(split)
      .filter((r) => !used.includes(r.text))
      .slice(0, 18)
    const i =
      again.test(q) || isIdentity(q) || (askFood && !subject)
        ? 0
        : await choose({ question: q, candidates: evidence, signal })
    if (evidence[i]) {
      const row = evidence[i]
      const focus = subject || { key: row.sources[0], title: row.title, point, sources: row.sources }
      const text = norm(row.text).includes(norm(row.title).split(' ')[0])
        ? row.text
        : row.title + '. ' + row.text
      return response(
        { ...focus, sources: row.sources },
        person(
          askFood
            ? 'deez'
            : /\b(year|long|high|built|train|rail|ship|bridge)\b/.test(q)
              ? 'harold'
              : 'amanda',
          text,
        ),
        [...used, row.text],
        scope,
        true,
      )
    }
    if (subject && !subject.answers && isIdentity(q))
      return response(subject, person('amanda', 'That’s ' + subject.title + '.'), used, scope)
    return failure(missing, 'No verified answer')
  }
  async function answer(raw, signal) {
    const result = await resolve(raw, signal)
    signal?.throwIfAborted()
    result.lines = result.lines.map((line) => ensemble.authorize(line, { live: raw.live === true }))
    return result
  }
  return { answer }
}
