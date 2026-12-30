import * as T from 'three'
import { Batch } from './batch.js'
const PI = Math.PI
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const hue = (color, n) => color.map((c) => c * n)
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t)
const fract = (n) => n - Math.floor(n)
function hash(i, j) {
  let n = Math.imul(i, 1597334677) ^ Math.imul(j, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

// The local map origin changes on streamed routes. Scatter cells are anchored
// to geographic coordinates, with longitude spacing corrected at each row.
export function cells(city, x, z, radius, pitch, visit) {
  const [lat, lon] = city.unproject(x, z)
  const rows = 111320 / pitch,
    count = Math.ceil(radius / pitch) + 1
  const row = Math.round(rows * lat)
  for (let j = row - count; j <= row + count; j++) {
    const cols = rows * Math.cos(((j / rows) * PI) / 180)
    const col = Math.round(cols * lon)
    for (let i = col - count; i <= col + count; i++) {
      const n = hash(i, j)
      const [u, v] = city.project((j + (n - 0.5) * 0.86) / rows, (i + (hash(j, i) - 0.5) * 0.86) / cols)
      if ((u - x) ** 2 + (v - z) ** 2 < radius ** 2) visit(u, v, hash(i + 371, j))
    }
  }
}

// Generate tapered, round stems along a vector, with a continuous bark seam.
function limb(batch, a, b, r0, r1, count, seed, shade) {
  const x = b[0] - a[0],
    y = b[1] - a[1],
    z = b[2] - a[2]
  const len = Math.hypot(x, y, z)
  if (len < 0.01) return
  const side = Math.hypot(x, z),
    sx = side ? z / side : 1,
    sz = side ? -x / side : 0
  const vx = (-sz * y) / len,
    vy = (sz * x - sx * z) / len,
    vz = (sx * y) / len
  function ring(v, k, r) {
    const t = seed * PI + (2 * PI * k) / count,
      h = r * Math.cos(t),
      s = r * Math.sin(t)
    return [v[0] + h * sx + s * vx, v[1] + s * vy, v[2] + h * sz + s * vz]
  }
  let p = ring(a, 0, r0),
    q = ring(b, 0, r1)
  const scale = 1.5
  for (let k = 1; k <= count; k++) {
    const u = ring(a, k, r0),
      v = ring(b, k, r1)
    batch.quad(p, u, v, q, 1 / count, len / scale, shade, (k - 1) / count, seed)
    p = u
    q = v
  }
}

// Each alpha patch depicts a single spray or blade clump. Its position and
// plane follow the 3D branch, with occlusion baked from the stem to the tip.
function spray(batch, kind, a, b, width, angle, tint) {
  const hx = width * 0.5 * Math.cos(angle),
    hz = width * 0.5 * Math.sin(angle)
  const p = [a[0] - hx, a[1], a[2] - hz],
    q = [a[0] + hx, a[1], a[2] + hz],
    u = [b[0] + hx, b[1], b[2] + hz],
    v = [b[0] - hx, b[1], b[2] - hz]
  const s = (kind % 2) * 0.5 + 0.004,
    t = kind < 2 ? 0.504 : 0.004
  const low = hue(tint, kind < 2 ? 0.56 : 0.34),
    high = hue(tint, 1.08)
  batch.vertex(p, s, t, low)
  batch.vertex(q, s + 0.492, t, low)
  batch.vertex(u, s + 0.492, t + 0.492, high)
  batch.vertex(u, s + 0.492, t + 0.492, high)
  batch.vertex(v, s, t + 0.492, high)
  batch.vertex(p, s, t, low)
}

function canopy(set, x, y, z, height, shape, seed, radius, clearance, within) {
  const { bark, leaves } = set
  const pine = shape === 2,
    palm = shape === 3
  const rot = seed * 2 * PI
  const h = height
  const extent = radius
  const bole = Math.min(0.43, Math.max(0.083, h * (pine ? 0.017 : palm ? 0.013 : 0.022)))
  const trunkColor = hue([0.88, 0.85, 0.79], 0.57 + seed * 0.63)
  const first = palm ? 0.82 : pine ? 0.14 : clamp(clearance / h + 0.035, 0.286, 0.68)
  const trunk = (t) => [
    x + Math.sin(rot) * t * t * extent * 0.09,
    y + h * t,
    z + Math.cos(rot) * t * extent * 0.075,
  ]
  const join = trunk(Math.min(first, 0.46))
  limb(bark, [x, y - 0.45, z], join, bole * 1.26, bole * 0.81, 6, seed, trunkColor)
  limb(
    bark,
    join,
    trunk(palm ? 0.9 : 0.89),
    bole * 0.81,
    bole * (palm ? 0.71 : 0.18),
    5,
    seed,
    trunkColor,
  )
  const tint =
    shape === 10
      ? [1.55, 0.42, 0.28]
      : shape === 15 || shape === 16
        ? [1.38, 1.01, 0.89]
        : pine
          ? [1.11, 1.24, 1.08]
          : [0.73, 1, 0.73]
  const tiers = palm ? 1 : pine ? 7 : 4,
    count = palm ? 11 : pine ? 5 : 7
  for (let j = 0; j < tiers; j++) {
    const t = j / tiers,
      origin = trunk(first + t * (0.88 - first))
    for (let k = 0; k < count; k++) {
      const theta = rot + (2 * PI * k) / count + j * 2.39 + 0.29 * Math.sin(j + 3 * k + rot)
      const r = fract(seed * 3 + j * 0.627 + k * 0.921)
      const shapeR = pine ? 1 - t * 0.86 : palm ? 1 : 0.8 + 0.24 * Math.sin(t * PI * 1.7)
      const reach = extent * shapeR * (0.65 + r * 0.42)
      let hTip = palm
        ? 0.82 + Math.sin(k * 3) * 0.125
        : pine
          ? first + t * (0.9 - first) + r * 0.056 - 0.028
          : first + (1 - first) * (0.14 + t * 0.88 + 0.21 * r)
      hTip = Math.min(1.01, Math.max(hTip, clearance / h + 0.05))
      const tip = [x + reach * Math.cos(theta), y + h * hTip, z + reach * Math.sin(theta)]
      if (!within(tip[0], tip[2])) continue
      const length = palm
        ? reach * 0.39
        : pine
          ? Math.max(reach * 0.94, 0.36)
          : Math.max(reach * 0.9, 0.46)
      const bright = (pine ? 0.73 : 0.56) + 0.52 * t + 0.41 * r
      const inner = mix(origin, tip, pine ? 0.02 : 0.13)
      const mid = mix(origin, tip, 0.53)
      if (!pine && !palm && j < 2 && k % 2 === 0)
        limb(bark, origin, mid, bole * 0.53, bole * 0.22, 3, r, trunkColor)
      // A sagged shoulder interrupts the radial outline of the crown.
      if (palm) inner[1] += h * 0.09
      const light = hue(tint, bright)
      spray(leaves, pine ? 0 : 1, inner, tip, length, theta + PI / 2, light)
      if (!palm) {
        const end = mix(inner, tip, 0.72 + r * 0.22)
        end[1] = Math.min(y + h, tip[1] + length * (pine ? 0.49 : 0.63))
        const start = mix(origin, tip, 0.61)
        start[1] = Math.max(start[1] - length * 0.38, y + clearance)
        spray(leaves, pine ? 0 : 1, start, end, length * 0.89, theta + PI * 0.23, light)
      }
    }
  }
  if (!palm)
    for (let i = 0; i < 3; i++) {
      const tip = trunk(1)
      spray(
        leaves,
        pine ? 0 : 1,
        trunk(pine ? 0.69 : 0.56),
        tip,
        extent * (pine ? 0.68 : 1.56),
        rot + i * 1.0472,
        hue(tint, 1.03),
      )
    }
}

function distant(batch, x, y, z, h, r, broad, seed) {
  const lower = y - 0.27,
    upper = y + h
  for (let k = 0; k < 2; k++) {
    const v = seed * PI + k * PI * 0.5
    const dx = r * Math.cos(v),
      dz = r * Math.sin(v)
    const tint = 0.74 + 0.32 * seed
    batch.quad(
      [x - dx, lower, z - dz],
      [x + dx, lower, z + dz],
      [x + dx, upper, z + dz],
      [x - dx, upper, z - dz],
      broad ? 0.565 : 0.426,
      1,
      [tint * 0.93, tint, tint * 0.83],
      broad ? 0.433 : 0.002,
    )
  }
}

// The terrain and the contact patch share the same slope interpolation.
// Keep these small and sparse, particularly on a crowded city sidewalk.
function contact(batch, x, y, z, r, ground, curb) {
  const point = (dx, dz) => [x + dx, curb ? y + 0.009 : ground(x + dx, z + dz) + 0.038, z + dz]
  batch.quad(point(-r, -r), point(r, -r), point(r, r), point(-r, r), 1, 1, [0.05, 0.043, 0.032])
}

export function vegetation(group, city, x, z, clearance, surface) {
  const set = {
    bark: new Batch(),
    leaves: new Batch(),
    shade: new Batch(),
    distant: new Batch(),
    herbs: new Batch(),
  }
  const { ground, type, blocked, closest } = surface
  const candidates = []
  function tree(u, v, h, shape, seed, mapped) {
    if (!type(u, v) || blocked(u, v, 0, mapped)) return
    const height = clamp(h, 2.6, 30)
    const terrain = ground(u, v)
    if (clearance.point(u, v, terrain, 0.78, height)) return
    const p = closest(u, v)
    const gap = p ? Math.hypot(u - p.x, v - p.z) - p.half : Infinity
    const curb =
      gap < 2.67 &&
      gap > 0.64 &&
      mapped &&
      p &&
      !p.freeway &&
      !p.bay &&
      !p.row?.tunnel &&
      !p.row?.bridge &&
      Math.abs(p.y - terrain) < 1.9
    const y = curb ? p.y + 0.14 : terrain
    const conifer = shape === 2,
      palm = shape === 3
    const radius =
      height *
      (palm
        ? 0.24
        : conifer
          ? 0.245
          : shape === 4 || shape === 5
            ? 0.198
            : shape === 6 || shape === 13 || shape === 14
              ? 0.44
              : 0.365) *
      (0.91 + 0.22 * seed)
    const distance = Math.hypot(u - x, v - z)
    candidates.push({ u, v, y, height, shape, seed, mapped, radius, distance, gap, curb, conifer })
  }
  for (const t of city.trees) {
    if ((t.x - x) ** 2 + (t.z - z) ** 2 > 405 ** 2) continue
    const s = hash(Math.round(t.x * 2), Math.round(t.z * 2))
    tree(t.x, t.z, t.height, t.shape || 1, s, true)
  }
  if (city.woods?.length)
    cells(city, x, z, 430, 6.3, (u, v, s) => {
      if (type(u, v) !== 3 || s < 0.14) return
      const p = closest(u, v)
      if (p && Math.hypot(p.x - u, p.z - v) < p.half + 2.25) return
      const lat = Math.abs(city.unproject(u, v)[0])
      const conifer = lat > 39 && hash(Math.floor(s * 1733), Math.floor(lat * 2120)) < 0.87
      const gap = p ? Math.hypot(p.x - u, p.z - v) - p.half : Infinity
      const height = Math.min(6.4 + s * 14 + Math.sin(lat * 13000) * 1.1, gap * (conifer ? 3 : 2.4))
      tree(u, v, height, conifer ? 2 : 1, s, false)
    })
  // Prioritize the visible verge over the order of the source arrays.
  // The next patch is built 166 meters ahead. Keep both ends of that
  // interval in the high-detail range even in dense forests.
  candidates.sort((a, b) => a.distance - b.distance)
  let count = 0
  for (const tree of candidates) {
    const { u, v, y, height, shape, seed, mapped, radius, distance, gap, curb, conifer } = tree
    const close = distance < 275 && gap < 18 && count < 190
    if (!close) {
      const scale = Math.min(radius, Math.max(0.4, gap - 0.44))
      distant(set.distant, u, y, v, height, scale, !conifer, seed)
      continue
    }
    const skirt =
      gap < radius + 1.05
        ? Math.min(height * 0.58, Math.max(3.8, height * 0.26))
        : conifer
          ? 0.095 * height
          : 0.22 * height
    const r = skirt < 6 ? Math.min(radius, Math.max(0.33, (gap - 0.1) * 0.6)) : radius
    // A narrow, deeply shaded inner crown holds the silhouette together
    // through the spaces between whorls. Outer sprays and branches carry
    // the silhouette, parallax, sun flecks and branch-tip motion.
    if (conifer) {
      const low = skirt * 0.8
      distant(set.distant, u, y + low, v, height - low, r * 0.78, false, seed)
    }
    count++
    canopy(set, u, y, v, height, shape, seed, r, skirt, (a, b) => !blocked(a, b, 0.35, mapped))
    contact(set.shade, u, y, v, Math.min(gap - 0.11, curb ? 0.85 : r * 0.7), ground, curb)
  }
  // Woodland, park and rural-verge ground cover. Projected road clearance, building
  // footprint masks and the water mask exclude hard surfaces.
  if (city.parks?.length || city.woods?.length || city.tiled)
    cells(city, x, z, 246, 1.67, (u, v, s) => {
      const district = type(u, v)
      if (!district || s < 0.13) return
      const p = closest(u, v)
      if (!p || p.bay || p.row?.bridge || p.row?.tunnel) return
      const gap = Math.hypot(u - p.x, v - p.z) - p.half
      const verge = city.tiled && gap < 11 && gap > 1.3 && (p.freeway || city.buildings.length < 20)
      if (gap > 20 || gap < 1.15 || (district < 2 && !verge) || blocked(u, v, 0.48, false)) return
      const y = ground(u, v)
      if (clearance.point(u, v, y, 1.49, 2.5)) return
      const kind = district === 3 && s > 0.71 ? 3 : 2
      const scale =
        district === 3 ? 0.24 + 0.52 * s : district === 2 ? 0.13 + 0.18 * s : 0.145 + 0.31 * s
      const tint = kind === 2 ? [1.18 + s * 0.97, 1.55 + s * 0.85, 0.89 + s * 0.74] : [1.28, 1.5, 1.1]
      for (let i = 0; i < 4; i++) {
        const a = s * 2 * PI + i * 2.39
        const dx = Math.cos(a),
          dz = Math.sin(a)
        const root = [u + 0.36 * dx, ground(u + 0.36 * dx, v + 0.36 * dz) - 0.06, v + 0.36 * dz]
        spray(
          set.herbs,
          kind,
          root,
          [
            root[0] + 0.36 * dx * scale,
            root[1] + scale * (1.05 + 0.2 * dx),
            root[2] + 0.36 * dz * scale,
          ],
          scale * 2.2,
          a + PI / 2,
          tint,
        )
      }
    })
  set.distant.draw(group, 'trees', true)
  set.bark.draw(group, 'bark', true)
  set.leaves.draw(group, 'boughs', true)
  set.herbs.draw(group, 'herbs')
  set.shade.draw(group, 'treeShade')
}

export function vegetationMaterials({ trees, soil, stage, renderer }) {
  const wind = { value: 0 }
  const owned = []
  let disposed = false
  const load = (id, srgb = true) => {
    const tex = new T.TextureLoader().load('/vegetation/' + id + '.webp', (map) => {
      if (!disposed) renderer.initTexture(map)
    })
    tex.wrapS = tex.wrapT = T.RepeatWrapping
    tex.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
    if (srgb) tex.colorSpace = T.SRGBColorSpace
    owned.push(tex)
    return tex
  }
  const needles = load('branches'),
    detail = load('meadow'),
    barkTexture = load('bark')
  const bark = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    map: barkTexture,
    roughness: 0.96,
  })
  if (stage >= 2) bark.normalMap = load('bark-normal', false)
  function foliage(strength) {
    const m = new T.MeshLambertMaterial({
      map: needles,
      side: T.DoubleSide,
      alphaTest: 0.28,
      vertexColors: true,
    })
    m.customProgramCacheKey = () => 'vegetation-' + strength
    m.onBeforeCompile = (shader) => {
      shader.uniforms.bywayWind = wind
      shader.vertexShader =
        'uniform float bywayWind;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
       #include <begin_vertex>
       float tip=fract(2.*uv.y);
       float gust=sin(.73*bywayWind+.34*position.x+.135*position.z)+.33*sin(1.9*bywayWind+position.z*.47);
       transformed.xz+=vec2(.86,.41)*gust*tip*tip*${strength.toFixed(4)};
     `,
        )
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        `
       #include <normal_fragment_begin>
       normal=normalize(normal*.77+mat3(viewMatrix)*vec3(0.,.48,0.));
     `,
      )
    }
    return m
  }
  const treeShade = new T.ShaderMaterial({
    transparent: true,
    side: T.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    vertexShader: `varying vec2 st;void main(){st=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 st;void main(){float a=max(0.,1.-dot(st,st));gl_FragColor=vec4(.009,.008,.005,.61*a*a);}`,
  })
  const ground = () => {
    const m = new T.MeshStandardMaterial({
      map: soil.map,
      vertexColors: true,
      roughness: 0.94,
      side: T.DoubleSide,
    })
    m.userData.meadow = detail
    return m
  }
  const materials = {
    bark,
    boughs: foliage(0.037),
    herbs: foliage(0.047),
    treeShade,
    terrain: ground(),
    earth: ground(),
  }
  return {
    materials,
    prepare(scene, camera) {
      // A trip can start on bare pavement. Prepare every foliage shader before
      // playback, including variants first seen in an off-screen reflection.
      if (trees.map.image) renderer.initTexture(trees.map)
      const geometry = new T.PlaneGeometry()
      const samples = new T.Group()
      // Three resolves shader uniforms on first draw even after compileAsync.
      // Submit no triangles, then detach once the initial render is complete.
      geometry.setDrawRange(0, 0)
      for (const mat of [trees, bark, materials.boughs, materials.herbs, treeShade]) {
        const sample = new T.Mesh(geometry, mat)
        sample.frustumCulled = false
        samples.add(sample)
      }
      samples.children[0].onAfterRender = () => {
        samples.removeFromParent()
        queueMicrotask(() => geometry.dispose())
      }
      scene.add(samples)
      // The photography pass and cube cameras both render to linear targets.
      const target = stage >= 1 ? new T.WebGLRenderTarget(1, 1) : null
      const previous = renderer.getRenderTarget()
      try {
        renderer.setRenderTarget(target)
        return renderer.compileAsync(samples, camera, scene)
      } finally {
        renderer.setRenderTarget(previous)
        target?.dispose()
      }
    },
    update(_d, seconds) {
      wind.value = seconds
    },
    dispose() {
      disposed = true
      for (const m of Object.values(materials)) m.dispose()
      for (const tex of owned) tex.dispose()
    },
  }
}
