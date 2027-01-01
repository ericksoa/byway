import * as T from 'three'

// Capture the actual neighborhood and sky, one direction per frame. Do not
// sample a half-written map or reflect the car into its own paint.
export function reflectionProbe(renderer, scene, glass, traffic, stage) {
  if (stage < 4) return { reflect() {}, tick() {}, dispose() {} }
  const targets = [0, 1].map(
    () =>
      new T.WebGLCubeRenderTarget(stage >= 5 ? 384 : 192, {
        type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
      }),
  )
  const cube = new T.CubeCamera(0.7, 1050, targets[0])
  cube.coordinateSystem = renderer.coordinateSystem
  cube.updateCoordinateSystem()
  const sample = { value: null },
    level = { value: 0 }
  let face = 0,
    front = 0,
    last = -Infinity,
    hourAt = -1,
    initialized = false,
    frame = 0
  function attach(mat, mask) {
    const previous = mat.onBeforeCompile
    const key = mat.customProgramCacheKey()
    mat.customProgramCacheKey = () => key + '-street-reflection-' + mask
    mat.onBeforeCompile = function (shader, r) {
      previous.call(this, shader, r)
      shader.uniforms.streetEnvironment = sample
      shader.uniforms.streetGain = level
      shader.fragmentShader =
        'uniform samplerCube streetEnvironment; uniform float streetGain;\n' +
        shader.fragmentShader.replace(
          '#include <lights_fragment_end>',
          `
        #include <lights_fragment_end>
        vec3 incident = normalize(-vViewPosition);
        vec3 skyRay = inverseTransformDirection(reflect(incident,normal),viewMatrix);
        vec3 surroundings = textureLod(streetEnvironment, skyRay, clamp(roughnessFactor*4.8-.35,0.,3.5)).rgb;
        float glancing=pow(1.-abs(dot(normal,incident)),3.);
        float reflectivity=(${mask})*streetGain;
        reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,surroundings*(.24+.67*glancing),reflectivity);
      `,
        )
    }
  }
  attach(glass, '(1.-frame)*.94')
  attach(traffic.material, 'finishId<.5?.56:finishId<1.5?.96:0.')
  return {
    get pending() {
      return !!face
    },
    reflect: attach,
    invalidate() {
      initialized = false
      level.value = 0
      face = 0
    },
    tick(p, d, hour, ...excluded) {
      if (!initialized || Math.abs(d - last) > 50 || Math.abs(hour - hourAt) > 1.35) {
        level.value = 0
        face = 0
      }
      if (!face && initialized && Math.abs(d - last) < 6 && Math.abs(hour - hourAt) < 0.075) return
      if (stage < 5 && initialized && level.value && ++frame % 2 === 1) return
      if (face === 0) {
        last = d
        hourAt = hour
        initialized = true
        cube.position.set(p.x, p.y + 2.15, p.z)
        cube.updateMatrixWorld(true)
      }
      const hidden = [
        traffic.group,
        ...excluded,
        scene.getObjectByName('coastal-water'),
        scene.getObjectByName('lake-water'),
      ].filter((m) => m?.visible)
      const previous = renderer.getRenderTarget(),
        auto = renderer.shadowMap.autoUpdate
      const out = targets[1 - front]
      try {
        renderer.shadowMap.autoUpdate = false
        for (const item of hidden) item.visible = false
        out.texture.mipmapsAutoUpdate = face === 5
        renderer.setRenderTarget(out, face)
        renderer.render(scene, cube.children[face])
      } finally {
        renderer.setRenderTarget(previous)
        renderer.shadowMap.autoUpdate = auto
        for (const item of hidden) item.visible = true
      }
      if (++face === 6) {
        face = 0
        front = 1 - front
        sample.value = out.texture
        level.value = 1
      }
    },
    dispose() {
      for (const target of targets) target.dispose()
    },
  }
}
