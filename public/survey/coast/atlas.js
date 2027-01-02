const $ = (s) => document.querySelector(s)
const canvas = $('canvas'),
  ctx = canvas.getContext('2d')
const atlas = await fetch('atlas.json').then((r) => r.json())
const overall = atlas.summary
const allTiles = new Map(atlas.cells.map((c) => [c[0] + ',' + c[1], c]))
const photos = new Image()
photos.src = 'terrain.webp'
await photos.decode()
const names = ['17-Mile Drive', 'Carmel', 'Carmel Valley', 'Point Lobos', 'Highway 1']
const stops = []
for (const [r, route] of atlas.routes.entries()) {
  const group = document.createElement('optgroup')
  group.label = names[r]
  for (const stop of route.stops) {
    const id = stops.length
    stops.push({ ...stop, id, route: route.id, r })
    group.append(new Option(stop.name, id))
  }
  $('#scene').append(group)
}
const pos = ([lon, lat]) => [
  ((lon + 180) * 65536) / 360,
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 32768,
]
const regions = {
  carmel: [-121.9256, 36.5539, 4.65, 'harrison-memorial-library'],
  'carmel-valley': [-121.802, 36.506, 24.5, 'carmel-valley-village'],
  'point-lobos': [-121.942, 36.518, 4.55, 'whalers-cabin-museum'],
  'pebble-beach': [-121.945, 36.582, 11.4, 'the-lone-cypress'],
  'big-sur': [-121.815, 36.266, 36, 'bixby-creek-bridge'],
  south: [-120.825, 35.319, 27, 'spooner-ranch-house'],
  all: [-121.32, 35.923, 175, 'the-lone-cypress'],
}
const q = new URLSearchParams(location.search)
if (Object.hasOwn(regions, q.get('area'))) $('#region').value = q.get('area')
let center,
  unit,
  width,
  height,
  mode = 'now',
  pins = [],
  drag,
  selected
const fmt = (n) => n.toLocaleString('en-US')
const screen = ([x, y]) => [(x - center[0]) * unit + width / 2, (y - center[1]) * unit + height / 2]
const mapPoint = (x, y) => [center[0] + (x - width / 2) / unit, center[1] + (y - height / 2) / unit]
const mpp = () => 40075016.7 / 65536 / Math.cosh(Math.PI * (1 - center[1] / 32768)) / unit
function choose(s, move = true) {
  selected = s
  $('#scene').value = s.id
  $('#description').textContent =
    names[s.r] +
    ' · ' +
    (s.at / 1609.344).toFixed(1) +
    ' mi from departure' +
    (s.route === 'point-lobos' ? ' · Simulated visit. Check park closures.' : '')
  $('#drive').href = '/?drive=' + s.route + '&stop=' + s.slug
  if (move) {
    $('#region').value = s.r === 4 ? (s.at > 165000 ? 'south' : 'big-sur') : s.route
    center = s.point
    unit = Math.max(unit, Math.min(width, height) * 0.15)
  }
  draw()
}
function fit() {
  const [x, y, span, slug] = regions[$('#region').value]
  center = pos([x, y])
  unit = Math.max(0.85, (Math.min(width, height) * 0.492) / span)
  if ($('#region').value === 'all') unit = Math.min((height - 138) / 332, (width - 30) / 260)
  choose(stops.find((s) => s.slug === slug) || stops[0], false)
}
// Fetch the individual outlines only for a close inspection. The overview
// encodes counts in each grid cell, not the form of every building.
let fits,
  polygons = []
function drawRoofs() {
  polygons = []
  if (mode !== 'roofs' || unit < 150 || !fits) return
  for (const item of fits) {
    const [a, b] = screen(item.ring[0])
    const margin = unit * 0.28
    if (a < -margin || b < -margin || a > width + margin || b > height + margin) continue
    const path = new Path2D()
    for (const [index, point] of item.ring.entries()) {
      const [x, y] = screen(point)
      if (index) path.lineTo(x, y)
      else path.moveTo(x, y)
    }
    path.closePath()
    ctx.fillStyle = item.tone || '#ffbd6399'
    ctx.fill(path)
    ctx.lineWidth = 1.35
    ctx.strokeStyle = '#ffcb78'
    ctx.stroke(path)
    polygons.push({ path, item })
  }
}
const tiles = new Map()
function big(x, y) {
  const key = x + '/' + y
  if (!tiles.has(key)) {
    if (tiles.size >= 48) tiles.delete(tiles.keys().next().value)
    const image = new Image()
    image.onload = () => requestAnimationFrame(draw)
    image.src = '/geography/12/' + (x >> 1) + '/' + (y >> 1) + '/ground-' + (x % 2) + (y % 2) + '.webp'
    tiles.set(key, image)
  }
  return tiles.get(key)
}
function draw() {
  if (!center) return
  ctx.fillStyle = '#1e3739'
  ctx.fillRect(0, 0, width, height)
  for (const [n, k] of atlas.photos.entries()) {
    const [x, y] = k.split('/').map(Number),
      [a, b] = screen([x * 8, y * 8]),
      size = unit * 8
    if (a > width || b > height || a + size < 0 || b + size < 0) continue
    const img = size > 330 ? big(x, y) : null
    if (img?.naturalWidth) ctx.drawImage(img, a, b, size + 0.8, size + 0.8)
    else
      ctx.drawImage(
        photos,
        (n % 16) * 160,
        Math.floor(n / 16) * 160,
        160,
        160,
        a,
        b,
        size + 0.8,
        size + 0.8,
      )
  }
  ctx.fillStyle = mode === 'aerial' ? '#0d1f2411' : '#0d1f246c'
  ctx.fillRect(0, 0, width, height)
  let visible = 0,
    bldg = 0,
    trees = 0,
    roofs = 0
  ctx.lineWidth = 0.8
  for (const cell of atlas.cells) {
    const [x, y, prior, n, t, h] = cell,
      [a, b] = screen(cell)
    if (a > width || b > height || a + unit < 0 || b + unit < 0) continue
    if (mode === 'prior' && !prior) {
      ctx.fillStyle = '#09171c8a'
      ctx.fillRect(a, b, unit + 0.25, unit + 0.25)
      continue
    }
    visible++
    bldg += mode === 'prior' ? cell[8] : n
    trees += mode === 'prior' ? cell[9] : t
    roofs += mode === 'prior' ? 0 : h
    if (mode === 'aerial' || (mode === 'roofs' && unit >= 150 && fits)) continue
    ctx.fillStyle =
      mode === 'roofs'
        ? 'rgba(255,179,79,' + (h ? Math.min(0.8, 0.16 + Math.sqrt(h) * 0.055) : 0) + ')'
        : prior
          ? '#8ce9ce29'
          : '#8ce9ce46'
    ctx.fillRect(a, b, unit + 0.4, unit + 0.4)
    if (unit > 10) {
      ctx.strokeStyle = '#f3fff945'
      ctx.strokeRect(a, b, unit, unit)
    }
  }
  if (mode !== 'aerial') {
    ctx.beginPath()
    for (const c of atlas.cells) {
      const [x, y, prior] = c
      if (mode === 'prior' && !prior) continue
      const [a, b] = screen(c)
      if (a > width || b > height || a + unit < 0 || b + unit < 0) continue
      for (const [dx, dy, x1, y1, x2, y2] of [
        [-1, 0, 0, 0, 0, 1],
        [1, 0, 1, 0, 1, 1],
        [0, 1, 0, 1, 1, 1],
        [0, -1, 0, 0, 1, 0],
      ]) {
        const next = allTiles.get(x + dx + ',' + (y + dy))
        if (next && (mode !== 'prior' || next[2])) continue
        ctx.moveTo(a + x1 * unit, b + y1 * unit)
        ctx.lineTo(a + x2 * unit, b + y2 * unit)
      }
    }
    ctx.strokeStyle = '#a1fddc'
    ctx.lineWidth = 1.6
    ctx.stroke()
  }
  drawRoofs()
  for (const [id, r] of atlas.routes.entries()) {
    if (mode === 'prior' && (id === 2 || id === 3)) continue
    ctx.beginPath()
    for (const [i, pt] of r.line.entries()) {
      const [x, y] = screen(pt)
      if (i) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    ctx.lineJoin = 'round'
    ctx.lineWidth = unit > 15 ? 5 : 3
    ctx.strokeStyle = '#412518ac'
    ctx.stroke()
    ctx.lineWidth = unit > 15 ? 3 : 1.7
    ctx.strokeStyle = id === selected.r ? '#ffbc62' : '#fff1c5'
    ctx.stroke()
  }
  pins = []
  for (const s of [selected, ...stops.filter((k) => k !== selected)]) {
    if (mode === 'prior' && (s.r === 2 || s.r === 3)) continue
    const [a, b] = screen(s.point)
    if (a < 0 || a > width || b < 0 || b > height) continue
    if (pins.some((p) => Math.hypot(a - p.x, b - p.y) < 18)) continue
    pins.push({ x: a, y: b, s })
    ctx.beginPath()
    ctx.arc(a, b, s === selected ? 8 : 5, 0, 2 * Math.PI)
    ctx.fillStyle = s === selected ? '#ffb85a' : '#fffcdf'
    ctx.fill()
    ctx.strokeStyle = '#11201b'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.font = 'bold 13px system-ui'
  const seen = []
  for (const { s, x, y } of pins) {
    const label = s.name,
      boxWidth = ctx.measureText(label).width + 19
    const a = x + 15 + boxWidth > width ? x - 14 - boxWidth : x + 14,
      b = y - 14
    if (
      a < 0 ||
      b < 68 ||
      b > height - 89 ||
      seen.some(([l, t, w]) => Math.abs(t - b) < 29 && l < a + boxWidth + 5 && a < l + w + 5)
    )
      continue
    if (
      s !== selected &&
      pins.some((p) => p.s !== s && p.x > a - 5 && p.x < a + boxWidth + 5 && Math.abs(p.y - y) < 20)
    )
      continue
    ctx.fillStyle = s === selected ? '#ffc072' : '#12231ef2'
    ctx.beginPath()
    ctx.roundRect(a, b, boxWidth, 27, 6)
    ctx.fill()
    ctx.fillStyle = s === selected ? '#19231d' : '#f7fff8'
    ctx.fillText(label, a + 9, b + 18)
    seen.push([a, b, boxWidth])
    pins.find((p) => p.s === s).box = [a, b, boxWidth]
  }
  $('#bldg').textContent = fmt(bldg)
  $('#trees').textContent = fmt(trees)
  $('#roofs').textContent = fmt(roofs)
  $('#totals').textContent =
    fmt(visible) + ' visible grid cells. Counts include complete cells at the edges.'
  $('#key').textContent = {
    prior: 'Earlier survey · ' + fmt(overall.before) + ' cells',
    now: 'Expanded survey · ' + fmt(overall.cells) + ' cells',
    roofs:
      unit >= 150 && fits
        ? 'Amber outlines · Select a roof to see its estimate'
        : 'Amber shows roof fits · Zoom for outlines',
    aerial: 'USGS aerial imagery · Simulated routes',
  }[mode]
  const m = mpp()
  const step =
    [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]
      .filter((s) => s / m < Math.min(128, width * 0.28))
      .at(-1) || 5
  $('#scale').style.width = step / m + 'px'
  $('#scale').textContent = step >= 1000 ? step / 1000 + ' km' : step + ' m'
}
function zoom(x, y, factor) {
  const pt = mapPoint(x, y)
  unit = Math.min(530, Math.max(0.95, unit * factor))
  const after = mapPoint(x, y)
  center = [center[0] + pt[0] - after[0], center[1] + pt[1] - after[1]]
  $('#tip').hidden = true
  draw()
}
function hit(x, y) {
  return pins.find(
    (p) =>
      Math.hypot(p.x - x, p.y - y) < 12 ||
      (p.box && x >= p.box[0] && x < p.box[0] + p.box[2] && y > p.box[1] && y < p.box[1] + 27),
  )
}
function roofAt(x, y) {
  const { a, d } = ctx.getTransform()
  return polygons.find(({ path }) => ctx.isPointInPath(path, x * a, y * d))?.item
}
function showRoof(item, x, y) {
  const tip = $('#tip')
  const style = item.rise ? 'Gable' : item.flat ? 'Flat' : 'Shape uncertain'
  tip.textContent =
    style +
    ' · ~' +
    item.height.toFixed(1) +
    ' m high\n' +
    item.checks +
    ' laser checks\nMedian error ' +
    item.errorCm +
    ' cm\n2018 estimate · ' +
    item.id
  tip.style.left = Math.max(5, Math.min(width - 213, x + 12)) + 'px'
  tip.style.top = Math.max(5, Math.min(height - 120, y - 110)) + 'px'
  tip.hidden = false
}
canvas.onpointerdown = (e) => {
  drag = { x: e.offsetX, y: e.offsetY, c: center }
  canvas.setPointerCapture(e.pointerId)
  $('#tip').hidden = true
}
canvas.onpointermove = (e) => {
  const x = e.offsetX,
    y = e.offsetY
  if (drag) {
    center = [drag.c[0] - (x - drag.x) / unit, drag.c[1] - (y - drag.y) / unit]
    draw()
    return
  }
  const pin = hit(x, y)
  const roof = !pin && roofAt(x, y)
  canvas.style.cursor = pin || roof ? 'pointer' : 'grab'
  if (roof) return showRoof(roof, x, y)
  const [u, v] = mapPoint(x, y).map(Math.floor),
    c = allTiles.get(u + ',' + v),
    tip = $('#tip')
  tip.hidden = !!pin || !c || unit < 15 || (mode === 'prior' && !c[2])
  if (tip.hidden) return
  if (mode === 'prior')
    tip.textContent = fmt(c[8]) + ' earlier buildings\n' + fmt(c[9]) + ' earlier tree locations'
  else
    tip.textContent =
      fmt(c[3]) +
      ' buildings · ' +
      fmt(c[5]) +
      ' roof fits\n' +
      fmt(c[4]) +
      ' tree locations\n' +
      fmt(c[6]) +
      ' named places · ' +
      fmt(c[7]) +
      ' amenities'
  tip.style.left = Math.max(5, Math.min(width - 215, x + 17)) + 'px'
  tip.style.top = Math.max(5, Math.min(height - 108, y - 90)) + 'px'
}
canvas.onpointerup = (e) => {
  const target = hit(e.offsetX, e.offsetY)
  if (drag && Math.hypot(e.offsetX - drag.x, e.offsetY - drag.y) < 6) {
    const roof = roofAt(e.offsetX, e.offsetY)
    if (target) choose(target.s, false)
    else if (roof) showRoof(roof, e.offsetX, e.offsetY)
  }
  drag = null
}
canvas.onpointercancel = () => {
  drag = null
}
canvas.onpointerleave = () => {
  $('#tip').hidden = true
}
canvas.onwheel = (e) => {
  e.preventDefault()
  zoom(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.002))
}
canvas.onkeydown = (e) => {
  if (['+', '=', '-'].includes(e.key)) zoom(width / 2, height / 2, e.key === '-' ? 0.72 : 1.38)
}
$('#plus').onclick = () => zoom(width / 2, height / 2, 1.5)
$('#minus').onclick = () => zoom(width / 2, height / 2, 1 / 1.5)
$('#region').onchange = fit
$('#reset').onclick = fit
$('#scene').onchange = (e) => choose(stops[+e.target.value])
for (const b of document.querySelectorAll('nav button'))
  b.onclick = () => {
    mode = b.dataset.mode
    $('#tip').hidden = true
    if (mode === 'roofs' && !fits)
      fetch('fits.json')
        .then((r) => r.json())
        .then((data) => {
          fits = data
          draw()
        })
        .catch(() => {
          $('#key').textContent = 'Could not load individual outlines'
        })
    for (const other of document.querySelectorAll('nav button'))
      other.classList.toggle('active', b === other)
    draw()
  }
new ResizeObserver(() => {
  width = canvas.clientWidth
  height = canvas.clientHeight
  const factor = Math.min(2, devicePixelRatio || 1)
  canvas.width = Math.round(width * factor)
  canvas.height = Math.round(height * factor)
  ctx.setTransform(factor, 0, 0, factor, 0, 0)
  if (center) draw()
  else {
    fit()
    $('main').inert = false
    $('main').setAttribute('aria-busy', 'false')
    if (q.get('layer') === 'roofs') {
      $('[data-mode="roofs"]').click()
      zoom(width / 2, height / 2, Math.max(1, 365 / unit))
    }
  }
}).observe(canvas)

// Only inspection cameras with a known reference and redistribution rights
// belong in the wipe. A drive-by from another bearing is a different view.
const credit = {
  mission: [
    'carmel-mission',
    'Burkhard Mücke, 2015',
    'CC BY-SA 4.0',
    'The taller cross sits too low in the model.',
  ],
  library: [
    'harrison-memorial-library',
    'btwashburn, 2021',
    'CC BY 2.0',
    'The greatest mismatch is at the window sill.',
  ],
  park: [
    'devendorf-park',
    'Gregory Ford Henderson, 2022',
    'CC BY-SA 4.0',
    'Approximate viewpoint. The denser modeled canopy obscures part of the flag.',
  ],
}
const check = $('#check')
for (const { site } of atlas.comparisons) {
  const stop = stops.find((s) => s.slug === credit[site][0])
  $('#landmark').append(new Option(stop.name, site))
}
function compare(site) {
  const c = atlas.comparisons.find((v) => v.site === site)
  if (!c) return
  const [slug, author, license, discrepancy] = credit[site]
  const stop = stops.find((s) => s.slug === slug)
  $('#landmark').value = site
  $('#pair').style.setProperty('--aspect', c.width / c.height)
  $('#reveal').value = 50
  reveal()
  for (const kind of ['reference', 'inspection']) {
    const img = $('#' + kind)
    img.src = 'checks/' + site + '-' + kind + '.jpg'
    img.alt = (kind === 'reference' ? 'Photograph of ' : 'Simulated view of ') + stop.name
  }
  $('#photoCredit').textContent = author
  $('#photoCredit').href = c.photo
  $('#terms').textContent = license
  $('#terms').href = c.license
  $('#alignment').textContent =
    (c.heldOut
      ? 'Projection error on ' +
        c.heldOut +
        ' points withheld from camera fitting was ' +
        c.heldOutRmsPx +
        ' pixels RMS at ' +
        c.width +
        ' px wide. '
      : '') + discrepancy
  $('#visit').href = '/?drive=' + stop.route + '&stop=' + slug + '&view=3d'
  if (!check.open) check.showModal()
}
function reveal() {
  $('#pair').style.setProperty('--split', $('#reveal').value + '%')
}
$('#reveal').oninput = reveal
$('#landmark').onchange = (e) => compare(e.target.value)
$('#compare').onclick = () =>
  compare(Object.keys(credit).find((k) => credit[k][0] === selected?.slug) || 'mission')
if (q.has('compare')) compare(q.get('compare'))
