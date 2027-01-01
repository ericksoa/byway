import { tourChapters } from './tour-session.mjs'
import { sourceSentences } from './spoken-location.mjs'
import { featured } from './scene-records.mjs'
import { createHash } from 'node:crypto'
import { cast, conversation, introductions, interludes as reserve } from './ensemble.mjs'
import { getStories, localOpening } from './stories.mjs'
import { corridorFacts } from './corridor.mjs'
import { writeTurn } from './crew-writer.mjs'
import stories from '../data/stories.json' with { type: 'json' }

const themes = {
  food: /market|bakery|orchard|farm|restaurant|food|café|wine|fruit|fishery|brewery/i,
  economy: /trade|business|factory|port|bridg|hotel|bank|station|commerce|rail|industr/i,
  history: /historic|monument|19\d\d|18\d\d|built|established|founded|century|opened/i,
}
const hosts = ['deez', 'amanda', 'harold']
const keyFor = (title) =>
  createHash('sha256').update(title.toLowerCase().trim()).digest('hex').slice(0, 20)
const validPoint = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 90

function context(raw) {
  const {
    id,
    reverse = false,
    topic,
    point,
    at,
    seq,
    seen = [],
    last,
    more,
    introduced = [],
  } = raw || {}
  if (
    (id != null && !Object.hasOwn(stories, id)) ||
    !Object.hasOwn(themes, topic) ||
    !validPoint(point) ||
    !Number.isFinite(at) ||
    at < 0 ||
    at > 1 ||
    !Number.isSafeInteger(seq) ||
    seq < 0 ||
    typeof reverse !== 'boolean' ||
    !Array.isArray(introduced) ||
    introduced.length > 4 ||
    introduced.some((s) => !Object.hasOwn(cast, s)) ||
    !Array.isArray(seen) ||
    seen.length > 160 ||
    seen.some((k) => typeof k !== 'string' || !/^[a-f0-9]{20}$/.test(k)) ||
    (last != null && !Object.hasOwn(cast, last)) ||
    (more != null && (typeof more !== 'string' || !/^[a-f0-9]{20}$/.test(more)))
  ) {
    throw Error('Invalid story request.')
  }
  return { id, reverse, topic, point, at, seq, seen: new Set(seen), last, more, introduced }
}
function lead(speaker, seq) {
  if (seq === 0) return 'deez'
  if (speaker === 'guest_peacock') return 'amanda'
  const i = hosts.indexOf(speaker)
  return hosts[(i + 1 + (seq % 3 === 0 ? 1 : 0)) % 3]
}

function passage(text, limit = 460) {
  let out = ''
  for (const segment of sourceSentences(text)) {
    if (out.length + segment.length > limit) break
    out += segment
  }
  return out.trim() || text.slice(0, limit).replace(/\s+\S*$/, '') + '.'
}

// The browser sends a position, theme and opaque identifiers only. It can't
// supply a paid script, prompt, speaker ID or URL. References come from here.
export function createDirector({
  ensemble,
  areaStory,
  nearby = corridorFacts,
  write = writeTurn,
  interludes,
}) {
  const archive = new Map()
  async function next(raw, signal, tour) {
    const { id, reverse, topic, point, at, seq, seen, last, more, introduced } = context(raw)
    const opening = seq === 0
    const speaker = lead(last, seq)
    const unused = (row) => !seen.has(keyFor(row.title))
    function finish(fact, lines, kind, key = keyFor(fact.title)) {
      signal?.throwIfAborted()
      if (archive.size > 512) archive.delete(archive.keys().next().value)
      archive.set(key, fact)
      return {
        key,
        title: fact.title,
        sources: fact.sources,
        wiki: !!fact.wiki,
        kind,
        lines: lines.map(ensemble.authorize),
      }
    }
    const focus = archive.get(more)
    let cue
    if (!focus) {
      // Only use facts retained server-side for this specific tour.
      const selected = tourChapters(tour, topic).findLast((row) => row.at <= at + 0.002)
      if (selected && unused(selected)) {
        const lines = opening ? [{ speaker: 'deez', text: introductions.deez }] : []
        if (selected.lines) lines.push(...selected.lines)
        else lines.push({ speaker: opening ? 'amanda' : speaker, text: passage(selected.text) })
        return finish(selected, lines, selected.lines ? 'cast' : 'source')
      }
      if (id) {
        const route = await getStories({ id, topic, reverse })
        const current = route.findLast((row) => row.at <= at + 0.002)
        // Don't narrate the first stop of a long leg again after a seek.
        if (current && unused(current) && at - current.at < 0.025) cue = current
      }
      if (!cue) {
        const local = await localOpening(point, topic)
        if (local && unused(local)) cue = local
      }
      if (cue) return finish(cue, conversation(cue.title, opening), 'cast')
      // A stable, recently visible landmark takes precedence over a more
      // distant article. Use neutral phrasing because playback is queued.
      if (typeof raw.observed === 'string') {
        const sight = featured(raw.observed, point)
        if (sight && unused(sight)) {
          const lines = sight.answers.slice(0, 2)
          if (opening) lines.unshift({ speaker: 'deez', text: introductions.deez })
          return finish(sight, lines, 'sight')
        }
      }
      // Let scheduled stops, sights and follow-ups speak first. Limit the
      // wait for optional local facts so a slow directory can't stall audio.
      if (
        areaStory &&
        seq % 4 === 1 &&
        topic !== 'history' &&
        tour?.route?.border?.mode !== 'historical'
      ) {
        const deadline = AbortSignal.timeout(1200)
        const limit = signal ? AbortSignal.any([signal, deadline]) : deadline
        const story = await areaStory(topic, point, limit).catch(() => null)
        signal?.throwIfAborted()
        if (story && unused(story))
          return finish(story, [{ speaker: story.speaker, text: story.text }], 'source')
      }
    }

    // The "more" button explores the same place first, then its neighborhood.
    // For "more" prefer the next passage in the same article. Its original
    // source stays attached. No client-provided text enters the writer.
    if (focus?.wiki && focus.rest?.length > 85) {
      const extra = { ...focus, text: passage(focus.rest), rest: '' }
      return finish(extra, [{ speaker, text: extra.text }], 'source', keyFor(focus.title + ' / more'))
    }
    const options = await nearby({ point, topic, signal })
    signal?.throwIfAborted()
    const facts = options.filter(unused)
    const rank = (r) =>
      (themes[topic].test(r.title + ' ' + r.text) ? 850 : 0) -
      r.distanceM +
      (focus &&
      r.title
        .toLowerCase()
        .split(' ')
        .some((w) => w.length >= 5 && focus.title.toLowerCase().includes(w))
        ? 1500
        : 0)
    facts.sort((a, b) => rank(b) - rank(a))
    const fact = facts[0]
    if (fact) {
      const lines = []
      // No model round trip between pressing Start and a first local fact.
      // The next turn is composed and voiced while this one plays.
      const composed = opening
        ? null
        : await write({
            speaker,
            fact,
            topic,
            signal,
            previous: Array.from(seen)
              .slice(-6)
              .map((k) => archive.get(k)?.title)
              .filter(Boolean),
          })
      signal?.throwIfAborted()
      if (opening) lines.push({ speaker, text: introductions.deez })
      lines.push({ speaker, text: composed || passage(fact.text) })
      if (opening) lines.push({ speaker: 'guest_peacock', text: introductions.guest_peacock })
      else if (!introduced.includes(speaker)) {
        lines.unshift({ speaker, text: introductions[speaker] })
      }
      const spoken = composed || passage(fact.text)
      const parts = sourceSentences(fact.text).map((s) => s.trim())
      let offset = 0
      while (offset < parts.length && spoken.includes(parts[offset])) offset++
      const rest = offset ? parts.slice(offset).join(' ') : ''
      return finish({ ...fact, rest }, lines, composed ? 'written' : 'source')
    }
    // No location claim when a public source is empty or offline.
    interludes ??= reserve
    const pool = interludes.filter(unused)
    const general =
      pool.find((r) => r.topic === topic && r.speaker === speaker) ||
      pool.find((r) => r.speaker === speaker) ||
      pool.find((r) => r.topic === topic) ||
      pool[0] ||
      // Out of range of all location sources for a long time, replay the
      // least recently heard road story only after using the full reserve.
      Array.from(seen)
        .map((k) => interludes.find((r) => keyFor(r.title) === k))
        .find(Boolean)
    if (!general) return null
    const lines = [{ speaker: general.speaker, text: general.text }]
    if (!introduced.includes(general.speaker))
      lines.unshift({ speaker: general.speaker, text: introductions[general.speaker] })
    if (opening) lines.push({ speaker: 'guest_peacock', text: introductions.guest_peacock })
    return finish(general, lines, 'interlude')
  }
  return { next }
}
