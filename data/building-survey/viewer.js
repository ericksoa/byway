// A static, loopback-only option for browsers that restrict local files.
// node data/building-survey/viewer.js [directory containing index.json]
if (typeof document === 'undefined') serve()
else review()

async function serve() {
  const { createServer } = await import('node:http')
  const { readFile } = await import('node:fs/promises')
  const { join, dirname, resolve } = await import('node:path')
  const app = dirname(resolve(process.argv[1]))
  const data = process.argv[2] ? resolve(process.argv[2]) : app
  const server = createServer(async (req, res) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1)
    const asset = file === 'index.html' || file === 'viewer.js'
    if (
      req.headers.host !== '127.0.0.1:5184' ||
      req.method !== 'GET' ||
      (!asset && file !== 'index.json' && !/^16\/\d+\/\d+\.geojson$/.test(file))
    )
      return res.writeHead(404).end()
    try {
      const body = await readFile(join(asset ? app : data, file))
      const type =
        file === 'index.html'
          ? 'text/html'
          : file === 'viewer.js'
            ? 'text/javascript'
            : 'application/json'
      res
        .writeHead(200, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store' })
        .end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  server.listen(5184, '127.0.0.1', () => console.log('Byway survey  http://127.0.0.1:5184/'))
}

function review() {
  const el = (id) => document.getElementById(id)
  const needs = {
    missing: 'Missing artwork',
    'verify-reference': 'Verify reference',
    'confirm-placement': 'Confirm placement',
  }
  const states = {
    pending: 'Pending',
    reviewed: 'Reviewed',
    replace: 'Needs replacement',
    hold: 'Needs more evidence',
  }
  const filters = ['city', 'photo', 'need', 'state', 'sort', 'query']
  const addOptions = (id, items) =>
    Object.entries(items).forEach(([value, text]) => el(id).add(new Option(text, value)))
  addOptions('need', needs)
  for (const key of ['state', 'decision']) addOptions(key, states)
  let rows = [],
    matches = [],
    current,
    local = true
  const key = (r) => 'byway.review.v1.' + r.id + '.' + JSON.stringify([r.wall, r.candidate?.record])
  function readMark(r) {
    try {
      const value = JSON.parse(localStorage.getItem(key(r)))
      if (value && Object.hasOwn(states, value.state) && typeof value.notes === 'string') return value
    } catch {
      local = false
    }
    return { state: 'pending', notes: '' }
  }
  const marked = (r) => r.mark.state !== 'pending' || !!r.mark.notes.trim()
  function progress() {
    const count = rows.filter((r) => r.mark.state !== 'pending').length
    el('done').textContent = count + ' of ' + rows.length + ' marked'
    el('bar').max = Math.max(rows.length, 1)
    el('bar').value = count
    el('export').disabled = !rows.some(marked)
    el('save').textContent = local
      ? 'Decisions and notes stay in this browser. Export to keep a copy.'
      : 'Browser storage unavailable. Export before closing this page.'
  }
  function save() {
    current.mark = {
      state: el('decision').value,
      notes: el('notes').value,
      updated: new Date().toISOString(),
    }
    try {
      if (marked(current)) localStorage.setItem(key(current), JSON.stringify(current.mark))
      else localStorage.removeItem(key(current))
    } catch {
      local = false
    }
    progress()
  }
  el('decision').onchange = () => {
    save()
    refresh()
  }
  el('notes').oninput = save
  el('export').onclick = () => {
    const reviews = rows
      .filter(marked)
      .map((r) => ({
        id: r.id,
        area: r.area,
        source: r.source,
        wall: r.wall,
        candidate: r.candidate?.record,
        ...r.mark,
      }))
    const data = JSON.stringify(
      {
        version: 1,
        attribution: '© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright',
        reviews,
      },
      null,
      2,
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    a.download = 'byway-field-notes-' + new Date().toISOString().slice(0, 10) + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }
  function addLink(target, label, href) {
    if (!/^https:\/\//.test(href)) return
    const link = document.createElement('a')
    link.textContent = label + ' ↗'
    link.href = href
    link.rel = 'noopener noreferrer'
    link.target = '_blank'
    target.append(link)
  }
  const order = {
    rank: (a, b) => a.rank - b.rank,
    city: (a, b) => a.area.localeCompare(b.area) || a.stationM - b.stationM,
    photo: (a, b) => !!b.candidate - !!a.candidate,
    state: (a, b) => states[a.mark.state].localeCompare(states[b.mark.state]),
    frontage: (a, b) => b.frontageM - a.frontageM,
    visibility: (a, b) => b.visibility - a.visibility,
  }
  function refresh() {
    const q = el('query').value.toLowerCase().trim()
    matches = rows
      .filter(
        (r) =>
          (!q || [r.id, r.title, r.area, r.category, r.useHint].join(' ').toLowerCase().includes(q)) &&
          (!el('city').value || r.city === el('city').value) &&
          (!el('photo').value || !!r.candidate === (el('photo').value === 'yes')) &&
          (!el('need').value || r.need === el('need').value) &&
          (!el('state').value || r.mark.state === el('state').value),
      )
      .sort((a, b) => order[el('sort').value](a, b) || order.rank(a, b))
    const list = el('list')
    list.replaceChildren()
    el('count').textContent = matches.length + (matches.length === 1 ? ' building' : ' buildings')
    el('empty').hidden = !!matches.length
    el('detail').hidden = !matches.length
    for (const r of matches) {
      const button = document.createElement('button')
      button.className = 'job'
      const rank = document.createElement('span')
      rank.className = 'rank'
      rank.textContent = String(r.rank).padStart(2, '0')
      const label = document.createElement('span'),
        name = document.createElement('strong'),
        meta = document.createElement('small')
      name.textContent = r.title
      meta.textContent = [
        r.city,
        r.stationM + ' m',
        r.mark.state === 'pending' ? null : states[r.mark.state],
      ]
        .filter(Boolean)
        .join(' · ')
      label.append(name, meta)
      button.append(rank, label)
      if (r.candidate) button.append(el('photoIcon').content.cloneNode(true))
      button.onclick = () => {
        select(r)
        if (matchMedia('(max-width:785px)').matches) el('detail').scrollIntoView({ block: 'start' })
      }
      list.append(button)
    }
    if (matches.length) select(matches.includes(current) ? current : matches[0])
  }
  function select(r) {
    current = r
    const i = matches.indexOf(r),
      list = el('list')
    list.querySelector('[aria-current]')?.removeAttribute('aria-current')
    const button = list.children[i]
    button.setAttribute('aria-current', 'true')
    const b = button.getBoundingClientRect(),
      l = list.getBoundingClientRect()
    if (b.top < l.top || b.bottom > l.bottom) list.scrollTop += b.top - l.top - (l.height - b.height) / 2
    el('number').textContent = i + 1 + ' / ' + matches.length
    el('prev').disabled = el('next').disabled = matches.length < 2
    el('meta').textContent = 'Rank ' + r.rank + ' · ' + needs[r.need] + ' · ' + r.score + ' points'
    el('name').textContent = r.title
    el('place').textContent = r.area
    for (const id of ['station', 'frontage', 'setback']) el(id).textContent = r[id + 'M'] + ' m'
    el('visibility').textContent = r.visibility + '%'
    el('bearing').textContent = r.lookBearing + '°'
    const [lon, lat] = r.camera
    el('camera').href =
      'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=19/' + lat + '/' + lon
    el('links').replaceChildren()
    addLink(el('links'), 'OSM way ' + r.way, r.source)
    addLink(el('links'), 'Use evidence', r.useEvidence)
    el('hint').textContent = r.useHint
      ? 'A point inside the outline suggests ' +
        r.useHint.replaceAll('_', ' ') +
        ' use. Check which wall it faces.'
      : r.need === 'confirm-placement'
        ? 'The identification is inferred. Confirm the building before placing any image.'
        : 'Check the wall orientation and street-level openings.'
    const c = r.candidate
    el('photoTitle').textContent = c
      ? 'Panoramax · Unverified photo lead'
      : 'No matching photo in this survey'
    el('attribution').textContent = c
      ? [c.author, c.date, c.distanceM + ' m to wall', 'Look toward ' + c.lookBearing + '°'].join(' · ')
      : 'An on-site photo or a licensed public reference would help.'
    el('photoLinks').replaceChildren()
    if (c) {
      addLink(el('photoLinks'), 'Open panorama', c.url)
      addLink(el('photoLinks'), 'STAC record', c.record)
      addLink(el('photoLinks'), c.license, c.licenseURL)
    }
    el('decision').value = r.mark.state
    el('notes').value = r.mark.notes
    draw(r)
  }
  // Local tangent plane, north up. Only wall endpoints and the virtual
  // camera are known. The dashed axis indicates heading, never road shape.
  function draw(r) {
    const svg = el('plan'),
      w = svg.clientWidth,
      h = svg.clientHeight
    if (w < 110 || h < 80) return
    svg.replaceChildren()
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h)
    function shape(tag, attrs) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
      for (const [key, v] of Object.entries(attrs)) node.setAttribute(key, v)
      svg.append(node)
      return node
    }
    const line = ([x1, y1], [x2, y2], stroke, width = 1, dash = '') =>
      shape('line', {
        x1,
        y1,
        x2,
        y2,
        stroke,
        'stroke-width': width,
        'stroke-dasharray': dash,
        'stroke-linecap': 'round',
      })
    const dot = ([cx, cy], radius, fill) => shape('circle', { cx, cy, r: radius, fill })
    const text = (x, y, s) =>
      (shape('text', {
        x,
        y,
        fill: '#224e43',
        'font-size': 12,
        'font-family': 'monospace',
        'text-anchor': 'middle',
      }).textContent = s)
    const [lon, lat] = r.camera
    const xy = ([u, v]) => [
      111320 * Math.cos((lat * Math.PI) / 180) * (((u - lon + 540) % 360) - 180),
      111320 * (lat - v),
    ]
    const [a, b] = r.wall.map(xy),
      minX = Math.min(a[0], b[0], 0),
      maxX = Math.max(a[0], b[0], 0),
      minY = Math.min(a[1], b[1], 0),
      maxY = Math.max(a[1], b[1], 0)
    const scale = Math.min((w - 104) / Math.max(maxX - minX, 8), (h - 74) / Math.max(maxY - minY, 8))
    const project = ([x, y]) => [
      w / 2 + (x - (minX + maxX) / 2) * scale,
      h / 2 + (y - (minY + maxY) / 2) * scale,
    ]
    const unit = [1, 2, 5, 10, 20, 50, 100].find((n) => scale * n >= 35) || 100
    const size = unit * scale
    const origin = project([0, 0])
    for (let x = origin[0] % size; x < w; x += size) line([x, 0], [x, h], '#dce4d8')
    for (let y = origin[1] % size; y < h; y += size) line([0, y], [w, y], '#dce4d8')
    for (const other of rows) {
      if (other === r || other.city !== r.city) continue
      const [u, v] = other.wall.map(xy).map(project)
      line(u, v, '#acb9aa', 3)
    }
    const [x, y] = origin,
      angle = (r.roadHeading * Math.PI) / 180
    const along = (t) => [x + Math.sin(angle) * t, y - Math.cos(angle) * t]
    line(along(-w - h), along(w + h), '#6d8b77', 2, '7 6')
    const start = project(a),
      end = project(b),
      mid = start.map((n, i) => (n + end[i]) / 2)
    shape('polygon', { points: [origin, start, end].join(' '), fill: '#de7924', 'fill-opacity': 0.18 })
    line(origin, mid, '#b9471c', 1.6, '4 4')
    line(start, end, '#fffef8', 10)
    line(start, end, '#c04e1f', 6)
    for (const p of [start, end]) {
      dot(p, 5, '#b9471c')
      dot(p, 2, 'white')
    }
    dot(origin, 16, '#fffef8')
    dot(origin, 13, '#123f35')
    shape('path', {
      d: 'M0 -9L7 7L0 4L-7 7Z',
      transform: 'translate(' + x + ' ' + y + ') rotate(' + r.roadHeading + ')',
      fill: '#fffef8',
    })
    text(w - 25, 19, 'N')
    shape('path', {
      d: 'M0 -11L6 9L0 5L-6 9Z',
      transform: 'translate(' + (w - 25) + ' 35)',
      fill: '#123f35',
    })
    line([16, h - 17], [16 + size, h - 17], '#143b32', 2)
    for (const u of [16, 16 + size]) line([u, h - 21], [u, h - 13], '#143b32', 2)
    text(16 + size / 2, h - 25, unit + ' m')
    text(w - 65, h - 14, 'Heading ' + r.roadHeading + '°')
  }
  new ResizeObserver(() => {
    if (current) draw(current)
  }).observe(el('plan'))
  function step(n) {
    if (matches.length) select(matches[(matches.indexOf(current) + n + matches.length) % matches.length])
  }
  el('prev').onclick = () => step(-1)
  el('next').onclick = () => step(1)
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.target.matches('input,textarea,select'))
      return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      step(e.key === 'ArrowRight' ? 1 : -1)
    }
  })
  for (const id of filters) el(id).oninput = refresh
  function reset() {
    for (const id of filters) el(id).value = id === 'sort' ? 'rank' : ''
    current = null
    refresh()
  }
  el('reset').onclick = reset
  function help(reason) {
    el('message').hidden = false
    el('help').hidden = false
    el('messageTitle').textContent = 'Choose a local survey'
    el('explanation').textContent =
      reason +
      ' Select the folder containing index.json and its 16 subfolder. Only the listed data files are read.'
  }
  async function load(read) {
    try {
      const index = await read('index.json')
      if (index.version !== 1 || !Array.isArray(index.chunks)) throw Error()
      const next = []
      for (const { path } of index.chunks) {
        if (!/^16\/\d+\/\d+\.geojson$/.test(path)) throw Error()
        for (const { id, geometry, properties: p } of (await read(path)).features) {
          if (
            geometry.type !== 'LineString' ||
            geometry.coordinates.length !== 2 ||
            ![...geometry.coordinates, p.camera].every(
              (pt) => pt.length === 2 && pt.every(Number.isFinite),
            ) ||
            !Number.isFinite(p.roadHeading) ||
            !p.area ||
            !p.category ||
            !Object.hasOwn(needs, p.need)
          )
            throw Error()
          const label = (p.useHint || p.category).replace(/[_-]/g, ' ')
          const r = {
            ...p,
            id,
            wall: geometry.coordinates,
            city: p.area.split(' · ')[0],
            title:
              p.name ||
              (p.useHint ? 'Possible ' + label : label[0].toUpperCase() + label.slice(1)) + ' frontage',
          }
          r.mark = readMark(r)
          next.push(r)
        }
      }
      if (next.length !== index.queue.length || new Set(next.map((r) => r.id)).size !== next.length)
        throw Error()
      rows = next
      el('city').replaceChildren(new Option('All cities', ''))
      for (const city of [...new Set(rows.map((r) => r.city))].sort())
        el('city').add(new Option(city, city))
      el('message').hidden = true
      el('survey').hidden = el('progress').hidden = false
      progress()
      reset()
    } catch {
      help('The queue is incomplete or unavailable.')
    }
  }
  el('choose').onclick = el('open').onclick = () => el('directory').click()
  el('directory').onchange = (event) => {
    const files = new Map(
      [...event.target.files].map((f) => [f.webkitRelativePath.split('/').slice(1).join('/'), f]),
    )
    event.target.value = ''
    load(async (path) => JSON.parse(await files.get(path).text()))
  }
  if (location.protocol === 'file:') help('This page can read a folder without uploading it.')
  else
    load(async (path) => {
      const r = await fetch(path, { mode: 'same-origin', redirect: 'error', cache: 'no-store' })
      if (!r.ok) throw Error()
      return r.json()
    })
}
