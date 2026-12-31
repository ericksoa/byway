// Codes identify a sign face, never the existence or placement of a sign.
// See docs/warning-signs.md for drawing references and directional conventions.
const codes = new Map([
  ['traffic_signals', 'signal'],
  ['curve_left', 'curve_left'],
  ['curve_right', 'curve_right'],
  ['US:W1-7', 'arrow_both'],
  ['US:W3-1', 'stop_ahead'],
  ['US:W3-2', 'yield_ahead'],
  ['US:W3-3', 'signal'],
  ['US:W3-4', 'prepare_stop'],
  ['US:W3-7', 'ramp_meter'],
  ['US:W4-8', 'lanes_narrow'],
  ['US:W5-1', 'road_narrows'],
  ['US:W5-2', 'narrow_bridge'],
  ['US:W5-3', 'one_lane_bridge'],
  ['US:W6-1', 'divided_start'],
  ['US:W6-2', 'divided_end'],
  ['US:W6-3', 'two_way'],
  ['US:W7-1', 'truck_grade'],
  ['US:W7-1A', 'truck_grade'],
  ['US:W9-4', 'lanes_merge'],
  ['US:W10-1', 'level_crossing'],
  ['US:W19-3', 'freeway_ends'],
  ['US:W19-4', 'expressway_ends'],
  ['US:OM3-L', 'obstruction_left'],
  ['US:OM3-R', 'obstruction_right'],
  ['US:OM3-C', 'obstruction_both'],
  ['US:R4-1', 'do_not_pass'],
  ['US:R4-2', 'pass_with_care'],
  ['US:R4-3', 'slower_keep_right'],
  ['US:R4-5', 'trucks_right'],
  ['US:R4-7', 'keep_right'],
  ['US:R4-8', 'keep_left'],
  ['US:R4-9', 'stay_in_lane'],
  ['US:R4-16', 'keep_right_except_pass'],
  ['MX:SP-18', 'two_way'],
  ['MX:SP-18A', 'two_way_reversed'],
  ['MX:SP-20', 'lanes_narrow'],
  ['MX:SP-20A', 'lanes_widen'],
  ['MX:SP-21B', 'lane_widens_right'],
  ['MX:SP-21C', 'lane_widens_left'],
  ['MX:SP-29B1', 'truck_grade'],
  ['MX:SP-29B2', 'truck_ascent'],
  ['MX:SP-35', 'level_crossing'],
  ['MX:SP-37', 'signal'],
  ['MX:SP-38', 'divided_start'],
  ['MX:SP-38A', 'island_start'],
  ['MX:SP-38B', 'divided_end'],
  ['MX:SP-38C', 'island_end'],
])
for (const [prefix, family] of [
  ['US:W1-1', 'turn'],
  ['US:W1-2', 'curve'],
  ['US:W1-3', 'reverse_turn'],
  ['US:W1-4', 'reverse_curve'],
  ['US:W1-5', 'winding'],
  ['US:W1-6', 'arrow'],
  ['US:W1-8', 'chevron'],
  ['US:W4-1', 'merge'],
  ['US:W4-2', 'lane_ends'],
  ['US:W4-3', 'added_lane'],
  ['US:W9-1', 'lane_ends_text'],
  ['MX:SP-6', 'curve'],
  ['MX:SP-7', 'turn'],
  ['MX:SP-17', 'merge'],
  ['MX:SP-19', 'exit_branch'],
  ['MX:SP-21', 'lane_ends'],
]) {
  const mx = prefix.startsWith('MX:')
  codes.set(prefix + (mx ? '' : 'R'), family + '_right')
  codes.set(prefix + (mx ? 'A' : 'L'), family + '_left')
}

// An explicitly signed percentage may be printed on the face or a grade
// plaque. Never convert road incline, elevation or a speed tag into a label.
const gradeCode = /^(?:(US:W7-1A?)(?:[;,]\s*(?:US:)?W7-3P)?|(MX:SP-29B[12]))\[([1-9]\d?(?:\.\d)?\s*%)\]$/
export function warningKind(code) {
  if (typeof code !== 'string') return
  const id = code.trim()
  const key = id.includes(':') ? id.toUpperCase() : id
  const grade = gradeCode.exec(key)
  return codes.get(grade?.[1] || grade?.[2] || key)
}

export function warningFromTags(tags, code = tags.traffic_sign) {
  const kind = warningKind(code)
  if (!kind) return
  if (kind === 'truck_grade' || kind === 'truck_ascent') {
    const grades = new Set()
    const labels = [gradeCode.exec(code.trim().toUpperCase())?.[3]]
    // A shared node can carry different faces on opposing approaches.
    // Never transfer an undirected inscription from one to the other.
    const faces = [tags.traffic_sign, tags['traffic_sign:forward'], tags['traffic_sign:backward']]
    if (!faces.some((value) => value && value !== code))
      labels.push(tags.inscription, tags['traffic_sign:grade'])
    for (const label of labels) {
      const match = /^\s*([1-9]\d?(?:\.\d)?)\s*%\s*$/.exec(label)
      if (match) grades.add(+match[1])
    }
    if (grades.size === 1) return { kind, grade: [...grades][0] }
  }
  return { kind }
}

const ink = '#101111',
  paper = '#fffef6',
  red = '#ba2028'

const regulations = new Map([
  ['do_not_pass', ['DO', 'NOT', 'PASS']],
  ['pass_with_care', ['PASS', 'WITH', 'CARE']],
  ['slower_keep_right', ['SLOWER', 'TRAFFIC', 'KEEP', 'RIGHT']],
  ['trucks_right', ['TRUCKS', 'USE', 'RIGHT', 'LANE']],
  ['stay_in_lane', ['STAY', 'IN', 'LANE']],
  ['keep_right_except_pass', ['KEEP', 'RIGHT', 'EXCEPT', 'TO PASS']],
])
const cautions = new Map([
  ['lane_ends_text_right', ['RIGHT', 'LANE', 'ENDS']],
  ['lane_ends_text_left', ['LEFT', 'LANE', 'ENDS']],
  ['prepare_stop', ['BE', 'PREPARED', 'TO', 'STOP']],
  ['ramp_meter', ['RAMP', 'METER', 'AHEAD']],
  ['lanes_merge', ['LANES', 'MERGE']],
  ['freeway_ends', ['FREEWAY', 'ENDS']],
  ['expressway_ends', ['EXPRESSWAY', 'ENDS']],
  ['road_narrows', ['ROAD', 'NARROWS']],
  ['narrow_bridge', ['NARROW', 'BRIDGE']],
  ['one_lane_bridge', ['ONE LANE', 'BRIDGE']],
])

const fill = (g, path) => g.fill(new Path2D(path))
function line(g, path, width) {
  g.lineWidth = width
  g.stroke(new Path2D(path))
}
function disc(g, x, y, radius, color = ink) {
  g.fillStyle = color
  g.beginPath()
  g.arc(x, y, radius, 0, Math.PI * 2)
  g.fill()
}
function mirror(g) {
  g.translate(400, 0)
  g.scale(-1, 1)
}

function upright({ g, round, write }, kind, color) {
  if (kind.startsWith('obstruction_')) {
    // OM3-L is on the left. Bands run downhill towards the passable side.
    round(134, 2, 132, 396, color, null, 13)
    g.clip()
    if (kind === 'obstruction_right') mirror(g)
    g.strokeStyle = ink
    for (let y = -54; y < 478; y += 96) {
      const a = kind === 'obstruction_both' ? y + 88 : y - 88
      line(g, `M112 ${a}L200 ${y}L288 ${y + 88}`, 34)
    }
  } else if (kind.startsWith('chevron_')) {
    round(45, 2, 310, 396, color, null, 18)
    if (kind === 'chevron_left') mirror(g)
    g.fillStyle = ink
    fill(g, 'M54 10H201L348 200L201 390H54L201 200Z')
  } else {
    round(40, 2, 320, 396, paper, null, 22)
    round(51, 13, 298, 374, paper, ink, 14, 8)
    const words = regulations.get(kind)
    if (words) {
      const gap = 336 / words.length
      words.forEach((word, i) => write(word, 200, 32 + gap * (i + 0.5), gap * 0.94, ink, 257))
    } else {
      if (kind === 'keep_left') mirror(g)
      g.fillStyle = ink
      fill(g, 'M78 72H180C180 133 158 235 129 235S78 133 78 72Z')
      fill(
        g,
        'M254 38L323 142Q330 156 315 154L281 142C281 244 226 250 226 329V363H174V330C174 232 229 229 229 142L193 154Q178 156 185 142Z',
      )
    }
  }
}

function crossing({ g, write }, color) {
  disc(g, 200, 200, 198, color)
  g.strokeStyle = ink
  g.lineWidth = 9
  g.beginPath()
  g.arc(200, 200, 185, 0, Math.PI * 2)
  g.stroke()
  g.clip()
  line(g, 'M53 53L347 347M53 347L347 53', 42)
  for (const x of [78, 322]) write('R', x, 200, 120, ink, 72)
}

function horizontal({ g, round }, kind, color) {
  round(2, 101, 396, 198, color, null, 15)
  round(10, 109, 380, 182, color, ink, 10, 7)
  g.fillStyle = ink
  if (kind === 'arrow_left') mirror(g)
  head(g, 364, 200, 1.25, false, Math.PI / 2)
  if (kind === 'arrow_both') head(g, 36, 200, 1.25, false, -Math.PI / 2)
  const start = kind === 'arrow_both' ? 111 : 37
  g.fillRect(start, 175, 278 - start, 50)
}

// All diamond pictograms use the centre as origin. The US lettering and
// rounded solid arrowheads differ from Mexico's open square-cut arrows.
function head(g, x, y, scale, mx, rotation = 0) {
  g.save()
  g.translate(x, y)
  g.rotate(rotation)
  g.scale(scale, scale)
  fill(
    g,
    mx ? 'M0 0L68 68L43 93L0 50L-43 93L-68 68Z' : 'M0 0L55 81Q60 94 46 92L0 75L-46 92Q-60 94 -55 81Z',
  )
  g.restore()
}

function lanes(g, kind, mx) {
  const both = kind === 'lanes_narrow' || kind === 'lanes_widen'
  if (kind.startsWith('lane_widens') || kind === 'lanes_widen') g.scale(1, -1)
  const taper = both ? 'M32 -94V-42L59 -15V94' : 'M24 -96V-39L56 -7V96'
  const width = mx ? 26 : 32
  line(g, taper, width)
  if (both) {
    g.scale(-1, 1)
    line(g, taper, width)
  } else line(g, 'M-56 -96V96', width)
  if (!mx) {
    const x = both ? 0 : 15
    for (const y of [0, 36, 72]) g.fillRect(x - 7, y, 14, 24)
  }
}
function addedLane(g) {
  head(g, -60, -102, 0.75, false)
  head(g, 60, -102, 0.75, false)
  line(g, 'M-60 -54V102M60 -54V-24Q60 -9 73 4L114 47', 32)
  line(g, 'M0 -148V-124M0 -106V-82M0 -64V-40M0 -22V146M0 -22Q0 22 32 54L73 95', 12)
}
function divided(g, kind, mx) {
  const start = kind.endsWith('_start')
  const island = kind.startsWith('island_')
  if (!start) g.rotate(Math.PI)
  fill(
    g,
    mx
      ? 'M-26 -133H26V-98Q26 -49 0 -49Q-26 -49 -26 -98Z'
      : 'M-32 -117H32C32 -87 21 -20 0 -20S-32 -87 -32 -117Z',
  )
  const stem = mx ? 21 : 34
  for (let i = 0; i < 2; i++) {
    const up = island ? start : i === 0
    const x = island && start ? 10 : 36
    line(g, `M${x} ${up ? 105 : 109}V59C${x} 8 70 9 70 -41V-72`, stem)
    if (up) head(g, 70, -93, 0.68, mx)
    else head(g, x, 130, island ? 0.48 : 0.68, mx, Math.PI)
    g.scale(-1, 1)
  }
}
function hill(p, sign, color, mx) {
  const { g, write } = p
  const grade = sign.grade
  const label = Number.isFinite(grade) && grade > 0 && grade < 100
  const ascent = sign.kind === 'truck_ascent'
  g.save()
  g.scale(0.93, 0.93)
  if (label) g.translate(0, -23)
  if (ascent) g.scale(-1, 1)
  fill(g, 'M-106 70H106V-40Z')
  g.translate(0, 15)
  g.rotate(-Math.atan(110 / 212))
  if (ascent) g.scale(-1, 1)
  // Box truck with a cab window, separate tyres and clear wheel arches.
  fill(g, 'M-111 -16V-40L-82 -43L-72 -66H-39V-16ZM-34 -91H94V-16H-34Z')
  g.fillStyle = color
  fill(g, 'M-76 -44L-68 -60H-46V-44Z')
  for (const x of [-81, 61]) {
    disc(g, x, -15, 19, color)
    disc(g, x, -15, 14)
  }
  g.restore()
  if (label) write(grade + '%', 0, 90, mx ? 52 : 60, ink, 93)
}

function pictogram(p, sign, standard) {
  const { g, write, round } = p
  const { kind } = sign
  const mx = standard.country === 'mx'
  g.fillStyle = ink
  g.strokeStyle = ink
  const words = cautions.get(kind)
  if (words) {
    const gap = words.length === 4 ? 51 : words.length === 3 ? 68 : 79
    for (const [i, word] of words.entries()) {
      const y = gap * (i - (words.length - 1) / 2)
      write(word, 0, y, gap * 0.88, ink, 289 - Math.abs(y) * 2)
    }
    return
  }
  if (kind.endsWith('_left') || kind === 'two_way_reversed') g.scale(-1, 1)
  if (kind.startsWith('lane')) lanes(g, kind, mx)
  else if (kind.startsWith('added_lane')) addedLane(g)
  else if (kind.startsWith('merge_')) {
    if (mx) {
      line(g, 'M-18 -87V125', 40)
      head(g, -18, -139, 1.08, true)
      line(g, 'M-18 -15L77 80', 20)
    } else {
      line(g, 'M0 -62V107', 43)
      head(g, 0, -128, 1, false)
      fill(g, 'M21 -46Q21 6 72 58L52 79Q24 51 13 24Z')
    }
  } else if (kind.startsWith('exit_branch_')) {
    line(g, 'M-20 -123V123', 39)
    line(g, 'M-20 32L71 -59', 20)
    head(g, 91, -79, 0.63, true, Math.PI / 4)
  } else if (kind.startsWith('divided_') || kind.startsWith('island_')) divided(g, kind, mx)
  else if (kind.startsWith('two_way')) {
    for (let n = 0; n < 2; n++) {
      line(g, 'M50 -54V93', mx ? 32 : 39)
      head(g, 50, -100, mx ? 0.94 : 0.87, mx)
      g.rotate(Math.PI)
    }
  } else if (kind === 'truck_grade' || kind === 'truck_ascent') hill(p, sign, standard.warningColor, mx)
  else if (kind === 'level_crossing' && mx) {
    line(g, 'M0 -139V-32M0 32V139', 53)
    line(g, 'M-137 -16H137M-137 16H137', 6)
    for (let x = -122; x <= 122; x += 24.4) g.fillRect(x - 7, -23, 14, 46)
  } else if (kind === 'level_crossing') {
    fill(
      g,
      'M-102 -75L-74 -75L-74 -88L-35 -88L-35 -71L-43 -71V-28H11V-51H7V-63H48V-51H43V-28H62V-80H54V-98H106V-80H96V22H112V36H-113V21H-93V-27H-102Z',
    )
    g.lineWidth = 9
    for (const x of [-71, 3, 74]) {
      g.beginPath()
      g.arc(x, 55, 21, 0, Math.PI * 2)
      g.stroke()
    }
    g.fillRect(-112, 84, 224, 7)
  } else if (kind.startsWith('reverse_turn')) {
    line(g, 'M-54 94V32Q-54 14 -36 14H36Q54 14 54 -4V-81', 38)
    head(g, 54, -112, 0.91, false)
  } else if (kind.startsWith('reverse_curve')) {
    line(g, 'M-54 94V72C-54 4 46 13 46 -50V-80', 38)
    head(g, 46, -119, 0.91, false)
  } else if (kind.startsWith('winding')) {
    line(g, 'M0 138V112C0 71 45 83 45 45S-45 17 -45 -20S0 -39 0 -94', 34)
    head(g, 0, -149, 0.91, false)
  } else if (kind === 'curve_left' || kind === 'curve_right') {
    line(g, 'M-52 96V34Q-52 -19 -5 -46L41 -72', 39)
    head(g, 75, -92, 0.94, mx, Math.PI / 3)
  } else if (kind === 'turn_left' || kind === 'turn_right') {
    line(g, 'M-49 92V-21Q-49 -39 -31 -39H45', 39)
    head(g, 113, -39, 0.94, mx, Math.PI / 2)
  } else if (kind === 'stop_ahead' || kind === 'yield_ahead') {
    head(g, 0, -158, 1.2, false)
    g.fillRect(-24, -82, 48, 39)
    g.strokeStyle = paper
    g.lineJoin = 'round'
    g.fillStyle = red
    g.lineWidth = 5
    const stop = kind === 'stop_ahead'
    const path = new Path2D(
      stop ? 'M-72 18L-30 -24H30L72 18V78L30 120H-30L-72 78Z' : 'M-102 -24H102L0 149Z',
    )
    g.fill(path)
    g.stroke(path)
    if (!stop) {
      g.fillStyle = paper
      fill(g, 'M-48 9H48L0 92Z')
    }
  } else if (kind === 'signal' || kind === 'traffic_signals') {
    round(-46, -124, 92, 248, ink, null, 6)
    for (const [i, color] of [red, '#ffcf35', '#00734f'].entries()) disc(g, 0, -81 + 81 * i, 34, color)
  } else {
    fill(g, 'M-21 -89H21L13 32H-13Z')
    disc(g, 0, 66, 17)
  }
}

export function warningFace(p, sign, standard) {
  const { g, bolt } = p
  const kind = warningKind(sign.kind) || sign.kind || 'danger'
  const color = standard.warningColor
  const diamond = standard.warning === 'diamond'
  const vertical =
    /^(?:obstruction|chevron|keep)_(?:left|right|both)$/.test(kind) || regulations.has(kind)
  g.save()
  const arrow = kind.startsWith('arrow_')
  // Surveyed rectangular plates already supply the mesh aspect ratio.
  // On a square mesh the transparent margin preserves the catalog outline.
  if (sign.width && sign.height && (vertical || arrow)) {
    g.translate(200, 200)
    g.scale(vertical ? 400 / (kind.startsWith('chevron_') ? 310 : 320) : 1, arrow ? 2 : 1)
    g.translate(-200, -200)
  }
  if (arrow) horizontal(p, kind, color)
  else if (vertical) upright(p, kind, color)
  else if (kind === 'level_crossing' && standard.family === 'MUTCD') crossing(p, color)
  else {
    const shape = new Path2D(diamond ? 'M200 16L384 200L200 384L16 200Z' : 'M200 24L381 350H19Z')
    g.lineJoin = 'round'
    g.fillStyle = color
    g.strokeStyle = diamond ? color : red
    g.lineWidth = diamond ? 27 : 32
    g.fill(shape)
    g.stroke(shape)
    if (diamond) {
      g.lineWidth = 8
      g.strokeStyle = ink
      g.stroke(shape)
    }
    g.translate(200, diamond ? 200 : 235)
    if (!diamond) g.scale(0.76, 0.76)
    pictogram(p, { ...sign, kind }, standard)
  }
  g.restore()
  if (diamond || vertical) {
    const inset = arrow ? (sign.width && sign.height ? 38 : 120) : vertical ? 29 : 34
    bolt(200, inset, 3)
    bolt(200, 400 - inset, 3)
  }
}
