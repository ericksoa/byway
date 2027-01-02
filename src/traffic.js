import { sedan, inTroutdale } from './troutdale.js'
import { vanSlot } from './traffic-regions.js'
import * as T from 'three'
import { createPlates } from './plates.js'
import { axles, contactShadow, profiles, radius, vehicleBody, wheel } from './car.js'

const { sin, cos, abs, PI } = Math
const smooth = T.MathUtils.smoothstep
const kinds = ['sedan', 'wagon', 'van', 'crossover', 'sedan', 'wagon', 'crossover']
const colors = [
  0x722327, 0xd0d1d2, 0x1e3447, 0x383838, 0xaeb7bf, 0x173932, 0x26344a, 0xf1ede2, 0x945933, 0x444956,
]
const limit = 21
function hash(n) {
  let x = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return (x ^ (x >>> 16)) >>> 0
}

// Each stream runs in its own direction at a slightly different speed.
// Indexing by station keeps the flow identical after scrubbing or replay.
const streams = [
  // lateral lane from the driver, relative speed, spacing, phase
  [-1, -0.88, 69, 46],
  [-2, -0.77, 103, 82],
  [-1, 1.13, 83, 32],
  [1, 0.764, 86, 15],
  [-2, 1.19, 107, 61],
  [2, 0.9, 96, 42],
]

function available(p, index, against) {
  // Whalers Cove is a visitor parking spur. Keep synthetic through traffic
  // on the highway and leave the reserve drive to the touring car.
  if (p.row?.id === 10464782 && p.row.highway === 'service') return false
  if (index === 0) return true
  if (against) return !p.oneway && p.lanes - p.forward >= -index
  if (index < 0 && !p.oneway) return false
  return p.oneway || index < p.forward
}
function laneOffset(p, index) {
  return p.offset + index * p.direction * p.lane
}

// A van 80 m ahead needs to brake for its own bend, rather than waiting
// until the driver arrives at it. Integrate the turn severity over matching
// windows ahead and behind each vehicle. Its derivative lies in [0.26,1.74],
// keeping motion monotone and restoring normal spacing after a corner.
const turnCaches = new WeakMap()
function approachBend(track, station) {
  if (station < 0 || station > track.distance) return station
  let bends = turnCaches.get(track)
  if (!bends) {
    bends = new Map()
    turnCaches.set(track, bends)
  }
  const center = Math.floor(station)
  function severity(i) {
    let value = bends.get(i)
    if (value !== undefined) return value
    const delta = ((track.bearing(i + 9, 5) - track.bearing(i - 9, 5)) * PI) / 180
    value = smooth(1 - cos(delta), 0.018, 0.67)
    if (bends.size >= 2048) bends.delete(bends.keys().next().value)
    bends.set(i, value)
    return value
  }
  const reach = 22
  let diff = 0
  for (let j = 1; j <= reach; j++) diff += severity(center + j) - severity(center - j)
  const t = station - center
  const prev = severity(center - reach) + severity(center + reach) - 2 * severity(center)
  const next = severity(center + 1 - reach) + severity(center + 1 + reach) - 2 * severity(center + 1)
  const offset =
    diff -
    0.5 * (severity(center + reach) - severity(center - reach)) +
    t * (prev + 0.5 * t * (next - prev))
  return station + 0.37 * offset * smooth(station, 0, 15) * smooth(track.distance - station, 0, 15)
}

// Signed separation between two oriented vehicle envelopes on the road.
// Four separating axes cover merges, switchbacks and self-crossing routes.
export function separation(a, b) {
  const x = b.x - a.x,
    z = b.z - a.z
  const longitudinal = abs(a.dx * b.dx + a.dz * b.dz)
  const transverse = abs(a.dx * b.dz - a.dz * b.dx)
  return Math.max(
    abs(a.dx * x + a.dz * z) - a.width - longitudinal * b.width - transverse * b.length,
    abs(b.dx * x + b.dz * z) - b.width - longitudinal * a.width - transverse * a.length,
    abs(a.dz * x - a.dx * z) - a.length - longitudinal * b.length - transverse * b.width,
    abs(b.dz * x - b.dx * z) - b.length - longitudinal * a.length - transverse * a.width,
    abs(a.y - b.y) - 2.5,
  )
}

// Only populate the actual routed carriageway. Outer lanes disappear
// gradually before a merge. Sample both ends to keep tires off sidewalks.
export function trafficPlan(d, track, profile, flow) {
  const arrival = track.distance
  const cars = []
  const [lon, lat] = track.point(0)
  const seed = hash(Math.round(lat * 10000) + Math.imul(Math.round(lon * 10000), 71))
  function add(id, station, index, against, kind, tint, originStation = 0) {
    const own = id === 0
    if (flow && !own) {
      // Only advance vehicles already beyond the crossing in their own
      // direction. Cars waiting on either approach keep their queue slots.
      const direction = against ? -1 : 1
      const clear = direction * (station - flow.at)
      station += direction * flow.shift * smooth(clear, 4, 24)
    }
    // Bend progress is monotonic but contracts near an apex. Apply it
    // last so slowing the ambient clock cannot pull a turning van back.
    if (!own) station = approachBend(track, station)
    const dist = station - d
    const shape = profiles[kind]
    const torino = own && (track.vehicle === 'torino-74' || inTroutdale(...track.point(station)))
    const length = torino ? sedan.length / 2 : shape.length * 2.22,
      width = torino ? sedan.width / 2 : shape.width * 1.124
    let opacity = own
      ? 1
      : Math.min(
          smooth(station, length, length + 7),
          smooth(arrival - station, length, length + 18),
          1 - smooth(dist, 111, 158),
          smooth(dist, -48, -20),
        )
    // No simulated through traffic enters the dead end. Reserve both
    // directions, including traffic sampled on the future return leg.
    if (!own && profile.circles?.length)
      for (const t of profile.circles) {
        const span = Math.max(35, t.shared)
        opacity *= smooth(abs(station - t.at), span, span + 45)
      }
    if (opacity <= 0.003 || cars.length >= limit) return
    const center = profile.sample(station)
    if (!own) {
      if (!available(center, index, against)) return
      if (index) {
        // An oncoming lane or a passing lane cannot follow the car through
        // a change in road directionality. Fade on either approach.
        // Locate the nearest transition on both approaches so fading
        // remains continuous even between two-meter profile samples.
        const usableAt = (s) => available(profile.sample(s), index, against)
        for (const direction of [-1, 1]) {
          for (let delta = 5; delta <= 20; delta += 5) {
            if (usableAt(station + direction * delta)) continue
            let a = delta - 5,
              b = delta
            for (let i = 0; i < 5; i++) {
              const m = (a + b) * 0.5
              if (usableAt(station + direction * m)) a = m
              else b = m
            }
            opacity *= smooth(a, 2.8, 18)
            if (opacity < 0.01) return
            break
          }
        }
      }
    }
    const front = profile.sample(station + length),
      back = profile.sample(station - length)
    const a = laneOffset(back, index),
      b = laneOffset(front, index)
    const startX = back.x + back.dx * a,
      startZ = back.z + back.dz * a
    const endX = front.x + front.dx * b,
      endZ = front.z + front.dz * b
    const pose = profile.pose(station)
    const turn = own ? pose.turning || 0 : 0
    const curve = turn
      ? sin(profile.pose(station + 1.5).dir - profile.pose(station - 1.5).dir)
      : sin(front.dir - back.dir)
    // The inner lane contracts around a sharp corner. Leave a small amount
    // of room for the overhang of a long vehicle before testing all axles.
    const offset = laneOffset(center, index)
    const room =
      !own && curve * offset > 0
        ? Math.sign(curve) * Math.min(0.79, abs(offset) * 0.48) * smooth(abs(curve), 0.1, 0.57)
        : 0
    const lateral = index * center.direction * center.lane - room
    const x = pose.x + lateral * center.dx
    const z = pose.z + lateral * center.dz
    // Aim the body along the same continuous wheel path used for position.
    // The short chord between raw map points can turn almost instantaneously.
    const baseline = own ? 5.8 : 7.25
    const rear = profile.pose(station - baseline)
    const nose = profile.pose(station + baseline)
    let yaw = Math.atan2(nose.x - rear.x, rear.z - nose.z)
    if (turn) yaw += turn * Math.atan2(sin(pose.dir - yaw), cos(pose.dir - yaw))
    const dx = cos(yaw),
      dz = sin(yaw)
    if (!own) {
      for (const [at, offset] of [
        [back, -length],
        [center, 0],
        [front, length],
      ]) {
        const actual = (x + offset * dz - at.x) * at.dx + (z - offset * dx - at.z) * at.dz
        const margin = at.half - abs(actual) - width
        if (!available(at, index, against) || margin <= 0) return
        opacity *= smooth(margin, 0, 0.19)
      }
    }
    const sign = against ? -1 : 1
    const slope = Math.atan2(front.y - back.y, Math.max(1, Math.hypot(endX - startX, endZ - startZ)))
    const average = center.y * 0.55 + (front.y + back.y) * 0.225
    const y = average + (pose.y - average) * turn + 0.021
    const upcoming = profile.sample(station + sign * 15)
    const change = 1 - center.dx * upcoming.dx - center.dz * upcoming.dz
    const brake = Math.max(
      smooth(change, 0.048, 0.55),
      against ? 0 : 1 - smooth(arrival - station, 5, 28),
    )
    const car = {
      id,
      kind,
      originStation,
      ...(torino ? { torino: true } : {}),
      ...(kind === 'van' ? { livery: vanSlot(track, id, originStation) } : {}),
      tint,
      x,
      y,
      z,
      station,
      index,
      against,
      width,
      length,
      dx: sign * dx,
      dz: sign * dz,
      yaw: yaw + (against ? PI : 0),
      pitch: (slope + turn * (pose.pitch - slope)) * sign,
      steer: sign * curve * 0.57,
      brake,
      opacity,
    }
    for (const other of cars) {
      if (abs(x - other.x) > 10 || abs(z - other.z) > 10) continue
      const gap = separation(other, car)
      car.opacity *= smooth(gap, 0.04, 0.59)
      if (car.opacity <= 0.01) return
    }
    // Never dither a solid car beside the camera. Only use the coverage
    // transition in the distance where the vehicle spans a few pixels.
    if (dist >= -18 && dist < 30) car.opacity = 1
    cars.push(car)
  }
  add(0, d, 0, false, 'wagon', 0x2a4e62)
  const gap = 28 + 3.7 * sin(d * 0.013)
  add(
    1,
    d + gap,
    0,
    false,
    ['sedan', 'wagon', 'crossover'][seed % 3],
    [0x802625, 0x27435d, 0x508084, 0x454a52][(seed >>> 2) % 4],
  )
  add(2, d + 80 + 7 * sin(d * 0.007 + 1), 0, false, 'van', 0xdcdad0)
  add(3, d + 132 + 9 * cos(d * 0.008), 0, false, 'sedan', 0x2c3847)
  add(4, d - 26 + 3 * sin(d * 0.023), 0, false, 'sedan', 0x475053)
  for (let group = 0; group < streams.length; group++) {
    const [index, speed, spacing, phase] = streams[group]
    const start = phase + (speed - 1) * d
    for (let n = Math.ceil((-55 - start) / spacing); n <= (165 - start) / spacing; n++) {
      const id = (group + 1) * 1000000 + n
      const key = hash(id ^ seed)
      const kind =
        index === 1 && n % 4 === 0
          ? 'van'
          : index === -1 && n === 0
            ? 'wagon'
            : kinds[key % kinds.length]
      const tint =
        kind === 'van' ? [0xd7dcdd, 0x294363, 0xede4cc][key % 3] : colors[(key >>> 12) % colors.length]
      const pos = d + start + n * spacing + 2.2 * sin(0.021 * d + id)
      // Check the whole close encounter, from entry through exit, before
      // admitting a car. This is a fixed interval per trajectory; a seek
      // cannot create traffic in the middle of a disappearing lane.
      const distance = pos - d
      if (distance >= -25 && distance < 50) {
        const c = phase + n * spacing
        const a = (-13 - c) / (speed - 1),
          b = (30 - c) / (speed - 1)
        const low = Math.max(0, Math.min(a, b)),
          high = Math.min(track.distance, Math.max(a, b))
        const begin = speed * low + c,
          end = speed * high + c
        const samples = Math.max(1, Math.ceil(abs(end - begin) / 6))
        let gap = false
        for (let i = 0; i <= samples && low <= high; i++) {
          const here = profile.sample(begin + ((end - begin) * i) / samples)
          if (!available(here, index, speed < 0) || here.half - abs(laneOffset(here, index)) < 1.23) {
            gap = true
            break
          }
        }
        if (gap) continue
      }
      // Anchor registration where this stream first intersects the camera's
      // range. It stays fixed across seeks, region borders and native sections.
      const intercept = phase + n * spacing
      const entry = Math.max(0, ((speed < 1 ? 158 : -48) - intercept) / (speed - 1))
      add(id, pos, index, speed < 0, kind, tint, intercept + speed * entry)
    }
  }
  // Incoming lanes can meet our routed lane at a merge. Never admit a
  // feeder vehicle whose physical bounds already overlap an active one.
  for (const c of profile.feed?.(d, cars) || []) {
    if (cars.length >= limit) break
    if (cars.every((other) => separation(other, c) > 0.04)) cars.push(c)
  }
  // Additional mapped carriageways supply already solved vehicle poses.
  for (const c of profile.opposing?.(d) || []) {
    if (cars.length >= limit) break
    cars.push(c)
  }
  return cars
}

// Coverage is shared by paint, tires and the shadow-depth pass, so a car
// leaving a lane doesn't leave a detached shadow or a pair of wheels behind.
function coverage(shader) {
  shader.vertexShader =
    'attribute vec2 motion; varying vec2 state;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nstate=motion;')
  shader.fragmentShader =
    'varying vec2 state;\n' +
    shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      `
    #include <alphatest_fragment>
    if(state.x<.999 && state.x<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;
  `,
    )
}

function shellMaterial(night) {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.33,
    metalness: 0.4,
    envMapIntensity: 1.4,
  })
  mat.onBeforeCompile = (shader) => {
    coverage(shader)
    shader.uniforms.afterDark = night
    shader.vertexShader =
      `
      attribute float finish;
      attribute vec3 enamel;
      flat out float finishId;
      varying vec3 lacquer;
    ` +
      shader.vertexShader.replace(
        '#include <color_vertex>',
        `
      #include <color_vertex>
      finishId=finish;
      lacquer=enamel;
    `,
      )
    shader.fragmentShader =
      `
      flat in float finishId;
      varying vec3 lacquer;
      uniform float afterDark;
    ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
       #include <color_fragment>
       if(finishId<.5)diffuseColor.rgb*=lacquer;
     `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
       #include <roughnessmap_fragment>
       roughnessFactor=finishId<.5?.239:finishId<1.5?.102:finishId<2.5?.641:.271;
     `,
        )
        .replace(
          '#include <metalnessmap_fragment>',
          `
       #include <metalnessmap_fragment>
       metalnessFactor=finishId<.5?.48:finishId<1.5?.45:finishId<2.5?.048:.65;
     `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `
       #include <emissivemap_fragment>
       if(finishId>3.5){
         float amount=finishId<4.5 ? .54+2.55*afterDark :
           (vColor.g>.38 ? .13+.31*afterDark : .31+1.2*afterDark+2.55*state.y);
         totalEmissiveRadiance+=vColor.rgb*amount;
       }
     `,
        )
  }
  return mat
}

function spillMaterial(night) {
  return new T.ShaderMaterial({
    uniforms: { afterDark: night },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      attribute vec2 motion;
      varying vec2 state;
      varying vec2 local;
      void main(){
        state=motion;
        local=position.xz;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 local;
      varying vec2 state;
      uniform float afterDark;
      void main(){
        vec2 sides=vec2(abs(local.x)-.68,local.y);
        float head=max(0.,1.-length((sides-vec2(0.,-3.7))/vec2(1.18,3.84)));
        float tail=max(0.,1.-length((sides-vec2(0.,2.62))/vec2(.62,1.92)));
        vec3 light=vec3(1.,.92,.75)*head*head*.108+vec3(1.,.028,.009)*tail*tail*(.041+state.y*.072);
        gl_FragColor=vec4(light,afterDark*state.x);
        #include <colorspace_fragment>
      }`,
  })
}

function instances(group, g, material, n, depth) {
  const movement = new T.InstancedBufferAttribute(new Float32Array(2 * n), 2).setUsage(
    T.DynamicDrawUsage,
  )
  g.setAttribute('motion', movement)
  const mesh = new T.InstancedMesh(g, material, n)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = !!depth
  if (depth) mesh.customDepthMaterial = depth
  group.add(mesh)
  return mesh
}

export function createTraffic(scene, track, profile) {
  const group = new T.Group()
  group.name = 'Road traffic'
  const night = { value: 0 }
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  depth.onBeforeCompile = coverage
  const coats = shellMaterial(night)
  const bodies = {}
  for (const kind of Object.keys(profiles)) {
    const g = vehicleBody(kind)
    g.setAttribute(
      'enamel',
      new T.InstancedBufferAttribute(new Float32Array(limit * 3), 3).setUsage(T.DynamicDrawUsage),
    )
    bodies[kind] = instances(group, g, coats, limit, depth)
    bodies[kind].name = kind
  }
  const alloy = new T.MeshStandardMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.46,
    metalness: 0.28,
  })
  alloy.onBeforeCompile = coverage
  const tires = instances(group, wheel(), alloy, limit * 4, depth)
  const black = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
  black.onBeforeCompile = coverage
  const shadows = instances(group, contactShadow(), black, limit)
  const spill = spillMaterial(night)
  const reflections = instances(
    group,
    new T.PlaneGeometry(3.8, 12).rotateX(-PI / 2).translate(0, 0.032, -1.27),
    spill,
    limit,
  )
  const pose = new T.Matrix4(),
    local = new T.Matrix4(),
    model = new T.Matrix4()
  const euler = new T.Euler(0, 0, 0, 'YXZ')
  const color = new T.Color()
  const plates = createPlates(track),
    badges = plates.batch(limit)
  if (badges) group.add(badges.mesh)
  function push(mesh, m, car) {
    mesh.setMatrixAt(mesh.count, m)
    mesh.geometry.attributes.motion.setXY(mesh.count, car.opacity, car.brake)
    mesh.count++
  }
  function update(d, mode, darkness, detailed = false, brake = 0, flow) {
    night.value = darkness
    for (const mesh of group.children) if (mesh.isInstancedMesh) mesh.count = 0
    const cars = trafficPlan(d, track, profile, flow)
    cars[0].brake = Math.max(cars[0].brake, brake)
    for (const car of cars) {
      if (car.id === 0 && mode === 0) continue
      const shape = profiles[car.kind],
        mesh = bodies[car.kind]
      pose
        .makeRotationFromEuler(euler.set(car.pitch, -car.yaw, 0, 'YXZ'))
        .setPosition(car.x, car.y, car.z)
      if (detailed && car.torino) local.makeScale(1.06, 1, 1.15)
      else local.makeScale(shape.width, 1, shape.length)
      model.multiplyMatrices(pose, local)
      push(shadows, model, car)
      if (!car.torino || !detailed) badges?.add(car, pose, detailed && car.id === 0)
      if (detailed && car.id === 0) continue
      color.setHex(car.tint)
      mesh.geometry.attributes.enamel.setXYZ(mesh.count, color.r, color.g, color.b)
      push(mesh, pose, car)
      if (darkness > 0.01 && car.id !== 0) push(reflections, model, car)
      for (const side of [-1, 1])
        for (const z of axles) {
          const rolling = ((car.against ? 1 : -1) * car.station) / radius
          const steered = z < 0 ? -car.steer : 0
          local.makeRotationFromEuler(euler.set(rolling * side, steered + (side < 0 ? PI : 0), 0, 'YXZ'))
          local.setPosition(side * 0.803 * shape.width, radius, z * shape.length)
          push(tires, model.multiplyMatrices(pose, local), car)
        }
    }
    badges?.flush(darkness)
    for (const mesh of group.children) {
      if (!mesh.isInstancedMesh) continue
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.geometry.attributes.motion.needsUpdate = true
      if (mesh.geometry.attributes.enamel) mesh.geometry.attributes.enamel.needsUpdate = true
    }
    return cars
  }
  scene.add(group)
  return {
    group,
    material: coats,
    plates,
    update,
    dispose() {
      group.removeFromParent()
      badges?.dispose()
      for (const mesh of group.children) {
        mesh.dispose()
        mesh.geometry.dispose()
      }
      for (const mat of [depth, coats, alloy, black, spill]) mat.dispose()
      group.clear()
    },
  }
}
