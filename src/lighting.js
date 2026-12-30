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

  const flare = new T.PlaneGeometry(1.72, 1.12).translate(3.19, 7.62, 0)
  const pool = new T.PlaneGeometry(8.4, 13.6).rotateX(-Math.PI / 2).translate(3.55, 0.027, 0)
  return [mergeGeometries(body), lens, mergeGeometries([flare, pool])]
}

// Keep the halo facing the driver while the faint pool of light stays flat on
// the pavement. Both use an analytic falloff, independent of texture resolution.
function glowMaterial() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { darkness: { value: 0 } },
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 radial;
      varying float strength;
      void main() {
        radial = 2.0 * uv - 1.0;
        mat4 local = modelViewMatrix * instanceMatrix;
        vec4 pos = local * vec4(position, 1.0);
        if (position.y > 1.0) {
          pos = local * vec4(3.19, 7.62, 0.0, 1.0);
          pos.xy += radial * vec2(1.62, 1.17);
          strength = 0.27;
        } else {
          strength = 0.17;
        }
        gl_Position = projectionMatrix * pos;
      }`,
    fragmentShader: `
      uniform float darkness;
      varying vec2 radial;
      varying float strength;
      void main() {
        float fade = max(0.0, 1.0 - dot(radial, radial));
        gl_FragColor = vec4(1.0, 0.65, 0.34, strength * darkness * pow(fade,3.));
        #include <colorspace_fragment>
      }`,
  })
}

// Hold one set of GPU resources across synchronous road-section swaps.
const lampSets = new WeakMap()
let template
export function addLights(group, sites) {
  template ??= makeLamp()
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
        sites.forEach(({ x, y = 0, z, dx, dz, side, grade = 0 }, index) => {
          matrix.makeRotationY(Math.atan2(side * dz, -side * dx)).setPosition(x, y, z)
          // The local Z axis points along the road on the right side. Tilt
          // the projected light pool while keeping its pole upright.
          if (i === 2) matrix.elements[9] = grade * side
          mesh.setMatrixAt(index, matrix)
        })
        group.add(mesh)
        return mesh
      })
  function dispose(reuse = false) {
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
