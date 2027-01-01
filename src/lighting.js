import { regionAt } from './regions.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Model in meters with +X pointing from the sidewalk toward the traffic lane.
function makeLamp(lantern = false) {
  const body = []
  const steel = 0x9b9e9e,
    zinc = 0x858888,
    seam = 0x424748,
    silver = 0xb7baba
  function part(geometry, tint, x, y, z = 0) {
    const rgb = new T.Color(tint)
    const colors = new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    geometry.setAttribute('color', colors)
    body.push(geometry.translate(x, y, z))
  }
  const cylinder = (r, h, n = 12) => new T.CylinderGeometry(r, r, h, n)
  const box = (w, h, d) => new T.BoxGeometry(w, h, d)
  const oval = (x, y, z) => new T.SphereGeometry(1, 16, 6).scale(x, y, z)

  if (lantern) {
    // Historic downtown lantern photographed beside the gateway. The
    // stepped cast foot and tapered octagonal head share the street light pool.
    const dark = 0x292e2d
    for (const [r, h, y] of [
      [0.24, 0.14, 0.05],
      [0.193, 0.16, 0.2],
      [0.139, 0.69, 0.58],
      [0.157, 0.072, 0.964],
      [0.128, 0.073, 1.03],
      [0.077, 3.38, 2.74],
      [0.118, 0.11, 4.42],
      [0.18, 0.08, 4.5],
      [0.359, 0.048, 5.15],
      [0.082, 0.16, 5.41],
    ])
      part(cylinder(r, h), dark, 0, y)
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      const strut = new T.CylinderGeometry(0.018, 0.018, 0.68, 6).rotateZ(-0.193).rotateY(a)
      part(strut, dark, 0.24 * Math.cos(a), 4.83, -0.24 * Math.sin(a))
    }
    part(new T.CylinderGeometry(0.07, 0.36, 0.196, 8), dark, 0, 5.27)
    part(oval(0.07, 0.11, 0.07), dark, 0, 5.53)
    const lens = new T.CylinderGeometry(0.297, 0.162, 0.59, 8).translate(0, 4.83, 0)
    return [mergeGeometries(body), lens, new T.PlaneGeometry(2.1, 2.1)]
  }
  // Concrete pier, anchor flange, hex nuts and maintenance hatch.
  part(cylinder(0.248, 0.39), 0x8e8b81, 0, 0.004)
  part(box(0.368, 0.034, 0.368), seam, 0, 0.212)
  part(cylinder(0.142, 0.075), zinc, 0, 0.26)
  for (const x of [-0.14, 0.14])
    for (const z of [-0.14, 0.14]) {
      part(cylinder(0.027, 0.026, 6), silver, x, 0.242, z)
      part(cylinder(0.014, 0.019, 6), seam, x, 0.264, z)
    }
  part(new T.CylinderGeometry(0.061, 0.111, 5.86, 12), steel, 0, 3.19)
  part(box(0.012, 0.263, 0.098), seam, 0.108, 0.712)
  part(box(0.014, 0.246, 0.091), zinc, 0.114, 0.712)
  for (const y of [0.61, 0.814]) part(cylinder(0.01, 0.006, 6).rotateZ(Math.PI / 2), seam, 0.123, y)
  part(cylinder(0.069, 0.142), zinc, 0, 6.1)
  for (const y of [6.04, 6.16]) part(cylinder(0.071, 0.015), seam, 0, y)

  // The cross section narrows smoothly from the mast into the fixture.
  const p = (x, y) => new T.Vector3(x, y, 0)
  const arc = new T.CubicBezierCurve3(p(0, 6.1), p(0, 7.59), p(1.19, 7.8), p(2.82, 7.8))
  const arm = new T.TubeGeometry(arc, 18, 0.061, 8, false)
  const { position, normal, uv } = arm.attributes
  for (let i = 0; i < position.count; i++) {
    const amount = uv.getX(i) * 0.022
    position.setXYZ(
      i,
      position.getX(i) - normal.getX(i) * amount,
      position.getY(i) - normal.getY(i) * amount,
      position.getZ(i) - normal.getZ(i) * amount,
    )
  }
  part(arm, steel, 0, 0)
  part(cylinder(0.06, 0.234).rotateZ(Math.PI / 2), zinc, 2.702, 7.8)

  // Cast aluminum head, gasket, light sensor and prismatic refractor.
  part(oval(0.44, 0.108, 0.182), zinc, 3.048, 7.793)
  part(oval(0.441, 0.039, 0.186), seam, 3.048, 7.764)
  part(oval(0.43, 0.048, 0.185), silver, 3.058, 7.75)
  for (let i = 0; i < 6; i++) part(box(0.011, 0.066, 0.201), zinc, 2.795 + i * 0.032, 7.832)
  part(cylinder(0.037, 0.042, 8), seam, 2.961, 7.908)
  part(cylinder(0.033, 0.014, 8), 0xb4bccc, 2.961, 7.934)
  part(oval(0.279, 0.043, 0.164), seam, 3.19, 7.727)
  part(oval(0.268, 0.048, 0.154), 0xd1d2cc, 3.19, 7.718)
  const lens = oval(0.238, 0.067, 0.124).translate(3.19, 7.692, 0)

  const flare = new T.PlaneGeometry(3.66, 3.16).translate(3.19, 7.68, 0)
  return [mergeGeometries(body), lens, flare]
}

// A small, view-facing glow around the bulb. Nearby lights illuminate the
// street materials directly so moving cars and sloped streets receive light.
function glowMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { darkness: { value: 0 } },
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 radial;
      void main() {
        radial = 2.0 * uv - 1.0;
        mat4 local = modelViewMatrix * instanceMatrix;
        vec4 pos = local * vec4(0., 0., 0., 1.);
        pos.xy += radial * vec2(1.83,1.58);
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader: `
      uniform float darkness;
      varying vec2 radial;
      void main() {
        float r2=dot(radial,radial);
        float fade=(.12*exp(-r2*4.3)+.83*exp(-r2*87.))*(1.-smoothstep(.51,1.,r2));
        gl_FragColor = vec4(1.,.76,.48,darkness*fade);
        #include <colorspace_fragment>
      }`,
  })
}

// Significance of pole proportions is documented in docs/road-regions.md.
// Individual fixtures are approximations unless a lamp node is available.
const profiles = {
  lantern: { kind: 'lantern', height: 4.83, arm: 0, tint: 0xffd697 },
  cobra: { kind: 'cobra', height: 7.69, arm: 3.19, tint: 0xffcf91 },
  caltrans: { kind: 'truss', height: 12.19, arm: 3.66, tint: 0xffdaa9 },
  californiaRamp: { kind: 'truss', height: 10.36, arm: 4.57, tint: 0xffdaa9 },
  washington: { kind: 'davit', height: 12.19, arm: 4.88, tint: 0xffecd2 },
  northeast: { kind: 'davit', height: 10.67, arm: 3.66, tint: 0xffeddb },
  octagonal: { kind: 'bracket', height: 9.14, arm: 2.44, tint: 0xffeddb },
  european: { kind: 'bracket', height: 10, arm: 2.05, tint: 0xffedd5 },
  compact: { kind: 'shoebox', height: 8.5, arm: 1.28, tint: 0xfef1df },
}
export function lampProfile(region, p) {
  if (!p.freeway) {
    if (region === 'US-NY') return 'octagonal'
    if (region === 'US-CA' && p.row?.highway === 'motorway_link') return 'californiaRamp'
    return /^(JP|FR|DE|NL|GB)$/.test(region) ? 'compact' : 'cobra'
  }
  if (region === 'US-CA') return 'caltrans'
  if (region === 'US-WA' || region === 'US-OR') return 'washington'
  if (region === 'US-NY' || region === 'US-NJ' || region === 'US-PA') return 'northeast'
  if (['DE', 'FR', 'GB', 'NL', 'BE', 'ES', 'IT'].includes(region)) return 'european'
  if (['JP', 'KR', 'SG', 'HK'].includes(region)) return 'compact'
  return 'northeast'
}

function highwayLamp({ height: h, arm: a, kind }) {
  if (kind === 'cobra' || kind === 'lantern') return makeLamp(kind === 'lantern')
  const parts = []
  const steel = 0xaeb4b6,
    edge = 0x52585c,
    head = 0x999e9d
  function add(g, tint, x = 0, y = 0, z = 0) {
    const c = new T.Color(tint)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    parts.push(g.translate(x, y, z))
  }
  const box = (w, h, d) => new T.BoxGeometry(w, h, d)
  const cyl = (r, h) => new T.CylinderGeometry(r, r, h, 8)
  function rod(x, y, u, v, r, tone = steel) {
    const len = Math.hypot(u - x, v - y)
    add(cyl(r, len).rotateZ(Math.atan2(y - v, x - u) + Math.PI / 2), tone, (x + u) / 2, (y + v) / 2)
  }
  add(cyl(0.268, 0.46), 0x999586, 0, 0.024)
  add(box(0.41, 0.043, 0.41), edge, 0, 0.262)
  add(cyl(0.156, 0.096), head, 0, 0.324)
  const top = kind === 'davit' ? h - 2.28 : h + 0.16
  add(new T.CylinderGeometry(0.072, 0.149, top - 0.31, 8), steel, 0, (top + 0.31) / 2)
  add(box(0.03, 0.31, 0.135), edge, 0.14, 0.81)
  for (const x of [-0.154, 0.154])
    for (const z of [-0.154, 0.154]) add(cyl(0.026, 0.067), steel, x, 0.286, z)
  if (kind === 'davit') {
    const P = (x, y) => new T.Vector3(x, y, 0)
    add(
      new T.TubeGeometry(
        new T.CubicBezierCurve3(
          P(0, top - 0.02),
          P(0, h + 0.28),
          P(a * 0.53, h + 0.16),
          P(a - 0.36, h + 0.16),
        ),
        20,
        0.072,
        10,
        false,
      ),
      steel,
    )
  } else if (kind === 'truss') {
    rod(0.02, h - 0.86, a * 0.74, h + 0.16, 0.055)
    rod(0.02, h - 0.33, a * 0.74, h + 0.16, 0.042)
    rod(a * 0.74, h + 0.16, a - 0.18, h + 0.16, 0.056)
    for (const y of [h - 0.9, h - 0.35]) add(cyl(0.103, 0.17), edge, 0, y)
    rod(a * 0.32, h - 0.44, a * 0.32, h - 0.104, 0.026)
  } else {
    rod(0, h - 0.1, a - 0.27, h + 0.15, 0.052)
    if (kind === 'bracket') rod(0, h - 1.08, a * 0.62, h + 0.047, 0.029)
    add(cyl(0.088, 0.102), edge, 0, top)
  }
  const compact = kind === 'shoebox'
  add(box(0.94, 0.12, 0.37), head, a - 0.06, h + 0.14)
  add(box(0.79, 0.041, 0.334), edge, a, h + 0.062)
  if (!compact) {
    for (let i = 0; i < 7; i++) add(box(0.02, 0.052, 0.28), steel, a - 0.44 + 0.038 * i, h + 0.214)
    add(cyl(0.035, 0.054), edge, a - 0.21, h + 0.239)
  }
  const lens = box(0.706, 0.028, 0.285).translate(a, h + 0.025, 0)
  return [mergeGeometries(parts), lens]
}

const templates = new Map()
function fixturesFor(type) {
  if (!templates.has(type)) templates.set(type, highwayLamp(profiles[type]))
  return templates.get(type)
}
const lampSets = new WeakMap(),
  luminaires = new WeakMap()
export function planLights(sites, track, city, points = []) {
  const chosen = []
  const nodes = [...(points.lamps || []), ...(city?.districtLamps || [])]
  // Do not wrap a remote rural freeway in a continuous row of lights.
  const development = new Map()
  function built(p) {
    const k = Math.floor(p.d / 300)
    if (!development.has(k)) {
      let n = 0
      for (const b of city?.buildings || []) {
        const xy = b.outline[0]
        if (xy && (xy[0] - p.x) ** 2 + (xy[1] - p.z) ** 2 < 275 ** 2 && ++n >= 12) break
      }
      development.set(k, n >= 12)
    }
    return development.get(k)
  }
  const used = new Set()
  for (const s of sites) {
    const p = s.p || {},
      side = s.side
    if (p.row?.lit === 'no' || p.row?.tunnel || p.gate || p.bay) continue
    const region = track ? regionAt(...track.point(p.d)) : ''
    const type = city?.gateway?.lanternWays.includes(p.row?.id) ? 'lantern' : lampProfile(region, p)
    let node,
      best = 18
    for (const n of nodes) {
      const lateral = (n.x - p.x) * p.dx + (n.z - p.z) * p.dz
      if (used.has(n.id) || lateral * side < p.half + 0.3 || lateral * side > p.half + 4.6) continue
      const dist = Math.hypot(n.x - s.x, n.z - s.z)
      if (dist < best) {
        best = dist
        node = n
      }
    }
    if (node) {
      used.add(node.id)
      // Refuse large snaps into a crossing at a candidate station. The
      // measured height can still inform the fixture used at the curb.
      const snap = best < 1.25
      chosen.push({
        ...s,
        type,
        x: snap ? node.x : s.x,
        z: snap ? node.z : s.z,
        measured: snap ? node.id : undefined,
        height: node.height,
      })
      continue
    }
    if (p.freeway && p.row?.lit !== 'yes' && !built(p)) continue
    const opposite = points.opposite?.find((run) => run[0].d <= p.d && run.at(-1).d >= p.d)
    if (opposite && side === -p.direction) {
      // A close median has no space for a second row. Put the other
      // fixture on its own outside shoulder, clear of the travel lanes.
      const at = opposite.find((q) => q.d >= p.d)
      if (at && at.lit !== 'no')
        chosen.push({
          ...s,
          type,
          x: at.x + side * (at.half + 0.75) * at.dx,
          z: at.z + side * (at.half + 0.75) * at.dz,
          y: at.y,
          dx: at.dx,
          dz: at.dz,
        })
      continue
    }
    chosen.push({ ...s, type })
  }
  return chosen
}

export function addLights(group, sites, track, city, points) {
  const selected = planLights(sites, track, city, points)
  const sets = lampSets.get(group) ?? new Map()
  lampSets.set(group, sets)
  const heads = [],
    fixtures = []
  for (const [type, rows] of Object.entries(Object.groupBy(selected, (s) => s.type))) {
    const model = profiles[type]
    const template = fixturesFor(type)
    const [body, lens, glow] = sets.get(type) ?? [
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.53 }),
      new T.MeshStandardMaterial({ color: 0xfff8e8, emissive: model.tint, roughness: 0.2 }),
      glowMaterial(),
    ]
    sets.set(type, [body, lens, glow])
    const meshes = [
      new T.InstancedMesh(template[0].clone(), body, rows.length),
      new T.InstancedMesh(template[1].clone(), lens, rows.length),
      new T.InstancedMesh(new T.PlaneGeometry(3.66, 3.16), glow, rows.length),
    ]
    const frame = new T.Matrix4(),
      halo = new T.Matrix4()
    rows.forEach(({ x, y = 0, z, dx, dz, side, height }, i) => {
      const scale = height ? T.MathUtils.clamp(height / model.height, 0.78, 1.4) : 1
      frame
        .makeRotationY(Math.atan2(side * dz, -side * dx))
        .scale(new T.Vector3(1, scale, 1))
        .setPosition(x, y, z)
      meshes[0].setMatrixAt(i, frame)
      meshes[1].setMatrixAt(i, frame)
      const point = new T.Vector3(model.arm, model.height, 0).applyMatrix4(frame)
      halo.makeTranslation(point.x, point.y, point.z)
      meshes[2].setMatrixAt(i, halo)
      point.height = model.height * scale
      point.tint = model.tint
      point.y -= 0.13
      heads.push(point)
    })
    meshes[0].castShadow = meshes[0].receiveShadow = true
    for (const mesh of meshes) group.add(mesh)
    fixtures.push(meshes)
  }
  luminaires.set(group, heads)
  function dispose(reuse = false) {
    if (luminaires.get(group) === heads) luminaires.delete(group)
    for (const meshes of fixtures)
      for (const m of meshes) {
        m.removeFromParent()
        m.dispose()
        m.geometry.dispose()
      }
    if (!reuse) {
      lampSets.delete(group)
      for (const list of sets.values()) for (const m of list) m.dispose()
    }
  }
  dispose.night = (level) => {
    const power = T.MathUtils.smoothstep(level, 0.01, 0.65)
    for (const [, lens, glow] of fixtures) {
      lens.material.emissiveIntensity = 4.6 * power
      glow.material.uniforms.darkness.value = power
      glow.visible = power > 0.005
    }
  }
  dispose.profiles = Object.keys(Object.groupBy(selected, (s) => s.type))
  dispose.night(0)
  return dispose
}

// Keep a fixed pool of inverse-square sources. The two nearest lamp
// pairs shade vehicles, pavement, and storefronts in the standard PBR
// pass. Fade before assigning a new site, including at intersections.
export function streetLighting(scene) {
  const lights = Array.from({ length: 4 }, () => {
    const light = new T.SpotLight(0xffd69d, 0, 23, 1.25, 0.62, 2)
    light.visible = false
    scene.add(light, light.target)
    return light
  })
  const nearest = [],
    distances = []
  return {
    update(p, heading, night) {
      const power = T.MathUtils.smoothstep(night, 0.01, 0.65)
      const x = p.x + Math.sin(heading) * 13,
        z = p.z - Math.cos(heading) * 13
      nearest.length = distances.length = 0
      if (power > 0.001) {
        for (const group of scene.children) {
          const heads = luminaires.get(group)
          if (!heads || !group.visible) continue
          for (const head of heads) {
            const d = (head.x - x) ** 2 + (head.y - p.y - head.height) ** 2 + (head.z - z) ** 2
            if (d >= 48 * 48 || (distances.length === 5 && d >= distances[4])) continue
            let i = 0
            while (i < distances.length && d >= distances[i]) i++
            nearest.splice(i, 0, head)
            distances.splice(i, 0, d)
            if (nearest.length > 5) {
              nearest.pop()
              distances.pop()
            }
          }
        }
      }
      for (let i = 0; i < lights.length; i++) {
        const light = lights[i],
          head = nearest[i]
        light.visible = power > 0.001
        if (!head) {
          light.intensity = 0
          continue
        }
        const reach = Math.sqrt(distances[i])
        const fade = Math.min(48, Math.sqrt(distances[4] ?? 48 ** 2))
        light.position.copy(head)
        light.color.setHex(head.tint)
        light.distance = head.height * 3
        light.target.position.set(head.x, head.y - head.height, head.z)
        light.intensity =
          power *
          189 *
          (head.height / 7.69) ** 2 *
          (1 - T.MathUtils.smoothstep(reach, Math.max(0, fade - 15), fade))
      }
    },
    dispose() {
      for (const light of lights) {
        scene.remove(light, light.target)
        light.dispose()
      }
    },
  }
}
