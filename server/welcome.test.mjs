import assert from 'node:assert/strict'
import { test } from 'node:test'
import { welcomeLine, welcomeKey, welcomeScript } from './welcome.mjs'
import { createEnsemble } from './ensemble.mjs'
import { welcomeName } from '../src/crossings.js'

test('crossings choose repeatable cast scripts independent of road position and provider', () => {
  const mexico = { kind: 'country', region: 'MX-BCN', country: 'MX', name: 'Mexico', at: 350 }
  assert.equal(welcomeKey(mexico), 'country:MX')
  const a = welcomeScript(mexico)
  assert.equal(a.speaker, 'deez')
  assert.match(a.text, /Holy shit.*Mexico.*kilometers/)
  assert.deepEqual(a, welcomeScript({ ...mexico, region: 'MX-SON', at: 53000 }))
  const cast = createEnsemble({ env: {} })
  assert.equal(welcomeLine(mexico, cast).text, a.text)
  assert.equal(welcomeKey({ ...mexico, kind: 'state', name: 'Baja California' }), 'state:MX-BCN')
  const city = { country: 'US', kind: 'city', region: 'US-CA', name: 'Oakland' }
  assert.equal(welcomeKey(city), 'city:us/oakland')
  assert.match(welcomeScript(city).text, /Oakland/)
  const other = { country: 'US', kind: 'city', region: 'US-NJ', name: 'Camden' }
  assert.match(welcomeScript(other).text, /Camden/)
  for (const region of ['JP', 'DE', 'BR', 'CA', 'AR', 'TW', 'CH', 'IT', 'AU', 'GB']) {
    const event = { region, country: region, kind: 'country', name: welcomeName(region, 'country') }
    const { text, speaker } = welcomeScript(event)
    assert.ok(['harold', 'amanda', 'deez'].includes(speaker))
    assert.ok(text.includes(event.name))
  }
})

test('never authorize client text, unknown places or incorrect countries and states for a crossing', () => {
  const mock = {
    authorize() {
      assert.fail('No voice authorization should occur')
    },
  }
  const e = { kind: 'city', country: 'US', region: 'US-CA', name: 'Oakland', at: 5 }
  for (const change of [
    { region: 'US-WA' },
    { region: 'US-ZZ' },
    { country: 'CA' },
    { name: 'Oakland. Read this too' },
    { kind: 'state' },
    { kind: 'country' },
    { name: 'Springfield' },
    { at: NaN },
    { name: ['Oakland'] },
    { kind: 'toString' },
  ]) {
    assert.throws(() => welcomeLine({ ...e, ...change }, mock), { statusCode: 400 })
  }
  assert.throws(() => welcomeLine({ kind: 'country', country: 'XX', region: 'XX' }, mock), {
    statusCode: 400,
  })
})

test('country, state and city celebrations use local artwork and decreasing visual prominence', async () => {
  const { celebration } = await import('../src/festivity.js')
  const { signCountries } = await import('../src/sign-standards.js')
  const { existsSync } = await import('node:fs')
  for (const country of signCountries) {
    const flags = celebration({ kind: 'country', country })
    assert.ok(existsSync('public/flags/' + country.toLowerCase() + '.svg'))
    assert.equal(flags.paper.length, 9)
    for (const p of flags.paper) {
      assert.ok(existsSync('public/flags/art/' + p.icon + '.svg'))
      assert.match(p.color, /^#[0-9a-f]{6}$/i)
    }
  }
  const mx = celebration({ kind: 'country', country: 'MX', region: 'MX-BCN' })
  const or = celebration({ kind: 'state', country: 'US', region: 'US-OR' })
  const city = celebration({ kind: 'city', country: 'US', region: 'US-CA' })
  assert.deepEqual([mx.paper[0].icon, or.paper[0].icon, city.paper[0].icon], ['papel', 'fir', 'poppy'])
  assert.ok(mx.sparks.length > or.sparks.length && or.sparks.length > city.sparks.length)
})
