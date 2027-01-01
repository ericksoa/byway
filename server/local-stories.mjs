import { gap } from './tour-places.mjs'
import { safeEvidence } from './evidence.mjs'
import { trackFor } from '../src/trip.js'
import library from '../data/local-stories.json' with { type: 'json' }

// A public map name establishes a point of reference, not a history, an
// entrance, or even that the feature is visible. Never read freeform tags.
function mappedPlace({ tags, type, id, geometry, center, lat, lon, members }) {
  const title = tags?.['name:en'] || tags?.name
  if (
    !['node', 'way', 'relation'].includes(type) ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof title !== 'string' ||
    !title.trim() ||
    title.length > 90 ||
    !safeEvidence({ title, text: '' }) ||
    /[\p{Cc}@]|^\d|\d{4,}/u.test(title) ||
    (tags.access && !['yes', 'public', 'permissive'].includes(tags.access)) ||
    tags.ownership === 'private' ||
    tags['operator:type'] === 'private' ||
    tags.disused === 'yes' ||
    tags.abandoned === 'yes'
  )
    return
  const kind =
    tags.leisure === 'park'
      ? 'park'
      : tags.amenity === 'school'
        ? 'school'
        : ['museum', 'attraction'].includes(tags.tourism)
          ? tags.tourism
          : undefined
  if (!kind) return
  const coords = geometry || members?.find((m) => m.role !== 'inner' && m.geometry?.length)?.geometry
  if (center) ({ lat, lon } = center)
  else if (coords?.length) {
    let north = -90,
      south = 90,
      east = -180,
      west = 180
    for (const p of coords) {
      if (!p) return
      north = Math.max(north, p.lat)
      south = Math.min(south, p.lat)
      east = Math.max(east, p.lon)
      west = Math.min(west, p.lon)
    }
    if (east - west > 180) return
    lat = (north + south) / 2
    lon = (east + west) / 2
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return
  let text = {
    park:
      'One patch of green to look for on the neighborhood map is ' +
      title +
      '. I’d trace the paths first. They can make two streets feel much closer on foot than they do in a car.',
    school:
      'A useful landmark on the map of this neighborhood is ' +
      title +
      '. I wonder how different this same route would look to somebody walking home from school.',
    museum:
      'Our route runs near a museum called ' + title + '. If I had an hour to spare, I’d start there.',
    attraction:
      'The local map marks ' + title + ' as a point of interest near this stretch of the drive.',
  }[kind]
  // start_date can be a range, a circa estimate, or a full date. Only a
  // plain year is suitable for this observation. It need not be a build date.
  if (
    /^1[0-9]{3}$|^20[0-9]{2}$/.test(tags.start_date) &&
    +tags.start_date <= new Date().getUTCFullYear()
  ) {
    text =
      'OpenStreetMap dates ' +
      title +
      ' to ' +
      tags.start_date +
      '. ' +
      {
        park: 'I’d love to see the view from a park bench there back then. How many of the same trees would you recognize?',
        school:
          'Imagine drawing the neighborhood from memory the way it looked to a child walking home from school that year.',
        museum:
          'I’d start a visit to that museum with a question. What was the very first thing in the collection?',
        attraction:
          'I wonder how much of the neighborhood you’d recognize in a photograph from that year.',
      }[kind]
  }
  return {
    title,
    text,
    kind,
    center: { lat, lon },
    sources: ['https://www.openstreetmap.org/' + type + '/' + id],
  }
}

const words = (s) => s.toLowerCase().match(/\p{L}{4,}/gu) || []
const general = new Set([
  'this',
  'that',
  'about',
  'there',
  'area',
  'neighborhood',
  'neighbourhood',
  'local',
  'history',
  'place',
  'town',
  'some',
  'stories',
  'tell',
  'where',
  'what',
  'grew',
  'around',
])

// Work only with the route and the already-loaded public road extract. A
// short theme can rank known material but never becomes part of a script.
export function localStories(route, { topic, focus, signal, elements = [] } = {}) {
  signal?.throwIfAborted()
  if (!route?.coordinates?.length || !(route.distance > 0)) return []
  const track = trackFor(route)
  const terms = new Set(
    words(typeof focus === 'string' ? focus.slice(0, 160) : '').filter((w) => !general.has(w)),
  )
  function relevance({ title, text }) {
    return words(title + ' ' + text).some((w) => terms.has(w)) ? 1 : 0
  }
  const segments = Math.min(500, Math.ceil(route.distance / 45))
  const points = Array.from({ length: segments + 1 }, (_, i) => {
    const at = i / segments
    const [lon, lat] = track.point(at * route.distance)
    return { at, lat, lon }
  })
  function nearest(center) {
    let distance = Infinity,
      at
    for (const p of points) {
      const d = gap(p, center)
      if (d < distance) {
        distance = d
        at = p.at
      }
    }
    return { distance, at }
  }
  const locations = new Map()
  const known = []
  const covered = new Set()
  for (const story of library.stories) {
    const center = library.anchors[story.anchor]
    if (!locations.has(center)) locations.set(center, nearest(center))
    const { distance } = locations.get(center)
    if (distance > story.radiusM) continue
    covered.add(center.source)
    const { title, text, sources, speaker, response } = story
    known.push({
      title,
      text,
      sources,
      lines: [{ speaker, text }, response],
      center,
      radius: story.radiusM,
      rank: relevance(story) * 20 + (topic === story.topic ? 10 : 0),
    })
  }

  // Leave room for live commentary and avoid repeating the same map
  // observation for every school in a district.
  const count = Math.max(1, Math.min(36, Math.floor((route.duration || route.distance / 8) / 43)))
  const chapters = []
  const slots = Math.min(known.length, count)
  for (let i = 0; i < slots; i++) {
    const at = i / slots
    const point = points[Math.round(at * (points.length - 1))]
    let best = -Infinity,
      index = -1
    known.forEach(({ rank, center, radius }, j) => {
      const distance = gap(point, center)
      if (distance > radius) return
      const score = rank + Math.max(0, 1 - distance / 2000) * 8
      if (score > best) {
        best = score
        index = j
      }
    })
    if (index < 0) continue
    const [{ title, text, sources, lines }] = known.splice(index, 1)
    chapters.push({ at, title, text, sources, lines })
  }
  if (chapters.length === count) return chapters
  const names = new Set(),
    kinds = new Set()
  const sites = []
  for (const e of elements) {
    if (!e?.tags) continue
    const row = mappedPlace(e)
    if (!row || covered.has(row.sources[0])) continue
    const { distance, at } = nearest(row.center)
    if (distance > 300) continue
    sites.push({ ...row, distance, at: Math.max(0, at - 55 / route.distance), rank: relevance(row) })
  }
  sites.sort((a, b) => b.rank - a.rank || a.distance - b.distance)
  for (const { kind, title, text, sources, at } of sites) {
    if (chapters.length >= count) break
    if (
      at > 0.96 ||
      kinds.has(kind) ||
      names.has(title) ||
      chapters.some((ch) => Math.abs(ch.at - at) < 0.75 / count)
    )
      continue
    kinds.add(kind)
    names.add(title)
    chapters.push({ at, title, text, sources, lines: [{ speaker: 'amanda', text }] })
  }
  return chapters.sort((a, b) => a.at - b.at)
}
