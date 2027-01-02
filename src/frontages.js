import { stem } from './peninsula-mesh.js'
import { neighborhood } from './neighborhood.js'
import { drawTerrace } from './terraces.js'
import { drawHouse } from './houses.js'
import { drawCommercial } from './commercial.js'
import { campusLookup, campusWall, campusRoof } from './campus.js'
import { terminalWall } from './terminal.js'
import { photographedWall, retainedWall } from './building-atlas.js'
import { surveyFinish, surveyReturn } from './survey-returns.js'
import { cladding, wallFinish } from './cladding.js'
import { streetBay } from './street-bays.js'
import { retailBay } from './retail.js'
import { photoFront, photoBlade } from './storefronts.js'
import { hotelFacade, hotelShop, stFrancisWing } from './st-francis.js'
import { archetype, modelWall, detailBatches } from './architecture.js'
import { buildingTop } from './crown.js'
import { isBaySupport } from './bay-bridge.js'
import * as T from 'three'

// Ground-level tile estimates need their wall height above the high side
// of a sloping lot. A mean over the outline can leave a single metre of
// facade uphill. Do this before clipping so flyovers see the same envelope.
export function gradedFootprint(b, detail) {
  if (
    !String(b.id).startsWith('tile-') ||
    b.base ||
    b.survey ||
    b.facility ||
    b.tapers ||
    detail?.height ||
    detail?.photos ||
    (!b.estimatedHeight && (!b.defaultExtrusion || b.context))
  )
    return b
  // Context already turns recorded levels into a height (with roof rise).
  // A separate level-only match follows the same nominal floor spacing.
  const levels = b.context?.levels ?? detail?.levels
  const height =
    !b.context && Number.isFinite(levels) && levels >= 1 && levels <= 120 ? levels * 3.35 : b.height
  return { ...b, height, highSideGrade: true }
}

// Commercial bays are generated only where a source record matched the
// footprint. Address-only records receive a plaque rather than a shop.
const hash = (text) => {
  let value = 5381
  for (const ch of String(text)) value = Math.imul(value, 33) ^ ch.charCodeAt(0)
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d)
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b)
  return (value ^ (value >>> 16)) >>> 0
}
const neutral = [0xa49b91, 0xb9b0a5, 0x999087, 0x90827a, 0xb8b2a0, 0xaeb1b3]
const palette = [
  '#163530',
  '#2b2d34',
  '#683d34',
  '#203748',
  '#e9d8bb',
  '#771e27',
  '#263e33',
  '#e0dacd',
  '#43372e',
]
const color = (code) => new T.Color(code).toArray()
const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const food = /cafe|ice_cream|restaurant|bakery|coffee|bar|pub|deli|tea|food/
function style(b, meta, seed) {
  const tag = meta?.material || meta?.use || ''
  if (/glass|office|commercial/.test(tag)) return 0
  if (/brick|warehouse|industrial/.test(tag)) return 1
  if (/stone|hotel|historic/.test(tag)) return 2
  if (/concrete|apartments/.test(tag)) return 3
  return b.height > 50 ? [0, 3, 0, 2][seed % 4] : [1, 2, 3, 0, 2, 1][seed % 6]
}
function facadeTone(meta, seed) {
  const val = meta?.color
  if (typeof val === 'string' && (/^#[a-f\d]{6}$/i.test(val) || Object.hasOwn(T.Color.NAMES, val)))
    return new T.Color(val).lerp(new T.Color(0xffffff), 0.35).toArray()
  return new T.Color(neutral[seed % neutral.length])
    .multiplyScalar(1.45 + ((seed >> 4) & 31) * 0.026)
    .toArray()
}
function outward(outline) {
  let sum = 0
  for (let i = 0; i < outline.length; i++) {
    const [x, z] = outline[i],
      [u, v] = outline[(i + 1) % outline.length]
    sum += x * v - u * z
  }
  return sum > 0 ? 1 : -1
}
export function displayFor(category, seed) {
  if (/bakery|pastry|confectionery/.test(category)) return 8
  if (/books|stationery/.test(category)) return 11
  if (/coffee|ice_cream|cafe|tea/.test(category)) return [9, 8, 5][seed % 3]
  if (food.test(category)) return [10, 5, 9][seed % 3]
  if (/hotel|office|bank|lawyer/.test(category)) return seed % 2 ? 4 : 7
  if (/boutique|clothes|jewelry|fashion|shoes/.test(category)) return 6
  if (/electronics|computer|mobile_phone|video_games|optician/.test(category)) return 7
  return [4, 6, 7, 9][seed % 4]
}
function drawLegend(ctx, x, y, record, seed) {
  if (record.facility) {
    ctx.fillStyle = '#075986'
    ctx.fillRect(x, y, 512, 96)
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = 'bold 55px Arial'
    ctx.fillText(record.name, x + 256, y + 51, 472)
    return
  }
  const number = record.address?.match(/^\d+[\w-]*/)?.[0]
  const addressOnly = !record.name
  const bg = addressOnly ? '#282821' : palette[seed % palette.length]
  const ink = ['#e9d8bb', '#e0dacd'].includes(bg) ? '#21231f' : '#fff4d7'
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 96)
  ctx.fillStyle = ink
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  if (addressOnly) {
    ctx.font = 'bold 71px Georgia'
    ctx.fillText(number || record.address, 256, 52, 458)
  } else {
    const serif = seed % 3 === 1 || /cafe|hotel|boutique|jewelry/.test(record.category)
    const text = seed % 5 === 2 ? record.name.toLocaleUpperCase() : record.name
    ctx.font = serif ? 'bold 60px Georgia' : 'bold 60px Arial'
    ctx.fillText(text, 256, 50, 462)
    if (seed % 3 === 1) {
      ctx.fillRect(6, 5, 500, 2)
      ctx.fillRect(6, 89, 500, 2)
    }
  }
  ctx.restore()
}

// A single atlas per visible neighborhood keeps the number of draw calls
// independent of the number of tenants along the street.
// Untagged outer ways may inherit building=roof from an OSM relation.
// Keep open space under them. Reviewed structures take precedence through
// the usual skip set, and trim the footprint before adding any supports.
export function openRoof(b, city, roofs, edges, polygon) {
  const ring = b.outline
  const ground = ring.map(([x, z]) => city.ground(x, z))
  const high = ground.reduce((sum, y) => sum + y, 0) / ground.length + b.height
  const low = high - Math.min(0.42, b.height * 0.12)
  if (!Number.isFinite(low) || low <= Math.max(...ground)) return
  const tone = color(b.roofColor || '#b3b3ac')
  polygon(roofs, ring, high, tone)
  polygon(edges, ring, low, [0.53, 0.53, 0.51])
  for (const [i, [x, z]] of ring.entries()) {
    const [u, v] = ring[(i + 1) % ring.length]
    edges.quad(
      [x, low, z],
      [u, low, v],
      [u, high, v],
      [x, high, z],
      Math.hypot(u - x, v - z) / 3,
      (high - low) / 3,
      tone,
    )
    stem(edges, [x, ground[i] - 0.25, z], [x, low, z], 0.09, 0.09, [0.32, 0.33, 0.32], 8)
  }
}

export function createFrontages({ Batch, group, walls, masonry, trim, solid }) {
  const found = []
  function build(city, records, skip, x, z, roofs, polygon, clearance, corridor) {
    found.length = 0
    const decide = city.tiled || city.districtStats?.buildings ? neighborhood(city, records, x, z) : null
    const campusFor = campusLookup(city)
    const lots = [],
      kinds = {}
    const features = detailBatches(Batch, group)
    for (const key of Object.keys(cladding)) features.materials[key] ??= new Batch()
    features.materials.paintedPlaster = new Batch()
    const photos = new Map(),
      photoWalls = new Map()
    function realSurface(asset) {
      if (!photos.has(asset.image)) photos.set(asset.image, new Batch())
      return photos.get(asset.image)
    }
    const surfaces = walls.map(() => new Batch()),
      lower = masonry.map(() => new Batch())
    const edges = new Batch(),
      canvas =
        typeof OffscreenCanvas === 'function'
          ? new OffscreenCanvas(1, 1)
          : document.createElement('canvas'),
      g = canvas.getContext('2d')
    const placards = new Batch(),
      awnings = new Batch(),
      queued = []
    for (const original of [...city.buildings, ...(records?.additionalBuildings || [])]) {
      const b = original
      if (!b.outline.length || b.height < 1 || skip.has(b.id) || isBaySupport(city, b)) continue
      const [u, v] = b.outline[0]
      const distance = Math.hypot(u - x, v - z)
      if (distance > (b.height > 60 ? 2600 : b.height > 18 ? 840 : 470)) continue
      if ((b.osmRelation || b.district === 'corridor') && b.use === 'roof') {
        for (const { building } of clearance.clip(b)) openRoof(building, city, roofs, edges, polygon)
        continue
      }
      const record = records?.materials?.get(original)
      const detail = original.facadeTags ? { ...original.facadeTags, ...record } : record
      let meta = b.survey
        ? { ...detail, height: b.height, levels: b.survey.levels, use: 'historic' }
        : b.context
          ? { ...detail, levels: b.context.levels || detail?.levels, height: b.height }
          : detail
      const campus = campusFor(b, detail)
      const finish = !campus && surveyFinish(b)
      if (campus) meta = { ...meta, use: campus.use, material: campus.material }
      const plan = campus || (!city.tiled && !b.district) ? null : decide?.(b, meta, records?.get(b))
      if (plan) meta = { ...meta, use: plan.kind }
      let footprint = gradedFootprint(original, detail)
      // A steep lot can bury most of a short, photographed street facade
      // when the roof is referenced to the mean elevation of the entire lot.
      // Move the roof datum before the clearance test so it sees the same top.
      if (b.survey && !b.base && !b.tapers && Object.keys(b.survey.walls || {}).length) {
        const samples = b.outline.map(([x, z]) => city.ground(x, z))
        const mean = samples.reduce((a, b) => a + b, 0) / samples.length
        const lip = Math.max(
          ...Object.keys(b.survey.walls).flatMap((k) => [
            samples[+k],
            samples[(+k + 1) % samples.length],
          ]),
        )
        if (mean + b.height - lip < Math.min(3.8, b.height * 0.65))
          footprint = { ...footprint, highSideGrade: true }
      }
      // Keep the eave and ridge within the same envelope tested for overpasses.
      // A typical two-level terrace is only inferred on default tile heights.
      if (
        plan?.kind === 'terrace' &&
        b.defaultExtrusion &&
        !b.context &&
        !meta?.height &&
        !meta?.levels &&
        plan.area > 72
      )
        footprint = { ...footprint, height: 7.55 }
      const seed = hash(b.id || [u, v])
      for (const { building: b, entries: all } of clearance.clip(
        footprint,
        records?.get(original) || [],
      )) {
        const hotel = b.outline === original.outline && stFrancisWing(city, b)
        const design = archetype(b, meta, seed)
        design.material = hotel ? 'ashlar' : wallFinish(design, meta)
        const kind = b.look === 1 ? 0 : b.look === 2 ? 3 : style(b, meta, seed)
        const tint = hotel
          ? [0.67, 0.6, 0.52]
          : facadeTone(b.color ? { ...meta, color: b.color } : meta, seed)
        const winding = outward(b.outline)
        const grounds = b.outline.map(([a, c]) => city.ground(a, c))
        const base =
          b.highSideGrade && !b.base
            ? Math.max(...grounds)
            : grounds.reduce((a, c) => a + c, 0) / grounds.length
        const bottom = b.base > 0 ? base + b.base : Math.min(...grounds) - 1.3
        const fullTop = Math.max(base + b.base + (meta?.height ?? b.height), Math.max(...grounds) + 1)
        if (plan && !all.some((r) => r.name)) {
          const render =
            plan.kind === 'house' ? drawHouse : plan.kind === 'terrace' ? drawTerrace : drawCommercial
          const spec = {
            b,
            meta,
            seed,
            grounds,
            bottom,
            base,
            top: fullTop,
            tint,
            roofs,
            polygon,
            materials: features.materials,
            edges,
            corridor,
            design,
            distance: corridor.distance(u, v),
            style: plan.style,
            street: plan.street,
            clearance,
            front: b.outline === original.outline ? plan.front : undefined,
            intact: b.outline === original.outline,
            kind: plan.kind,
          }
          const built = render(spec)
          if (built) {
            kinds[plan.kind] = (kinds[plan.kind] || 0) + 1
            if (b.outline === original.outline)
              lots.push({ ...plan, ...built, seed, outline: b.outline })
            continue
          }
        }
        const { eave: top, removed } = (campus?.dome ? campusRoof : buildingTop)({
          design,
          intact: b.outline === original.outline,
          groundMax: Math.max(...grounds),
          b,
          meta,
          seed,
          base,
          top: fullTop,
          roofs,
          polygon,
          edges,
          wall: surfaces[kind],
          tint,
          distance: corridor.distance(u, v),
        })
        const levels = meta?.levels
          ? Math.max(1, meta.levels - removed)
          : Math.max(1, Math.round((top - base - b.base) / 3.45))
        for (let i = 0; i < b.outline.length; i++) {
          const a = b.outline[i],
            e = b.outline[(i + 1) % b.outline.length]
          const width = Math.hypot(a[0] - e[0], a[1] - e[1])
          if (width < 0.05) continue
          const nx = (winding * (e[1] - a[1])) / width,
            nz = (winding * (a[0] - e[0])) / width
          const pt = (t, h, o = 0) => [
            a[0] + (e[0] - a[0]) * t + nx * o,
            h,
            a[1] + (e[1] - a[1]) * t + nz * o,
          ]
          const recordsOnEdge = all.filter((r) => r.edge === i)
          const { distance: wallDistance, facing } = corridor.wall(a, e, nx, nz, width)
          const detailed = wallDistance < 310 && !b.base && width > 2.4
          const y1 = grounds[i],
            y2 = grounds[(i + 1) % grounds.length]
          // Only a single intact, measured bay can replace an upper story.
          const tall =
            recordsOnEdge.length === 1 &&
            b.outline === original.outline &&
            recordsOnEdge[0].photo?.tallBay
              ? recordsOnEdge[0].photo
              : null
          const fit = tall
            ? Math.min(1, (width * 0.92) / tall.width, (top - Math.max(y1, y2) - 0.14) / tall.height)
            : 0
          const tallHeight = fit >= 0.8 ? fit * tall.height : 0
          const lobby = detailed
            ? Math.min(top, Math.max(y1, y2) + (tallHeight ? tallHeight + 0.14 : 3.85))
            : bottom
          const shell = detailed ? features.materials[design.material] : kind === 1 ? lower[0] : lower[1]
          const mass =
            b.look === 3 ||
            meta?.use === 'garage' ||
            /industrial|parking|shed|storage/.test(meta?.use || '')
          const surveyed = retainedWall(original, b, i)
          if (surveyed && wallDistance < 300 && !b.base && top > Math.max(y1, y2) + 1) {
            if (surveyed.relief)
              photoWalls.set(surveyed.id, {
                id: surveyed.id,
                building: b.id,
                material: 'store:' + surveyed.image,
              })
            photographedWall({
              face: surveyed,
              pt,
              width,
              y1,
              y2,
              bottom,
              top,
              shell,
              edges,
              realSurface,
              trim: b.survey.trim,
              tint,
            })
            for (const r of recordsOnEdge)
              found.push({
                ...r,
                buildingPhoto: surveyed.source,
                nx,
                nz,
                location: city.unproject(r.frontX, r.frontZ).reverse(),
              })
            continue
          }
          if (b.facility) {
            terminalWall({
              facility: b.facility,
              materials: features.materials,
              pt,
              width,
              top,
              bottom,
              near: wallDistance < 230,
              ground: base + b.base,
              sign: (q) =>
                queued.push({
                  r: { name: b.facility.name, facility: true },
                  seed,
                  priority: wallDistance,
                  q,
                  nx,
                  nz,
                  w: 5.56,
                  height: 1.02,
                }),
            })
            continue
          }
          const facade = meta?.photos?.[i]
          if (
            facade &&
            detailed &&
            !hotel &&
            b.outline === original.outline &&
            top > Math.max(y1, y2) + 1
          ) {
            // RenderSurface is orthorectified and ordered as seen from the street.
            // Never stretch the recording onto a trimmed or re-indexed wall.
            const left = winding > 0 ? 1 : 0,
              right = 1 - left
            const foot = Math.min(y1, y2) - 0.15
            realSurface(facade).quad(
              pt(left, foot, 0.05),
              pt(right, foot, 0.05),
              pt(right, top, 0.05),
              pt(left, top, 0.05),
            )
            for (const r of recordsOnEdge)
              found.push({
                ...r,
                facade,
                nx,
                nz,
                location: city.unproject(r.frontX, r.frontZ).reverse(),
              })
            continue
          }
          if (campus && !recordsOnEdge.some((r) => r.name || r.photo)) {
            campusWall({
              campus,
              pt,
              width,
              bottom,
              top,
              levels,
              ground: Math.max(y1, y2),
              materials: features.materials,
              near: wallDistance < 165,
              seed: seed + i,
            })
            continue
          }
          if (finish && !recordsOnEdge.length && !b.base) {
            surveyReturn({
              finish,
              pt,
              width,
              bottom,
              top,
              ground: Math.max(y1, y2),
              materials: features.materials,
              levels,
              distance: wallDistance,
              intact: b.outline === original.outline,
              seed: seed + i,
            })
            continue
          }
          if (hotel && detailed && i >= 5 && i <= 14) {
            hotelFacade({ i, pt, width, lobby, top, realSurface, edges, shell })
          } else if (
            width > 2.1 &&
            wallDistance < (facing < 24 ? 264 : 148) &&
            top - lobby > 0.28 &&
            width < 250
          ) {
            const deep = wallDistance < 133 && !b.base && width > 2.6 && facing < 2
            modelWall({
              deep,
              parking: /parking|garage/.test(meta?.use || ''),
              escape:
                !b.base &&
                city.center?.[1] < -52 &&
                city.center[0] > 24 &&
                city.center[0] < 58 &&
                ((seed >>> 5) + i) % 3 === 1 &&
                b.outline === original.outline,
              materials: features.materials,
              design,
              pt,
              width,
              top,
              lobby,
              levels: Math.max(1, levels - (detailed ? 1 : 0)),
              tint,
              near: wallDistance < 159 && !b.base && width > 2.4 && facing < 17,
              mass,
              hasTenants: recordsOnEdge.some((r) => r.name),
              y1,
              y2,
              explicitColor: b.color || meta?.color,
            })
          } else if (top - lobby > 0.15) {
            const floors = Math.max(1, levels - (detailed ? 1 : 0))
            const windows = width >= 1.8 && !mass
            const face = windows ? surfaces[kind] : shell
            face.quad(
              pt(0, lobby),
              pt(1, lobby),
              pt(1, top),
              pt(0, top),
              windows ? Math.max(1, Math.round(width / (2.55 + (seed % 7) * 0.17))) / 5 : width / 4,
              windows ? floors / (kind === 1 ? 4 : 5) : (top - lobby) / 4,
              tint,
              ((seed + i) % 5) / 5,
            )
          }
          if (!detailed) continue
          shell.quad(
            pt(0, bottom, 0.016),
            pt(1, bottom, 0.016),
            pt(1, lobby, 0.016),
            pt(0, lobby, 0.016),
            width / 3,
            (lobby - bottom) / 3,
            tint,
            (seed % 23) / 23,
            (bottom - lobby) / 3,
          )
          // Stone coping and projecting cornices give side light an actual edge.
          edges.quad(
            pt(0, lobby, -0.01),
            pt(1, lobby, -0.01),
            pt(1, lobby, 0.24),
            pt(0, lobby, 0.24),
            width / 2,
            0.2,
            tint,
          )
          edges.quad(
            pt(0, lobby - 0.12, 0.24),
            pt(1, lobby - 0.12, 0.24),
            pt(1, lobby + 0.03, 0.24),
            pt(0, lobby + 0.03, 0.24),
            width / 2,
            0.1,
            tint,
          )
          // Reserve the actual extent after centering and clipping, including
          // a narrow margin for the returns on the neighboring frame.
          const occupied = []
          const loc = (record) =>
            clamp(Math.hypot(record.frontX - a[0], record.frontZ - a[1]) / width, 0, 1)
          const sections = recordsOnEdge.sort((a, b) => loc(a) - loc(b))
          sections.forEach((r, k) => {
            const seed = hash(r.id || r.name),
              t = loc(r)
            const start = k > 0 ? (loc(sections[k - 1]) + t) / 2 : 0
            const end = k + 1 < sections.length ? (loc(sections[k + 1]) + t) / 2 : 1
            const space = (end - start) * width
            if (space < 1.2) return
            const photo = r.photo?.tallBay && !tallHeight ? null : r.photo
            const photoWidth = photo?.tallBay ? fit * photo.width : photo?.signOnly ? 0 : photo?.width
            const span =
              (r.name ? Math.min(photoWidth || 14, space * 0.92) : Math.min(1.05, space * 0.7)) / width
            const center = clamp(t, start + span * 0.51, end - span * 0.51)
            const l = center - span / 2,
              rr = center + span / 2
            const [fx, fz] = along(a, e, center),
              ground = city.ground(fx, fz)
            const h = Math.min(
              lobby - ground - 0.13,
              tallHeight || (photo?.signOnly ? 3.5 : photo?.height) || 3.5,
            )
            if (h < 1.5) return
            if (r.name) occupied.push([l - 0.14 / width, rr + 0.14 / width])
            const placed = {
              ...r,
              photo,
              frontX: fx,
              frontZ: fz,
              nx,
              nz,
              location: city.unproject(fx, fz).reverse(),
            }
            found.push(placed)
            // Record the physical sign only if it is submitted for drawing.
            // A mapped tenant may miss the atlas limit or be clipped away.
            if (photo?.signOnly) {
              if (top - ground >= photo.bladeBase + photo.bladeHeight && b.outline === original.outline)
                photoBlade({
                  batch: realSurface(photo),
                  photo,
                  x: fx,
                  z: fz,
                  nx,
                  nz,
                  ground,
                  trim: edges,
                })
              else placed.photo = null
            }
            if (photo && !photo.signOnly) {
              if (photo.tallBay) {
                // Continue the measured entrance's metal surround down to
                // the pavement. Keep the return outside the photographed glass.
                const trim = features.materials.aluminum,
                  aluminum = [0.45, 0.43, 0.4]
                const step = Math.min(0.19 / width, span * 0.045)
                for (const [t, offset] of [
                  [l, step],
                  [rr, -step],
                ]) {
                  trim.quad(
                    pt(t, ground - 0.19, 0.026),
                    pt(t, ground - 0.19, 0.32),
                    pt(t, ground + h, 0.32),
                    pt(t, ground + h, 0.026),
                    1,
                    1,
                    aluminum,
                  )
                  trim.quad(
                    pt(t, ground - 0.19, 0.32),
                    pt(t + offset, ground - 0.19, 0.32),
                    pt(t + offset, ground + h, 0.32),
                    pt(t, ground + h, 0.32),
                    1,
                    1,
                    aluminum,
                  )
                }
                trim.quad(
                  pt(l, ground + 0.06, 0.124),
                  pt(rr, ground + 0.06, 0.124),
                  pt(rr, ground + 0.06, 0.45),
                  pt(l, ground + 0.06, 0.45),
                  1,
                  1,
                  aluminum,
                )
                trim.quad(
                  pt(l, ground - 0.13, 0.45),
                  pt(rr, ground - 0.13, 0.45),
                  pt(rr, ground + 0.06, 0.45),
                  pt(l, ground + 0.06, 0.45),
                  1,
                  1,
                  aluminum,
                )
              }
              placed.sign = { center: pt(center, ground + h / 2, 0.114), width: span * width, height: h }
              photoFront({
                batch: realSurface(r.photo),
                photo: r.photo,
                x: fx,
                z: fz,
                nx,
                nz,
                ground,
                width: span * width,
                height: h,
                trim: edges,
              })
              return
            }
            if (
              hotel &&
              !r.logo &&
              hotelShop({ r, realSurface, pt, edges, center, width, span, ground, h })
            ) {
              placed.sign = {
                center: pt(center, ground + h - 0.23, 0.17),
                width: Math.min(2.36, span * width),
                height: 0.68,
              }
              return
            }
            const canopy =
              r.name && h > 3.04 && (food.test(r.category) ? seed % 3 !== 0 : seed % 5 === 1)
            const dist = corridor.distance(fx, fz)
            const bay = r.name
              ? retailBay({
                  materials: features.materials,
                  awnings,
                  x: fx,
                  z: fz,
                  nx,
                  nz,
                  ground,
                  width: span * width,
                  height: h,
                  seed,
                  design,
                  kind: displayFor(r.category, seed),
                  canopy,
                  paint: color(palette[seed % palette.length]),
                  near: dist < 105,
                })
              : null
            const y = ground + (bay?.signY ?? 1.92)
            const w = r.name
              ? Math.min(span * width - 0.09, Math.max(2.45, r.name.length * 0.34))
              : span * width
            const height = bay ? Math.min(bay.maxSign, clamp(w / 5.35, 0.39, 0.68)) : 0.42
            const q = pt(center, y, bay?.depth ?? 0.13)
            if (r.logo && dist < 200) {
              const xo = bay?.depth ?? 0.14
              const corner = (a, b) => [fx + nz * a + nx * xo, y + b, fz - nx * a + nz * xo]
              const sw = Math.min(
                w / 2,
                Math.max(0.49, height * (r.logo.width / r.logo.height || 2.4) * 0.5),
              )
              const halfH = Math.min(0.58, sw / (r.logo.width / r.logo.height || 2.4))
              placed.sign = { center: corner(0, 0), width: 2 * sw, height: 2 * halfH }
              realSurface(r.logo).quad(
                corner(-sw, -halfH),
                corner(sw, -halfH),
                corner(sw, halfH),
                corner(-sw, halfH),
              )
              return
            }
            if (dist < 145) {
              // Prefer street-facing business names when the 64-label atlas
              // fills up. Break equal-distance ties with the tenant identity.
              const priority = dist + (r.name ? 0 : 42) + (facing < 2 ? 0 : 55)
              queued.push({ r: placed, seed, priority, q, nx, nz, w, height })
            }
          })
          const garage = mass && /garage|industrial|warehouse|parking|storage/.test(meta?.use || '')
          if ((!mass || garage) && width > 4.8) {
            const modern = ['curtain', 'ribbon', 'fin'].includes(design.style)
            const nominal = garage ? 5.4 : modern ? 3.65 : 3.1 + (seed % 9) * 0.19
            const count = Math.max(1, Math.round(width / nominal))
            for (let k = 0; k < count; k++) {
              const inset = modern ? 0.065 : garage ? 0.105 : 0.153
              const start = (k + inset) / count,
                end = (k + 1 - inset) / count
              const t = (start + end) / 2
              if (occupied.some(([left, right]) => start < right && end > left)) continue
              const y = city.ground(...along(a, e, t))
              if (y + 3.28 > lobby) continue
              const entry = (k === seed % count || (count >= 7 && (k + seed) % 6 === 1)) && width > 6
              streetBay({
                materials: features.materials,
                pt,
                width,
                start,
                end,
                y,
                entry,
                seed,
                k,
                design,
                near: wallDistance < 100,
                garage,
                elaborate: wallDistance < 112 && facing < 2,
              })
            }
          }
        }
      }
    }
    const count = Math.max(1, Math.ceil(Math.min(queued.length, 64) / 4))
    // Keep the full canvas proportional to actual signs, including the
    // sparsely populated stretches outside city centres.
    if (queued.length) {
      const scale = count <= 6 ? 2 : 1.5
      canvas.width = 2048 * scale
      canvas.height = count * 96 * scale
      g.scale(scale, scale)
    }
    queued
      .sort((a, b) => a.priority - b.priority || a.seed - b.seed)
      .slice(0, 64)
      .forEach(({ r, seed, q, nx, nz, w, height }, i) => {
        const col = i % 4,
          row = Math.floor(i / 4)
        drawLegend(g, col * 512, row * 96, r, seed)
        r.sign = { center: q, width: w, height }
        const corner = (h, y) => [q[0] + nz * h, q[1] + y, q[2] - nx * h]
        placards.quad(
          corner(-w / 2, -height / 2),
          corner(w / 2, -height / 2),
          corner(w / 2, height / 2),
          corner(-w / 2, height / 2),
          0.248,
          0.984 / count,
          [1, 1, 1],
          col / 4 + 0.001,
          1 - (row + 1) / count + 0.008 / count,
        )
      })
    for (const [image, batch] of photos) batch.draw(group, 'store:' + image, true)
    features.flush()
    surfaces.forEach((b, i) => b.draw(group, walls[i], true))
    lower.forEach((b, i) => b.draw(group, masonry[i], true))
    edges.draw(group, trim, true)
    awnings.draw(group, solid, true)
    if (queued.length) placards.draw(group, 'placards', true)
    return {
      found,
      photoWalls: [...photoWalls.values()],
      lots,
      kinds,
      lettering: queued.length ? g.getImageData(0, 0, canvas.width, canvas.height) : null,
    }
  }
  return { build }
}
