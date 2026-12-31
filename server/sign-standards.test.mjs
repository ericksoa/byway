import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signCountries, signStandard } from '../src/sign-standards.js'
import { routeMarker } from '../src/route-shields.js'
import { locateSign } from '../src/placards.js'
import { highwayPlan } from '../src/guides.js'
import { extractSigns } from './signs.mjs'

test('all 249 ISO 3166-1 assignments and XK have a complete profile', () => {
  // Independent ISO list from pycountry iso3166-1.json plus Kosovo.
  const countries =
    'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(
      ' ',
    )
  assert.equal(countries.length, 250)
  assert.deepEqual(signCountries, countries)
  for (const code of countries) {
    const s = signStandard(code)
    assert.equal(s.country, code.toLowerCase())
    assert.notEqual(s.family, 'unassigned')
    assert.match(s.board, /^#[a-f0-9]{6}$/i)
    assert.ok(['triangle', 'diamond'].includes(s.warning))
    assert.ok(['mph', 'km/h'].includes(s.unit))
    assert.equal(typeof s.exit, 'string')
    assert.equal(typeof s.miles, 'boolean')
    assert.ok(s.stopShape && s.speed)
  }
  assert.equal(signStandard({ country: 'XX', international: false }).family, 'unassigned')
  assert.equal(signStandard('JP').stopShape, 'triangle')
  assert.equal(signStandard('IL').stopShape, 'hand')
  assert.equal(signStandard('CA-QC').stop, 'ARRÊT')
  assert.equal(signStandard('CA-BC').speed, 'maximum')
  assert.equal(signStandard('AR').stop, 'PARE')
  assert.equal(signStandard('GB').miles, true)
  assert.equal(signStandard('IE').miles, false)
  assert.equal(signStandard('PR').unit, 'mph')
  assert.equal(signStandard('PR').miles, false)
})

test('a single Tijuana to San Diego drive switches the signs at the actual crossing', () => {
  const local = (point) =>
    locateSign({ point }, { id: 'us/san-diego' }, null, null, { country: 'us', international: false })
  const mx = local([-117.05, 32.51]),
    us = local([-117.07, 32.57])
  assert.equal(mx.country, 'mx')
  assert.equal(us.country, 'us')
  assert.equal(signStandard(mx).stop, 'ALTO')
  assert.equal(signStandard(mx).speed, 'mx')
  assert.equal(signStandard(mx).yieldText, 'CEDA EL PASO')
  assert.equal(signStandard(us).stop, 'STOP')
  assert.equal(routeMarker('I-805', mx).kind, 'text')
  assert.equal(routeMarker('I-805', us).kind, 'I')
  for (const [raw, number] of [
    ['MEX 1D', '1D'],
    ['MEX-15D', '15D'],
    ['MX 101', '101'],
    ['MEX 134D', '134D'],
  ]) {
    const marker = routeMarker(raw, mx)
    assert.equal(marker.header, 'MÉXICO')
    assert.equal(marker.kind, 'MEX')
    assert.equal(marker.number, number)
  }
  assert.equal(routeMarker('BC 201', mx).kind, 'MX-state')
  assert.equal(routeMarker('JAL 100', mx).header, 'JAL')
  assert.equal(routeMarker('1D', mx).kind, 'text')
  const road = {
    type: 'road',
    at: 0,
    until: 5200,
    highway: 'motorway',
    ref: 'MEX 15D',
    sources: ['way'],
  }
  const exit = { type: 'exit', exit: '2', dest: 'Toluca', ref: 'MEX 134D', at: 4900, sources: ['node'] }
  const { boards } = highwayPlan([road, exit], [], (event) => ({ ...event, ...mx }))
  const advances = boards.filter((s) => s.advance).map((s) => s.advance)
  assert.ok(advances.includes('1 km') && advances.includes('500 m'))
  assert.ok(advances.every((s) => !s.includes('MILE') && s !== '250 m'))
})

test('yield, posted speed and warnings require mapped evidence in the correct approach direction', () => {
  const route = {
    coordinates: [
      [0, 0],
      [0, 0.001],
      [0, 0.002],
    ],
    distance: 222.39,
  }
  const way = {
    type: 'way',
    id: 7,
    nodes: [1, 2, 3],
    tags: { highway: 'primary', maxspeed: '90' },
    geometry: route.coordinates.map(([lon, lat]) => ({ lon, lat })),
  }
  const matched = (tags) =>
    extractSigns(route, {
      osm3s: { timestamp_osm_base: 'test', copyright: 'openstreetmap.org ODbL' },
      elements: [way, { type: 'node', id: 2, lat: 0.001, lon: 0, tags }],
    }).filter((s) => s.evidence !== 'maxspeed' && s.type !== 'road')
  assert.equal(matched({ highway: 'give_way', direction: 'forward' })[0].type, 'yield')
  assert.equal(matched({ highway: 'give_way', direction: 'backward' }).length, 0)
  assert.equal(matched({ 'traffic_sign:forward': 'MX:SP-37' })[0].kind, 'signal')
  assert.equal(matched({ 'traffic_sign:forward': 'MX:SR-6' })[0].type, 'stop')
  assert.equal(matched({ 'traffic_sign:forward': 'MX:SR-9', maxspeed: '90' })[0].limit, 90)
  assert.equal(matched({ maxspeed: '90' }).length, 0)
  assert.equal(matched({ 'traffic_sign:backward': 'MX:SR-7' }).length, 0)
})
