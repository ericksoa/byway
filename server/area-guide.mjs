import { spokenPlace } from './spoken-location.mjs'
import { demographics } from './area-demographics.mjs'
import { cityPopulation } from './area-population.mjs'
import { restaurants } from './area-restaurants.mjs'
import { regionAt } from '../src/regions.js'
import { validatePoint } from './street-store.mjs'

const overview = /\bdemographics?\b/
const population = /\b(population|how many (people|residents|inhabitants))\b/
const age = /\bmedian age\b/
const income = /\bmedian (household )?income\b/
const rent = /\bmedian (?:contract )?rent\b/
const homeValue = /\bmedian (?:home|house) value\b/
const households = /\bhow many households\b|\bhousehold count\b/
const dining =
  /\b(restaurants?|cafes?|coffee|places? to eat|where (can|should|could) (i|we) eat|what(s| is) good to eat|food nearby|nearby food)\b/
const figures = (q) =>
  [overview, population, age, income, households, rent, homeValue].some((r) => r.test(q))

// This service knows one location (the driver) and one date range. Unknown
// qualifiers can be a place, period or population subgroup. Never silently
// replace them with a count from the driver's current tract.
const local = new Set(
  `a an the what whats where which is are any there live lives living tell me show us you can could do does we
   i our get find recommend suggest should want to eat places place good some best nearest closest near nearby
   local close by here around right now in this my of at about for and current please like area neighborhood
   neighbourhood town city tract census people residents inhabitants many how restaurant restaurants cafe cafes
   coffee shop shops food open today population demographic demographics median household households age income
   contract rent home house value average mean count estimate estimates provide give statistics numbers`.split(
    /\s+/,
  ),
)
const format = (n) => n.toLocaleString('en-US')

function reply(speaker, title, text, sources = []) {
  return { speaker, title, text, sources }
}

function statistics(q, p) {
  const title = p?.name || 'Local statistics'
  const say = (text) => reply('harold', title, text, p ? [p.url] : [])
  const general = overview.test(q)
  const metrics = [
    [age, 'median age', p?.medianAge, '', p?.marginOfError?.medianAge],
    [households, 'household count', p?.households, '', p?.marginOfError?.households],
    [income, 'median household income', p?.medianIncome, '$', p?.marginOfError?.medianIncome],
  ]
  const details = [
    [
      rent,
      'median contract rent for homes with cash rent',
      p?.medianRent,
      '$',
      p?.marginOfError?.medianRent,
    ],
    [
      homeValue,
      'median value of owner-occupied homes',
      p?.medianHomeValue,
      '$',
      p?.marginOfError?.medianHomeValue,
    ],
  ]
  const requested = [...metrics, ...details].filter(([pattern]) => pattern.test(q))
  if (!p)
    return say(
      'I don’t have a dated ' + (requested[0]?.[1] || 'population') + ' estimate for this area.',
    )
  const text = []
  if (p.geoid && /\b(town|city)\b/.test(q))
    return say('I have estimates for this census tract only. I can’t give a citywide figure.')
  if (!p.geoid && /\b(tract|neighbou?rhood)\b/.test(q))
    return say('I have a citywide population count only. I can’t give figures for this neighborhood.')
  const context = p.geoid
    ? 'For this census tract, the ' + p.period + ' Census survey'
    : 'For the nearby city of ' + p.name
  if (general || population.test(q)) {
    text.push(
      p.geoid
        ? context +
            ' estimates about ' +
            format(p.population) +
            ' people' +
            (!general && Number.isFinite(p.marginOfError?.population)
              ? ', plus or minus ' + format(p.marginOfError.population)
              : '') +
            '.'
        : context +
            ', the ' +
            p.period +
            ' population figure was ' +
            format(p.population) +
            '. That covers the city as a whole.',
    )
  }
  const selected = new Set(requested)
  if (general && p.geoid)
    for (const metric of metrics) if (Number.isFinite(metric[2])) selected.add(metric)
  for (const [, label, value, prefix, margin] of selected) {
    if (!Number.isFinite(value)) {
      text.push('I don’t have a ' + label + ' estimate for this area.')
      continue
    }
    // Keep a broad spoken overview short. Focused questions include the
    // published uncertainty, and the guide shows it for every field.
    const amount =
      prefix +
      format(value) +
      (!general && Number.isFinite(margin) ? ', plus or minus ' + prefix + format(margin) : '')
    text.push(
      text.length
        ? 'The ' + label + ' was ' + amount + '.'
        : context + ' estimates the ' + label + ' at ' + amount + '.',
    )
  }
  return say(text.join(' '))
}

export function createAreaGuide({
  census = demographics,
  city = cityPopulation,
  food = restaurants,
} = {}) {
  async function people(options) {
    const region = regionAt(options.lon, options.lat)
    return /^(US-|PR\b)/.test(region) ? census(options) : city(options)
  }
  async function lookup(point, signal) {
    const [lon, lat] = validatePoint(point)
    signal?.throwIfAborted()
    const options = { lat, lon, signal }
    const [person, dining] = await Promise.all([
      people(options).catch(() => null),
      food(options).catch(() => null),
    ])
    signal?.throwIfAborted()
    return { people: person, dining }
  }
  async function answer(q, point, signal) {
    signal?.throwIfAborted()
    const [lon, lat] = validatePoint(point)
    const options = { lat, lon, signal }
    const stats = figures(q)
    if (!stats && !dining.test(q) && !/\b(average|mean) (?:household )?(age|income)\b/.test(q)) return
    // Questions about a particular storefront belong to the sight resolver.
    if (!stats && /\b(this|that|these|those) (restaurant|cafe|coffee shop)s?\b/.test(q)) return
    if (/\b(of|in|at|for|near)$/.test(q) || !q.split(/\s+/).every((word) => local.has(word))) {
      return stats
        ? reply(
            'harold',
            'Local statistics',
            'I can only check the available estimates near this point. Try asking how many people live here.',
          )
        : reply(
            'deez',
            'Nearby food',
            'I can only look up places near our current position. Try asking for nearby restaurants or cafés.',
          )
    }
    if (/\b(average|mean) (?:household )?(age|income)\b/.test(q))
      return reply(
        'harold',
        'Local statistics',
        'I can check for a median, but I don’t have the average for this area.',
      )
    if (stats) {
      const p = await people(options).catch(() => null)
      signal?.throwIfAborted()
      return statistics(q, p)
    }
    const say = (text, sources) => reply('deez', 'Nearby food', text, sources)
    if (/\b(how many|count)\b/.test(q))
      return say('The nearby list is a sample. I can’t give a reliable total.')
    const data = await food(options).catch(() => null)
    signal?.throwIfAborted()
    const cafe = /\b(cafes?|coffee)\b/.test(q)
    const rows =
      data?.places
        .filter((p) =>
          cafe ? p.category === 'cafe' : ['restaurant', 'fast_food', 'food_court'].includes(p.category),
        )
        .slice(0, 3) || []
    if (!rows.length) return say('I couldn’t verify a nearby listing for that.')
    const names = new Intl.ListFormat('en').format(rows.map((p) => p.name))
    const sources = [...new Set(rows.flatMap((p) => p.sources?.map((s) => s.url) ?? [p.url]))]
    return say('Nearby listings include ' + names + '. I can’t confirm who’s open right now.', sources)
  }
  // Use the location already projected by the audio queue. Keep fresh map
  // observations separate from the story writer and from historical tours.
  async function story(topic, point, signal) {
    const [lon, lat] = validatePoint(point)
    const options = { lat, lon, signal }
    if (topic === 'food') {
      const data = await food(options)
      const place = data?.places.find(
        (p) =>
          p.distanceM <= 500 &&
          ['restaurant', 'cafe', 'bakery', 'fast_food', 'deli'].includes(p.category),
      )
      if (!place) return
      const title = place.name
      const address = /^\d{1,6}\s+\p{L}/u.test(place.address) ? place.address : ''
      const where = spokenPlace({ title, address })
      const sources = (place.sources || [place]).map((s) => s.url)
      const kind = place.category === 'cafe' ? 'café' : place.category.replaceAll('_', ' ')
      const text =
        'The map lists ' +
        where +
        ' as a ' +
        (kind === 'fast food' ? 'fast food spot' : kind) +
        '. I’d check the hours before pulling over.'
      return reply('deez', title, text, sources)
    }
    if (topic !== 'economy') return
    const p = await people(options)
    if (!p || !p.population) return
    const fact = p.geoid
      ? 'The Census Bureau’s ' +
        p.period +
        ' survey estimates about ' +
        format(p.population) +
        ' people' +
        (p.households ? ' and ' + format(p.households) + ' households' : '') +
        ' in this census tract.'
      : 'For some perspective, the nearby city of ' +
        p.name +
        ' had a population of ' +
        format(p.population) +
        ' in ' +
        p.period +
        '. That’s the whole city.'
    return reply('harold', p.name, fact, [p.url])
  }
  return { lookup, answer, story }
}
export const areaGuide = createAreaGuide()
