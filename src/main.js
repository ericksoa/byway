import { attachAreaGuide } from './area-guide.js'
import { regionAt } from './regions.js'
import { signStandard } from './sign-standards.js'
import { torinoCue } from './torino-cue.js'
import { arrivals } from './arrival.js'
import { routeCoverage, sceneSummary } from './route-scenery.js'
import { openScan, scanRoute } from './scan-playback.js'
import { videoClock, openCamera } from './camera-playback.js'
import {
  createElement,
  Camera,
  Mountain,
  Sun,
  Moon,
  CircleDot,
  Volume2,
  VolumeX,
  Route,
  Settings,
  Maximize,
  Minimize,
  ArrowUpDown,
  Expand,
  Clock3,
  Milestone,
  AudioLines,
  ChevronDown,
  Play,
  MapPin,
  Sunset,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  RotateCcw,
  Pause,
  SkipForward,
  Video,
  X,
  Plus,
  Minus,
  Search,
  Building2,
  Locate,
} from 'lucide'
import { drawAtlas } from './atlas'
import { formatDistance, formatTime, mainRoad, trackFor, roadAt } from './trip'
import { beginClip } from './capture'
import { DriveAudio } from './audio'
import { askPanel } from './ask-panel.js'
import { CrewPlayer } from './crew-player.js'
import { castPicker, castRequest, hasCustomCast } from './casting.js'
import { overlookAt, stopId } from './overlooks.js'
import breezewoodRoute from '../data/corridors/breezewood.json' with { type: 'json' }
import eastRoute from '../data/corridors/breezewood-east.json' with { type: 'json' }
import pebbleRoute from '../data/corridors/pebble-beach.json' with { type: 'json' }
import carmelRoute from '../data/corridors/carmel.json' with { type: 'json' }
import lobosDrive from '../data/corridors/point-lobos.json' with { type: 'json' }
import valleyRoute from '../data/corridors/carmel-valley.json' with { type: 'json' }
import coastRoute from '../data/corridors/highway-1-south.json' with { type: 'json' }
import gorgeRoute from '../data/corridors/columbia-gorge.json' with { type: 'json' }
import marinRoute from '../data/corridors/us-101-marin.json' with { type: 'json' }
import goldenRoute from '../data/episodes/future/route.json' with { type: 'json' }
import cast from '../data/cast.json' with { type: 'json' }

const $ = (s) => document.querySelector(s)
const icons = {
  Camera,
  Mountain,
  Building2,
  CircleDot,
  Volume2,
  Route,
  Settings,
  Maximize,
  ArrowUpDown,
  Expand,
  Clock3,
  Milestone,
  AudioLines,
  ChevronDown,
  Play,
  MapPin,
  Sunset,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  RotateCcw,
  Pause,
  SkipForward,
  Video,
  X,
}
const icon = (node) => createElement(node, { 'aria-hidden': 'true' })
document.querySelectorAll('[data-icon]').forEach((el) => el.replaceWith(icon(icons[el.dataset.icon])))
const presets = [
  {
    id: 'sf-oakland',
    name: 'Across the Bay',
    from: 'San Francisco, CA',
    to: 'Oakland, CA',
    picture: 'bay-bridge',
    location: 'San Francisco Bay',
  },
  {
    id: 'seattle-snoqualmie',
    name: 'Cascade Foothills',
    from: 'Seattle, WA',
    to: 'Snoqualmie Falls, WA',
    picture: 'seattle',
    location: 'Seattle, Washington',
  },
  {
    id: 'sf-monterey',
    name: 'Pacific Coast Highway',
    from: 'San Francisco, CA',
    to: 'Monterey, CA',
    picture: 'san-francisco',
    location: 'San Francisco, California',
  },
  {
    id: 'seattle-rainier',
    name: 'Road to Paradise',
    from: 'Seattle, WA',
    to: 'Mount Rainier, WA',
    picture: 'rainier',
    location: 'Mount Rainier, Washington',
  },
  {
    id: 'golden-lombard',
    name: 'Golden Gate to Lombard',
    from: goldenRoute.from.name,
    to: goldenRoute.to.name,
    endpoints: [goldenRoute.from, goldenRoute.to],
    picture: 'golden-gate',
    location: 'San Francisco, California',
  },
  {
    id: 'us-101-south',
    name: 'US 101 South',
    from: 'San Francisco, CA',
    to: 'San Jose, CA',
    picture: 'us-101-south',
    location: 'US 101 · South to San José',
  },
  {
    id: 'i-280-north',
    name: 'I-280 North',
    from: 'San Jose, CA',
    to: 'San Francisco, CA',
    picture: 'i-280-north',
    location: 'I-280 · North to San Francisco',
  },
  {
    id: 'us-101-marin',
    name: 'Marin Headlands loop',
    from: marinRoute.from.name,
    to: marinRoute.to.name,
    endpoints: [marinRoute.from, marinRoute.to],
    picture: 'us-101-marin',
    caption: 'San Francisco → Hawk Hill → San Francisco',
    location: 'US 101 · Marin Headlands',
  },
  {
    id: 'columbia-gorge',
    name: 'Columbia River Gorge',
    from: gorgeRoute.from.name,
    to: gorgeRoute.to.name,
    endpoints: [gorgeRoute.from, gorgeRoute.to],
    picture: 'columbia-gorge',
    caption: 'Troutdale → Corbett → Crown Point',
    location: 'Historic Columbia River Highway',
  },
]
const coastDrives = [
  ['pebble-beach', '17-Mile Drive', pebbleRoute, 'Monterey → Pebble Beach → Carmel'],
  ['carmel', 'Carmel-by-the-Sea', carmelRoute, 'Ocean Avenue → Scenic Road → Village'],
  [
    'carmel-valley',
    'Carmel Valley',
    valleyRoute,
    'Carmel Mission → Garland Ranch → Carmel Valley Village',
  ],
  ['point-lobos', 'Point Lobos', lobosDrive, 'Simulated visit → Whalers Cabin → Whalers Cove'],
  ['highway-1-south', 'Highway 1 through Big Sur', coastRoute, 'Carmel → Los Osos → San Luis Obispo'],
]
const redwoodDrives = [
  { id: 'redwood-highway', name: 'Redwood Highway', caption: 'Golden Gate → US 101 → Old Town Eureka' },
  {
    id: 'redwood-avenue',
    name: 'Avenue of the Giants',
    caption: 'US 101 → 31 miles on CA 254 → Eureka',
  },
]
for (const drive of redwoodDrives)
  presets.push({
    ...drive,
    from: 'Bay & Van Ness, San Francisco',
    to: 'Old Town Eureka, CA',
    picture: drive.id,
    location: drive.name,
  })
const paDrives = [
  ['breezewood', 'Breezewood, PA', breezewoodRoute, 'Lincoln Highway → The Strip → PA Turnpike'],
  ['breezewood-east', 'Breezewood · Exit 161', eastRoute, 'PA Turnpike → US 30 → I-70 toward Baltimore'],
]
for (const [id, name, drive, caption] of [...coastDrives, ...paDrives]) {
  presets.push({
    id,
    name,
    from: drive.from.name,
    to: drive.to.name,
    endpoints: [drive.from, drive.to],
    picture: id,
    caption,
    location: name,
  })
}
const prefs = JSON.parse(localStorage.byway || '{}')
const save = () => (localStorage.byway = JSON.stringify(prefs))
let route,
  active = 0,
  dirty = false,
  searchId = 0,
  routeId = 0,
  cities = [],
  trip,
  paused = false,
  muted = false,
  planning = false
let camera = Number(prefs.camera ?? 1),
  topic = prefs.topic || 'history',
  narration,
  crew,
  guideId = 0
const audio = new DriveAudio(notice)
const modal = $('#modal'),
  content = $('#content'),
  fields = [$('#from'), $('#to')]
const crewMode = () => !prefs.narrator || prefs.narrator === 'crew'
function guideLabel({ elevenLabs, narrator, elevenCached }) {
  const label = $('#activeGuide')
  label.hidden = topic === 'off'
  label.textContent = crewMode()
    ? hasCustomCast()
      ? 'RoadLore · My voices'
      : 'RoadLore · Continuous'
    : prefs.eleven && elevenLabs
      ? [narrator, 'ElevenLabs', elevenCached ? 'Saved' : ''].filter(Boolean).join(' · ')
      : 'Michael · Kokoro'
}
const config = fetch('/api/config')
  .then((r) => r.json())
  .then((settings) => {
    if (settings.elevenDefault && prefs.eleven === undefined) prefs.eleven = true
    guideLabel(settings)
    return settings
  })
  .catch(() => ({}))
let lastPoint, localStandard
function driveUnits(point = trip?.track.point(trip.at) ?? route?.coordinates?.[0]) {
  if (!point) return signStandard('US')
  if (!lastPoint || Math.abs(point[0] - lastPoint[0]) + Math.abs(point[1] - lastPoint[1]) > 0.000035) {
    lastPoint = point
    localStandard = signStandard(regionAt(...point))
  }
  return localStandard
}
const useMetric = () => prefs.metric ?? !driveUnits().miles
const distance = (n) => formatDistance(n, useMetric())
const placeName = (p) => (typeof p === 'string' ? p : p.name)
const el = (tag, txt) => {
  const node = document.createElement(tag)
  node.textContent = txt
  return node
}
const btn = (label, fn, cls) => {
  const b = el('button', label)
  b.onclick = fn
  if (cls) b.className = cls
  return b
}
let cameraDrives = []
const libraryReady = fetch('/api/camera')
  .then((r) => r.json())
  .then((rows) => {
    if (Array.isArray(rows)) cameraDrives = rows
  })
  .catch(() => {})
function scans() {
  return cameraDrives.flatMap((clip) =>
    (clip.neural?.scans || []).map((scan) => ({
      ...clip,
      id: clip.id + '-' + scan.slug,
      scan,
      title: scan.title,
    })),
  )
}
function selectDrive(clip) {
  return plan(clip.from, clip.to, clip)
}
let timeout
function notice(text, ms = 3500) {
  clearTimeout(timeout)
  $('#notice').hidden = !text
  $('#notice').textContent = text
  if (text) timeout = setTimeout(() => ($('#notice').hidden = true), ms)
}
async function api(path, body, signal) {
  const result = await fetch('/api/' + path, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await result.json()
  if (!result.ok) throw Error(data.error || 'Please try again.')
  return data
}
const coords = ([lon, lat]) =>
  Math.abs(lat).toFixed(2) +
  '° ' +
  (lat < 0 ? 'S' : 'N') +
  '  ' +
  Math.abs(lon).toFixed(2) +
  '° ' +
  (lon < 0 ? 'W' : 'E')
const localDistance = (meters, metric = useMetric()) =>
  meters < (metric ? 100 : 161)
    ? metric
      ? Math.round(meters) + ' m'
      : Math.round(meters * 3.28084) + ' ft'
    : formatDistance(meters, metric)
function departure() {
  return overlookAt(route, Number($('#beginAt').value))
}
let stopsInitialized = false
function configureDeparture() {
  const list = $('#beginAt')
  const stops = route.corridor ? (route.overlooks ?? []) : []
  $('#departure').hidden = !stops.length
  list.replaceChildren(
    new Option(route.departure === 'home' ? 'Home · local start' : 'Beginning of drive', '0'),
  )
  if (route.homeAvailable) {
    const home = route.departure === 'home'
    list.add(
      new Option(
        home ? 'Bay & Van Ness · public start' : 'Home · local start',
        home ? 'public' : 'home',
      ),
    )
  }
  for (const s of stops) {
    const option = new Option(s.name, String(s.at))
    list.add(option)
    if (!stopsInitialized && linkedDrive === route.corridor && query.get('stop') === stopId(s))
      option.selected = true
  }
  stopsInitialized = true
  const note = $('#entryNote')
  note.hidden = !route.access?.toll && !route.visitorAccess && route.corridor !== 'highway-1-south'
  if (redwoodDrives.some(({ id }) => id === route.corridor)) {
    note.hidden = false
    note.textContent =
      (route.corridor === 'redwood-avenue'
        ? 'Includes the signed CA 254 scenic detour. '
        : 'Follows US 101 north to Eureka. ') + 'Simulated trip. Check Caltrans for current conditions.'
    return
  }
  note.textContent = paDrives.some(([id]) => id === route.corridor)
    ? 'Includes the Pennsylvania Turnpike. This simulated drive shows mapped roads. Check current toll and construction notices before traveling.'
    : route.corridor === 'point-lobos'
      ? 'Simulated visit · State Parks reported a weather closure on January 1, 2027. Check current access before traveling.'
      : route.visitorAccess
        ? 'The Mission stop uses the one-way visitor parking aisle. Access is for customers.'
        : route.access?.toll
          ? 'Pebble Beach has a paid gate. Visitor access is from sunrise to sunset.'
          : 'Includes a detour through Los Osos to Montaña de Oro. Check Caltrans for current closures.'
}
$('#beginAt').onchange = () => {
  const selection = $('#beginAt').value
  if (selection === 'public' || selection === 'home') {
    const departure = selection === 'home' ? 'home' : undefined
    const item = presets[active]
    const view = $('#scenery').value === 'simulation' ? '3d' : 'metal'
    return plan(item.from, item.to, null, view, undefined, { scenicDrive: item.id, departure })
  }
  stats()
  draw()
}
function stats() {
  if (!route) return
  const remaining = route.distance - (departure()?.at ?? 0)
  $('#dist').textContent = localDistance(remaining)
  const film = route.camera && !['simulation', 'metal'].includes($('#scenery').value)
  if (film) {
    const clock = videoClock(route.camera, route.distance)
    const seconds = Math.round($('#scenery').value === 'scan' ? route.duration : clock.end - clock.start)
    $('#time').textContent = [
      seconds >= 60 ? Math.floor(seconds / 60) + ' min' : '',
      seconds % 60 || seconds < 60 ? (seconds % 60) + ' s' : '',
    ]
      .filter(Boolean)
      .join(' ')
  } else $('#time').textContent = formatTime((route.duration * remaining) / route.distance)
  $('#road').textContent = 'via ' + mainRoad(route)
  $('#road').title = $('#road').textContent
}
function draw() {
  if (!route) return
  const stop = trip ? null : departure()
  const progress = trip?.track.point(trip.at) ?? stop?.point,
    heading = trip?.track.bearing(trip.at) ?? (stop ? trackFor(route).bearing(stop.at) : 0)
  if (trip) drawAtlas($('#mini canvas'), { ...route, progress, heading })
  else {
    drawAtlas($('#atlas'), stop ? { ...route, progress, heading } : route)
    if (!$('#routePaper').hidden) {
      const mobile = innerWidth < 810
      const label = (place) => (mobile || /^-?\d+\.\d+,/.test(place.name) ? null : place)
      drawAtlas($('#routePaper'), {
        coordinates: route.coordinates,
        from: label(route.from),
        to: label(route.to),
        zoom: mobile ? 0.54 : 0.62,
      })
    }
  }
  if ($('.bigMap')) drawAtlas($('.bigMap'), { ...route, zoom, center, progress, heading, ...pinState })
}
new ResizeObserver(draw).observe(document.body)
window.addEventListener('resize', draw)
function closeSearch() {
  searchId++
  $('#suggest').hidden = true
}
function action(text, loading = false) {
  $('#start span').textContent = text
  $('#start').disabled = loading
  $('#start svg').style.display = loading || dirty ? 'none' : ''
}
function setField(input, place) {
  input.value = placeName(place)
  input.selected = place
}
function getField(input) {
  return input.value === placeName(input.selected || '') ? input.selected : input.value.trim()
}
function problem(message = '') {
  $('#error').hidden = !message
  $('#error').textContent = message
}
let requestMode = false,
  previousEndpoints,
  pendingPlan
const instruction = $('#instruction')
function mode(byRequest) {
  requestMode = byRequest
  $('#places').hidden = byRequest
  $('#pinPicker').hidden = byRequest
  $('#requestPanel').hidden = !byRequest
  $('#pointMode').setAttribute('aria-pressed', String(!byRequest))
  $('#requestMode').setAttribute('aria-pressed', String(byRequest))
  closeSearch()
}
$('#requestMode').onclick = () => {
  if (!requestMode) {
    previousEndpoints = fields.map(getField)
    mode(true)
    edit()
  }
  instruction.focus()
}
$('#pointMode').onclick = () => {
  if (!requestMode) return
  mode(false)
  if (previousEndpoints?.every((p) => p)) plan(...previousEndpoints)
  else edit()
}
function previewRequest() {
  if (!instruction.value.trim()) {
    problem('Describe a place, a loop or a route first.')
    instruction.focus()
    return
  }
  return plan(undefined, undefined, null, undefined, instruction.value.trim())
}
instruction.oninput = edit
instruction.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    if (!$('#start').disabled) previewRequest()
  }
}
for (const button of document.querySelectorAll('#requestPanel .examples button'))
  button.onclick = () => {
    instruction.value = button.dataset.example
    edit()
    instruction.focus()
  }
$('#tourStops').onclick = () => {
  if (!route?.tourId) return
  popup(route.tourTitle)
  if (route.tourNote) content.append(el('p', route.tourNote))
  const list = document.createElement('ol')
  list.className = 'tourList'
  for (const stop of route.stops) {
    const row = document.createElement('li')
    row.append(el('strong', stop.name), el('small', localDistance(stop.at) + ' from departure'))
    if (stop.summary) row.append(el('p', stop.summary))
    if (stop.source?.startsWith('https://')) {
      const a = el('a', 'View source ↗')
      a.href = stop.source
      a.target = '_blank'
      a.rel = 'noopener'
      row.append(a)
    }
    list.append(row)
  }
  content.append(list)
  if (route.localChapters?.length) {
    content.append(el('h3', 'RoadLore stories'))
    const stories = el('ol', '')
    stories.className = 'tourList'
    for (const chapter of route.localChapters) {
      const row = el('li', '')
      row.append(
        el('strong', chapter.title),
        el('small', localDistance(chapter.at * route.distance) + ' from departure'),
      )
      for (const url of chapter.sources) {
        if (!url.startsWith('https://')) continue
        const link = el('a', 'View source ↗')
        link.href = url
        link.target = '_blank'
        link.rel = 'noopener'
        row.append(link)
      }
      stories.append(row)
    }
    content.append(stories)
  }
  if (route.planner)
    content.append(el('p', 'Planned with ' + route.planner + '. Roads from OpenStreetMap and OSRM.'))
  const link = el('a', 'Reopen this preview on this device ↗')
  link.href = '/#tour=' + route.tourId
  link.target = '_blank'
  link.rel = 'noopener'
  content.append(
    link,
    el('p', 'This link expires when Byway restarts or the plan leaves its recent history.'),
  )
  if (route.stops.some((s) => s.summary))
    content.append(el('p', 'Article summaries adapted from Wikipedia contributors under CC BY-SA 4.0.'))
}
function swapLabel(label = 'Swap places') {
  $('#swap').title = label
  $('#swap').setAttribute('aria-label', label)
}
function edit() {
  swapLabel()
  pendingPlan?.abort()
  pendingPlan = undefined
  $('#plannerType').hidden = true
  if (requestMode) {
    instruction.style.height = 'auto'
    instruction.style.height = instruction.scrollHeight + 2 + 'px'
  }
  routeId++
  dirty = true
  $('#sceneChoice').hidden = true
  $('#coverage').hidden = true
  coverage = null
  usePhotos = false
  $('#overview').disabled = true
  $('#stats').style.opacity = '.4'
  $('#snapNote').hidden = true
  $('#tourResult').hidden = true
  $('#requestPanel .examples').hidden = false
  $('#overview').hidden = requestMode
  $('#stats').hidden = requestMode
  action(requestMode ? 'Preview drive' : 'Find route')
  problem()
}
async function plan(
  from = getField(fields[0]),
  to = getField(fields[1]),
  clip = null,
  preferredView,
  requestText,
  itinerary,
) {
  mode(!!requestText)
  closeSearch()
  setField(fields[0], from)
  setField(fields[1], to)
  edit()
  const id = ++routeId
  if (requestText) pendingPlan = new AbortController()
  action(requestText ? 'Planning your drive…' : 'Finding roads…', true)
  try {
    const proposal = requestText
      ? await api(
          'plan',
          requestText.tourId ? { tourId: requestText.tourId } : { instruction: requestText },
          pendingPlan.signal,
        )
      : null
    const found =
      proposal?.route ??
      (clip
        ? await fetch(clip.routeUrl).then((r) => {
            if (!r.ok) throw Error('Drive unavailable.')
            return r.json()
          })
        : await api('route', { from, to, ...itinerary }))
    if (id !== routeId) return
    route = clip?.scan ? scanRoute(found, clip.scan) : found
    if (proposal) {
      route = {
        ...route,
        tourId: proposal.tourId,
        tourTitle: proposal.title,
        tourNote: proposal.note,
        planner: proposal.planner,
        localChapters: proposal.localChapters,
        stops: proposal.stops,
      }
      if (topic !== 'off') {
        $('#topic').value = topic = proposal.topic
        config.then(guideLabel)
      }
      $('#requestPanel .examples').hidden = true
      $('#tourResult').hidden = false
      $('#plannerType').hidden = !proposal.planner
      $('#plannerType').textContent = proposal.planner?.split(' · ')[0] || ''
      $('#tourStops span').textContent = proposal.title
      $('#tourStops small').textContent = proposal.loop
        ? (proposal.localChapters?.length ? proposal.localChapters.length + ' local stories · ' : '') +
          'View itinerary'
        : proposal.stops.length + ' places · View itinerary'
      $('#tourNote').textContent = proposal.note || ''
      $('#tourNote').hidden = !proposal.note
    }
    $('#overview').hidden = false
    $('#stats').hidden = false
    const snaps =
      (!proposal &&
        found.snaps?.flatMap((snap, i) =>
          snap.meters > 20
            ? [
                (i ? 'End' : 'Start') +
                  ' on ' +
                  (snap.name || 'a drivable road') +
                  ' · ' +
                  Math.round(snap.meters) +
                  ' m from pin',
              ]
            : [],
        )) ||
      []
    $('#snapNote').textContent = snaps.join('   /   ')
    $('#snapNote').hidden = !snaps.length
    setField(fields[0], route.from)
    setField(fields[1], route.to)
    configureDeparture()
    active = presets.findIndex((p) => p.id === (route.preset ?? route.episode ?? route.corridor))
    const scene = presets[active]
    if (route.corridor) {
      const back = presets.find((p) => p.from === route.to.name && p.to === route.from.name)
      if (back) swapLabel('Return via ' + back.name)
    }
    const background = scene?.picture
    const { nativeMetal } = await config
    if (id !== routeId) return
    const select = $('#scenery')
    // Captures have their own measured trajectory. Re-routing their two end
    // points could silently substitute a different road in the native window.
    const canLaunch = nativeMetal && !clip
    $('#sceneChoice').hidden = !route.camera && !canLaunch
    for (const [mode, available] of Object.entries({
      capture: route.camera,
      neural: route.camera?.neural,
      scan: route.camera?.scan,
      metal: canLaunch,
    })) {
      const option = select.querySelector('[value="' + mode + '"]')
      option.hidden = option.disabled = !available
    }
    const view =
      preferredView ??
      (linkedDrive === (clip?.id ?? route.preset ?? route.episode ?? route.corridor)
        ? query.get('view')
        : null)
    select.value =
      view === '3d'
        ? 'simulation'
        : canLaunch && !['capture', 'neural', 'scan'].includes(view)
          ? 'metal'
          : !route.camera
            ? 'simulation'
            : route.camera.scan && view !== 'capture' && view !== 'neural'
              ? 'scan'
              : route.camera.neural && view !== 'capture'
                ? 'neural'
                : 'capture'
    select.options[0].textContent =
      route.camera?.kind === 'rendered' ? 'Rendered film' : 'Recorded drive'
    const paper = !background && !route.camera?.poster
    $('#routePaper').hidden = !paper
    $('#landscape').classList.toggle('mapped', paper)
    $('#landscape').style.backgroundImage = paper
      ? 'none'
      : 'url("' +
        (clip?.scan
          ? clip.neural.root + '/' + clip.scan.slug + '/poster.jpg'
          : route.camera?.poster || '/' + background + '.webp') +
        '")'
    $('#landscape').classList.toggle(
      'nativeSF',
      canLaunch && route.preset === 'sf-oakland' && !route.reverse,
    )
    const title = route.tourTitle || route.camera?.title || scene?.location || mainRoad(route)
    $('#sceneName').textContent = title
    $('#sceneName').title = title
    if (!clip && !route.preset && !route.episode) {
      catalog
        .then(() => {
          if (id !== routeId) return
          coverage = routeCoverage(route, cities)
          showCoverage()
        })
        .catch(() => {})
    }
    updateSceneLabel()
    $('#coords').textContent =
      route.departure === 'home'
        ? 'Local departure'
        : coords(
            scene?.id === 'seattle-rainier'
              ? [-121.76, 46.85]
              : scene && scene.to === route.from.name
                ? [route.to.lon, route.to.lat]
                : [route.from.lon, route.from.lat],
          )
    $('#next').title = 'Next drive · ' + presets[(active + 1) % presets.length].name
    dirty = false
    $('#overview').disabled = false
    $('#stats').style.opacity = ''
    stats()
    draw()
    action('Start drive')
  } catch (e) {
    if (id !== routeId) return
    problem(e.message)
    action(requestText ? 'Preview drive' : 'Find route')
  }
}
let coverage,
  usePhotos = false
function showCoverage() {
  const mode = $('#scenery').value
  $('#coverage').hidden = !coverage || !['simulation', 'metal'].includes(mode)
  if ($('#coverage').hidden) return
  const bar = $('#coverageBar')
  bar.replaceChildren()
  for (const row of coverage.segments) {
    const rail = el('i', '')
    rail.style.flex = row.length
    rail.className = row.city ? 'cityMap' : ''
    bar.append(rail)
  }
  $('#coverageLabel').textContent =
    (redwoodDrives.some(({ id }) => id === route.corridor)
      ? 'Road and forest survey · 1 mi each side'
      : coverage.city === 0
        ? 'Scenery · regional map'
        : coverage.city === 100
          ? 'Scenery · city map'
          : coverage.city + '% city mapping · ' + (100 - coverage.city) + '% regional') +
    (usePhotos && mode === 'simulation' ? ' · Photos on' : '')
}
$('#coverage').onclick = async () => {
  const { scenery = {} } = await config
  if (!coverage) return
  popup('Scenery along the route')
  const chart = $('#coverageBar').cloneNode(true)
  chart.id = 'coverageChart'
  content.append(chart)
  const legend = el('div', '')
  legend.className = 'coverageLegend'
  legend.append(
    el('span', coverage.city + '% city map'),
    el('span', 100 - coverage.city + '% regional map'),
  )
  content.append(legend)
  if (redwoodDrives.some(({ id }) => id === route.corridor)) {
    content.append(
      el(
        'p',
        'The route includes a one-mile survey on both sides of the road. It combines mapped buildings and businesses, USGS terrain and aerial imagery, and forest surveys. Tree positions, storefronts and most sign placements are estimates.',
      ),
    )
    const link = el('a', 'Inspect the route survey and sign sources ↗')
    link.href = 'https://github.com/ericksoa/byway/blob/main/docs/field/redwood-drive.md'
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    content.append(link)
  }
  if (coastDrives.some(([id]) => id === route.corridor)) {
    const link = el('a', 'Explore the Central Coast field atlas ↗')
    link.href =
      '/survey/coast/index.html?area=' +
      (route.corridor === 'highway-1-south' ? 'big-sur' : route.corridor)
    link.target = '_blank'
    link.rel = 'noopener'
    content.append(link)
  }
  if (coverage.names.length)
    content.append(
      el(
        'p',
        'OpenCities covers ' +
          coverage.names.slice(0, 6).join(', ') +
          (coverage.names.length > 6 ? ' and other towns.' : '.'),
      ),
    )
  content.append(
    el(
      'p',
      'The strip follows your route from left to right. It estimates city map coverage. Street-level detail varies with local records and network availability.',
    ),
  )
  if (scenery.overture)
    content.append(
      el(
        'p',
        'Byway checks Overture for building details and businesses near the road. Shop names come from map listings. Most storefronts are reconstructed.',
      ),
    )
  if (scenery.canopy)
    content.append(
      el(
        'p',
        'Where tree inventories are missing, Byway estimates tree locations and heights from WRI and Meta canopy maps.',
      ),
    )
  if (scenery.cyclomedia && $('#scenery').value === 'simulation') {
    const photo = el('label', '')
    photo.className = 'row'
    const toggle = el('input', '')
    toggle.type = 'checkbox'
    toggle.checked = usePhotos
    toggle.onchange = () => {
      usePhotos = toggle.checked
      showCoverage()
    }
    photo.append(document.createTextNode('Cyclomedia street photography'), toggle)
    content.append(
      photo,
      el(
        'p',
        'Uses licensed requests for this drive. Coverage varies. Recording is disabled while this option is on.',
      ),
    )
  }
  content.append(btn('Back to drive', () => modal.close(), 'go'))
}
function updateSceneLabel() {
  showCoverage()
  const label = {
    metal: 'Godot · Metal',
    scan: '3D Gaussians',
    neural: 'InstantNuRec',
    simulation: 'Interactive 3D',
    capture: route.camera?.kind === 'recorded' ? 'Recorded' : 'Rendered',
  }
  const mode = $('#scenery').value
  const ice = weather === 'ice' && ['metal', 'simulation'].includes(mode)
  $('.sceneMeta span').textContent = label[mode] + (ice ? ' · Ice storm' : '')
  $('#landscape').classList.toggle('metal', mode === 'metal')
  if (route.corridor === 'columbia-gorge')
    $('#landscape').style.backgroundImage = ice
      ? 'url("/columbia-gorge-ice.webp")'
      : 'url("/columbia-gorge.webp")'
}
$('#scenery').onchange = () => {
  if (route) {
    updateSceneLabel()
    stats()
  }
}
function choose(i, departure) {
  const item = presets[i]
  if (redwoodDrives.some(({ id }) => id === item.id))
    return plan(item.from, item.to, null, undefined, undefined, { scenicDrive: item.id, departure })
  return plan(...(item.endpoints ?? [item.from, item.to]))
}
$('#prev').onclick = () => choose((active + presets.length - 1) % presets.length)
$('#next').onclick = () => choose((active + 1) % presets.length)
$('#swap').onclick = () => {
  const keepView = !dirty && route?.corridor && $('#scenery').value === 'simulation'
  return plan(getField(fields[1]), getField(fields[0]), null, keepView ? '3d' : undefined)
}
let storefronts = {}
const restaurantsReady = Promise.all(
  ['index', 'online'].map((name) =>
    fetch('/storefronts/' + name + '.json')
      .then((r) => r.json())
      .catch(() => ({})),
  ),
).then(([local, online]) => {
  storefronts = { ...local, ...online }
})
const catalog = fetch('/cities/catalog.json')
  .then((r) => r.json())
  .then(({ places }) => {
    const favorites = [
      'us/seattle',
      'us/san-francisco',
      'us/oakland',
      'us/new-york',
      'jp/tokyo',
      'fr/paris',
      'gb/london',
    ]
    const priority = ({ id }) => (favorites.indexOf(id) === -1 ? 99 : favorites.indexOf(id))
    cities = places.sort((a, b) => priority(a) - priority(b) || a.name.localeCompare(b.name))
  })
const fold = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
const matching = (query) =>
  cities.filter((p) => fold(p.name + ' ' + p.region + ' ' + p.country).includes(fold(query).trim()))
function asPlace(city) {
  if (['us/seattle', 'us/san-francisco', 'us/oakland'].includes(city.id)) return city.name
  return {
    name: city.name + ', ' + (city.region || city.country),
    lat: city.center[0],
    lon: city.center[1],
    detail: city.name + ', ' + city.country,
  }
}
function pick(input, place) {
  closeSearch()
  setField(input, place)
  if (!fields.every((e) => e.value.trim())) {
    edit()
    fields.find((e) => !e.value.trim()).focus()
    return
  }
  // Let people change both endpoints before routing across continents.
  if (
    input === fields[0] &&
    typeof place === 'object' &&
    Math.abs(place.lon - (route?.to.lon || 0)) > 35
  ) {
    edit()
    setField(fields[1], '')
    fields[1].focus()
  } else plan()
}
function suggestions(input, focus = false) {
  const sug = $('#suggest'),
    query = focus ? '' : input.value.trim()
  const current = ++searchId
  sug.replaceChildren()
  sug.hidden = false
  function candidate(label, fn, symbol) {
    const b = btn(label, fn)
    b.prepend(icon(symbol))
    sug.append(b)
  }
  if (!query) {
    candidate('Pick a point on the map', () => largeMap(input === fields[0] ? 0 : 1), MapPin)
    if (navigator.geolocation)
      candidate(
        'Use my location',
        () => {
          closeSearch()
          navigator.geolocation.getCurrentPosition(
            ({ coords: c }) => pick(input, { name: 'My location', lat: c.latitude, lon: c.longitude }),
            () => problem('Location unavailable. Try a street address or drop a pin.'),
          )
        },
        Locate,
      )
  }
  if (query)
    candidate(
      'Search for “' + query + '”',
      async () => {
        sug.replaceChildren(el('p', 'Searching…'))
        try {
          const results = await api('search', { query })
          if (current !== searchId) return
          sug.replaceChildren()
          for (const place of results) candidate(place.detail, () => pick(input, place), MapPin)
          if (!results.length) sug.append(el('p', 'No match. Try a city or a region.'))
        } catch (error) {
          if (current === searchId) sug.replaceChildren(el('p', error.message))
        }
      },
      Search,
    )
  if (query.length > 1) {
    for (const { place } of Object.values(storefronts)) {
      if (fold(place.detail).includes(fold(query)))
        candidate(place.detail, () => pick(input, place), Camera)
    }
  }
  if (input === fields[1] && !query) {
    for (const p of presets) candidate(p.to, () => pick(input, p.to), MapPin)
  }
  for (const p of matching(query).slice(0, 6))
    candidate(p.name + ', ' + (p.region || p.country), () => pick(input, asPlace(p)), Building2)
}
for (const input of fields) {
  input.onfocus = () => {
    input.select()
    suggestions(input, true)
  }
  input.oninput = () => {
    edit()
    suggestions(input)
  }
  input.onkeydown = (e) => {
    if (e.key === 'Enter') {
      input.blur()
      plan()
    }
    if (e.key === 'Escape') {
      input.blur()
      closeSearch()
    }
    if (e.key === 'ArrowDown') {
      $('#suggest button')?.focus()
      e.preventDefault()
    }
  }
}
$('#suggest').onkeydown = (e) => {
  if (e.key === 'Escape') closeSearch()
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    ;(e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling)?.focus()
  }
}
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('#places')) closeSearch()
})
$('#places').addEventListener('focusout', (e) => {
  if (!$('#places').contains(e.relatedTarget)) closeSearch()
})
let resume = false
function popup(title, wide = false) {
  if (trip && !paused) {
    resume = true
    pause(true)
  }
  modal.classList.toggle('wide', wide)
  modal.classList.toggle('lighting', title === 'Time of day' && !!trip)
  $('h2').textContent = title
  content.replaceChildren()
  modal.showModal()
}
$('#close').onclick = () => modal.close()
modal.onclick = (e) => {
  if (
    e.target === modal &&
    !e.target.contains(document.elementFromPoint(e.clientX, e.clientY)?.parentNode)
  ) {
    const r = modal.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      modal.close()
  }
}
modal.onclose = () => {
  content.replaceChildren()
  if (resume && trip) pause(false)
  resume = false
}
$('#explore').onclick = async () => {
  await Promise.all([catalog, restaurantsReady, libraryReady])
  popup('Explore drives')
  if (cameraDrives.length) {
    if (scans().length) {
      content.append(el('h3', 'NVIDIA InstantNuRec'))
      for (const clip of scans()) {
        const card = btn(
          '',
          () => {
            modal.close()
            selectDrive(clip)
          },
          'tourCard',
        )
        card.dataset.drive = clip.id
        const img = new Image()
        img.src = clip.neural.root + '/' + clip.scan.slug + '/poster.jpg'
        img.alt = ''
        const name = el('span', clip.title)
        name.append(
          el(
            'small',
            '3D scan · ' + (clip.scan.count / 1e6).toFixed(1) + 'M Gaussians · Drag to look around',
          ),
        )
        card.append(img, name)
        content.append(card)
      }
    }
    content.append(el('h3', 'Full drives'))
    for (const clip of [...cameraDrives].sort(
      (a, b) =>
        (b.neural?.scans?.length || 0) - (a.neural?.scans?.length || 0) ||
        Number(!!b.neural) - Number(!!a.neural),
    )) {
      const card = btn(
        '',
        () => {
          modal.close()
          selectDrive(clip)
        },
        'tourCard',
      )
      card.dataset.drive = clip.id
      if (clip.poster) {
        const img = new Image()
        img.src = clip.poster
        img.alt = ''
        card.append(img)
      }
      const name = el('span', clip.title)
      name.append(
        el(
          'small',
          [
            clip.neural ? 'NVIDIA InstantNuRec' : clip.kind === 'recorded' ? 'Recorded' : 'Rendered',
            distance(clip.distance),
            Math.round(clip.duration) + ' s',
          ].join(' · '),
        ),
      )
      card.append(name)
      content.append(card)
    }
    content.append(el('h3', 'Interactive 3D'))
  }
  presets.forEach((p, i) => {
    const card = btn(
      '',
      () => {
        modal.close()
        choose(i)
      },
      'tourCard',
    )
    const img = new Image()
    img.src = '/' + p.picture + '.webp'
    img.alt = ''
    const name = el('span', p.name)
    name.append(el('small', p.caption ?? p.from.split(',')[0] + ' → ' + p.to.split(',')[0]))
    card.append(img, name)
    content.append(card)
  })
  const market = storefronts.n2397497110?.place,
    end = storefronts.n2169291733?.place
  if (market && end) {
    const card = btn(
      '',
      () => {
        modal.close()
        plan(market, end)
      },
      'tourCard',
    )
    card.id = 'marketDrive'
    const image = new Image()
    image.src = storefronts.n2397497110.image
    image.alt = ''
    const title = el('span', 'Pike Place storefronts')
    title.append(el('small', 'Seattle · Four photographed exteriors'))
    card.append(image, title)
    content.append(card)
  }
  content.append(el('p', 'Or choose a starting point from ' + cities.length + ' OpenCities locations.'))
  const filter = el('input', ''),
    list = el('div', '')
  filter.placeholder = 'Search cities and parks'
  filter.id = 'cityFilter'
  filter.setAttribute('aria-label', filter.placeholder)
  list.className = 'cityList'
  filter.oninput = () => {
    list.replaceChildren()
    for (const c of matching(filter.value)) {
      const b = btn(c.name + ', ' + (c.region || c.country), () => {
        modal.close()
        const preset = presets.findIndex((p) => p.from.split(',')[0] === c.name)
        if (preset >= 0) choose(preset)
        else {
          setField(fields[0], asPlace(c))
          setField(fields[1], '')
          edit()
          fields[1].focus()
        }
      })
      b.prepend(icon(Building2))
      list.append(b)
    }
    if (!list.children.length)
      list.append(el('p', 'For other places, enter a starting point in the planner.'))
  }
  content.append(filter, list)
  filter.oninput()
}
let zoom = 1,
  center
let pinState = {}
function largeMap(pickIndex) {
  closeSearch()
  const picking = typeof pickIndex === 'number'
  const names = []
  const pins = fields.map((f) => {
    const val = getField(f)
    return Number.isFinite(val?.lat) ? [val.lon, val.lat] : null
  })
  pinState = { picking, pins }
  const changed = new Set()

  popup(picking ? 'Choose your route' : 'Road atlas', true)
  if (!route) return
  zoom = 1
  center = undefined
  const canvas = el('canvas', '')
  canvas.className = 'bigMap'
  const actions = el('div', '')
  actions.className = 'mapActions'

  const caption = el('span', distance(route.distance) + ' · ' + formatTime(route.duration))
  actions.append(caption)
  if (!picking && !trip) {
    actions.append(btn('Pick on map', () => largeMap(0), 'mapChoice'))
  }
  if (picking) {
    const row = el('div', '')
    row.className = 'pinFields'
    const use = btn(
      'Find route',
      () => {
        const places = fields.map((f, i) =>
          changed.has(i)
            ? {
                name: names[i] || pins[i][1].toFixed(5) + ', ' + pins[i][0].toFixed(5),
                lon: pins[i][0],
                lat: pins[i][1],
              }
            : getField(f),
        )
        modal.close()
        plan(...places)
      },
      'mapChoice primary',
    )
    const inputs = fields.map((field, i) =>
      btn(
        '',
        () => {
          pickIndex = i
          refresh()
        },
        'mapChoice',
      ),
    )
    function refresh() {
      inputs.forEach((b, i) => {
        b.textContent =
          (i ? 'B · To  ' : 'A · From  ') +
          (changed.has(i)
            ? names[i] || pins[i][1].toFixed(5) + ', ' + pins[i][0].toFixed(5)
            : fields[i].value || 'Pick a point')
        b.setAttribute('aria-pressed', i === pickIndex)
      })
      caption.textContent = 'Tap to set ' + (pickIndex ? 'destination' : 'start') + ' · Drag to pan'
      use.disabled = fields.some((f, i) => !changed.has(i) && !f.value.trim())
    }
    row.append(...inputs, use)
    const search = el('form', '')
    search.className = 'mapFind'
    const address = el('input', '')
    address.id = 'atlasQuery'
    address.placeholder = 'Find a place, street address or coordinates…'
    address.setAttribute('aria-label', address.placeholder)
    const find = btn('Search', null, 'mapChoice')
    find.prepend(icon(Search))
    search.append(address, find)
    search.onsubmit = async (e) => {
      e.preventDefault()
      if (!address.value.trim()) return
      find.disabled = true
      caption.textContent = 'Finding place…'
      try {
        const [hit] = await api('search', { query: address.value })
        if (!hit) throw Error('Try a more specific location.')
        center = [hit.lon, hit.lat]
        zoom *= 2 ** 23 / canvas.geoView.scale
        canvas.pick(center, hit.name)
        address.value = ''
      } catch (e) {
        caption.textContent = e.message
      } finally {
        find.disabled = false
      }
    }
    content.append(row, search)
    canvas.pick = (lonLat, name) => {
      names[pickIndex] = name
      changed.add(pickIndex)
      pins[pickIndex] = lonLat
      pickIndex = 1 - pickIndex
      refresh()
      draw()
    }
    refresh()
  }
  function change(value) {
    zoom = Math.min(262144, Math.max(0.00001, value))
    if (zoom === 1) center = undefined
    else if (!center && trip) center = trip.track.point(trip.at)
    draw()
  }
  for (const [title, symbol, fn] of [
    ['Zoom out', Minus, () => change(zoom / 2)],
    ['Zoom in', Plus, () => change(zoom * 2)],
    ['Fit route', Locate, () => change(1)],
  ]) {
    const b = btn('', fn, 'circle small')
    b.title = title
    b.setAttribute('aria-label', title)
    b.append(icon(symbol))
    actions.append(b)
  }
  content.append(canvas, actions)
  let pan
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    pan = { x: e.clientX, y: e.clientY, ...canvas.geoView }
  }
  canvas.onpointermove = (e) => {
    if (!pan?.unproject) return
    center = pan.unproject(pan.x - e.clientX, pan.y - e.clientY)
    draw()
  }
  canvas.onpointerup = (e) => {
    if (canvas.pick && pan?.unproject && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 5) {
      const r = canvas.getBoundingClientRect()
      const point = pan.unproject(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2)
      if (Math.abs(point[1]) <= 85) canvas.pick(point)
    }
    pan = null
  }
  canvas.onpointercancel = () => {
    pan = null
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    change(zoom * (e.deltaY > 0 ? 0.8 : 1.25))
  }
  draw()
}
$('#overview').onclick = $('#mini').onclick = () => largeMap()
$('#pinPicker').onclick = () => largeMap(0)
$('#credit').onclick = () => {
  popup('Map data & credits')
  content.innerHTML = `<p>Map: <a href="https://opencities.dev">OpenCities</a>, © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, data under the <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>. <a href="/cities/credits.html">All local data sources and downloads</a>.</p>
  <p>Road atlas by Byway with <a href="https://openfreemap.org">OpenFreeMap</a>, © <a href="https://openmaptiles.org/">OpenMapTiles</a> and OpenStreetMap. Place search by <a href="https://nominatim.org/">Nominatim</a>. Routing by <a href="https://project-osrm.org/">OSRM</a>.</p>
  <p><a href="/signs/cities/sources.html">Sign records</a> from Seattle DOT, SFMTA, SF Public Works and OpenStreetMap. Street and highway panels are reconstructions. Signal timing and pole geometry are simulated. <a href="https://mutcd.fhwa.dot.gov/kno_11th_Editionr1.htm">US sign design reference</a>.</p>
  <p><a href="/landmarks/credits.html">San Francisco landmarks</a> include the St. Francis Hotel on Powell Street and the Dewey Monument at Union Square. <a href="/tracks/sources.html">Street railways</a> follow mapped track geometry.</p>
  <p><a href="/storefronts/credits.html">Restaurant photography</a> and <a href="/brands/index.json">brand records</a> are matched by exact map IDs. The views can show historic signs. Other shopfronts are interpretations.</p>
  <p>© OpenStreetMap contributors, <a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a>. Buildings under ODbL 1.0. Places include CDLA Permissive 2.0, CC0 and Apache 2.0 data. Copyright 2024 Foursquare Labs, Inc. All rights reserved. Available under <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache 2.0</a>. Foursquare data was transformed to the Overture schema.</p>
  <p><a href="https://registry.opendata.aws/dataforgood-fb-forests/">High Resolution Canopy Height Maps</a> by Meta and WRI, 2024, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Source imagery for CHM © 2016 Maxar. Byway estimates tree placement and height. Licensed street imagery, when enabled, © Cyclomedia.</p>
  <p><a href="/businesses/sources.html">Business and address records</a> are matched to footprints. Graphics, exact entrances, traffic and signal phases are simulated. The planner uses scenic illustrations.</p>
  <p><a href="/furniture/sources.html">Street furniture and postboxes</a> use OpenStreetMap coordinates. The models approximate their appearance.</p>
  <p>Terrain from OpenCities, USGS 3DEP and <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Mapzen Terrain Tiles</a>. Roads follow OSRM paths. Deck elevations, lanes and road widths without measured data are approximate. <a href="/bridge/sources.json">Bay Bridge sources</a>.</p>
  <p><a href="/furniture/sources.html">Street furniture</a> uses mapped OpenStreetMap locations. Aerial ground cover uses <a href="https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer">USDA and USGS The National Map</a> and <a href="https://maps.eox.at">EOxCloudless by EOX IT Services GmbH</a>, modified Copernicus Sentinel data 2016, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
  <p><a href="/survey/sources.html">PLATEAU</a> textured models use open MLIT and municipal surveys. Byway adapts placement and lighting. Photographs on demand from <a href="https://panoramax.xyz">Panoramax</a> show a nearby capture, which may be on another street. Billboard sites use public map data. <a href="/campaigns/sources.html">Brand artwork and advertising</a> are illustrative placements. <a href="/vehicle/credits.html">Touring car</a> by Eric Chadwick and Darmstadt Graphics Group under CC BY 4.0.</p>
  <p>The native Mac drive uses <a href="https://godotengine.org/license/">Godot 4.8</a> with Metal. The browser runs the audio guide. Distance, route geometry and signs follow the same map sources.</p>
  <p><a href="/geography/credits.html">Building photographs and credits</a> · <a href="/facade.html">Explore 3D façades</a>. Some walls use dated images. Shapes and depth are approximations. In Chartres, height records include adapted IGN BD TOPO® data (Licence Ouverte 2.0).</p>
  <p>Road regions from <a href="https://www.naturalearthdata.com/">Natural Earth</a> and the <a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html">US Census Bureau</a>. City names and locations adapted from <a href="https://www.geonames.org/">GeoNames</a> under CC BY 4.0. Climate zones adapted from <a href="https://www.gloh2o.org/koppen/">Beck et al. (2023)</a>, CC BY 4.0. Flags by <a href="/flags/LICENSE.txt">Panayiotis Lipiridis, MIT</a>. <a href="/vehicle/plates.html">Simulated license plates and reference designs</a>.</p>
  <p>Sky, asphalt and vegetation textures from <a href="https://polyhaven.com">Poly Haven</a> (CC0). RoadLore cast audio uses synthesized ElevenLabs voices. Other stories can use local Kokoro voices. Select a chapter during a drive for its sources. Custom guides draw on <a href="https://en.wikipedia.org/">Wikipedia</a>, <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.</p>`
  content.querySelectorAll('a').forEach((a) => {
    a.target = '_blank'
    a.rel = 'noopener'
  })
}
function changeTopic(value) {
  $('#topic').value = topic = prefs.topic = value
  config.then(guideLabel)
  save()
  if (trip) loadGuide()
}
$('#castDetails').onclick = () => {
  popup('RoadLore on Byway')
  const voices = btn(
    'Cast voices',
    () => {
      popup('Cast voices')
      castPicker({
        modal,
        content,
        el,
        btn,
        onChange(enabled) {
          if (enabled) {
            prefs.narrator = 'crew'
            changeTopic(topic === 'off' ? 'history' : topic)
          } else config.then(guideLabel)
          notice(enabled ? 'Your RoadLore voices are ready in this tab.' : 'Original cast restored.')
        },
      })
    },
    'voiceSetup',
  )
  voices.append(el('small', hasCustomCast() ? 'Edit your crew' : 'ElevenLabs'), icon(ChevronRight))
  content.append(voices)
  content.append(
    el(
      'p',
      'Three friends take turns telling stories about the places along your route. Chris joins them early in the drive.',
    ),
  )
  for (const [id, member] of Object.entries(cast)) {
    const head = el('h3', member.name)
    head.dataset.speaker = id
    const bio = {
      deez: 'He left the family pistachio orchard to cook on food trucks across three continents. Ask about the courthouse bet and he’ll tell you he won. Technically.',
      amanda:
        'A former wedding planner turned landscape painter. Her last great love was a volcanologist. She still prefers what comes after the eruption.',
      harold:
        'Navy quartermaster, then twenty years hauling freight. Give Harold a harbor and he’ll tell you how a town pays its bills.',
      guest_peacock:
        'A retired nightclub bouncer from Astoria, Queens. He teaches ballroom dancing and claims he’s driven every road in the country twice. At night.',
    }
    content.append(head, el('p', bio[id]))
  }
  const change = btn('Choose narrator', () => $('#settings').click(), 'go')
  content.append(change)
}
window.addEventListener('byway-cast-expired', () => {
  config.then(guideLabel)
  notice('Your voice session ended. Reconnect in Audio guide → Cast voices.', 6000)
})
$('#topic').value = topic
$('#topic').onchange = (e) => changeTopic(e.target.value)
$('#settings').onclick = async () => {
  const { elevenLabs, elevenCached, narrator, castLive } = await config
  popup('Settings')
  content.append($('#prefs').content.cloneNode(true))
  $('#setClock').textContent = formatClock(
    trip?.hour ?? departureHour($('#scenery').value === 'metal' ? 16.45 : 16.75),
  )
  $('#setClock').onclick = timeControls
  $('#units').value = prefs.metric == null ? 'auto' : prefs.metric ? 'km' : 'mi'
  $('#units').onchange = (e) => {
    prefs.metric = e.target.value === 'auto' ? undefined : e.target.value === 'km'
    save()
    stats()
    if (trip) hud()
  }
  $('#guidePref').innerHTML = $('#topic').innerHTML
  $('#guidePref').value = topic
  $('#guidePref').onchange = (e) => changeTopic(e.target.value)
  $('#ambient').value = prefs.ambient ?? 40
  $('#ambient').oninput = (e) => {
    prefs.ambient = Number(e.target.value)
    save()
    audio.volume(prefs.ambient)
  }
  $('#narrator option[value=eleven]').disabled = !elevenLabs
  if (narrator) $('#narrator option[value=eleven]').textContent = 'ElevenLabs · ' + narrator
  $('#narrator').value = crewMode() ? 'crew' : elevenLabs && prefs.eleven ? 'eleven' : 'standard'
  function voiceNote() {
    $('#voiceNote').textContent = crewMode()
      ? 'Deez, Amanda and Harold share the ride, with Chris Peacock as their guest. ' +
        (hasCustomCast()
          ? 'Your cast uses ElevenLabs credits for every uncached line in this tab.'
          : castLive
            ? 'New stories and answers use ElevenLabs credits. The recorded conversations replay free.'
            : 'Recorded conversations use ElevenLabs. New stories use local voices when the cast is unavailable.')
      : prefs.eleven && elevenLabs
        ? elevenCached
          ? 'Plays saved chapters only.'
          : 'Each new ElevenLabs chapter uses credits. Saved chapters replay locally.'
        : 'Kokoro uses the same local narrator for each chapter. The first custom drive downloads a verified 92 MB model.'
  }
  voiceNote()
  $('#narrator').onchange = (e) => {
    prefs.narrator = e.target.value
    prefs.eleven = e.target.value === 'eleven'
    voiceNote()
    config.then(guideLabel)
    save()
    if (trip) loadGuide()
  }
  const metal = $('#scenery').value === 'metal'
  if (metal) {
    for (const option of $('#camera').options)
      if (+option.value > 1) option.hidden = option.disabled = true
    const resolutions = {
      6: 'Ultra · 1080p',
      5: 'Cinematic · 900p',
      4: 'Balanced · 810p',
      0: 'Performance · 720p',
    }
    for (const option of $('#graphics').options) option.textContent = resolutions[option.value]
  }
  $('#graphics').value = prefs.stage ?? 6
  $('#graphics').onchange = (e) => {
    prefs.stage = Number(e.target.value)
    save()
    if (trip) notice('Graphics will change on your next drive.')
  }
  const playback = !!trip?.playback
  const recorded = playback || (route?.camera && !['metal', 'simulation'].includes($('#scenery').value))
  const updateSurface = () => {
    $('#pavement').disabled = !!recorded || weather === 'ice'
    $('#pavement').value = weather === 'ice' ? 'ice' : (prefs.moisture ?? 0.8)
  }
  $('#weather').value = weather
  $('#weather').onchange = (e) => {
    weather = prefs.weather = e.target.value
    save()
    updateSurface()
    trip?.world.setWeather?.(weather)
    if (trip && !playback) audio.setWeather(weather)
    if (route) updateSceneLabel()
  }
  updateSurface()
  $('#pavement').onchange = (e) => {
    prefs.moisture = +e.target.value
    save()
    trip?.world.roadMoisture(prefs.moisture)
  }
  $('#weather').disabled = !!recorded
  for (const id of ['camera', 'setClock', 'graphics']) $('#' + id).disabled = playback
  $('#camera').value = metal && camera > 1 ? 1 : camera
  $('#camera').onchange = (e) => setCamera(Number(e.target.value))
}
function setCamera(n) {
  if (trip?.playback) return
  camera = prefs.camera = n
  save()
  if (trip) {
    resetAngle()
    trip.world.lookAt?.(null)
    $('#returnView').hidden = true
    trip.world.render(trip.at, camera)
  }
}
$('#view').onclick = () => {
  if (trip?.playback) {
    if (trip.playback.neural) {
      resetAngle()
      notice(trip.playback.cycle(), 1300)
    }
    return
  }
  const order = [1, 3, 0, 2]
  setCamera(order[(order.indexOf(camera) + 1) % order.length])
  notice(['Driver', 'Chase', 'Aerial', 'Hood'][camera], 1300)
}
$('#full').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    notice('Full screen is unavailable in this browser.')
  }
}
document.onfullscreenchange = () => {
  const b = $('#full')
  b.title = document.fullscreenElement ? 'Exit full screen' : 'Full screen'
  b.setAttribute('aria-label', b.title)
  b.replaceChildren(icon(document.fullscreenElement ? Minimize : Maximize))
}
$('#sound').onclick = () => {
  muted = !muted
  const b = $('#sound')
  b.title = muted ? 'Enable sound' : 'Mute sound'
  b.setAttribute('aria-label', b.title)
  b.replaceChildren(icon(muted ? VolumeX : Volume2))
  audio.mute(muted)
}
const query = new URLSearchParams(location.search)
const linkedDrive = query.get('drive')
// Show the selected road while the local catalog and itinerary load.
const linkedPoster = presets.find((item) => item.id === linkedDrive)?.picture
if (linkedPoster) {
  const landscape = $('#landscape')
  landscape.style.transition = 'none'
  landscape.style.backgroundImage = 'url("/' + linkedPoster + '.webp")'
  requestAnimationFrame(() => requestAnimationFrame(() => landscape.style.removeProperty('transition')))
}
// A shared time belongs to this drive. A manual change takes priority
// and only that action updates the saved clock.
const requestedHour = query.get('hour')
let linkedHour =
  requestedHour?.trim() && Number(requestedHour) >= 0 && Number(requestedHour) < 24
    ? Number(requestedHour)
    : undefined
function departureHour(defaultTime) {
  return (route?.corridor === linkedDrive ? linkedHour : undefined) ?? prefs.hour ?? defaultTime
}
// A shared storm link affects this session until the driver changes weather.
let weather = (query.get('weather') ?? prefs.weather) === 'ice' ? 'ice' : 'clear'
Promise.all([config, libraryReady]).then(([{ nativeMetal }]) => {
  if (routeId || dirty || trip) return
  const tourId = new URLSearchParams(location.hash.slice(1)).get('tour')
  if (/^[a-f0-9-]{36}$/.test(tourId)) {
    previousEndpoints = fields.map(getField)
    instruction.placeholder = 'Describe another drive to replace this preview.'
    return plan(undefined, undefined, null, undefined, { tourId })
  }
  const pins = [query.get('from'), query.get('to')]
  if (!linkedDrive && pins.every((p) => p && /^-?\d{1,2}(?:\.\d+)?,\s*-?\d{1,3}(?:\.\d+)?$/.test(p)))
    return plan(...pins, null, query.get('view'))
  const index = presets.findIndex((p) => p.id === linkedDrive)
  if (index !== -1) return choose(index, query.get('depart') === 'home' ? 'home' : undefined)
  const selected = linkedDrive
    ? [...cameraDrives, ...scans()].find((c) => c.id === linkedDrive)
    : !nativeMetal &&
      (cameraDrives.find((c) => c.id === 'union-square') || cameraDrives.find((c) => c.neural))
  if (selected) selectDrive(selected)
  else choose(nativeMetal ? 0 : 1)
})

function guideFor(route, track, topic) {
  const preset = presets.find((p) => p.id === route.preset)
  const n = Math.min(7, Math.max(2, Math.ceil(route.distance / 8500)))
  const points = Array.from({ length: n }, (_, i) => {
    const at = (i / (n - 1)) * 0.92
    return { at, point: track.point(route.distance * at) }
  })
  return api('guide', {
    tourId: route.tourId,
    id: preset?.id,
    reverse: preset?.from === route.to.name,
    topic,
    points,
  })
}

async function loadGuide() {
  const id = ++guideId
  crew?.stop()
  crew = undefined
  narration = null
  trip?.questions?.reset()
  audio.cancel()
  $('#story').hidden = true
  if (!trip || topic === 'off') return
  $('#nextStory').hidden = $('#who').hidden = !crewMode()
  if (crewMode()) {
    crew = new CrewPlayer({
      request: castRequest,
      audio,
      route,
      track: trip.track,
      clock: trip.playback && !trip.playback.scan ? videoClock(route.camera, route.distance) : undefined,
      topic,
      notice,
      onLine(story, line) {
        if (!trip || id !== guideId) return
        $('#story').hidden = false
        $('#who').textContent = line.name
        $('#who').dataset.speaker = line.speaker
        $('#reader span').textContent = story.title
      },
    })
    chapterAt()
    return
  }
  try {
    const chapters = await guideFor(route, trip.track, topic)
    if (id !== guideId || !trip) return
    if (!chapters.length) {
      notice('No nearby guide entries available for this drive.')
      return
    }
    narration = { chapters }
    chapterAt()
  } catch {
    if (id === guideId) notice('Audio guide unavailable for this route.')
  }
}
function chapterAt() {
  trip?.questions?.update()
  if (crew && trip) return crew.update(trip.at, paused, trip.rate, trip.velocity)
  if (!narration) return
  const chapter = narration.chapters.findLast((s) => s.at <= trip.at / route.distance)
  if (narration.current === chapter) return
  narration.current = chapter
  $('#story').hidden = !chapter
  if (chapter) $('#reader span').textContent = chapter.title
  audio.read(chapter, prefs.eleven)
}
$('#nextStory').onclick = () => {
  if (paused) pause(false)
  crew?.skip()
}
$('#replay').onclick = () => {
  if (paused) pause(false)
  if (crew) return crew.replay()
  audio.read(narration?.current, prefs.eleven)
}
$('#reader').onclick = () => {
  const c = crew?.current?.story || narration?.current
  if (!c) return
  popup(c.title)
  if (crew) {
    const more = btn(
      'Tell me more',
      () => {
        modal.close()
        crew?.skip(true)
        pause(false)
      },
      'go',
    )
    content.append(more)
    for (const line of c.lines) {
      const name = el('strong', line.short)
      name.dataset.speaker = line.speaker
      const turn = el('p', '')
      turn.append(name, document.createTextNode('   ' + line.text))
      content.append(turn)
    }
    content.append(
      el(
        'small',
        c.kind === 'written'
          ? 'AI commentary with a source excerpt'
          : c.kind === 'source'
            ? 'Source excerpt'
            : c.kind === 'interlude'
              ? 'A story for the open road'
              : 'RoadLore cast conversation',
      ),
    )
  } else content.append(el('p', c.text))
  if (c.wiki)
    content.append(
      el(
        'p',
        'Excerpt adapted from Wikipedia contributors under CC BY-SA 4.0. Nearby articles vary by location and topic.',
      ),
    )
  for (const url of c.sources) {
    const a = el('a', new URL(url).hostname.replace(/^www\./, '') + ' ↗')
    a.href = url
    a.target = '_blank'
    a.rel = 'noopener'
    const p = el('p', '')
    p.append(a)
    content.append(p)
  }
  if (crew) return
  const jump = el('div', '')
  jump.className = 'row'
  jump.textContent = 'Jump to chapter'
  const select = el('select', '')
  select.setAttribute('aria-label', 'Jump to chapter')
  narration.chapters.forEach((item, i) => {
    select.append(new Option(item.title, i, false, item === c))
  })
  select.onchange = () => {
    modal.close()
    seek(narration.chapters[select.value].at + 1e-7)
  }
  jump.append(select)
  content.append(jump)
}
function speed() {
  const base = route.distance / route.duration
  const name = roadAt(route, trip.at)
  const cruising = /^(I-|A\d|M\d|US-|CA-)/.test(name) ? Math.max(20, base) : Math.min(14, base)
  const limit = trip.world.signs.limit(trip.at)
  const cap = limit ? limit.limit * (limit.unit === 'mph' ? 0.44704 : 1 / 3.6) : Infinity
  const delta = ((trip.track.bearing(trip.at + 21) - trip.track.bearing(trip.at) + 540) % 360) - 180
  return Math.max(3, Math.min(cap, cruising) / (1 + Math.abs(delta) * 0.019))
}
function formatClock(hour) {
  const mins = Math.floor(hour * 60 + 0.0001) % 1440
  return (
    (Math.floor(mins / 60) % 12 || 12) +
    ':' +
    String(mins % 60).padStart(2, '0') +
    ' ' +
    (mins >= 720 ? 'PM' : 'AM')
  )
}
function timeControls() {
  popup('Time of day')
  content.append($('#timeControls').content.cloneNode(true))
  const slider = $('#hour'),
    cycle = $('#cycle')
  const setHour = (h, saveValue = true) => {
    slider.value = Math.round(h * 60)
    $('#hourText').textContent = formatClock(h)
    if (!saveValue) return
    linkedHour = undefined
    prefs.hour = h
    save()
    if (trip) {
      trip.hour = h
      trip.world.setTime(h)
      trip.world.render(trip.at, camera)
      hud()
    }
  }
  setHour(trip?.hour ?? departureHour($('#scenery').value === 'metal' ? 16.45 : 16.75), false)
  slider.oninput = () => setHour(+slider.value / 60)
  for (const [name, t] of [
    ['Dawn', 6.1],
    ['Noon', 12],
    ['Sunset', 17.7],
    ['Night', 22],
  ])
    $('#times').append(btn(name, () => setHour(t), 'mapChoice'))
  cycle.value = prefs.cycle ?? 48
  cycle.onchange = () => {
    prefs.cycle = +cycle.value
    save()
  }
}
$('#clock').onclick = timeControls
function sourceLink(text, url) {
  const local = url === '/geography/credits.html' || /^\/facade\.html\?wall=[a-z0-9-]+$/.test(url)
  if (!local && !url?.startsWith('https://')) return
  const link = el('a', text + ' ↗')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener'
  content.append(link)
}
async function streetLens(place) {
  if (!trip) return
  const [lon, lat] = place?.location || trip.track.point(trip.at)
  const heading = trip.track.bearing(trip.at)
  const title = place?.name || roadAt(route, trip.at)
  popup('Street photos', true)
  const root = el('div', '')
  content.append(root)
  try {
    const { openStreetPhoto } = await import('./street-photos.js')
    if (!root.isConnected) return
    await openStreetPhoto(root, { lat, lon, title, heading, faceSite: !!place })
  } catch {
    root.textContent = 'No street photos available here.'
  }
}
$('#streetLens').onclick = () => streetLens()
$('#nearby').onclick = () => {
  popup('Along the street')
  content.append(
    el(
      'p',
      'Places near this stretch of road. Shop positions are estimated along the mapped building wall.',
    ),
  )
  const sites = trip.world
    .nearby()
    .sort(
      (a, b) =>
        Number(!!b.photo) - Number(!!a.photo) ||
        Number(b.viewable) - Number(a.viewable) ||
        Number(!!b.logo) - Number(!!a.logo) ||
        a.distance - b.distance,
    )
  for (const place of sites.slice(0, 12)) {
    const row = el('div', place.name || place.address)
    row.className = 'row'
    const dist = useMetric()
      ? Math.round(place.distance) + ' m'
      : Math.round(place.distance * 3.28084) + ' ft'
    row.append(el('small', dist + ' · ' + (place.right ? 'Right' : 'Left')))
    content.append(row)
    const address = place.address || place.buildingAddress
    if (address && place.name)
      content.append(
        el(
          'p',
          (place.addressSource === 'business'
            ? ''
            : place.addressSource === 'number'
              ? 'Building number · '
              : 'Building · ') + address,
        ),
      )
    if (place.photo || place.logo) {
      const item = place.photo || place.logo
      const figure = el('figure', '')
      figure.className = 'restaurantPhoto'
      const img = new Image()
      img.src = item.image
      img.alt = item.name
      const caption = el(
        'figcaption',
        [
          place.photo?.signOnly
            ? 'Photographed sign'
            : place.photo
              ? 'Photographed exterior'
              : 'Brand mark',
          item.date,
          item.author,
          item.license,
        ]
          .filter(Boolean)
          .join(' · '),
      )
      figure.append(img, caption)
      content.append(figure)
      sourceLink(place.photo ? 'Photo source' : 'Mark source', item.url)
      sourceLink('License', item.licenseUrl)
    } else if (place.facade)
      content.append(
        el(
          'small',
          'Street photograph © Cyclomedia · ' +
            place.facade.date.slice(0, 10) +
            ' · Tenant shown by map listing. ',
        ),
      )
    else if (place.name) content.append(el('small', 'Reconstructed storefront · '))
    if ((place.photo || place.logo) && place.viewable) {
      const look = btn(
        'View storefront in 3D',
        () => {
          resume = false
          modal.close()
          trip.world.lookAt(place)
          trip.world.render(trip.at, camera)
          hud()
          $('#returnView').hidden = false
        },
        'mapChoice',
      )
      content.append(look)
    }
    if (place.hours) content.append(el('p', 'Listed hours · ' + place.hours))
    if (place.sourceDate)
      content.append(
        el(
          'small',
          (place.id?.startsWith('overture:') ? 'Map release · ' : 'Map record · ') +
            place.sourceDate +
            ' ',
        ),
      )
    sourceLink(place.source || 'OpenStreetMap', place.url)
    if (place.photoUrl) sourceLink('Photo linked by OpenStreetMap', place.photoUrl)
    if (place.location)
      content.append(btn('Nearby street photos', () => streetLens(place), 'streetLink'))
    if (place.buildingUrl && place.buildingUrl !== place.url) sourceLink('Building', place.buildingUrl)
  }
}
$('#elevation').onclick = () => {
  if (trip.playback) {
    const source = route.camera
    popup(
      trip.playback.neural
        ? 'NVIDIA InstantNuRec'
        : source.kind === 'recorded'
          ? 'Recorded drive'
          : 'Rendered film',
    )
    if (trip.playback.scan) {
      content.append(
        el(
          'p',
          'This street section is drawn from ' +
            source.scan.count.toLocaleString() +
            ' 3D Gaussians. Drag to change the camera position, or press C to zoom. Motion is slowed for inspection. Thin wires, moving objects and surfaces outside the source views may be incomplete.',
        ),
      )
      sourceLink('NVIDIA model', 'https://huggingface.co/nvidia/instant-nurec')
    } else if (trip.playback.neural) {
      content.append(
        el(
          'p',
          'A moving 3D surface built from camera images and estimated depth. The touring car is simulated. The road, signs and other traffic come from the original drive.',
        ),
      )
      content.append(
        el(
          'p',
          'Drag to shift your viewpoint. Use the camera control or press C to switch between chase, driver and depth views.',
        ),
      )
      sourceLink('NVIDIA model', 'https://huggingface.co/nvidia/instant-nurec')
    }
    content.append(el('h3', source.title))
    if (!trip.playback.scan) content.append(el('p', source.description))
    content.append(el('p', source.attribution))
    sourceLink('Source', source.sourceUrl)
    const [x, y] = trip.track.point(trip.at)
    sourceLink('OpenStreetMap', 'https://www.openstreetmap.org/#map=18/' + y + '/' + x)
    return
  }
  const p = trip.world.driver
  if (!p) return
  popup('Road details')
  const [lon, lat] = trip.track.point(trip.at)
  content.append(el('p', roadAt(route, trip.at) + ' · ' + lat.toFixed(5) + ', ' + lon.toFixed(5)))
  content.append(
    el(
      'p',
      p.elevationKnown
        ? $('#elevation span').textContent + ' · Estimated road elevation and grade'
        : 'Elevation measurements unavailable for this stretch.',
    ),
  )
  const detail = sceneSummary(trip.world.scenery)
  if (detail) content.append(el('h3', 'Nearby map data'), el('p', detail))
  const source = p.row
  content.append(
    el(
      'p',
      [
        source?.name,
        source?.ref,
        source?.surface,
        source?.lanes ? source.lanes + ' lanes' : null,
        source?.bridge ? 'Bridge' : null,
        source?.tunnel ? 'Tunnel' : null,
        source?.oneway ? 'One way' : null,
      ]
        .filter(Boolean)
        .join(' · ') || 'OpenStreetMap route geometry',
    ),
  )
  content.append(
    el(
      'p',
      'The drive follows the routed centerline. Widths, heights and details without a recorded measurement are estimated.',
    ),
  )
  sourceLink(
    'View road on OpenStreetMap',
    source?.sources?.[0] ||
      'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=18/' + lat + '/' + lon,
  )
  const atlas = trip.world.nearbyBuildings?.() || []
  if (atlas.length) {
    content.append(el('h3', 'Buildings from photographs'))
    for (const b of atlas) {
      content.append(el('p', b.name + ' · ' + localDistance(b.distance)))
      sourceLink('Building footprint', b.osm)
      for (const id of b.facades || []) {
        const label =
          b.facades.length > 1 ? 'Inspect 3D façade · ' + id.replaceAll('-', ' ') : 'Inspect 3D façade'
        sourceLink(label, '/facade.html?wall=' + encodeURIComponent(id))
      }
      for (const photo of b.photos) {
        sourceLink(photo.author + ' · ' + photo.date, photo.url)
        sourceLink(photo.license, photo.licenseUrl)
      }
    }
    sourceLink('Building sources and methods', '/geography/credits.html')
  }
  const other = trip.world.opposingWays || []
  if (other.length) {
    content.append(
      el('h3', 'Opposite carriageway'),
      el(
        'p',
        'The opposite lanes follow separately mapped one-way roads. Traffic, lane widths and unmeasured grades are simulated.',
      ),
    )
    for (const id of other.slice(0, 6))
      sourceLink('OpenStreetMap way ' + id, 'https://www.openstreetmap.org/way/' + id)
  }
  if (trip.world.surveyCredits.length) content.append(el('p', trip.world.surveyCredits.join(' · ')))
  const features = [
    ...trip.world.signs.roadsideDetails(trip.at),
    ...trip.world.signs.crossingPaint(trip.at - 20, trip.at + 160),
  ]
  if (features.length) content.append(el('h3', 'Roadside features'))
  for (const s of features.slice(0, 14)) {
    const title =
      s.type === 'advertising'
        ? (s.campaign?.name || 'Advertising') + ' · ' + s.kind
        : s.type === 'crossing'
          ? 'Marked crossing'
          : [
              s.exit ? 'Exit ' + s.exit : s.ref || s.kind || s.type,
              s.dest?.replaceAll(';', ' · '),
              s.advance,
            ]
              .filter(Boolean)
              .join(' · ')
    if (s.type === 'distanceBoard') {
      content.append(el('p', s.lines.map((l) => l.name + ' ' + l.value + ' ' + l.unit).join(' · ')))
      const derived = s.evidence === 'route-estimate'
      content.append(
        el(
          'small',
          derived
            ? 'Estimated along this drive to the point nearest each mapped city or town. Locations and distances are simulated. '
            : s.evidence === 'redwood-photo'
              ? 'The historic Alton photograph supports the Fortuna distance. The other lines are indistinct and omitted. Position is estimated. '
              : 'Recorded destination distances. ',
        ),
      )
      for (const url of s.sources || [])
        sourceLink(
          url.includes('openstreetmap.org')
            ? 'Map reference'
            : derived
              ? 'GeoNames'
              : s.evidence === 'redwood-photo'
                ? 'Reference photograph'
                : 'Sign record',
          url,
        )
      continue
    }
    content.append(el('p', title))
    if (s.campaign) {
      const ad = s.campaign
      content.append(el('small', ad.caption))
      if (ad.illustrative) sourceLink(ad.name, ad.source)
      else {
        sourceLink('Photo by ' + ad.author, ad.source)
        sourceLink(ad.license, ad.licenseUrl)
        sourceLink('Brand mark', ad.logoSource)
      }
    } else if (s.evidence === 'routing')
      content.append(
        el('small', 'Exit from OSRM route directions. Layout and placement are estimated. '),
      )
    else if (s.evidence === 'tile-junction')
      content.append(el('small', 'Junction from OpenFreeMap. Layout and placement are estimated. '))
    else if (s.evidence === 'advance')
      content.append(el('small', 'Distance calculated along the road. '))
    else if (s.evidence === 'redwood-photo')
      content.append(
        el(
          'small',
          s.redwood === 'leggett'
            ? 'The lettering follows a historical photograph. The left arrow follows the northbound approach to SR 1. Placement is estimated. '
            : 'The paired panels follow a historical photograph. Placement is estimated. ',
        ),
      )
    for (const src of s.sources || [])
      sourceLink(
        src.startsWith('https://dot.ca.gov/')
          ? 'Caltrans exit directory'
          : src.startsWith('https://commons.wikimedia.org/')
            ? 'Reference photograph'
            : 'Map record',
        src,
      )
  }
}
async function roadsideData(t) {
  if (route?.border?.mode === 'historical') return
  if (!t || t.roadsidePending || performance.now() < (t.nextRoadside || 0)) return
  const { at } = t,
    current = t.roadside
  if (
    current &&
    at >= current.start &&
    (at < current.end - Math.min(4800, (current.end - current.start) * 0.45) ||
      current.end >= route.distance - 1)
  )
    return
  t.roadsidePending = true
  try {
    const response = await api('roadside', {
      tourId: route.tourId,
      scenicDrive: route.corridor,
      departure: route.departure,
      corridor: true,
      id: route.preset ?? route.episode,
      reverse: route.reverse,
      from: route.from,
      to: route.to,
      at,
    })
    if (trip !== t && !(t.preparing && t.id === routeId)) return
    t.roadside = Array.isArray(response)
      ? { start: 0, end: route.distance, rows: response }
      : { start: 0, end: route.distance, ...response }
    if (t.roadside.objects) t.world.streetObjects(t.roadside.objects)
    if (t.roadside.highways) t.world.highways(t.roadside.highways)
    t.world.signs.roadside(t.roadside.rows)
    if (t.roadside.restaurants) t.world.restaurants(t.roadside.restaurants)
  } catch {
    t.nextRoadside = performance.now() + 12000
  } finally {
    t.roadsidePending = false
  }
}
async function roadData(t = trip) {
  if (route?.border?.mode === 'historical') return
  if (!t || t.pending || performance.now() < (t.retry ?? 0)) return
  const { at } = t
  const edge = t.coverage?.end
  if (
    t.coverage &&
    at >= t.coverage.start &&
    (at < edge - Math.min(4800, (edge - t.coverage.start) * 0.45) || edge >= route.distance - 1)
  )
    return
  t.pending = true
  try {
    const reply = await api('signs', {
      tourId: route.tourId,
      scenicDrive: route.corridor,
      departure: route.departure,
      id: route.preset ?? route.episode,
      reverse: route.reverse,
      from: route.from,
      to: route.to,
      at,
    })
    if (trip !== t && !(t.preparing && t.id === routeId)) return
    const coverage = Array.isArray(reply) ? { start: 0, end: route.distance, rows: reply } : reply
    t.coverage = coverage
    t.world.events(coverage.rows)
  } catch {
    t.retry = performance.now() + 8000
  } finally {
    t.pending = false
  }
}
function hud() {
  const { at } = trip
  trip.area?.update(at)
  if (!paused) {
    trip.arrivals?.update(at)
    trip.revealCar?.(at, crew, () =>
      notice(
        camera === 1
          ? 'Troutdale · 1974 Ford Gran Torino'
          : '1974 Ford Gran Torino · Switch to chase view to see it',
        5500,
      ),
    )
  }
  const frac = at / route.distance
  if (!trip.playback) {
    roadData()
    roadsideData(trip)
  }
  const p = trip.world.driver
  $('#clock span').textContent = formatClock(trip.hour)
  if (trip.world.licensed)
    $('#source').textContent =
      (trip.world.scenery?.city ? '· OpenCities ' : '') +
      (trip.world.scenery?.facades ? '· © Cyclomedia' : '· No licensed photos here')
  else if (trip.world.scenery) {
    const data = trip.world.scenery
    const names = [
      data.city ? 'OpenCities' : 'OpenStreetMap',
      data.release ? 'Overture Maps' : '',
      data.trees ? 'WRI & Meta' : '',
      data.partial ? 'Partial scenery' : '',
    ].filter(Boolean)
    $('#source').textContent = '· ' + names.join(' · ')
  }
  const dark = trip.hour < 6 || trip.hour >= 18
  if ($('#clock').dataset.dark !== String(dark)) {
    $('#clock').dataset.dark = dark
    $('#clock svg').replaceWith(icon(dark ? Moon : Sun))
  }
  if (p) {
    $('#elevation span').textContent = !p.elevationKnown
      ? 'Road details'
      : (useMetric() ? Math.round(p.y) + ' m' : Math.round(p.y * 3.28084) + ' ft') +
        ' · ' +
        (p.grade > 0 ? '+' : '') +
        (p.grade * 100).toFixed(1) +
        '%'
    const places = trip.world.nearby()
    const name =
      trip.world.focused?.name ||
      places.find((r) => r.photo && r.viewable)?.name ||
      places.find((r) => r.photo)?.name ||
      places.find((r) => r.name)?.name ||
      places[0]?.address
    $('#nearby').hidden = !name
    if (name) $('#nearby span').textContent = name
  }
  if (trip.playback) {
    $('#elevation span').textContent =
      (trip.playback.onSource
        ? 'Source camera'
        : trip.playback.scan
          ? '3D Gaussians'
          : trip.playback.neural
            ? 'InstantNuRec'
            : route.camera.kind === 'recorded'
              ? 'Recorded'
              : 'Rendered') +
      (route.camera.date ? ' · ' + route.camera.date.slice(0, 4) : '') +
      ' ↗'
    showSign(null)
  } else showSign(trip.world.signs.next(at))
  $('#currentRoad').textContent = frac >= 1 ? 'You’ve arrived' : roadAt(route, at)
  $('#towards').textContent = route.to.name
  const remaining = Math.max(0, route.distance - at)
  $('#elapsed').textContent = localDistance(at)
  $('#left').textContent = localDistance(remaining) + ' left'
  $('#seek').value = Math.round(frac * 10000)
  const kph = prefs.metric ?? driveUnits().unit === 'km/h'
  $('#speed strong').textContent = paused
    ? '0'
    : Math.round((trip.velocity ?? speed()) * (kph ? 3.6 : 2.23694))
  $('#speed small').textContent = kph ? 'KM/H' : 'MPH'
  draw()
  chapterAt()
}
$('#returnView').onclick = () => {
  trip.world.lookAt?.(null)
  trip.world.render(trip.at, camera)
  hud()
  $('#returnView').hidden = true
}
function pause(value) {
  if (!trip) return
  if (!value && trip.at >= route.distance) {
    if (narration) narration.current = null
    seek(0)
  }
  if (!value) trip.last = performance.now()
  if (!value) {
    trip.world.lookAt?.(null)
    $('#returnView').hidden = true
  }
  paused = value
  trip.playback?.play(!paused)
  audio.pause(value)
  const b = $('#play')
  b.title = value ? 'Play' : 'Pause'
  b.setAttribute('aria-label', b.title)
  b.replaceChildren(icon(value ? Play : Pause))
  hud()
}
function seek(frac) {
  if (!trip) return
  trip.world.lookAt?.(null)
  $('#returnView').hidden = true
  trip.questions?.reset()
  trip.at = Math.max(0, Math.min(frac, 1)) * route.distance
  trip.arrivals?.update(trip.at, true)
  crew?.seek(trip.at)
  if (crew) $('#story').hidden = true
  if (trip.playback) {
    trip.playback.seek(trip.at)
    trip.velocity = trip.playback.sample().velocity
  } else {
    trip.world.signs.motion.reset()
    trip.velocity = speed()
  }
  trip.world.render(trip.at, camera)
  hud()
}
// Drag on the road to look around. Hold the angle on pause, and ease
// back to the selected view on release while driving.
let dragAngle
function resetAngle() {
  dragAngle = undefined
  if (trip) {
    trip.pan = trip.tilt = 0
    trip.world.turn?.(0, 0)
  }
}
document.addEventListener('pointerdown', (e) => {
  if (
    !trip ||
    (trip.playback && !trip.playback.neural) ||
    modal.open ||
    trip.world.focused ||
    (camera === 2 && !trip.playback) ||
    e.button !== 0 ||
    e.target.closest('button,input,select,.glass,a')
  )
    return
  dragAngle = {
    pointer: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    pan: trip.pan || 0,
    tilt: trip.tilt || 0,
  }
  e.target.setPointerCapture(e.pointerId)
})
document.addEventListener('pointermove', (e) => {
  if (!trip || !dragAngle || dragAngle.pointer !== e.pointerId) return
  const max = camera === 1 ? 0.96 : camera === 3 ? 1.2 : Math.PI
  const dx = (e.clientX - dragAngle.x) / innerWidth
  const dy = (e.clientY - dragAngle.y) / innerHeight
  trip.pan = Math.max(-max, Math.min(max, dragAngle.pan + dx * (camera === 1 ? 2.8 : 4.1)))
  trip.tilt = Math.max(-1.05, Math.min(1.8, dragAngle.tilt - dy * 4.2))
  trip.world.turn(trip.pan, trip.tilt)
})
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
  document.addEventListener(type, (e) => {
    if (dragAngle?.pointer === e.pointerId) dragAngle = undefined
  })
function frame(t) {
  if (!trip) return
  const dt = Math.min(0.05, (t - trip.last) / 1000)
  trip.last = t
  if (!paused) {
    if (!dragAngle && (trip.pan || trip.tilt)) {
      const k = Math.exp(-Math.max(0, dt) * 3.9)
      trip.pan *= k
      trip.tilt *= k
      if (Math.abs(trip.pan) + Math.abs(trip.tilt) < 0.001) resetAngle()
      else trip.world.turn(trip.pan, trip.tilt)
    }
  }
  if (!paused && trip.playback) {
    const sample = trip.playback.sample()
    trip.at = sample.at
    trip.velocity = sample.velocity
  } else if (!paused) {
    const elapsed = Math.max(0, dt) * trip.rate
    trip.elapsed = (trip.elapsed || 0) + elapsed
    const pose = trip.world.signs.motion.advance(trip.at, elapsed)
    trip.velocity = pose.velocity
    trip.at = pose.distanceM
    trip.world.setElapsed(trip.elapsed, trip.velocity)
    trip.hour = (trip.hour + (elapsed * (prefs.cycle ?? 48)) / 3600) % 24
    trip.world.setTime(trip.hour)
  }
  if (!paused || trip.world.dirty) {
    trip.world.render(trip.at, camera, trip.rate)
    if (paused) hud()
  }
  if (paused) trip.questions?.update()
  if (!paused && t - trip.update > 145) {
    hud()
    trip.update = t
  }
  if (!paused && trip.at >= route.distance) {
    if (recording) saveRecording()
    pause(true)
    notice('Arrived at ' + route.to.name + '. Press play to drive again.')
  }
  trip.frame = requestAnimationFrame(frame)
}
async function launchMetal(drive) {
  planning = true
  audio.start()
  audio.setWeather(weather)
  audio.pause(true)
  audio.volume(prefs.ambient ?? 40)
  popup('Godot · Metal')
  const state = el('strong', 'Preparing the road…')
  state.setAttribute('role', 'status')
  const playback = el('div', '')
  playback.className = 'nativePlayback'
  const rateLabel = el('label', 'Playback')
  const rateSelect = el('select', '')
  rateSelect.setAttribute('aria-label', 'Playback speed')
  for (let n = 1; n <= 12; n++) rateSelect.add(new Option(n / 4 + '×', String(n / 4)))
  rateSelect.value = '1'
  let setRate
  rateSelect.onchange = () => {
    setRate = Number(rateSelect.value)
  }
  rateLabel.append(rateSelect)
  playback.append(state, rateLabel)
  const bar = el('progress')
  bar.setAttribute('aria-label', 'Route progress')
  bar.max = drive.distance
  const road = el('p', drive.tourTitle || drive.from.name + ' → ' + drive.to.name)
  const sceneryNote = el('small', '')
  sceneryNote.hidden = true
  const help = el('p', 'A separate window will open on your Mac. Keep this tab open for audio.')
  const story = el('p', '')
  const transcript = el('p', '')
  const exit = btn('Cancel', () => modal.close(), 'go')
  let radio,
    lastAsk = 0,
    currentAt = 0,
    nativeViews = [],
    seekSerial = 0
  const controls = el('div', '')
  controls.className = 'castControls'
  controls.hidden = true
  const sources = el('div', '')
  sources.className = 'storySources'
  controls.append(
    btn('Replay', () => radio.replay()),
    btn('Tell me more', () => radio.skip(true)),
    btn('Next story', () => radio.skip()),
  )
  content.append(playback, bar, road, sceneryNote, help, story, transcript, sources, controls, exit)
  if (crewMode() && topic !== 'off') {
    radio = new CrewPlayer({
      request: castRequest,
      audio,
      route: drive,
      track: trackFor(drive),
      topic,
      notice: (message) => {
        if (!closed) transcript.textContent = message
      },
      onLine(bit, line) {
        if (closed) return
        controls.hidden = false
        const name = el('strong', line.name)
        name.dataset.speaker = line.speaker
        story.replaceChildren(name, document.createTextNode(' · ' + bit.title))
        transcript.textContent = line.text
        sources.replaceChildren()
        for (const url of bit.sources) {
          const link = el('a', new URL(url).hostname.replace(/^www\./, '') + ' ↗')
          link.href = url
          link.target = '_blank'
          link.rel = 'noopener'
          sources.append(link)
        }
        if (bit.wiki) sources.append(el('small', 'Adapted from Wikipedia contributors · CC BY-SA 4.0'))
      },
    })
  }

  const questionTrack = trackFor(drive)
  const revealCar = torinoCue(questionTrack)
  const area =
    drive.border?.mode !== 'historical' &&
    attachAreaGuide({
      parent: content,
      route: drive,
      track: questionTrack,
      api,
      units: localDistance,
      native: true,
    })
  if (area) content.insertBefore(content.querySelector('.areaNative'), help)
  let pendingWelcome
  const arrivalsHere = arrivals(drive, questionTrack, {
    announce: (event) => radio?.welcome(event),
    send: (event) => {
      pendingWelcome = { ...event, seekSerial }
    },
  })
  const questions = askPanel({
    tourId: drive.tourId,
    parent: content,
    audio,
    config,
    native: true,
    topic: () => (topic === 'off' ? 'history' : topic),
    liveCast: () => !!radio,
    read: () => ({ point: questionTrack.point(currentAt), views: nativeViews }),
    observe: (key) => {
      if (radio) radio.observed = key
    },
  })
  content.insertBefore(content.querySelector('.askDock'), story)
  let closed = false,
    id,
    timer,
    chapters,
    current
  function stop() {
    if (!id) return
    fetch('/api/native/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
      keepalive: true,
    }).catch(() => {})
    id = null
  }
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    planning = false
    window.removeEventListener('pagehide', close)
    area?.dispose?.()
    arrivalsHere.dispose()
    questions.dispose()
    radio?.stop()
    audio.stop()
    stop()
  }
  modal.addEventListener('close', close, { once: true })
  window.addEventListener('pagehide', close)
  function failed(error) {
    if (closed) return
    area?.dispose?.()
    arrivalsHere.dispose()
    questions.dispose()
    radio?.stop()
    audio.stop()
    stop()
    state.textContent = 'Drive unavailable'
    rateLabel.hidden = true
    help.textContent = error.message
    bar.hidden = true
    exit.textContent = 'Back to route'
  }
  async function poll() {
    try {
      const welcome = pendingWelcome
      pendingWelcome = undefined
      const requested = setRate
      setRate = undefined
      const status = await api('native/status', {
        id,
        setRate: requested,
        area: area ? area.badge() : null,
        welcome,
        speaker: questions.answer?.speaker ?? radio?.current?.line.speaker ?? null,
        answerTitle: questions.answer?.title?.slice(0, 175) ?? null,
      })
      if (closed) return
      if (status.state === 'error') throw Error(status.message)
      if (status.state === 'done') return modal.close()
      if (status.state !== 'preparing') {
        if (setRate == null && status.rateSerial === status.requestedRateSerial)
          rateSelect.value = String(status.rate)
        const at = status.distanceM
        currentAt = at
        if (area) area.update(at, false, status.paused)
        nativeViews = status.sights || []
        const jumped = status.seekSerial != null && status.seekSerial !== seekSerial
        if (jumped) {
          seekSerial = status.seekSerial
          questions.reset()
          radio?.seek(at)
        }
        arrivalsHere.update(at, jumped)
        if (!status.paused) revealCar(at, radio)
        questions.update()
        if (status.askSerial > lastAsk) {
          lastAsk = status.askSerial
          if (status.askedSeek === seekSerial)
            questions.quick({
              point: questionTrack.point(status.askedAt),
              views: status.askedSight ? [status.askedSight] : [],
            })
        }
        sceneryNote.textContent = sceneSummary(status.scenery)
        sceneryNote.hidden = !sceneryNote.textContent
        const waiting = status.state === 'buffering'
        state.textContent = waiting ? 'Loading the next stretch…' : status.paused ? 'Paused' : 'Driving'
        const metric = prefs.metric ?? !driveUnits(questionTrack.point(at)).miles
        road.textContent =
          roadAt(drive, at) +
          ' · ' +
          localDistance(at, metric) +
          ' of ' +
          localDistance(drive.distance, metric) +
          (status.preparedM > at
            ? ' · ' + localDistance(status.preparedM - at, metric) + ' ready ahead'
            : '')
        bar.value = at
        help.textContent =
          'Click the speed button or use ↑ and ↓ in the drive window. Space pauses, C changes cameras, L looks at a landmark in driver view, Q asks the crew and G opens the area guide.'
        exit.textContent = 'End drive'
        audio.pause(waiting || status.paused)
        if (radio) {
          radio.update(at, waiting || status.paused, status.rate, 12)
        }
        const chapter = chapters?.findLast((c) => c.at <= at / drive.distance)
        if (current !== chapter) {
          current = chapter
          story.textContent = chapter?.title || ''
          transcript.textContent = chapter?.text || ''
          audio.read(chapter, prefs.eleven, (message) => {
            if (!closed && current === chapter) story.textContent = message
          })
        }
      }
      timer = setTimeout(poll, 350)
    } catch (error) {
      failed(error)
    }
  }
  try {
    const job = await api('native/start', {
      tourId: drive.tourId,
      scenicDrive: drive.corridor,
      departure: drive.departure,
      from: drive.from,
      to: drive.to,
      hour: departureHour(16.45),
      cycle: prefs.cycle ?? 48,
      damp: prefs.moisture ?? 0.8,
      weather,
      start: departure()?.at ?? 0,
      camera: camera === 0 || departure()?.lookAt ? 'driver' : 'chase',
      quality: prefs.stage ?? 6,
      metric: prefs.metric,
    })
    id = job.id
    if (closed) return stop()
    if (!radio && topic !== 'off')
      guideFor(drive, trackFor(drive), topic)
        .then((rows) => {
          chapters = rows
          if (!rows.length) story.textContent = 'No nearby guide entries available.'
        })
        .catch(() => {
          story.textContent = 'Audio guide unavailable.'
        })
    poll()
  } catch (error) {
    failed(error)
  }
}

let signFace
async function start() {
  if (dirty) return requestMode ? previewRequest() : plan()
  if (!route || planning || trip) return
  if ($('#scenery').value === 'metal') return launchMetal(route)
  planning = true
  const id = routeId
  audio.start()
  const scan = $('#scenery').value === 'scan'
  const useDepth = $('#scenery').value === 'neural'
  const useFilm = route.camera && $('#scenery').value !== 'simulation'
  action('Preparing drive…', true)
  try {
    const track = trackFor(route)
    $('#source').textContent = ''
    const origin = departure()
    const preparing = { id, preparing: true, at: origin?.at ?? 0, track }
    let world
    if (useFilm) {
      world = scan
        ? await openScan($('#world'), route)
        : await openCamera(
            $('#world'),
            route,
            () => {
              if (trip?.id === id) {
                pause(true)
                notice('Playback interrupted. End the drive to switch to 3D.')
              }
            },
            useDepth,
          )
      preparing.world = preparing.playback = world
      preparing.velocity = world.sample().velocity
      $('#source').textContent =
        '· ' +
        route.camera.title +
        ' · ' +
        (world.scan
          ? 'NVIDIA InstantNuRec · 3D Gaussians'
          : world.neural
            ? 'NVIDIA InstantNuRec · depth reconstruction'
            : route.camera.kind === 'recorded'
              ? 'Recorded drive'
              : 'Rendered film')
    } else {
      const { makeWorld, face } = await import('./world')
      signFace = face
      world = makeWorld(
        $('#world'),
        route,
        track,
        (text) => ($('#source').textContent = '· ' + text),
        prefs.stage ?? 6,
        route.preset || route.episode ? null : { prefetch: true, photos: usePhotos },
      )
      // Fetch the way data concurrently with the map so lane counts and the
      // driving side are available before placing the driver in the first lane.
      preparing.world = world
      const roads = roadData(preparing)
      const panels = roadsideData(preparing)
      await Promise.all([
        world.prepare(preparing.at),
        Promise.race([
          Promise.all([roads, panels]),
          new Promise((resolve) => setTimeout(resolve, 9000)),
        ]),
      ])
    }
    preparing.preparing = false
    if (routeId !== id) {
      world.dispose()
      audio.stop()
      return
    }
    trip = Object.assign(preparing, {
      rate: 1,
      last: performance.now(),
      update: 0,
      hour: departureHour(16.75),
    })
    if (route.border?.mode !== 'historical')
      trip.area = attachAreaGuide({
        parent: $('#driving'),
        navigation: $('#navigation'),
        route,
        track,
        api,
        units: localDistance,
        world,
        pause,
        canEdit: !useFilm,
      })
    world.roadMoisture?.(prefs.moisture ?? 0.8)
    if (!useFilm) audio.setWeather(weather)
    world.setWeather?.(weather)
    world.setTime?.(trip.hour)
    $('#view').hidden = !!useFilm && !world.neural
    $('#view').title = world.scan
      ? 'Change scan zoom'
      : world.neural
        ? 'Chase, depth or driver view'
        : 'Change camera'
    $('#clock').hidden = !!useFilm
    $('#streetLens').hidden = false
    $('#nearby').hidden = true
    $('#record').disabled = !!world.licensed
    $('#record').title = world.licensed ? 'Recording unavailable with licensed imagery' : 'Record drive'
    $('#record').setAttribute('aria-label', $('#record').title)
    if (!$('#source').textContent) $('#source').textContent = '· Scenic simulation'
    $('#rate').textContent = '1×'
    document.body.classList.add('moving')
    $('main').hidden = true
    $('#driving').hidden = false
    $('#explore').hidden = true
    window.scrollTo(0, 0)
    audio.volume(prefs.ambient ?? 40)
    if (origin?.lookAt) camera = 0
    world.render(trip.at, camera)
    if (!useFilm) trip.revealCar = torinoCue(track)
    trip.arrivals = arrivals(route, track, { parent: $('#driving'), announce: (e) => crew?.welcome(e) })
    if (origin) trip.arrivals?.update(trip.at, true)
    trip.questions = askPanel({
      tourId: route.tourId,
      parent: $('#driving'),
      audio,
      config,
      topic: () => (topic === 'off' ? 'history' : topic),
      liveCast: () => !!crew,
      read: () => ({ point: track.point(trip.at), views: world.sights?.() || [] }),
      observe: (key) => {
        if (crew) crew.observed = key
      },
    })
    pause(false)
    loadGuide()
    trip.last = performance.now()
    trip.frame = requestAnimationFrame(frame)
  } catch (error) {
    console.error(error)
    if (trip) end()
    audio.stop()
    problem(
      scan || useDepth
        ? 'Unable to load the reconstruction. Select Recorded drive to play the camera footage.'
        : useFilm
          ? 'This video could not be opened. Select Interactive 3D to simulate the same route.'
          : 'The 3D drive needs WebGL 2. Enable graphics acceleration and try again.',
    )
  } finally {
    if (routeId === id) action('Start drive')
    planning = false
  }
}
function end() {
  if (!trip) return
  resetAngle()
  if (recording) saveRecording()
  cancelAnimationFrame(trip.frame)
  trip.arrivals?.dispose()
  trip.questions?.dispose()
  trip.area?.dispose()
  trip.world.dispose()
  camera = Number(prefs.camera ?? 1)
  trip = null
  usePhotos = false
  showCoverage()
  guideId++
  crew?.stop()
  crew = undefined
  narration = null
  audio.stop()
  notice('')
  document.body.classList.remove('moving')
  $('#source').textContent = ''
  $('main').hidden = false
  $('#explore').hidden = false
  $('#driving').hidden = true
  $('#clock').hidden = true
  $('#streetLens').hidden = true
  draw()
}
$('#start').onclick = start
$('#back').onclick = end
$('#play').onclick = () => pause(!paused)
$('#seek').oninput = (e) => seek(Number(e.target.value) / 10000)
$('#rate').onclick = () => {
  const speeds = trip.playback ? [1, 1.5, 2, 4, 0.5] : [1, 2, 3, 5, 10, 30, 60]
  trip.rate = speeds[(speeds.indexOf(trip.rate) + 1) % speeds.length]
  trip.playback?.rate(trip.rate)
  $('#rate').textContent = trip.rate + '×'
}
document.addEventListener('visibilitychange', () => {
  if (trip && document.hidden) pause(true)
})
document.addEventListener('keydown', (e) => {
  if (!trip || modal.open || e.target.matches('input,textarea,select')) return
  switch (e.key.toLowerCase()) {
    case 'g':
      trip.area?.toggle()
      break
    case ' ':
      e.preventDefault()
      pause(!paused)
      break
    case 'r':
      resetAngle()
      break
    case 'm':
      $('#sound').click()
      break
    case 'c':
      $('#view').click()
      break
    case 'arrowright':
      seek(trip.at / route.distance + 0.02)
      break
    case 'arrowleft':
      seek(trip.at / route.distance - 0.02)
      break
    case 'escape':
      end()
      break
  }
})
let shown
function showSign(item) {
  if (item === shown) return
  const b = $('#sign')
  shown = item
  b.hidden = !item
  if (!item) return
  b.dataset.shape = item.type
  b.replaceChildren(signFace(item))
  b.title = 'Inspect ' + (item.name || item.dest || item.type) + ' · View sources'
}
$('#sign').onclick = () => {
  const s = shown
  if (!s) return
  popup('Sign details')
  const image = signFace(s)
  image.className = 'signPreview'
  content.append(image)
  content.append(
    el(
      'p',
      s.evidence === 'tile-junction'
        ? 'The junction is mapped on the driven route in OpenFreeMap. Sign layout and placement are estimated.'
        : s.evidence === 'routing'
          ? 'The exit comes from the OSRM route directions. Sign design and placement are estimated.'
          : s.sfmta
            ? 'SFMTA record ' +
              s.inventoryId +
              ' supplies the legend and dimensions. The pole position and orientation are estimated from the intersection.'
            : s.evidence === 'mapped-panel'
              ? (s.gantryId
                  ? 'OpenStreetMap records this gantry and the wording on the sign.'
                  : 'OpenStreetMap records this guide sign.') +
                ' The lettering, dimensions and lighting are simulated.'
              : s.evidence === 'inventory'
                ? 'Seattle Department of Transportation record ' +
                  s.id +
                  '. The sign text, location and facing direction come from the inventory. The drawing approximates the original face.'
                : s.evidence === 'redwood-photo'
                  ? 'This layout follows a historical photograph. Its position along the approach is estimated. Exit numbers and destinations use the Caltrans directory where available.'
                  : s.evidence === 'photo-guide'
                    ? 'A road photograph supplies the panel wording and arrows. USGS laser returns place the overhead structure. Dimensions and lettering are estimates.'
                    : 'Reconstructed from OpenStreetMap ' +
                      (s.type === 'street' ? 'crossing names.' : 'junction and road data.') +
                      ' The lettering, dimensions and pole position are simulated.',
    ),
  )
  if (s.block)
    content.append(el('p', 'Block ' + s.block + ' and its direction use DataSF street address ranges.'))
  if (s.boundary) sourceLink('Municipal boundary', s.boundary)
  if (s.sideSource === 'mapped-branch' && !s.advance)
    content.append(
      el(
        'p',
        'The arrow follows the mapped slip road. The original arrow and lane assignments are unverified.',
      ),
    )
  if (s.exclusive && !s.international)
    content.append(
      el(
        'p',
        'The exit-only marking reflects a mapped outside lane with only a turn to the named destination.',
      ),
    )
  if (s.evidence === 'advance')
    content.append(
      el(
        'p',
        'This advance panel is a reconstruction. The distance is calculated along the mapped approach.',
      ),
    )
  for (const href of s.sources) {
    const a = el(
      'a',
      href.includes('openstreetmap.org')
        ? 'OpenStreetMap ' + new URL(href).pathname.slice(1).replace('/', ' ') + ' ↗'
        : href.startsWith('https://dot.ca.gov/')
          ? 'Caltrans exit directory ↗'
          : href.startsWith('https://commons.wikimedia.org/')
            ? 'Reference photograph ↗'
            : 'Open inventory record ↗',
    )
    a.target = '_blank'
    a.href = href
    a.rel = 'noopener'
    const p = el('p', '')
    p.append(a)
    content.append(p)
  }
}
let recording
async function saveRecording() {
  trip?.world.credit(false)
  const clip = recording
  recording = null
  const b = $('#record')
  b.classList.remove('recording')
  b.title = 'Record drive'
  b.setAttribute('aria-label', b.title)
  try {
    const blob = await clip.stop()
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'Byway-' + Date.now() + '.' + (clip.mimeType.includes('mp4') ? 'mp4' : 'webm')
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    notice('Clip saved with map credits.', 2400)
  } catch (error) {
    notice(error.message)
  }
}
$('#record').onclick = async () => {
  if (!trip || trip.world.licensed) return
  if (recording) return saveRecording()
  const b = $('#record')
  try {
    if (paused) pause(false)
    recording = await beginClip($('#world canvas'), audio)
    trip.world.credit(true)
    b.classList.add('recording')
    b.title = 'Save recording'
    b.setAttribute('aria-label', b.title)
    notice('Recording the drive. Tap the red button to save.')
  } catch (error) {
    notice(error.message)
  }
}
