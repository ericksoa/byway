// Map spelling is for the screen. Expand only within street names and route
// shields so a compass point, "St." or a state code in prose stays in context.
const directions = {
  N: 'North',
  S: 'South',
  E: 'East',
  W: 'West',
  NE: 'Northeast',
  NW: 'Northwest',
  SE: 'Southeast',
  SW: 'Southwest',
}
const suffixes = {
  St: 'Street',
  Ave: 'Avenue',
  Av: 'Avenue',
  Blvd: 'Boulevard',
  Rd: 'Road',
  Dr: 'Drive',
  Ln: 'Lane',
  Pl: 'Place',
  Ct: 'Court',
  Cir: 'Circle',
  Ter: 'Terrace',
  Pkwy: 'Parkway',
  Hwy: 'Highway',
  Fwy: 'Freeway',
  Expy: 'Expressway',
  Trl: 'Trail',
  Sq: 'Square',
  Way: 'Way',
}
const types = new Map(
  Object.entries(suffixes).flatMap(([abbr, name]) =>
    [abbr, abbr.toUpperCase(), name, name.toUpperCase()].map((s) => [s, name]),
  ),
)
const compass = /(?:[NS]\.?\s?[EW]|[NSEW])/.source
const direction = (s) => directions[s?.replace(/[.\s]/g, '')]
// Match a bounded run of proper names or numbered streets. Keep ordinary
// numbers out of the name (e.g. a date or a count in the preceding story).
const token = /(?:(?:St|Dr|Jr|Sr)\.|\p{Lu}[\p{L}\p{M}’'-]*|\d+(?:st|nd|rd|th|ST|ND|RD|TH))/.source
const house = /^\d{1,6}[A-Za-z]?(?:[-/]\d{1,6}[A-Za-z]?)?\s+/
const street = new RegExp(
  [
    /(?=,|\b)/.source,
    String.raw`(?:(, at |at |At )${house.source.slice(1)})?`,
    String.raw`(?:(${compass})\.?\s+)?`,
    String.raw`(${token}(?:\s+(?!${compass}\b)${token}){0,6}?)`,
    String.raw`\s+(${[...types.keys()].join('|')})\b(\.)?`,
    String.raw`(?:\s+(${compass})\b(\.)?)?`,
  ].join(''),
  'gu',
)
const routes = {
  I: 'Interstate',
  US: 'U S Route',
  SR: 'State Route',
  Hwy: 'Highway',
  OR: 'Oregon Route',
  WA: 'Washington State Route',
  CA: 'California State Route',
}
const shields = /\b(I|US|U\.S\.|SR|Hwy\.?|OR|CA|WA)(?:[-–]|\s+)(\d{1,3})\b/g

// Business records are already structured. Never feed the entire freeform
// field to the narrator. Keep the number for an explicit address question.
export function spokenPlace({ title, address }, exact = false) {
  if (!address) return title
  const first = address
    .split(/,|\s+(?:#|suite\b|ste\b|floor\b|unit\b|apt\b)/i)[0]
    .trim()
    .replace(/\.$/, '')
  if (exact && first) return 'The address for ' + title + ' is ' + first
  const road = first.replace(house, '')
  return /\p{L}/u.test(road) && !/\d{5}/.test(road) ? title + ' on ' + road : title
}

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' })
// A sentence picker can discard "N.E." or "St." before the voice ever gets
// the passage. Mask internal periods without changing source offsets.
export function sourceSentences(text) {
  const marked = text.replace(
    /\b(?:[NS]\.?[EW]|[NSEW]|Jr|Sr|Dr|St)\.(?=\s+[\p{Lu}\d])/gu,
    (abbr, at) => {
      if (/^(?:St|Dr)\.$/.test(abbr)) {
        const word = text.slice(0, at).match(/(\S+)\s+$/)?.[1]
        if (/^(?:\p{Lu}|\d)/u.test(word || '') && !introducesName.test(word)) return abbr
      }
      return abbr.replaceAll('.', '_')
    },
  )
  return Array.from(sentences.segment(marked), ({ index, segment }) =>
    text.slice(index, index + segment.length),
  )
}

const introducesName = /^(?:The|In|At|On|By|Near|From|To|Ask|Hotel|Mount|Mt|[NS][EW]?)\b/
export function spokenText(text) {
  return text
    .replace(street, (match, at, before, name, type, dot, after, end, index) => {
      // A title can precede another name ("The St. Francis", "Ask Dr. Jones").
      if (
        /^(?:St|Dr)$/i.test(type) &&
        introducesName.test(name) &&
        /^\s+\p{Lu}/u.test(text.slice(index + match.length))
      )
        return match
      const rest = text.slice(index + match.length)
      const period = (after ? end : dot) && !/^(?:[,;:.!?]|\s+(?:\p{Ll}|&))/u.test(rest) ? '.' : ''
      const on = at === 'At ' ? 'On ' : at === ', at ' ? ' on ' : at ? 'on ' : ''
      return (
        on +
        [direction(before), name.replace(/\b(Jr|Sr)\./g, '$1'), types.get(type), direction(after)]
          .filter(Boolean)
          .join(' ') +
        period
      )
    })
    .replace(
      /(?:, (?:Suite|Unit|Apt\.?|#) ?[\w-]+)?, (?:\p{Lu}[\p{L}.'’-]* ){0,3}\p{Lu}[\p{L}.'’-]*, [A-Z]{2} \d{5}(?:-\d{4})?(?:, (?:USA|United States))?\b/gu,
      '',
    )
    .replace(/\bSt\.?(?=\s+\p{Lu})/gu, 'Saint')
    .replace(/\bDr\.?(?=\s+\p{Lu})/gu, 'Doctor')
    .replace(shields, (_, route, number) => routes[route.replaceAll('.', '')] + ' ' + number)
}
