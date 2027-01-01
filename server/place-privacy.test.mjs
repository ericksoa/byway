import { test } from 'node:test'
import assert from 'node:assert/strict'
import { maskPlaces } from './place-privacy.mjs'

test('the model gets a street placeholder and the surrounding instructions', () => {
  const route = ' in Riverton CA, turn around the cul-de-sac and explore Maplewood for 20 min'
  const { text, restore } = maskPlaces('Start at my old home at 123 NE Example Ct' + route)
  assert.equal(text, 'Start at my old home at [ADDRESS_1]' + route)
  assert.equal(restore('[ADDRESS_1], Riverton, CA'), '123 NE Example Ct, Riverton, CA')
  assert.equal(restore('Maplewood'), 'Maplewood')
})

test('distinct addresses and pins can be restored in any order without unit numbers', () => {
  const { text, restore } = maskPlaces(
    'From 101B N.E. Alder Grove Road, Apt #7 in Harbor to 14 Rue de Paris via 42.25,-88.25',
  )
  assert.equal(text, 'From [ADDRESS_1] in Harbor to [ADDRESS_2] via [COORDINATES_1]')
  assert.equal(restore('[COORDINATES_1]'), '42.25, -88.25')
  assert.equal(restore('[ADDRESS_2]'), '14 Rue de Paris')
  assert.equal(restore('[ADDRESS_1]'), '101B N.E. Alder Grove Road')
  const spelled = maskPlaces('From 44 St. Charles St NE to 41-23 18th Ave.')
  assert.equal(spelled.text, 'From [ADDRESS_1] to [ADDRESS_2]')
  assert.equal(spelled.restore(spelled.text), 'From 44 St. Charles St NE to 41-23 18th Ave.')
})

test('location placeholders belong to a single request and cannot be supplied by the caller', () => {
  const { restore } = maskPlaces('Drive around the city for 20 minutes along River Road')
  assert.throws(() => restore('[ADDRESS_1]'), /unknown location/)
  assert.throws(() => restore('[LOCATION_1]'), /unknown location/)
  assert.throws(() => maskPlaces('Start at [ADDRESS_1] instead'), /brackets/)
  const plain = 'Ride for 20 minutes along River Road with 4 stops on Route 55'
  assert.equal(maskPlaces(plain).text, plain)
})
