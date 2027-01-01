import { routeMarker, drawMarker } from './route-shields.js'
import { regionAt } from './regions.js'
import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'

// Tiles stay in Web Mercator until the final draw. Canvas sizes, labels and
// stroke weights are CSS pixels so road numbers stay legible on a small HUD.
const maps = new WeakMap()
const tileCache = new Map()
const paper = '#f4ecd3',
  ink = '#293534',
  sea = '#99cdd5'
const red = '#ed482b'
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const project = ([lon, lat]) => [
  (lon + 180) / 360,
  (1 - Math.asinh(Math.tan((clamp(lat, -85.05, 85.05) * Math.PI) / 180)) / Math.PI) / 2,
]
const index = fetch('/atlas/index.json')
  .then((r) => r.json())
  .catch(() => ({ excerpts: [] }))
let planet

async function getTile(z, x, y, local) {
  const id = [z, x, y].join('-')
  if (tileCache.has(id)) return tileCache.get(id)
  const request = (async () => {
    let url = `/atlas/${id}.pbf.gz`
    if (!local) {
      planet ??= fetch('https://tiles.openfreemap.org/planet', { signal: AbortSignal.timeout(8000) })
        .then((r) => r.json())
        .then((data) => data.tiles[0])
        .catch(() => {
          planet = null
        })
      const template = await planet
      if (!template) throw Error('Atlas offline')
      url = template.replace('{z}', z).replace('{x}', x).replace('{y}', y)
    }
    const r = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!r.ok) throw Error('Tile unavailable')
    let bytes = new Uint8Array(await r.arrayBuffer())
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
      bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    }
    return prepare(new VectorTile(new PbfReader(bytes)).layers, z, x, y)
  })().catch(() => {
    tileCache.delete(id)
  })
  if (tileCache.size >= 110) tileCache.delete(tileCache.keys().next().value)
  tileCache.set(id, request)
  return request
}

const styles = {
  urban: ['#efdfbe'],
  park: ['#c8d8ab'],
  wood: ['#aec798'],
  grass: ['#c1d7a4'],
  water: [sea, '#75b2bd', 0.7],
  waterway: [null, '#83bfc9', 1.25],
  ferry: [null, '#547f94', 0.8],
  boundary: [null, '#a98981', 0.7],
  minor: [null, '#fffcf4', 0.85],
  tertiary: [null, '#b2a487', 1.3, '#fffef2', 0.85],
  secondary: [null, '#ba9c78', 1.9, '#fff8db', 1.2],
  primary: [null, '#ba884b', 2.3, '#f9d279', 1.5],
  trunk: [null, '#c16e4c', 2.65, '#ffd570', 1.6],
  motorway: [null, '#bf644b', 3.05, '#ffd578', 1.6],
}
function prepare(layers, z, tx, ty) {
  const paths = {},
    labels = []
  for (const layerName of [
    'landuse',
    'landcover',
    'park',
    'water',
    'waterway',
    'boundary',
    'transportation',
    'building',
    'poi',
    'place',
    'water_name',
    'transportation_name',
  ]) {
    const layer = layers[layerName]
    if (!layer) continue
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i),
        p = f.properties,
        kind = p.class
      let key = layerName
      if (key === 'poi') {
        if (z >= 14 && p.name && f.type === 1 && p.rank < 15) {
          const { x, y } = f.loadGeometry()[0][0]
          labels.push({ name: p.name, x, y, rank: 14 })
        }
        continue
      }
      if (key === 'building' && z < 14) continue
      if (key === 'place' || key === 'water_name') {
        const rank =
          { city: 2, town: 3, village: 5, suburb: 8, hamlet: 9 }[kind] || (key === 'water_name' ? 6 : 0)
        const name = p['name:en'] || p.name
        if (!rank || !name || f.type !== 1) continue
        const pt = f.loadGeometry()[0][0]
        labels.push({ name, rank: rank + (p.rank || 0) * 0.01, kind, x: pt.x, y: pt.y })
        continue
      }
      if (key === 'transportation_name') {
        if (z >= 13 && f.type === 2 && p.name && !['path', 'service'].includes(kind)) {
          const line = f.loadGeometry()[0]
          const { x, y } = line[Math.floor(line.length / 2)]
          labels.push({ name: p.name, rank: 8, x, y })
        }
        if (f.type !== 2 || !p.ref || !['motorway', 'trunk', 'primary', 'secondary'].includes(kind))
          continue
        // Tile references are usually bare numbers with a separate network.
        // Never assume that every 101 is US 101 or that every 90 is I-90.
        const refs = String(p.ref)
          .split(';')
          .map((v) => v.trim())
          .filter((v) => v && v.length <= 19)
        if (!refs.length) continue
        const n = 2 ** z
        for (const line of f.loadGeometry()) {
          for (const t of [0.5, 0.2, 0.8]) {
            const { x, y } = line[Math.floor(line.length * t)]
            const lon = ((tx + x / 4096) / n) * 360 - 180,
              lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + y / 4096)) / n))) * 180) / Math.PI
            for (const ref of refs)
              labels.push({
                ref,
                network: p.network,
                lon,
                lat,
                x,
                y,
                rank: p.network === 'us-interstate' ? 1 : 4,
              })
          }
        }
        continue
      }
      if (key === 'landuse') {
        if (!['residential', 'neighbourhood', 'suburb', 'commercial', 'industrial'].includes(kind))
          continue
        key = 'urban'
      }
      if (key === 'landcover' || key === 'transportation') key = kind
      if (!Object.hasOwn(styles, key)) continue
      if (key === 'boundary' && !(p.admin_level <= 6)) continue
      const path = (paths[key] ??= new Path2D())
      for (const line of f.loadGeometry()) {
        path.moveTo(line[0].x, line[0].y)
        for (let j = 1; j < line.length; j++) path.lineTo(line[j].x, line[j].y)
        if (f.type === 3) path.closePath()
      }
    }
  }
  return { paths, labels }
}

function paintTile(ctx, tile, x, y, size, labels, dpr) {
  const scale = size / 4096 // OpenMapTiles extent
  const pixel = (pos) => Math.round(pos * dpr) / dpr
  ctx.save()
  ctx.beginPath()
  ctx.rect(pixel(x), pixel(y), pixel(x + size) - pixel(x), pixel(y + size) - pixel(y))
  ctx.clip()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  for (const [key, [fill, stroke, weight, inner, width]] of Object.entries(styles)) {
    const shape = tile.paths[key]
    if (!shape) continue
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(shape)
    }
    if (stroke) {
      if (key === 'boundary' || key === 'ferry') ctx.setLineDash([4 / scale, 3 / scale])
      ctx.strokeStyle = stroke
      ctx.lineWidth = weight / scale
      ctx.stroke(shape)
      ctx.setLineDash([])
    }
    if (inner) {
      ctx.strokeStyle = inner
      ctx.lineWidth = width / scale
      ctx.stroke(shape)
    }
  }
  ctx.restore()
  for (const l of tile.labels) {
    if (l.x >= 0 && l.x < 4096 && l.y >= 0 && l.y < 4096)
      labels.push({ ...l, x: x + l.x * scale, y: y + l.y * scale })
  }
}

// Reserve a narrow corridor so type cannot obscure a bend. Many long routes
// have thousands of points, so deduplicate samples into a small screen grid.
function routeMask(points, w, h) {
  const pitch = 5,
    cols = Math.ceil(w / pitch),
    rows = Math.ceil(h / pitch)
  const grid = new Uint8Array(cols * rows)
  let [px, py] = points[0]
  for (const [x, y] of points) {
    if (Math.min(px, x) < w && Math.max(px, x) >= 0 && Math.min(py, y) < h && Math.max(py, y) >= 0) {
      const steps = Math.min(cols + rows, Math.ceil(Math.hypot(x - px, y - py) / pitch))
      for (let i = 1; i <= steps; i++) {
        const u = Math.floor((px + ((x - px) * i) / steps) / pitch)
        const v = Math.floor((py + ((y - py) * i) / steps) / pitch)
        if (u >= 0 && u < cols && v >= 0 && v < rows) grid[v * cols + u] = 1
      }
    }
    px = x
    py = y
  }
  return (x, y, bw, bh) => {
    for (let row = Math.floor((y - bh / 2) / pitch); row < (y + bh / 2) / pitch; row++) {
      for (let col = Math.floor((x - bw / 2) / pitch); col < (x + bw / 2) / pitch; col++) {
        if (grid[row * cols + col]) return true
      }
    }
    return false
  }
}

function annotate(ctx, { w, h, points, from, to, picking }, labels) {
  if (picking) {
    from = to = null
    points = [[-1000, -1000]]
  }
  const overlapsRoute = routeMask(points, w, h)
  const factor = clamp(w / 460, 0.92, 1.23)
  const names = new Set(),
    boxes = []
  const first = points[0],
    last = points.at(-1)
  const reserve = (x, y, w, h) => boxes.push([x - w / 2, y - h / 2, x + w / 2, y + h / 2])
  const fits = (x, y, bw, bh) =>
    x >= bw / 2 &&
    x <= w - bw / 2 &&
    y >= bh / 2 &&
    y <= h - bh / 2 &&
    boxes.every(([l, t, r, b]) => x + bw / 2 < l || x - bw / 2 > r || y + bh / 2 < t || y - bh / 2 > b)
  const text = (name, x, y, fill) => {
    ctx.strokeStyle = '#fff9e8ef'
    ctx.lineWidth = 3.1
    ctx.strokeText(name, x, y)
    ctx.fillStyle = fill
    ctx.fillText(name, x, y)
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  reserve(...first, 17 * factor, 17 * factor)
  reserve(last[0], last[1] - 10 * factor, 25 * factor, 30 * factor)
  for (const [[x, y], place, pin] of [
    [first, from, false],
    [last, to, true],
  ]) {
    const name = (place?.name || place || '').split(',')[0]
    if (!name || names.has(name) || x < 0 || x > w || y < 0 || y > h) continue
    ctx.font = `bold ${14 * factor}px Georgia, serif`
    const width = ctx.measureText(name).width + 8
    if (width >= w) continue
    const ax = clamp(x, width / 2 + 3, w - width / 2 - 3)
    const positions = [
      [ax, y + (pin ? 18 : -20) * factor],
      [ax, y + (pin ? -40 : 20) * factor],
      [x + width / 2 + 15 * factor, y],
      [x - width / 2 - 15 * factor, y],
    ].filter(([u, v]) => fits(u, v, width, 16 * factor))
    const pos = positions.find(([u, v]) => !overlapsRoute(u, v, width, 16 * factor)) || positions[0]
    if (pos) {
      reserve(...pos, width, 16 * factor)
      names.add(name)
      text(name, ...pos, ink)
    }
  }
  labels.sort((a, b) => a.rank - b.rank)
  for (const l of labels) {
    const { x, y, name, ref, rank } = l
    if (ref) {
      if (rank > 1 && overlapsRoute(x, y, 31 * factor, 25 * factor)) continue
      if (!fits(x, y, 33 * factor, 26 * factor)) continue
      const marker = routeMarker(ref, { network: l.network, region: regionAt(l.lon, l.lat) })
      if (marker.kind === 'text' && ref.length > 5) continue
      const id = 'ref/' + marker.text
      if (names.has(id)) continue
      names.add(id)
      reserve(x, y, 40 * factor, 32 * factor)
      drawMarker(ctx, marker, x, y, 22 * factor, 'map')
      continue
    }
    if (names.has(name)) continue
    const water = Math.floor(rank) === 6
    const size = (rank < 3 ? 12.2 : rank < 4 ? 11.1 : 10.5) * factor
    ctx.font = water ? `italic ${size}px Georgia` : `${rank < 3 ? 'bold ' : ''}${size}px Arial`
    const width = ctx.measureText(name).width + 10 * factor
    if (!fits(x, y, width, size + 7) || overlapsRoute(x, y, width, size + 7)) continue
    reserve(x, y, width, size + 6)
    names.add(name)
    text(name, x, y, water ? '#256a81' : ink)
  }
  if (picking) return
  ctx.save()
  ctx.shadowColor = '#29231566'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 1
  ctx.strokeStyle = '#fffef5'
  ctx.fillStyle = '#1b2c31'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(...first, 6 * factor, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.translate(...last)
  ctx.scale(factor, factor)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(-1, -2, -10, -10, -10, -16)
  ctx.arc(0, -16, 10, Math.PI, 2 * Math.PI)
  ctx.bezierCurveTo(10, -10, 1, -2, 0, 0)
  ctx.fillStyle = red
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(0, -16, 3.6, 0, Math.PI * 2)
  ctx.fillStyle = 'white'
  ctx.fill()
  ctx.restore()
}

function paint(s) {
  const { w, h, dpr, points, tiles, scale, base } = s
  const labels = []
  const b = base.getContext('2d')
  b.setTransform(dpr, 0, 0, dpr, 0, 0)
  b.lineCap = b.lineJoin = 'round'
  b.fillStyle = paper
  b.fillRect(0, 0, w, h)
  for (const { tile, x, y, size } of tiles) paintTile(b, tile, x, y, size, labels, dpr)
  // Subtle printed grid, anchored to geographic coordinates.
  const grid = 2 ** Math.round(Math.log2(scale / 95))
  b.fillStyle = '#5a573513'
  const [left, top] = s.origin
  const step = scale / grid
  for (let x = -left % step; x < w; x += step) b.fillRect(x, 0, 0.8, h)
  for (let y = -top % step; y < h; y += step) b.fillRect(0, y, w, 0.8)
  b.beginPath()
  if (!s.picking) for (const xy of points) b.lineTo(...xy)
  const weight = w > 520 ? 5.3 : 4.3
  b.strokeStyle = '#fffdf2'
  b.lineWidth = weight + 2.7
  b.stroke()
  b.strokeStyle = red
  b.lineWidth = weight
  b.stroke()
  annotate(
    b,
    s,
    s.cover
      ? labels.filter((l) => !l.ref && l.rank < 3 && l.x < w * 0.8 && l.y > h * 0.15 && l.y < h * 0.72)
      : labels,
  )
  if (!s.picking && s.stops?.length) {
    b.save()
    b.textAlign = 'center'
    b.textBaseline = 'middle'
    b.font = 'bold 12px Arial'
    const markers = []
    for (const [i, stop] of s.stops.entries()) {
      const [u, v] = s.screen([stop.lon, stop.lat])
      // A loop ends at its start. Keep the first pin visible, and move
      // crowded numbers off the road with a short leader at this zoom.
      if (i && i === s.stops.length - 1 && Math.hypot(u - markers[0][0], v - markers[0][1]) < 1) continue
      let x = u,
        y = v
      const clear = (a, c) => markers.every(([m, n]) => Math.hypot(a - m, c - n) >= 23)
      if (!clear(x, y)) {
        for (let j = 0; j < 24; j++) {
          const r = 17 + 9 * Math.floor(j / 8)
          const a = u + r * Math.cos((j * Math.PI) / 4)
          const c = v + r * Math.sin((j * Math.PI) / 4)
          if (a < 12 || c < 12 || a > w - 12 || c > h - 12 || !clear(a, c)) continue
          x = a
          y = c
          b.strokeStyle = '#15433e'
          b.lineWidth = 1.5
          b.beginPath()
          b.moveTo(u, v)
          b.lineTo(x, y)
          b.stroke()
          break
        }
      }
      markers.push([x, y])
      b.fillStyle = '#15433e'
      b.strokeStyle = '#fff9df'
      b.lineWidth = 2
      b.beginPath()
      b.arc(x, y, 10, 0, Math.PI * 2)
      b.fill()
      b.stroke()
      b.fillStyle = '#ffffff'
      b.fillText(String(i + 1), x, y + 0.4)
    }
    b.restore()
  }
  if (s.picking)
    for (const [i, pin] of s.pins.entries()) {
      if (!pin) continue
      const [x, y] = s.screen(pin)
      b.lineWidth = 3
      b.fillStyle = i ? red : '#163c43'
      b.strokeStyle = 'white'
      b.beginPath()
      b.arc(x, y, 13, 0, Math.PI * 2)
      b.fill()
      b.stroke()
      b.fillStyle = 'white'
      b.textAlign = 'center'
      b.font = 'bold 15px Arial'
      b.fillText(i ? 'B' : 'A', x, y + 1)
    }
  blit(s)
}

function blit({ ctx, base, dpr, screen, progress, heading, offset: [ox, oy] }) {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(base, -Math.round(ox * dpr), -Math.round(oy * dpr))
  if (!progress) return
  ctx.save()
  ctx.scale(dpr, dpr)
  ctx.translate(-ox, -oy)
  ctx.translate(...screen(progress))
  ctx.rotate((heading * Math.PI) / 180)
  ctx.beginPath()
  ctx.moveTo(0, -12)
  ctx.lineTo(9, 10)
  ctx.lineTo(0, 6)
  ctx.lineTo(-9, 10)
  ctx.closePath()
  ctx.lineWidth = 2.5
  ctx.lineJoin = 'round'
  ctx.strokeStyle = 'white'
  ctx.fillStyle = '#153d67'
  ctx.shadowColor = '#10233866'
  ctx.shadowBlur = 3
  ctx.stroke()
  ctx.fill()
  ctx.restore()
}

async function loadTiles(canvas, s) {
  const { excerpts } = await index
  const {
    w,
    h,
    scale,
    origin: [left, top],
  } = s
  const contains = ([z, l, t, r, b], x, y) => x >= l && x < r + 1 && y >= t && y < b + 1
  const region = excerpts.find((rect) => {
    const size = scale / 2 ** rect[0]
    return (
      size > 35 &&
      size < 450 &&
      (w * h) / (size * size) < 64 &&
      contains(rect, (left + w / 2) / size, (top + h / 2) / size)
    )
  })
  const z = region?.[0] ?? clamp(Math.round(Math.log2(scale / 180)), 0, 14)
  const n = 2 ** z,
    size = scale / n
  const loads = []
  for (let i = Math.floor(left / size); i < (left + w) / size; i++) {
    for (let j = Math.max(0, Math.floor(top / size)); j < Math.min(n, (top + h) / size); j++) {
      const tx = ((i % n) + n) % n
      const local = excerpts.some((rect) => rect[0] === z && contains(rect, tx, j))
      loads.push(
        getTile(z, tx, j, local).then((tile) => {
          if (!tile || maps.get(canvas) !== s) return
          s.tiles.push({ tile, x: i * size - left, y: j * size - top, size })
          s.redraw ??= requestAnimationFrame(() => {
            s.redraw = null
            if (maps.get(canvas) === s) paint(s)
          })
        }),
      )
    }
  }
  await Promise.all(loads)
  if (s.redraw) {
    cancelAnimationFrame(s.redraw)
    if (maps.get(canvas) === s) paint(s)
  }
}

/** Draw the current route. Reuse the same coordinates array for cheap HUD updates.
 * Positions are [lon, lat]. Zoom 1 fits the route, heading is clockwise from north.
 * Invoke again when the canvas CSS size changes. Returns a promise for tile loading.
 */
export function drawAtlas(
  canvas,
  {
    coordinates,
    from,
    to,
    zoom = 1,
    center,
    progress,
    heading = 0,
    pins = [],
    picking = false,
    stops = [],
  },
) {
  const width = canvas.clientWidth,
    height = canvas.clientHeight,
    dpr = clamp(devicePixelRatio, 1.5, 3)
  if (!width || !height || !coordinates?.length) return
  // A manual pan always updates the geographic origin used on the next drag.
  const pad = 0
  const w = width + pad * 2,
    h = height + pad * 2
  const old = maps.get(canvas)
  const key = [w, h, dpr, zoom, pad, center, picking, ...pins, from?.name || from, to?.name || to].join(
    '|',
  )
  if (old?.coordinates === coordinates && old.key === key) {
    const [x, y] = center ? old.screen(center) : [w / 2, h / 2]
    const offset = [x - width / 2, y - height / 2]
    if (offset.every((v) => v >= 0 && v <= pad * 2)) {
      Object.assign(old, { progress, heading, offset })
      blit(old)
      return old.loaded
    }
  }
  const anchor = project(coordinates[0])[0]
  function world(p) {
    const [x, y] = project(p)
    return [x + Math.round(anchor - x), y]
  }
  let l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity
  const route = coordinates.map(world)
  for (const [x, y] of route) {
    l = Math.min(l, x)
    r = Math.max(r, x)
    t = Math.min(t, y)
    b = Math.max(b, y)
  }
  const scale = clamp(
    zoom *
      Math.min(
        (width - Math.min(132, width * 0.34)) / (r - l),
        (height - Math.min(85, height * 0.39)) / (b - t),
      ),
    width,
    2 ** 28,
  )
  const [cx, cy] = center ? world(center) : [(l + r) / 2, (t + b) / 2]
  const origin = [cx * scale - w / 2, cy * scale - h / 2]
  const view = ([x, y]) => [x * scale - origin[0], y * scale - origin[1]]
  canvas.geoView = {
    scale,
    unproject: (dx, dy) => [
      ((((cx + dx / scale) % 1) + 1) % 1) * 360 - 180,
      (Math.atan(Math.sinh(Math.PI * (1 - 2 * (cy + dy / scale)))) * 180) / Math.PI,
    ],
  }
  const base = document.createElement('canvas')
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  base.width = Math.ceil(w * dpr)
  base.height = Math.ceil(h * dpr)
  const s = {
    coordinates,
    key,
    ctx: canvas.getContext('2d'),
    w,
    h,
    dpr,
    base,
    scale,
    origin,
    tiles: [],
    offset: [pad, pad],
    screen: (p) => view(world(p)),
    points: route.map(view),
    cover: canvas.id === 'routePaper',
    pins,
    stops,
    picking,
    from,
    to,
    progress,
    heading,
  }
  maps.set(canvas, s)
  paint(s)
  s.loaded = loadTiles(canvas, s)
  return s.loaded
}
