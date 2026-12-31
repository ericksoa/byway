const nav = document.querySelector('nav')
const cities = document.getElementById('cities')
const status = document.getElementById('status')
const uses = {
  texture: 'Photographed façade',
  model: 'Model reference',
  reference: 'Reference only',
}

function node(tag, text, className) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (className) el.className = className
  return el
}

function link(path, text, className) {
  const url = new URL(path, location.href)
  if (!['https:', 'http:'].includes(url.protocol)) throw Error('Invalid source link')
  const a = node('a', text, className)
  a.href = url.href
  return a
}

const calendar = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
function date(value) {
  const iso = value?.match(/^\d{4}-\d{2}-\d{2}/)
  return iso
    ? calendar.format(new Date(iso[0]))
    : value?.replace(/, \d\d?:\d\d:\d\d$/, '') || 'Date unknown'
}

function buildingRecord({ building, observations }, tile) {
  const record = node('div', '', 'record')
  record.append(node('strong', building.name))
  if (building.address) record.append(node('p', building.address))
  if (building.placement === 'inferred')
    record.append(node('p', 'Estimated location. This building is excluded from the photo layer.'))
  record.append(node('p', 'OpenStreetMap · ' + date(building.asOf)))
  if (building.facility) {
    record.append(node('p', building.notes), link(tile + '/facilities.json', 'Facility records'))
    return record
  }
  for (const type of ['way', 'relation']) {
    const id = building[type]
    if (id) record.append(link('https://www.openstreetmap.org/' + type + '/' + id, type + ' ' + id))
  }
  for (const o of observations) {
    if (!o.curb) continue
    record.append(
      node('p', o.curb.note),
      link('https://www.openstreetmap.org/way/' + o.curb.way, 'Parallel curb observation'),
    )
  }
  const evidence = new Set(observations.flatMap((o) => o.evidence || []))
  for (const url of evidence) {
    const { hostname, pathname } = new URL(url)
    if (/^(www\.)?openstreetmap\.org$/.test(hostname)) {
      if (pathname.startsWith('/node/')) record.append(link(url, 'node ' + pathname.slice(6)))
    } else {
      record.append(link(url, hostname.replace(/^www\./, '')))
    }
  }
  record.append(link(tile + '/buildings.geojson', 'Building data'))
  return record
}

function photoCard(source, matches, tile) {
  const article = node('article')
  const title = matches.map((m) => m.building.name).join(' · ') || source.title
  const photo = link(tile + '/' + source.file, '', 'photo')
  const image = node('img')
  image.loading = 'lazy'
  image.decoding = 'async'
  image.alt = 'View full photograph of ' + title
  image.src = photo.href
  photo.append(image)
  const observations = matches.flatMap((m) => m.observations)
  // Keep the subject in view when the photograph is wider than the preview.
  const points = observations.flatMap((o) => o.quad || [])
  if (points.length && source.size) {
    const position = source.size.map(
      (n, i) => (100 * points.reduce((sum, p) => sum + p[i], 0)) / points.length / n + '%',
    )
    image.style.objectPosition = position.join(' ')
    if (observations.some((o) => o.projection === 'panorama')) {
      image.style.transformOrigin = position.join(' ')
      image.style.transform = 'scale(1.85)'
    }
  }
  const labels = new Set(observations.map((o) => uses[o.use] || uses.reference))
  const caption = node('div')
  caption.append(
    node('p', [...labels].join(' · ') || uses.reference, 'use eyebrow'),
    node('h3', title),
    node('p', source.author + ' · ' + date(source.date), 'author'),
    link(source.sourceURL, source.title, 'title'),
    link(source.licenseURL, source.license === 'etalab-2.0' ? 'Etalab 2.0' : source.license, 'license'),
  )
  if (source.record) {
    caption.append(' · ', link(source.record, 'Panoramax record'))
    if (source.updated) caption.append(' · Updated ' + date(source.updated))
  }
  const walls = observations.filter((o) => o.use === 'texture' && o.relief)
  if (walls.length) {
    const views = node('div', '', 'views')
    for (const wall of walls) {
      const building = matches.find((m) => m.observations.includes(wall)).building
      const peers = building.observations.filter((o) => o.use === 'texture' && o.role === wall.role)
      const role =
        { front: 'Front', chamfer: 'Corner', south: 'South', east: 'East' }[wall.role] || 'Wall'
      const suffix = peers.length > 1 ? ' ' + (peers.indexOf(wall) + 1) : ''
      const subject = matches.length > 1 ? building.name : role + suffix
      const label = walls.length === 1 ? 'View in 3D' : '3D · ' + subject
      const view = link('/facade.html?wall=' + encodeURIComponent(wall.id), label, 'inspect')
      view.id = 'wall-' + wall.id
      view.setAttribute('aria-label', 'View in 3D · ' + building.name + ' · ' + role + suffix)
      views.append(view)
    }
    caption.append(views)
  }
  const details = node('details')
  details.append(node('summary', 'Building records'))
  for (const match of matches) details.append(buildingRecord(match, tile))
  const credits = node('div', '', 'record')
  credits.append(
    link(tile + (matches[0]?.building.facility ? '/facilities.json' : '/sources.json'), 'Photo credits'),
    link(source.photoURL, 'Source image'),
  )
  details.append(credits)
  caption.append(details)
  article.append(photo, caption)
  return article
}

async function read(path) {
  const response = await fetch(path)
  if (!response.ok) throw Error('Unavailable data')
  return response.json()
}

async function tileCards({ key, facility }) {
  if (!/^\d+\/\d+\/\d+$/.test(key)) throw Error('Invalid map tile')
  if (facility) {
    const { sources, notes, asOf } = await read(key + '/facilities.json')
    return Object.values(sources).map((source) =>
      photoCard(
        source,
        [
          {
            building: { name: source.title, facility, notes, asOf },
            observations: [{ use: 'model' }],
          },
        ],
        key,
      ),
    )
  }
  const [sources, { features }] = await Promise.all([
    read(key + '/sources.json'),
    read(key + '/buildings.geojson'),
  ])
  // One photo can supply multiple walls and even neighboring buildings.
  return Object.entries(sources).map(([id, source]) => {
    if (!/^[\w.-]+\.(?:jpg|jpeg|png|webp)$/i.test(source.file)) throw Error('Invalid local image')
    const matches = []
    for (const { properties: building } of features) {
      const observations = building.observations.filter((o) => o.source === id)
      if (observations.length) matches.push({ building, observations })
    }
    return photoCard(source, matches, key)
  })
}

async function load() {
  status.textContent = 'Loading credits…'
  const { chunks, facilities = [] } = await read('./index.json')
  chunks.push(...facilities.map((f) => ({ ...f, facility: true })))
  const groups = new Map()
  const results = await Promise.allSettled(chunks.map(tileCards))
  const missing = []
  results.forEach((result, i) => {
    const { area, key } = chunks[i]
    if (result.status === 'rejected') {
      missing.push(key)
      return
    }
    if (!groups.has(area)) groups.set(area, [])
    groups.get(area).push(...result.value)
  })
  for (const [area, cards] of groups) {
    const section = node('section')
    section.id = area
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
    nav.insertBefore(link('#' + section.id, area.split(',')[0]), nav.lastElementChild)
    const heading = node('div', '', 'line heading')
    const count = cards.length
    heading.append(
      node('span', String(cities.childElementCount + 1).padStart(2, '0'), 'index eyebrow'),
      node('h2', area),
      node('span', count + (count === 1 ? ' photo' : ' photos'), 'count eyebrow'),
    )
    const grid = node('div', '', 'grid')
    grid.append(...cards)
    section.append(heading, grid)
    cities.append(section)
  }
  status.textContent = missing.length
    ? 'Credits are unavailable for map tiles ' + missing.join(', ') + '.'
    : ''
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView()
}

load().catch(() => {
  status.textContent = 'Building credits could not load. Reload this page to try again.'
})
