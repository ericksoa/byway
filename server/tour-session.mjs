import { randomUUID } from 'node:crypto'

// Only a route constructed by the local planner may be used by the player,
// the map lookups or the narrators. The client receives an opaque handle.
// Nothing is written to the public presets or saved between launches.
export function tourStore(limit = 32) {
  const entries = new Map()
  return {
    remember(plan) {
      if (entries.size >= limit) entries.delete(entries.keys().next().value)
      const tourId = randomUUID()
      entries.set(tourId, plan)
      return { ...plan, tourId }
    },
    lookup(id) {
      if (id == null) return
      const plan = entries.get(id)
      if (!plan) throw Error('That drive has expired. Preview the route again.')
      entries.delete(id)
      entries.set(id, plan)
      return plan
    },
  }
}

// Neutral descriptions come from a georeferenced article. An itinerary
// alone says nothing about whether a business is open or a border passable.
export function tourChapters(plan, topic) {
  if (!plan || topic !== plan.topic) return []
  const length = plan.route.distance
  const chapters = []
  if (plan.route.border) {
    const b = plan.route.border
    chapters.push({
      title: plan.title,
      text: b.notice,
      sources: b.sources?.map((s) => s.url) || [],
      at: 0,
    })
  }
  for (const s of plan.stops) {
    if (!s.summary || !/^https:\/\/(?:[a-z-]+\.)?wikipedia\.org\//.test(s.source)) continue
    const previous = chapters.at(-1)
    const at = Math.max(0, s.at - 115) / length
    chapters.push({
      title: s.name,
      at: previous ? Math.max(at, (previous.at + Math.min(1, s.at / length)) * 0.5) : at,
      text: s.summary,
      sources: [s.source],
      wiki: true,
    })
  }
  return chapters
}
