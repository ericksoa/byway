import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Model in meters with +X pointing from the sidewalk toward the traffic lane.
function makeLamp() {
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
        vec4 pos = local * vec4(3.19, 7.68, 0., 1.);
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

// Hold one set of GPU resources across synchronous road-section swaps.
const lampSets = new WeakMap()
const luminaires = new WeakMap()
let template
export function addLights(group, sites) {
  template ??= makeLamp()
  const heads = sites.map(
    ({ x, y = 0, z, dx, dz, side }) =>
      new T.Vector3(x - side * 3.19 * dx, y + 7.53, z - side * 3.19 * dz),
  )
  luminaires.set(group, heads)
  const materials = lampSets.get(group) ?? [
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.52 }),
    new T.MeshStandardMaterial({
      color: 0xffdeb2,
      emissive: 0xffcf91,
      emissiveIntensity: 1.55,
      roughness: 0.21,
    }),
    glowMaterial(),
  ]
  lampSets.set(group, materials)
  const fixtures = !sites.length
    ? []
    : materials.map((material, i) => {
        const mesh = new T.InstancedMesh(template[i].clone(), material, sites.length)
        mesh.castShadow = mesh.receiveShadow = i === 0
        const matrix = new T.Matrix4()
        sites.forEach(({ x, y = 0, z, dx, dz, side }, index) => {
          matrix.makeRotationY(Math.atan2(side * dz, -side * dx)).setPosition(x, y, z)
          mesh.setMatrixAt(index, matrix)
        })
        group.add(mesh)
        return mesh
      })
  function dispose(reuse = false) {
    if (luminaires.get(group) === heads) luminaires.delete(group)
    for (const mesh of fixtures) {
      mesh.removeFromParent()
      mesh.dispose()
      mesh.geometry.dispose()
    }
    if (!reuse) {
      lampSets.delete(group)
      for (const material of materials) material.dispose()
    }
  }

  dispose.night = (value) => {
    const power = T.MathUtils.smoothstep(value, 0.01, 0.65)
    materials[1].emissiveIntensity = 4.6 * power
    materials[2].uniforms.darkness.value = power
    if (fixtures.length) fixtures[2].visible = power > 0.005
  }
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
            const d = (head.x - x) ** 2 + (head.y - p.y - 7.53) ** 2 + (head.z - z) ** 2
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
        light.target.position.set(head.x, head.y - 7.53, head.z)
        light.intensity = power * 189 * (1 - T.MathUtils.smoothstep(reach, Math.max(0, fade - 15), fade))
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
