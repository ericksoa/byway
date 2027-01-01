import { MapPin, X, PencilLine, createElement } from 'lucide'
import { distanceTo, kindLabel, sideLabel } from './street-data.js'
import { roadAt } from './trip.js'
import './area-guide.css'

function node(tag, text, cls = '') {
  const el = document.createElement(tag)
  el.className = cls
  if (text != null) el.textContent = text
  return el
}
function button(text, action, cls = '') {
  const el = node('button', text, cls)
  el.type = 'button'
  el.onclick = action
  return el
}
const icon = (name) => createElement(name, { 'aria-hidden': 'true' })
function link(label, url) {
  if (!url?.startsWith('https://')) return node('span', label)
  const a = node('a', label)
  a.href = url
  a.target = '_blank'
  a.rel = 'noopener noreferrer'
  return a
}
const number = (v) => v.toLocaleString('en-US')
const title = (text) => node('h4', text)
function peopleView(person, units) {
  const box = node('section', null, 'localPeople')
  if (!person) {
    box.append(title('Population'), node('p', 'No dated area estimate was available here.'))
    return box
  }
  const { geography, period, name, marginOfError = {} } = person
  box.append(
    node('small', (person.geoid ? 'Population estimates' : geography) + ' · ' + period, 'areaKicker'),
    title(name),
  )
  function grid(rows) {
    const stats = node('div', null, 'localStats')
    for (const [key, label, prefix = ''] of rows) {
      if (!Number.isFinite(person[key])) continue
      const item = node('div')
      item.append(node('span', label), node('strong', prefix + number(person[key])))
      if (Number.isFinite(marginOfError[key]))
        item.append(node('small', '± ' + prefix + number(marginOfError[key])))
      stats.append(item)
    }
    return stats
  }
  box.append(
    grid([
      ['population', 'People'],
      ['households', 'Households'],
      ['medianAge', 'Median age'],
      ['medianIncome', 'Median household income', '$'],
    ]),
  )
  const more = grid([
    ['under18', 'Under 18'],
    ['age65plus', 'Age 65 and over'],
    ['ownerOccupied', 'Owner-occupied homes'],
    ['renterOccupied', 'Renter-occupied homes'],
    ['medianRent', 'Median contract rent', '$'],
    ['medianHomeValue', 'Median home value', '$'],
  ])
  if (more.childElementCount) {
    const group = node('details', null, 'localHousing')
    group.dataset.record = 'tract:' + person.geoid
    group.append(node('summary', 'Age groups & housing'), more)
    if (person.medianRent != null || person.medianHomeValue != null)
      group.append(
        node('p', 'Rent covers homes paying cash rent. Home values cover owner-occupied homes.'),
      )
    box.append(group)
  }
  box.append(link((person.geoid ? 'U.S. Census · ACS via Esri' : person.source) + ' ↗', person.url))
  box.append(
    node(
      'p',
      person.geoid
        ? 'Approximate tract. ± shows the 90% margin of error.'
        : 'Citywide count. The mapped center is ' + units(person.distanceM) + ' away.',
    ),
  )
  return box
}

function diningView(data, point, units) {
  const box = node('section', null, 'localDining')
  box.append(title('Nearby food & drink'))
  const places = (data?.places || [])
    .map((p) => ({ ...p, metres: distanceTo(point, p.point) }))
    .filter((p) => p.metres <= 800)
    .sort((a, b) => a.metres - b.metres)
  if (!places.length)
    box.append(
      node(
        'p',
        data?.partial || !data
          ? 'Food listings unavailable or incomplete here.'
          : 'No matching listings within ' + units(800) + '.',
      ),
    )
  else {
    box.append(
      node(
        'p',
        'Within ' +
          units(800) +
          ' in a straight line. Hours and current operation are unconfirmed.' +
          (data.partial ? ' Partial coverage.' : ''),
      ),
    )
    for (const p of places) {
      const item = node('details')
      item.dataset.record = p.url
      const btn = node('summary'),
        name = node('span')
      name.append(node('strong', p.name), node('small', p.cuisine || p.category.replaceAll('_', ' ')))
      const dist = node('span', units(p.metres) + '  ›', 'areaDistance')
      dist.dataset.point = JSON.stringify(p.point)
      btn.append(name, dist)
      item.append(btn)
      if (p.address) item.append(node('p', p.address))
      if (p.hours) item.append(node('p', 'Listed hours · ' + p.hours))
      for (const source of p.sources || [p]) {
        item.append(link((source.name || p.source) + ' · ' + source.sourceDate + ' ↗', source.url))
        if (source.listedAs && source.listedAs !== p.name)
          item.append(node('small', 'Also listed as ' + source.listedAs))
        if (source.verifiedDate) item.append(node('small', 'Last mapped check · ' + source.verifiedDate))
      }
      box.append(item)
    }
  }
  if (data?.checkedAt && places.length) {
    const checked = new Date(data.checkedAt)
    if (Number.isFinite(+checked))
      box.append(
        node('p', 'Listings retrieved ' + checked.toLocaleString() + '. Source dates are shown above.'),
      )
  }
  return box
}

function pathFor(track, at, length, sample) {
  if (track.distance - at < 5)
    throw Error('Choose a point at least five metres before the end of the drive.')
  const from = at
  const span = Math.min(length, track.distance - from)
  const n = Math.max(1, Math.ceil(span / 6))
  const path = []
  for (let i = 0; i <= n; i++) {
    const station = from + (span * i) / n
    const row = sample?.(station)
    if (row?.freeway || row?.row?.tunnel || row?.row?.bridge)
      throw Error('Choose a surface street away from bridges, tunnels and freeways.')
    path.push([...track.point(station), row?.half || 3.5])
  }
  return path
}

function describe(f) {
  const { kind, material, species, side } = f.properties
  return [kindLabel[kind], (material || species || '').replaceAll('_', ' '), sideLabel[side]]
    .filter(Boolean)
    .join(' · ')
}

// This panel follows a moving car. A correction freezes a snapshot of the
// directed road instead. Every async callback belongs to a specific snapshot.
export function attachAreaGuide({
  parent,
  navigation,
  route,
  track,
  api,
  units,
  world,
  pause,
  canEdit = true,
  native = false,
}) {
  const wrap = node('div', null, native ? 'areaNative' : 'areaDrive')
  const body = node('section', null, 'areaBody')
  body.setAttribute('aria-label', 'Local area guide')
  const handle = button('', () => toggle(body.hidden), 'areaOpen')
  handle.title = 'Area guide and scenery corrections'
  handle.setAttribute('aria-label', 'Area guide')
  handle.append(icon(MapPin), node('span', 'Area guide'))
  handle.setAttribute('aria-expanded', 'false')
  body.hidden = true
  wrap.append(body)
  if (native) wrap.prepend(handle)
  else navigation.append(handle)
  parent.append(wrap)
  let current,
    anchor,
    request,
    edit,
    disposed = false,
    lastQuery = -Infinity,
    lastDraw = -Infinity,
    snapshot,
    retry
  const road = node('h3'),
    facts = node('div'),
    head = node('div', null, 'areaHeading')
  const close = button('', () => toggle(false), 'areaClose')
  close.setAttribute('aria-label', 'Close area guide')
  close.append(icon(X))
  head.append(road, close)
  const action = button('Correct scenery', () => startEdit(), 'areaEdit')
  action.prepend(icon(PencilLine))
  function normal() {
    body.replaceChildren(head)
    if (canEdit) body.append(action)
    body.append(facts)
  }
  function toggle(open) {
    if (edit?.saving) return
    if (!open) finishEdit()
    body.hidden = !open
    handle.setAttribute('aria-expanded', String(open))
    if (open) {
      normal()
      if (current != null) update(current, true)
    }
  }
  function refresh(locals, draft) {
    if (!world?.updateStreets) return false
    return world.updateStreets(locals, draft)
  }
  function finishEdit() {
    if (!edit || edit.saving) return
    edit.job.abort()
    if (edit.draft) refresh(edit.saved)
    edit = null
    normal()
    body.scrollTop = 0
  }
  function startEdit() {
    if (edit || current == null) return
    const at = current
    const here = track.point(at)
    const entry = { job: new AbortController(), at, saved: [] }
    edit = entry
    if (!native) pause(true)
    const signal = entry.job.signal
    const send = (op, payload) => api('streets/' + op, payload, signal)
    const panel = node('section', null, 'areaForm')
    const msg = node('p', '', 'areaMessage')
    msg.setAttribute('role', 'status')
    const draftView = node('div')
    const savedView = node('div', null, 'areaSaved')
    const input = node('textarea')
    input.maxLength = 400
    input.rows = 3
    input.placeholder = 'Wooden fences on the left, a path on the right and firs on both sides.'
    input.setAttribute('aria-label', 'Describe the roadside')
    const size = node('select')
    size.setAttribute('aria-label', 'Length of road')
    for (const m of [60, 120, 240]) {
      if (
        size.options.length &&
        track.distance - at <= Number(size.options[size.options.length - 1].value)
      )
        break
      size.add(new Option('Next ' + units(Math.min(m, track.distance - at)), String(m)))
    }
    if (size.options.length > 1) size.selectedIndex = 1
    const back = button('Back to area guide', finishEdit, 'areaLink')
    const scanButton = button('Scan aerial for trees', () => previewDraft(true), 'areaLink')
    const preview = button('Preview changes', () => previewDraft(false), 'areaEdit')
    function busy(lock) {
      input.disabled = size.disabled = preview.disabled = scanButton.disabled = lock
    }
    async function previewDraft(scan) {
      clear()
      busy(true)
      msg.textContent = scan
        ? 'Checking aerial photography…'
        : 'Reading your description and checking aerial coverage…'
      try {
        const path = pathFor(track, at, Number(size.value), world?.sampleRoad)
        const result = await send('preview', { text: input.value, path, scan })
        if (signal.aborted) return
        entry.draft = result.draft
        const changed = refresh(entry.saved, entry.draft)
        msg.textContent = changed
          ? 'Preview on the road. Obstacles can limit placement.'
          : native
            ? 'Save to see changes on the next Metal drive.'
            : 'Map unavailable here. You can still save a local observation.'
        if (scan)
          draftView.append(node('strong', entry.draft.features.length + ' estimated tree locations'))
        else
          for (const f of entry.draft.features) {
            draftView.append(node('strong', describe(f)))
            const check = result.aerial?.checks[f.id]
            if (f.properties.kind === 'trees' && check)
              draftView.append(
                node(
                  'small',
                  'Tree cover suggested at ' + check.canopy + ' of ' + check.samples + ' points.',
                ),
              )
          }
        if (result.aerial)
          draftView.append(
            link('Aerial check · ' + result.aerial.source + ' ↗', result.aerial.url),
            node(
              'p',
              'Estimated from color and texture. Imagery may be older. Paths, fences and tree species need confirmation.',
            ),
          )
        else draftView.append(node('p', 'No usable aerial check here. This is your observation.'))
        const save = button(
          'Save locally',
          async () => {
            busy(true)
            back.disabled = close.disabled = entry.saving = save.disabled = true
            try {
              const saved = await send('save', { id: entry.draft.id })
              if (signal.aborted) return
              entry.saved.unshift(saved)
              clear()
              input.value = ''
              msg.textContent = native
                ? 'Saved. Restart the drive to load this scenery.'
                : 'Saved for future drives here, in either direction.'
              savedList()
            } catch (e) {
              if (!signal.aborted) {
                msg.textContent = e.message
                save.disabled = false
              }
            } finally {
              entry.saving = back.disabled = close.disabled = false
              busy(false)
            }
          },
          'areaSave',
        )
        if (changed) {
          let show = true
          const compare = button(
            'Show before',
            () => {
              show = !show
              refresh(entry.saved, show ? entry.draft : null)
              compare.textContent = show ? 'Show before' : 'Show preview'
            },
            'areaLink',
          )
          draftView.append(compare)
        }
        draftView.append(save)
        save.scrollIntoView({ block: 'nearest' })
      } catch (e) {
        if (!signal.aborted) msg.textContent = e.message
      } finally {
        busy(false)
      }
    }
    function clear() {
      if (entry.draft) refresh(entry.saved, null)
      entry.draft = null
      msg.textContent = ''
      draftView.replaceChildren()
    }
    function savedList() {
      savedView.replaceChildren()
      const rows = entry.saved.filter((row) => distanceTo(row.center, here) < 350)
      if (!rows.length) return
      savedView.append(title('Saved near here'))
      for (const row of rows) {
        const item = node('div')
        item.append(
          node('span', [...new Set(row.features.map((f) => describe(f)))].join(' / ')),
          button(
            'Undo',
            async () => {
              try {
                await send('remove', { id: row.id })
                if (signal.aborted) return
                entry.saved = entry.saved.filter((r) => r.id !== row.id)
                refresh(entry.saved, entry.draft)
                savedList()
                msg.textContent = native ? 'Removed for the next drive.' : 'Local correction removed.'
              } catch (e) {
                if (!signal.aborted) msg.textContent = e.message
              }
            },
            'areaLink',
          ),
        )
        savedView.append(item)
      }
    }
    input.oninput = clear
    size.onchange = clear
    panel.append(
      back,
      title('What belongs here?'),
      node(
        'p',
        'Add trees, hedges, fences or paths along this road. The local AI reads your note. Only the mapped features are saved on this computer.',
      ),
      input,
      size,
      preview,
      scanButton,
      msg,
      draftView,
      savedView,
    )
    body.replaceChildren(head, panel)
    body.scrollTop = 0
    scanButton.disabled = preview.disabled = true
    send('window', { point: here })
      .then((rows) => {
        if (signal.aborted) return
        entry.saved = rows
        scanButton.disabled = preview.disabled = false
        savedList()
      })
      .catch(() => {
        if (!signal.aborted) msg.textContent = 'Couldn’t load your local changes.'
      })
    input.focus()
  }
  function update(at, force = false, isPaused = false) {
    if (native && !force && action.disabled === isPaused) {
      action.disabled = !isPaused
      action.textContent = isPaused ? 'Correct scenery' : 'Pause in Metal to correct scenery'
    }
    if (disposed) return
    const jump = current != null && Math.abs(at - current) > 480
    current = at
    if (edit) {
      if (Math.abs(at - edit.at) < 4 || edit.saving) return
      finishEdit()
    }
    const point = track.point(at)
    const heading = roadAt(route, at)
    if (road.textContent !== heading) road.textContent = heading
    if (snapshot?.disabled) return
    const now = performance.now()
    const moved = anchor ? distanceTo(point, anchor) : Infinity
    // A slow lookup must not leave the previous tract visible during
    // accelerated playback. Measure from the last *result*, not the request.
    if (snapshot?.origin && distanceTo(point, snapshot.origin) > 350) {
      snapshot = null
      facts.replaceChildren(node('p', 'Checking nearby places…'))
    }
    if (!body.hidden && snapshot && now - lastDraw > 750) {
      lastDraw = now
      for (const el of facts.querySelectorAll('[data-point]')) {
        const gap = distanceTo(point, JSON.parse(el.dataset.point))
        el.textContent = units(gap) + '  ›'
        el.closest('details').hidden = gap > 800
      }
    }
    const incomplete =
      !snapshot || !snapshot.dining || (!snapshot.dining.places.length && snapshot.dining.partial)
    if (
      anchor &&
      moved < 200 &&
      now - lastQuery < (incomplete ? 15000 : 120000) &&
      !(force && incomplete && !request)
    )
      return
    if (!jump && !force && now - lastQuery < 4800) return
    if (!jump && !force && request && now - lastQuery < 9500 && moved < 600) return
    clearTimeout(retry)
    request?.abort()
    const task = (request = new AbortController())
    anchor = point
    lastQuery = now
    if (!snapshot || moved > 350 || jump) {
      snapshot = null
      facts.replaceChildren(node('p', 'Checking nearby places…'))
    }
    api('streets/area', { point }, task.signal)
      .then((data) => {
        if (disposed || task.signal.aborted) return
        if (data.disabled) {
          snapshot = { disabled: true }
          facts.replaceChildren(node('p', 'Area lookups are off.'))
          return
        }
        snapshot = { ...data, origin: point }
        const p = track.point(current)
        if (distanceTo(p, point) > 350) {
          anchor = null
          snapshot = null
          facts.replaceChildren(node('p', 'Checking nearby places…'))
          return
        }
        const expanded = new Set(
          [...facts.querySelectorAll('details[open]')].map((d) => d.dataset.record),
        )
        const people = peopleView(data.people, units)
        const dining = diningView(data.dining, p, units)
        for (const section of [people, dining])
          for (const item of section.querySelectorAll('details'))
            if (expanded.has(item.dataset.record)) item.open = true
        facts.replaceChildren(people, dining)
      })
      .catch(() => {
        if (!disposed && !task.signal.aborted) {
          snapshot = null
          facts.replaceChildren(node('p', 'Area data unavailable.'))
        }
      })
      .finally(() => {
        if (request !== task) return
        request = null
        if (
          !disposed &&
          (!snapshot || (snapshot.dining?.partial && !snapshot.dining.places.length)) &&
          !force
        )
          retry = setTimeout(() => {
            if (!disposed && !body.hidden) update(current, true)
          }, 5000)
      })
  }
  normal()
  return {
    badge() {
      if (!snapshot || snapshot.disabled || current == null) return null
      const { people: p, dining } = snapshot
      const point = track.point(current)
      const listed = (dining?.places || [])
        .map((row) => ({ name: row.name, gap: distanceTo(point, row.point) }))
        .sort((a, b) => a.gap - b.gap)[0]
      const nearby =
        listed?.gap <= 800
          ? 'Listed · ' + listed.name.slice(0, 75) + ' · ' + units(listed.gap)
          : 'No nearby food listing available'
      const source = p ? (p.geoid ? 'US Census ACS ' : 'Wikidata ') + p.period : ''
      return {
        title: (p ? (p.geoid ? '' : p.geography + ' · ') + p.name : 'Nearby places').slice(0, 100),
        stats: p
          ? [
              number(p.population) + (p.geoid ? ' people (est.)' : ' people'),
              p.medianAge != null ? 'Median age ' + p.medianAge : '',
            ]
              .filter(Boolean)
              .join(' · ')
          : 'No dated population estimate here',
        nearby,
        source: [source, dining?.places?.length ? 'Food · map listings, hours unverified' : '']
          .filter(Boolean)
          .join('   /   '),
      }
    },
    update,
    toggle() {
      toggle(body.hidden)
    },
    dispose() {
      disposed = true
      clearTimeout(retry)
      request?.abort()
      edit?.job.abort()
      wrap.remove()
      handle.remove()
    },
  }
}
