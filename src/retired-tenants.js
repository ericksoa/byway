import closures from '../data/districts/retired.json' with { type: 'json' }
import { distanceTo } from './street-data.js'

// Keep a dated photograph with a historical sign, but don't turn it back
// into a present-day recommendation through an older directory release.
const key = (name) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]/gu, '')
export function retiredTenant({ name, point, sourceDate }) {
  if (!name || !point) return false
  return closures.some((r) => {
    if ((sourceDate && sourceDate > r.date) || distanceTo(point, r.point) > 40) return false
    const old = key(r.name)
    return old.length >= 9 && key(name).startsWith(old)
  })
}
