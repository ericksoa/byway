// Keep the model's job to interpreting instructions. Map lookups can recover
// the original location locally, even if the model would misspell a street.
const coordinates =
  /(?<![\p{L}\d.-])([+-]?\d{1,3}(?:\.\d+)?)\s*,\s*([+-]?\d{1,3}(?:\.\d+)?)(?![\p{L}\d]|\.\d)/gu
const suffix =
  /(?:st(?:reet)?|av(?:e(?:nue)?)?|blvd|boulevard|road|rd|dr(?:ive)?|ln|lane|pl(?:ace)?|ct|court|cir(?:cle)?|ter(?:race)?|pkwy|parkway|hwy|highway|fwy|freeway|expy|expressway|trl|trail|sq(?:uare)?|way|cres(?:cent)?|cl(?:ose)?|loop|mews|walk|row|gardens|plaza|pike|path|pass|point|ridge|grove|park|hill|heights|mount|view)/
    .source
const direction = /(?:[ns]\.?[ew]|[nsew])\.?/.source
const token = /(?!(?:to|and|in|from|via|then|for|around)\b)[\p{L}\p{M}\d’'&-]+\.?/.source
const name = token + '(?:\\s+' + token + '){0,6}?'
const number = /\d{1,6}(?:[-/]\d{1,6})?[a-z]?(?:\s+1\/2)?\s+/.source
const units = /(?!(?:min(?:ute)?s?|h(?:ou)?rs?|hours?|miles?|km|stops?)\b)/.source
const numberedStreet = [
  /(?<![\p{L}\d.-])/.source,
  number + units,
  '(?:' + direction + '\\s+)?',
  name + '\\s+' + suffix + '\\b\\.?(?!\\s+' + suffix + '\\b)',
  '(?:\\s+' + direction + '(?!\\p{L}))?',
].join('')
// Also handle starts like "from 40 Broadway" or "at 14 Rue de Paris".
const afterCue = [
  /(?:^|(?<=\b(?:from|to|at|via)\s))/.source,
  number + units + name,
  /(?=$|[,;!?]|\s+(?:in|and|from|then|around|to|via|for|near|apt|unit|suite|#)\b)/.source,
].join('')
const street = new RegExp(
  [
    '(' + numberedStreet + '|' + afterCue + ')',
    // A unit number isn't needed to route the car to the street.
    /(?:,?\s+(?:(?:apt|apartment|unit|ste|suite)\.?\s*#?|#)\s*[\w-]+)?/.source,
  ].join(''),
  'giu',
)

const reserved = /\[[a-z][\w -]*\]/gi

export function maskPlaces(input) {
  if (input.match(reserved)) throw Error('Remove square brackets from the drive request.')
  const locations = new Map()
  const counts = { ADDRESS: 0, COORDINATES: 0 }
  function mask(type, value) {
    const id = '[' + type + '_' + ++counts[type] + ']'
    locations.set(id, value)
    return id
  }
  const text = input
    .replace(coordinates, (pair, lat, lon) =>
      Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? mask('COORDINATES', lat + ', ' + lon) : pair,
    )
    .replace(street, (_, address) => mask('ADDRESS', address.trim().replace(/\s+/g, ' ')))
  function restore(value) {
    return value.replace(reserved, (id) => {
      if (!locations.has(id))
        throw Error('An unknown location was returned. Try describing the drive again.')
      return locations.get(id)
    })
  }
  return { text, restore }
}
