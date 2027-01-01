import international from './subdivision-names.json' with { type: 'json' }
import { cityBorders, loadSignData } from './city-signs.js'
import { regionAt, regionIndex } from './regions.js'
import shapes from './region-boundaries.json' with { type: 'json' }

const countries = new Set(shapes.map(([code]) => code.split('-')[0]))
const names = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' })
const subdivisions = {
  US: {
    AK: 'Alaska',
    AL: 'Alabama',
    AR: 'Arkansas',
    AZ: 'Arizona',
    CA: 'California',
    CO: 'Colorado',
    CT: 'Connecticut',
    DC: 'District of Columbia',
    DE: 'Delaware',
    FL: 'Florida',
    GA: 'Georgia',
    HI: 'Hawaii',
    IA: 'Iowa',
    ID: 'Idaho',
    IL: 'Illinois',
    IN: 'Indiana',
    KS: 'Kansas',
    KY: 'Kentucky',
    LA: 'Louisiana',
    MA: 'Massachusetts',
    MD: 'Maryland',
    ME: 'Maine',
    MI: 'Michigan',
    MN: 'Minnesota',
    MO: 'Missouri',
    MS: 'Mississippi',
    MT: 'Montana',
    NC: 'North Carolina',
    ND: 'North Dakota',
    NE: 'Nebraska',
    NH: 'New Hampshire',
    NJ: 'New Jersey',
    NM: 'New Mexico',
    NV: 'Nevada',
    NY: 'New York',
    OH: 'Ohio',
    OK: 'Oklahoma',
    OR: 'Oregon',
    PA: 'Pennsylvania',
    RI: 'Rhode Island',
    SC: 'South Carolina',
    SD: 'South Dakota',
    TN: 'Tennessee',
    TX: 'Texas',
    UT: 'Utah',
    VA: 'Virginia',
    VT: 'Vermont',
    WA: 'Washington',
    WI: 'Wisconsin',
    WV: 'West Virginia',
    WY: 'Wyoming',
  },
  CA: {
    AB: 'Alberta',
    BC: 'British Columbia',
    MB: 'Manitoba',
    NB: 'New Brunswick',
    NL: 'Newfoundland and Labrador',
    NS: 'Nova Scotia',
    NT: 'Northwest Territories',
    NU: 'Nunavut',
    ON: 'Ontario',
    PE: 'Prince Edward Island',
    QC: 'Quebec',
    SK: 'Saskatchewan',
    YT: 'Yukon',
  },
  MX: {
    AGU: 'Aguascalientes',
    BCN: 'Baja California',
    BCS: 'Baja California Sur',
    CAM: 'Campeche',
    CHH: 'Chihuahua',
    CHP: 'Chiapas',
    CMX: 'Mexico City',
    COA: 'Coahuila',
    COL: 'Colima',
    DUR: 'Durango',
    GRO: 'Guerrero',
    GUA: 'Guanajuato',
    HID: 'Hidalgo',
    JAL: 'Jalisco',
    MEX: 'State of Mexico',
    MIC: 'Michoacán',
    MOR: 'Morelos',
    NAY: 'Nayarit',
    NLE: 'Nuevo León',
    OAX: 'Oaxaca',
    PUE: 'Puebla',
    QUE: 'Querétaro',
    ROO: 'Quintana Roo',
    SIN: 'Sinaloa',
    SLP: 'San Luis Potosí',
    SON: 'Sonora',
    TAB: 'Tabasco',
    TAM: 'Tamaulipas',
    TLA: 'Tlaxcala',
    VER: 'Veracruz',
    YUC: 'Yucatán',
    ZAC: 'Zacatecas',
  },
}
export function welcomeName(region, kind) {
  if (typeof region !== 'string' || !/^[A-Z]{2}(?:-[A-Z0-9]{1,6})?$/.test(region)) return
  const [country, state] = region.split('-')
  const label = subdivisions[country]?.[state] || international[region]
  if (!countries.has(country) || country === 'XD' || (state && !label)) return
  if (kind === 'country') return names.of(country)
  if (kind === 'state') return label
}

let extra
const needsDetail = new Set(Object.keys(international).map((s) => s.slice(0, 2)))
function extraRegions(route, track) {
  const shouldLoad = (point) => needsDetail.has(regionAt(...point))
  // North American routes already have local states in the main index.
  if (
    !shouldLoad(track.point(0)) &&
    !shouldLoad(track.point(route.distance)) &&
    !route.coordinates?.some((p, i) => i % 250 === 0 && shouldLoad(p))
  )
    return
  return (extra ??= loadSignData('/signs/subdivisions.json.gz')
    .then(regionIndex)
    .catch(() => {
      extra = null
    }))
}
const priority = { city: 1, state: 2, country: 3 }
// Sample the actual traveled interval, even when a fast car passes a small
// municipality between updates. A brief incursion into an adjacent polygon
// must not become an announcement every time the road follows a boundary.
export async function createCrossings(route, track) {
  // An archived drive supplies its own boundary station. The contemporary
  // country polygons may differ substantially from the historical map.
  if (route.border?.mode === 'historical') {
    const { at, toCode: country } = route.border
    let previous
    return {
      update(d, seek = false) {
        if (!Number.isFinite(d)) return null
        const crossed = !seek && previous < at && d >= at
        previous = d
        if (!crossed || !Number.isFinite(at)) return null
        const name = welcomeName(country, 'country')
        return name ? { kind: 'country', name, country, region: country, at } : null
      },
    }
  }
  const [details, borders, labels] = await Promise.all([
    extraRegions(route, track),
    cityBorders(),
    fetch('/cities/catalog.json', { signal: AbortSignal.timeout(6000) })
      .then((r) => r.json())
      .then(({ places }) => new Map(places.map((p) => [p.id, p.name])))
      .catch(() => null),
  ])
  function locate(d) {
    const point = track.point(d)
    const base = regionAt(...point)
    const country = base.split('-')[0]
    const region = (needsDetail.has(country) && details?.(point[0], point[1], country)) || base
    const owner = borders?.locate(point)
    // Catalog labels are used only after a polygon hit. Catalog squares
    // and city centers are deliberately absent from this test.
    const city =
      owner?.id.startsWith(country.toLowerCase() + '/') && labels?.get(owner.id) ? owner.id : null
    return { region, country, city }
  }
  let cursor, stable, lastNotice, lastCity, lastInside
  function update(at, seek = false) {
    if (!Number.isFinite(at)) return null
    const end = Math.max(0, Math.min(at, route.distance))
    if (seek || cursor === undefined || end < cursor) {
      cursor = end
      stable = locate(end)
      lastCity = stable.city
      lastInside = end
      lastNotice = null
      return null
    }
    if (end === cursor) return null
    let choice = null
    // Only pay the point-in-polygon cost once per 15 m at ordinary rates.
    const spacing = Math.max(15, (end - cursor) / 5000)
    while (cursor + spacing <= end || (end === route.distance && cursor < end)) {
      cursor = Math.min(cursor + spacing, end)
      const current = locate(cursor)
      if (!current.region) continue
      // A motorway can touch an unmapped enclave and re-enter the same
      // municipal boundary several times. Remember the last actual city.
      if (current.city && current.city === stable.city) lastInside = cursor
      if (!stable.region) {
        stable = current
        lastCity = current.city
        lastInside = cursor
        continue
      }
      // A brief gap in the subdivision layer should not start a new
      // welcome, or suppress the next actual state for the rest of a trip.
      if (
        stable.country === current.country &&
        !stable.region.includes('-') &&
        current.region.includes('-')
      )
        stable.region = current.region
      const kind =
        current.country !== stable.country
          ? 'country'
          : current.region !== stable.region &&
              stable.region.includes('-') &&
              current.region.includes('-')
            ? 'state'
            : current.city !== stable.city
              ? 'city'
              : null
      if (!kind) continue
      const later = locate(Math.min(cursor + 35, route.distance))
      if (
        kind === 'city'
          ? later.city !== current.city
          : kind === 'state'
            ? later.region !== current.region
            : later.country !== current.country
      )
        continue
      const { region, country, city } = current
      stable = current
      const reentry = city && city === lastCity && cursor - lastInside < 2000
      if (city) {
        lastCity = city
        lastInside = cursor
      }
      if (kind === 'city' && reentry) continue
      const name = kind === 'city' ? labels?.get(city) : welcomeName(region, kind)
      if (!name) continue
      if (
        lastNotice &&
        cursor - lastNotice.at < 175 &&
        ((lastNotice.kind === kind && lastNotice.name === name) ||
          priority[lastNotice.kind] > priority[kind])
      )
        continue
      if (!choice || priority[kind] >= priority[choice.kind])
        choice = { kind, name, country, region, at: cursor }
    }
    if (choice) lastNotice = choice
    return choice
  }
  return { update }
}
