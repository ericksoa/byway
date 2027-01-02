import { applyRelief } from './relief.js'
import { landscapePatch } from './landscape-regions.js'
import * as T from 'three'
import { bulbVerge } from './turnaround.js'
import { embankOpposite } from './carriageways.js'
import { clipLine } from './visible-roads.js'

// Approximate the hemisphere of sky blocked by nearby facades. Use the true
// footprint edges, including secondary building records, rather than a radius
// around the building center. Reuse the index across district replacements.
const footprintEdges = new WeakMap()
function wallIndex(buildings) {
  if (!buildings?.length) return
  if (footprintEdges.has(buildings)) return footprintEdges.get(buildings)
  const grid = new Map()
  const cell = (x) => Math.floor(x / 16)
  for (const b of buildings) {
    if (b.base > 2 || b.height < 1 || !b.outline?.length) continue
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity
    for (const [x, z] of b.outline) {
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, z)
      bottom = Math.max(bottom, z)
    }
    if (right - left > 1000 || bottom - top > 1000) continue
    for (let i = cell(left - 8); i <= cell(right + 8); i++)
      for (let j = cell(top - 8); j <= cell(bottom + 8); j++) {
        const key = i * 65536 + j
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key).push(b)
      }
  }
  footprintEdges.set(buildings, grid)
  return grid
}

export function wallShade(city, extra) {
  const primary = wallIndex(city?.buildings)
  const secondary = wallIndex(extra)
  function visibility(grid, id, x, z) {
    const walls = grid?.get(id)
    if (!walls) return 1
    let shadow = 0
    for (const w of walls) {
      let d = 64
      const ring = w.outline
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const start = ring[j],
          end = ring[i]
        const ax = x - start[0],
          az = z - start[1]
        const dx = end[0] - start[0],
          dz = end[1] - start[1]
        const t = Math.max(0, Math.min(1, (ax * dx + az * dz) / (dx * dx + dz * dz || 1)))
        d = Math.min(d, (ax - dx * t) ** 2 + (az - dz * t) ** 2)
      }
      if (d >= 64) continue
      // A narrow contact band and a softer, height-dependent penumbra.
      const height = Math.min(1, 0.55 + (w.height || 6) / 26)
      const strength = (0.42 / (1 + 1.7 * d) + (0.46 * height) / (1 + 0.078 * d)) * (1 - d / 64)
      shadow = Math.max(shadow, strength)
    }
    return 1 - shadow
  }
  return (x, z) => {
    const key = Math.floor(x / 16) * 65536 + Math.floor(z / 16)
    return Math.min(visibility(primary, key, x, z), visibility(secondary, key, x, z))
  }
}

// A tree on a downtown sidewalk need not imply a lawn. Combine several
// kinds of streetscape evidence before replacing the default hard surface.
// Keep the mask in map coordinates so opposite approaches see the same verge.
export function plantedVerge(features, x, z) {
  if (!features?.length) return
  const cover = new Map()
  const key = (x, z) => x * 65536 + z
  for (const { kind, line } of features) {
    const bit = { trees: 1, fence: 2, path: 4, hedge: 8 }[kind]
    if (!bit || !line?.length) continue
    const span = kind === 'trees' ? 11 : 8
    function mark(a, b) {
      for (let u = Math.ceil((a - span) / 2); u <= (a + span) / 2; u++)
        for (let v = Math.ceil((b - span) / 2); v <= (b + span) / 2; v++) {
          if ((u * 2 - a) ** 2 + (v * 2 - b) ** 2 > span ** 2) continue
          const k = key(u, v)
          cover.set(k, (cover.get(k) || 0) | bit)
        }
    }
    if (line.length === 1 && Math.hypot(line[0][0] - x, line[0][1] - z) < 440) mark(...line[0])
    for (let i = 1; i < line.length; i++) {
      const pair = clipLine(line[i - 1], line[i], x, z, 430)
      if (!pair) continue
      const [[a, b], [u, v]] = pair,
        n = Math.max(1, Math.ceil(Math.hypot(u - a, v - b) / 3))
      for (let j = 0; j <= n; j++) mark(a + ((u - a) * j) / n, b + ((v - b) * j) / n)
    }
  }
  return (a, b) => {
    const bits = cover.get(key(Math.round(a / 2), Math.round(b / 2))) || 0
    return (bits & (bits - 1)) !== 0
  }
}

// Rasterize land boundaries once per neighborhood. At street level a much
// denser mesh samples the DEM, including through slopes on either curb.
export function terrainPatch({ group, city, x, z, roadPoints, coastal, extra, lower, lots = [] }) {
  if (!city) return
  const landscape = landscapePatch(city, x, z)
  const vergeGrade = roadPoints.bulbs && bulbVerge(roadPoints.bulbs)
  const planted = plantedVerge(city.streetscape, x, z)
  const gridCover = city.districtGrid
  function covering(u, v) {
    if (!gridCover?.cover) return 0
    const { step, size, x0, z0, cover } = gridCover
    const i = Math.round((u - x0) / step),
      j = Math.round((v - z0) / step)
    return i >= 0 && j >= 0 && i < size && j < size ? cover[i + j * size] : 0
  }
  const habitat = gridCover?.habitat
    ? (u, v) => {
        const { step, size, x0, z0, habitat: pixels } = gridCover
        const i = Math.round((u - x0) / step),
          j = Math.round((v - z0) / step)
        return i >= 0 && j >= 0 && i < size && j < size ? pixels[j * size + i] : 255
      }
    : undefined
  const canvas =
    typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(1024, 1024)
      : document.createElement('canvas')
  const size = 1024,
    reach = city.tiled ? 1300 : 2350
  canvas.width = canvas.height = size
  const g = canvas.getContext('2d')
  g.setTransform(
    size / (reach * 2),
    0,
    0,
    size / (reach * 2),
    size / 2 - (x * size) / (reach * 2),
    size / 2 - (z * size) / (reach * 2),
  )
  const fill = (rows, color) => {
    g.fillStyle = color
    for (const ring of rows || []) {
      g.beginPath()
      for (const point of ring) g.lineTo(...point)
      g.fill()
    }
  }
  if (!city.land.length) {
    g.fillStyle = '#ff0000'
    g.fillRect(x - reach, z - reach, 2 * reach, 2 * reach)
  }
  fill(city.land, '#ff0000')
  // A small garden margin around an inferred home, outside the road mask.
  // Parking, water and more specific mapped cover take priority below.
  g.fillStyle = '#ff8800'
  g.strokeStyle = '#ff8800'
  g.lineJoin = 'round'
  for (const lot of lots) {
    if (lot.kind !== 'house') continue
    g.lineWidth = lot.style === 'arid' ? 6 : lot.style === 'pacific-northwest' ? 22 : 17
    g.beginPath()
    for (const p of lot.outline) g.lineTo(...p)
    g.closePath()
    g.fill()
    g.stroke()
  }
  fill(city.parkingLots, '#ff2300')
  fill(city.parks, '#ffff00')
  fill(city.woods, '#ffffff')
  fill(city.water, '#000000')
  fill(city.seas, '#0000ff')
  fill(city.islands, '#ff0000')
  fill(city.piers, '#ff0000')
  const bits = g.getImageData(0, 0, size, size).data
  function type(a, b) {
    const i = Math.floor(((a - x + reach) * size) / (2 * reach)),
      j = Math.floor(((b - z + reach) * size) / (2 * reach))
    const k = (i + j * size) * 4
    // A negative code keeps mapped parking outside all planted-cover classes.
    return !bits[k]
      ? 0
      : bits[k + 2]
        ? 3
        : bits[k + 1] > 200
          ? 2
          : bits[k + 1] > 65
            ? 4
            : bits[k + 1] > 15
              ? -1
              : 1
  }
  // Use separate 2.5 m cells near the driver to grade the land below the
  // actual roadbed. A broad flyover must not drag the street below it up.
  const grid = new Map(),
    key = (u, v) => Math.floor(u / 20) * 65536 + Math.floor(v / 20)
  for (const ribbon of [roadPoints, ...(roadPoints.feeders || [])])
    for (const p of ribbon) {
      const k = key(p.x, p.z)
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(p)
    }
  function closest(a, b) {
    const k = key(a, b)
    let best = 1e5,
      hit
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const rows = grid.get(k + i * 65536 + j)
        if (!rows) continue
        for (const p of rows) {
          const d = (a - p.x) ** 2 + (b - p.z) ** 2
          if (d < best) {
            best = d
            hit = p
          }
        }
      }
    return hit
  }

  // A separate sub-meter mask distinguishes sidewalks from wall footprints
  // and side roads. Mask-only fallback roads never seed new vegetation.
  const occ =
    typeof OffscreenCanvas === 'function'
      ? new OffscreenCanvas(1024, 1024)
      : document.createElement('canvas')
  occ.width = occ.height = 1024
  const mask = occ.getContext('2d')
  mask.setTransform(1.125, 0, 0, 1.125, 512 - x * 1.125, 512 - z * 1.125)
  mask.strokeStyle = '#00ff00'
  mask.lineCap = 'round'
  for (const { line, width, brunnel } of city.roads) {
    if (brunnel === 'tunnel' || brunnel === 'bridge' || !line?.length) continue
    if (!line.some(([u, v]) => Math.abs(u - x) < 520 && Math.abs(v - z) < 520)) continue
    mask.lineWidth = Math.max(2, Math.min(22, Number(width) || 5)) + 0.4
    mask.beginPath()
    for (const [u, v] of line) mask.lineTo(u, v)
    mask.stroke()
  }
  mask.fillStyle = '#ff0000'
  for (const buildings of [city.buildings, extra || []])
    for (const b of buildings) {
      if (b.base > 7 || !b.outline.length) continue
      const [u, v] = b.outline[0]
      if (Math.abs(u - x) > 640 || Math.abs(v - z) > 640) continue
      mask.beginPath()
      for (const pt of b.outline) mask.lineTo(...pt)
      mask.fill()
    }
  const hard = mask.getImageData(0, 0, 1024, 1024).data
  // Estimate local building cover over roughly one block from the existing
  // footprint mask. Dense blocks and mapped hard surfaces keep their material.
  const density = new Uint16Array(16 * 16)
  for (let j = 0; j < 1024; j += 4)
    for (let i = 0; i < 1024; i += 4) {
      if (hard[(j * 1024 + i) * 4] > 88) density[(j >> 6) * 16 + (i >> 6)]++
    }
  function openGround(a, b) {
    const i = Math.floor(a * 1.125 + 512),
      j = Math.floor(b * 1.125 + 512)
    if (i < 64 || j < 64 || i >= 960 || j >= 960 || blocked(x + a, z + b, 0, false)) return false
    const center = (j >> 6) * 16 + (i >> 6)
    let walls = 0
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) walls += density[center + v * 16 + u]
    return walls < 9 * 256 * 0.16
  }
  function blocked(a, b, r, mapped) {
    const i = Math.floor((a - x) * 1.125 + 512),
      j = Math.floor((b - z) * 1.125 + 512)
    for (let u = i - Math.ceil(r); u <= i + Math.ceil(r); u++)
      for (let v = j - Math.ceil(r); v <= j + Math.ceil(r); v++) {
        const k = (v * 1024 + u) * 4
        if (hard[k] > 88 || (!mapped && hard[k + 1] > 80)) return true
      }
    return false
  }
  const intervals = [0]
  while (intervals.at(-1) < reach) {
    const n = intervals.at(-1)
    intervals.push(n + (n < 137 ? 2.5 : n < 350 ? 6 : n < 840 ? 16 : 42))
  }
  const axis = [
    ...intervals
      .slice(1)
      .reverse()
      .map((a) => -a),
    ...intervals,
  ]
  const shade = wallShade(city, extra)
  const pos = [],
    uv = [],
    colors = [],
    index = []

  for (const b of axis)
    for (const a of axis) {
      const u = x + a,
        v = z + b,
        kind = type(u, v)
      const community = habitat ? habitat(u, v) & 15 : 15
      const wild = community > 0 && community < 15 && kind === 1
      const mapped = kind === 1 ? covering(u, v) : 0
      const lawn = kind > 0 && (mapped || planted?.(u, v)) && !blocked(u, v, 0, false)
      const ground = city.ground(u, v)
      let y = ground - 0.32,
        verge = false,
        paved = 0
      if (!kind) {
        const i = Math.floor(((u - x + reach) * size) / (2 * reach))
        const j = Math.floor(((v - z + reach) * size) / (2 * reach))
        const sea = bits[(i + j * size) * 4 + 2] > 127
        y = sea || ground < 2 ? Math.min(-3, ground - 0.65) : ground - 0.65
      }
      // The mapped connector provides its own tunnel shell and island mesh.
      if (coastal && city.id === 'us/san-francisco') {
        const [lat, lon] = city.unproject(u, v)
        if (lat >= 37.805 && lat <= 37.834 && lon >= -122.381 && lon <= -122.356) y = -5
      }
      if (Math.abs(a) < 480 && Math.abs(b) < 480) {
        const p = closest(u, v)
        if (p && !p.bay) {
          const off = Math.abs((u - p.x) * p.dx + (v - p.z) * p.dz)
          const along = (u - p.x) * p.dz - (v - p.z) * p.dx
          // On narrow highways the 30 m habitat cell often contains
          // mostly road. Keep that classification from paving the cliff.
          const openShoulder =
            wild ||
            (habitat &&
              p.row?.ref === 'CA-1' &&
              p.row.highway === 'primary' &&
              !p.row.oneway &&
              (!p.row.sidewalk || p.row.sidewalk === 'no' || p.row.sidewalk === 'separate'))
          if (!openShoulder && !p.freeway && !p.row?.bridge && !p.row?.tunnel && Math.abs(along) < 8)
            paved = 1 - T.MathUtils.smoothstep(off - p.half, 7, 23)
          const cutting = (p.rampSeam || p.feeder) && ground - p.y > 0.45
          verge =
            ((city.tiled && p.freeway) || cutting || openShoulder) &&
            off > p.half - 1 &&
            off < p.half + 18 &&
            Math.abs(along) < 9 &&
            !blocked(u, v, 0, !cutting)
          if (off < p.half + 13 && Math.abs(along) < 8) {
            const target = p.y + along * p.grade - 0.24
            // Match paved service courts to the back of the walk as well,
            // without painting grass onto the hard surface or lifting a side road.
            const court =
              kind === 1 &&
              p.row?.highway === 'service' &&
              off > p.half + 0.15 &&
              !blocked(u, v, 0, false)
            if (
              (lawn || court) &&
              !p.freeway &&
              !p.row?.bridge &&
              !p.row?.tunnel &&
              Math.abs(y - target) < 1.6
            ) {
              // Grade from just under the back edge of the walk down to
              // the local DEM. All roots, paths and posts sample this mesh.
              const back = p.y + along * p.grade + 0.12
              const s = off - p.half
              y = back + (y - back) * T.MathUtils.smoothstep(s, 2.65, 12)
              y = target + (y - target) * T.MathUtils.smoothstep(s, 0.15, 2.15)
            } else if (y > target || (kind && p.highwayFit && !p.row?.bridge && !p.row?.tunnel))
              // The road bench can be higher than the bare-earth sample on
              // an exposed slope. Feather that fill into the same shoulder
              // as a cutting, leaving open water and spans untouched.
              y = target + (y - target) * T.MathUtils.smoothstep(off, p.half + 2, p.half + 13)
          }
        }
      }
      if (vergeGrade && kind) y = vergeGrade(u, v, y)
      pos.push(u, y, v)
      uv.push(u / 6, v / 6)

      // Green excess marks planted land. Only on those vertices, red carries
      // the dry-grass fraction and low blue identifies actual forest polygons.
      if (
        lawn ||
        (kind !== -1 && verge) ||
        kind >= 2 ||
        (kind === 1 && (city.tiled ? city.buildings.length < 20 : !city.buildings.length))
      ) {
        const cover = kind === 3 ? 0.54 : kind === 2 ? 0.71 : 1
        const local = community
        const dryness =
          local === 1 || local === 4 || local === 13 || local === 14
            ? 0.14
            : local === 6 || local === 11
              ? 0.52
              : local === 5 || local === 7 || mapped === 2
                ? 0.86
                : landscape.dry
        const r = 0.2 + 0.34 * dryness * cover
        colors.push(r, r + 0.42, kind === 3 ? 0.08 : 0.33)
      } else {
        const ao = Math.abs(a) < 470 && Math.abs(b) < 470 ? shade(u, v) : 1
        // Below the park threshold, red carries sky visibility and the blue
        // to red ratio blends paved edges back into the orthophoto.
        // Blue/red ~.84 marks only open, unsurveyed ground. A lower ratio
        // opts water, buildings, mapped roads and dense blocks out of inference.
        const blue =
          kind === -1
            ? 0.93
            : paved > 0
              ? 0.62 + 0.31 * paved
              : kind === 1 && openGround(a, b)
                ? 0.62
                : 0.49
        colors.push(0.74 * ao, 0.7 * ao, blue * ao)
      }
      const k = pos.length / 3 - 1
      if (k >= axis.length && k % axis.length)
        index.push(k - axis.length - 1, k - 1, k, k - axis.length - 1, k, k - axis.length)
    }
  if (roadPoints.opposite?.length) embankOpposite(roadPoints.opposite, axis, pos, x, z, type)
  lower?.(pos, index, true)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mesh = { geometry: geo, material: city.buildings.length ? 'terrain' : 'earth' }
  group.add(mesh)
  // Interpolate the exact triangle under the root instead of querying
  // the higher-resolution DEM a second time. This follows road cuts, too.
  const locate = (value) => {
    let lo = 0,
      hi = axis.length - 1
    while (hi - lo > 1) {
      const i = (hi + lo) >> 1
      if (axis[i] < value) lo = i
      else hi = i
    }
    return lo
  }
  function ground(a, b) {
    const u = a - x,
      v = b - z,
      i = locate(u),
      j = locate(v),
      n = axis.length
    const tx = (u - axis[i]) / (axis[i + 1] - axis[i]),
      tz = (v - axis[j]) / (axis[j + 1] - axis[j])
    const k = (j * n + i) * 3 + 1
    const y00 = pos[k],
      y10 = pos[k + 3],
      y01 = pos[k + n * 3],
      y11 = pos[k + n * 3 + 3]
    return tx > tz
      ? y00 + (y10 - y00) * tx + (y11 - y10) * tz
      : y00 + (y01 - y00) * tz + (y11 - y01) * tx
  }
  return {
    ground,
    type,
    blocked,
    closest,
    landscape,
    habitat,
    covering: gridCover?.cover ? covering : null,
  }
}

// Keep geometry resident if an aerial image arrives after the mesh.
// Only the material and its coordinate attributes need to be updated.
export function applyPhoto(mesh, aerial) {
  const geo = mesh.geometry
  const { position, uv } = geo.attributes
  const { radius, x = 0, z = 0 } = aerial
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, 0.5 + (position.getX(i) - x) / (2 * radius), 0.5 - (position.getZ(i) - z) / (2 * radius))
  }

  uv.needsUpdate = true
  const detail = mesh.material.userData.meadow
  const m = aerial.material
  if (detail && !m.userData.meadow) {
    m.userData.meadow = detail
    m.onBeforeCompile = (shader) => {
      shader.uniforms.groundDetail = { value: detail }
      shader.vertexShader =
        'varying vec2 soilXY;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nsoilXY=position.xz;',
        )
      shader.fragmentShader =
        'varying vec2 soilXY;uniform sampler2D groundDetail;\n' +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `
        float cover=smoothstep(.03,.4,vColor.g-vColor.r);
        vec3 turf=texture2D(groundDetail,soilXY*.29).rgb;
        vec3 variation=texture2D(groundDetail,mat2(.81,-.57,.57,.81)*soilXY*.093).rgb;
        float nearWeight=1.-smoothstep(35.,290.,length(vViewPosition));
        vec3 blades=(variation*.45+turf*.55)*vec3(.36,.54,.23);
        float rough=clamp(dot(blades,vec3(1.3,4.,.75)),.22,1.75);
        vec3 earth=diffuseColor.rgb*mix(vec3(.91),vec3(.82,.93,.69),cover);
        earth*=mix(1.,.61+.57*rough,nearWeight);
        float ao=mix(clamp(vColor.r/.74,.18,1.),1.,cover);
        float paving=smoothstep(.86,1.23,vColor.b/max(.01,vColor.r))*(1.-cover)*nearWeight;
        vec2 slab=soilXY/1.72;
        vec2 uvEdge=abs(fract(slab+.5)-.5);
        vec2 aa=max(fwidth(slab),vec2(.0001));
        vec2 score=1.-smoothstep(.003-aa,.005+aa,uvEdge);
        float seam=max(score.x*min(1.,.012/aa.x),score.y*min(1.,.012/aa.y));
        float slabTone=fract(dot(fract(floor(slab)*vec2(.349,.537)),vec2(32.93,61.73)));
        float grit=clamp(dot(turf,vec3(1.4,2.2,1.)),.35,1.6);
        vec3 cement=vec3(.16,.153,.147)*(.56+.28*grit+.29*slabTone)*(1.-.67*seam);
        earth=mix(earth,cement,.82*paving);
        #if defined(USE_MAP) && NUM_DIR_LIGHTS > 0
          // Low-pass the aerial before borrowing colour. Roads, parked cars
          // and roof details must not reappear in the foreground texture.
          float ratio=vColor.b/max(.01,vColor.r);
          float daylight=smoothstep(.12,.75,directionalLights[0].color.g);
          float openLand=daylight*smoothstep(.94,.996,ao)*smoothstep(.76,.824,ratio);
          openLand*=1.-smoothstep(.846,.87,ratio);
          openLand*=1.-smoothstep(.0,.015,cover);
          vec3 localPhoto=textureLod(map,vMapUv,1.35).rgb;
          vec3 area=textureLod(map,vMapUv,2.75).rgb;
          float green=(localPhoto.g-max(localPhoto.r,localPhoto.b))/max(.035,localPhoto.g);
          float broad=(area.g-max(area.r,area.b))/max(.035,area.g);
          float field=openLand*smoothstep(.045,.21,green)*smoothstep(.015,.135,broad);
          earth=mix(earth,mix(area,localPhoto,.55)*(.64+.52*rough),openLand*nearWeight*.73);
          cover=max(cover,field);
        #endif
        earth*=ao*mix(vec3(.86,.93,1.03),vec3(1.),ao);
        diffuseColor.rgb=mix(earth,blades,.74*cover*nearWeight);
      `,
        )
    }
    m.customProgramCacheKey = () => 'byway-aerial-open-land'
    m.needsUpdate = true
  }
  applyRelief(m, mesh.material.userData.relief)
  mesh.material = m
}
