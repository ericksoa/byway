import * as T from 'three'

// Deterministic spray from the two rear tire contact patches of each car.
// Use distance as the clock so seeking and pausing don't move the spray.
export function wheelSpray(scene) {
  const count = 42
  const plane = new T.PlaneGeometry(1, 1)
  const geo = new T.InstancedBufferGeometry().copy(plane)
  plane.dispose()
  const attr = (name, n) => {
    const value = new T.InstancedBufferAttribute(new Float32Array(21 * count * n), n)
    value.setUsage(T.DynamicDrawUsage)
    geo.setAttribute(name, value)
    return value
  }
  const origin = attr('heel', 4),
    shape = attr('mist', 4)
  const material = new T.ShaderMaterial({
    depthWrite: false,
    transparent: true,
    uniforms: { light: { value: new T.Color() } },
    vertexShader: `
    attribute vec4 heel,mist;
    varying vec3 particle;
    void main(){
      vec4 p=modelViewMatrix*vec4(heel.xyz,1.);
      p.xy+=position.xy*mist.xy;
      particle=vec3(uv,mist.z);
      gl_Position=projectionMatrix*p;
    }`,
    fragmentShader: `
    uniform vec3 light;
    varying vec3 particle;
    void main(){
      vec2 q=2.*particle.xy-1.;
      float opacity=max(0.,1.-dot(q,q));
      gl_FragColor=vec4(light,particle.z*opacity*opacity);
      #include <colorspace_fragment>
    }`,
  })
  const mesh = new T.Mesh(geo, material)
  mesh.name = 'Wheel spray'
  mesh.frustumCulled = false
  mesh.renderOrder = 4
  scene.add(mesh)
  const fract = (n) => n - Math.floor(n)
  return {
    mesh,
    update(cars, d, night, water, mode, speed) {
      let n = 0
      const power = T.MathUtils.smoothstep(speed, 7, 27) * water * water
      mesh.visible = power > 0.01 && mode !== 2
      if (!mesh.visible) return
      material.uniforms.light.value.setRGB(0.57, 0.61, 0.65).multiplyScalar(1 - night * 0.89)
      for (const car of cars) {
        if ((!car.id && mode !== 1) || Math.abs(car.station - d) > 58 || car.opacity < 0.15) continue
        for (let j = 0; j < count; j++) {
          const k = fract(j * 0.61803 + car.id * 0.0157)
          const age = fract((car.station * (car.against ? -1 : 1)) / 6 + k * 8.26)
          const cross = (j % 2 ? 1 : -1) * (0.79 + age * (k - 0.2) * 1.2)
          const behind = 1.5 + 5.2 * age
          const y = car.y - Math.sin(car.pitch) * behind + 0.065 + age * k * 0.78
          origin.setXYZW(
            n,
            car.x + car.dx * cross - car.dz * behind,
            y,
            car.z + car.dz * cross + car.dx * behind,
            1,
          )
          const size = 0.16 + age * 0.85
          shape.setXYZW(n++, size * 1.42, size, 0.094 * power * (1 - age) * car.opacity, 0)
        }
      }
      origin.needsUpdate = shape.needsUpdate = true
      geo.instanceCount = n
    },
    dispose() {
      mesh.removeFromParent()
      material.dispose()
      geo.dispose()
    },
  }
}
