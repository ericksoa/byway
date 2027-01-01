import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import rain from '../native/freezing_rain.gdshader?raw'
import glass from '../native/ice_glass.gdshader?raw'
import frost from '../native/ice.gdshaderinc?raw'
import rime from '../native/rime.gdshader?raw'

// Use the film's actual advection and windshield optics. Only adapt Godot's
// built-ins and entry points. WebGL target coordinates start at bottom left.
const rainInputs = rain.slice(rain.indexOf('uniform '), rain.indexOf('void vertex'))
const rainVertex = rain.slice(rain.indexOf('void vertex'), rain.indexOf('void fragment'))
const rainFragment = rain.slice(rain.indexOf('void fragment'))
const windshield = glass.slice(glass.indexOf('const float CYCLE')).replace(/\bpatch\b/g, 'frozenPatch')
const noise = frost.slice(frost.indexOf('float ice_h'))
const wind = new T.Vector3(-20 * 0.44704, 0, 0)

function precipitation(uniforms) {
  const plane = new T.PlaneGeometry()
  const geo = new T.InstancedBufferGeometry().copy(plane)
  plane.dispose()
  const count = 30500
  let seed = 8484
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < seeds.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    seeds[i] = seed / 4294967296
  }
  geo.instanceCount = count
  geo.setAttribute('INSTANCE_CUSTOM', new T.InstancedBufferAttribute(seeds, 4))
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: T.BackSide,
    vertexShader: `
      attribute vec4 INSTANCE_CUSTOM;
      varying vec2 UV;
      vec3 VERTEX;
      #define CAMERA_POSITION_WORLD cameraPosition
      #define VIEW_MATRIX viewMatrix
      ${rainInputs}
      ${rainVertex}
      void main(){
        VERTEX=position;
        UV=uv;
        vertex();
        gl_Position=projectionMatrix*vec4(VERTEX,1.);
      }`,
    fragmentShader: `
      varying vec2 UV;
      float ALPHA;
      vec3 ALBEDO;
      ${rainInputs}
      ${rainFragment}
      void main(){
        fragment();
        gl_FragColor=vec4(ALBEDO,ALPHA);
        #include <colorspace_fragment>
      }`,
  })
  const drops = new T.Mesh(geo, material)
  drops.name = 'Freezing rain'
  drops.frustumCulled = false
  drops.renderOrder = 100
  return drops
}

function driverGlass(uniforms) {
  return new FullScreenQuad(
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 screen;
        void main(){screen=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
        varying vec2 screen;
        uniform sampler2D road;
        uniform vec2 SCREEN_PIXEL_SIZE;
        uniform float seconds, darkness, incline;
        const float chill=1., TAU=6.28318530718;
        const bool stuck=false;
        vec4 COLOR;
        #define SCREEN_UV screen
        // Flip only the source sample. All screen-space physics, including
        // the downward acceleration of the drops, remain in top-left space.
        vec3 readRoad(vec2 p,float lod){return textureLod(road,vec2(p.x,1.-p.y),lod).rgb;}
        ${windshield.replace('textureLod(road,clamp(st,.001,.999),blur).rgb', 'readRoad(clamp(st,.001,.999),blur)')}
        void main(){
          fragment();
          gl_FragColor=COLOR;
          #include <colorspace_fragment>
        }`,
    }),
  )
}

const finishes = {
  // Traffic abrades two narrow paths per drivable lane. Unrouted side
  // roads have no section data and receive an untracked film instead.
  asphalt: `
    float scatter=smoothstep(.38,.8,deposit);
    float run=grain(m*vec2(18.2,.17));
    float shoulder=smoothstep(-1.03,.1,-distanceFromCurb+.33*(deposit-.5));
    float packedIce=.04+.39*scatter+.12*run+.62*shoulder;
    float crust=mix(.22+.37*scatter,clamp(packedIce*(1.-.91*wheel),0.,1.),route);
    diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.51,.63,.74)+vec3(.022,.034,.041),
      vec3(.64,.77,.87)*(.62+.41*deposit),crust);
    film=1.-crust;
    roughnessFactor=.57-.478*film+.05*run;
    normal=normalize(mix(normal,nonPerturbedNormal,.74*film));`,
  paint: `
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.69,.8),.06+.13*deposit);
    roughnessFactor=.17+.18*deposit;`,
  terrain: `
    float coverIce=smoothstep(.14,.8,nn.y+.16*nn.x+.43*(deposit-.5));
    vec3 frostColor=mix(vec3(.32,.43,.52),vec3(.73,.84,.95),deposit);
    diffuseColor.rgb=mix(diffuseColor.rgb,frostColor,coverIce*(.65+.26*deposit));
    roughnessFactor=mix(roughnessFactor,.25+.4*deposit,coverIce);`,
  leaves: `
    float top=.19+.47*smoothstep(.08,.96,iceTip)+.18*max(0.,nn.x);
    float rim=smoothstep(.16,.80,top+.76*(deposit-.5));
    float luma=dot(diffuseColor.rgb,vec3(.28,.56,.16));
    rim*=.62+.38*smoothstep(.02,.50,luma);
    vec3 dormant=mix(diffuseColor.rgb,vec3(.67,.8,.93)*luma,.71);
    diffuseColor.rgb=mix(dormant,vec3(.49,.64,.79)*(.33+1.5*luma+.27*deposit),rim);`,
  structure: `
    float shelfIce=smoothstep(.20,.82,nn.y+.35*(deposit-.44));
    float ice=clamp(shelfIce*(.58+.38*deposit)+max(nn.x,0.)*.11,0.,1.);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.56,.69,.8)*(.78+.36*deposit),ice);
    roughnessFactor=mix(roughnessFactor,.22+.29*deposit,ice);`,
}

// Keep frost attached to the bodywork as the car turns. Use the film's
// crystal coverage in the existing material pass, leaving lamps and badges
// alone. Instanced traffic marks its paint and glass with finishId.
function freezeCar(shader, kind) {
  const inputs = 'varying vec3 local_p, local_n;\n'
  shader.vertexShader =
    inputs +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n local_p=position; local_n=normal;',
    )
  shader.fragmentShader =
    inputs +
    noise +
    `
    vec3 ALBEDO;
    float ALPHA, ROUGHNESS, SPECULAR;
    bool glass;
    ${rime.slice(rime.indexOf('void fragment'))}
    ` +
    shader.fragmentShader.replace(
      '#include <lights_physical_fragment>',
      `
      if (${kind === 'traffic' ? 'finishId<1.5' : 'true'}) {
        glass=${kind === 'traffic' ? 'finishId>.5' : kind === 'glass'};
        fragment();
        // Keep a cleared opening across the middle of every windshield,
        // including taller vans. Fade subpixel crystals on distant cars.
        if(glass && local_p.z<0.) ALPHA*=.07+.93*smoothstep(.50,.79,abs(local_p.x));
        ALPHA*=mix(1.,.23,smoothstep(4.,23.,length(vViewPosition)));
        diffuseColor.rgb=mix(diffuseColor.rgb,ALBEDO,ALPHA);
        roughnessFactor=mix(roughnessFactor,ROUGHNESS,ALPHA);
        metalnessFactor*=1.-ALPHA;
      }
      #include <lights_physical_fragment>`,
    )
}

// Install after each material's own textures, terrain relief and normal
// calculations. No alternate program or storm pass runs on a clear drive.
function freeze(material, kind) {
  const previous = material.onBeforeCompile
  const cache = material.customProgramCacheKey
  const key = cache.call(material) + '-ice-' + kind
  material.customProgramCacheKey = () => key
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer)
    if (kind === 'traffic' || kind === 'body' || kind === 'glass') return freezeCar(shader, kind)
    const leaves = kind === 'leaves'
    const lights = leaves ? '#include <lights_lambert_fragment>' : '#include <lights_physical_fragment>'
    const prefix = leaves ? '#define BYWAY_ICE\nvarying float iceTip;\n' : ''
    shader.vertexShader = prefix + shader.vertexShader
    shader.fragmentShader =
      prefix +
      noise +
      shader.fragmentShader.replace(
        lights,
        `
      {
        vec3 nn=inverseTransformDirection(normal,viewMatrix);
        vec3 point=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        float deposit=ice_frost(point);
        ${finishes[kind]}
      }
      ${lights}`,
      )
  }
  material.needsUpdate = true
  return () => {
    material.customProgramCacheKey = cache
    material.onBeforeCompile = previous
    material.needsUpdate = true
  }
}

export function iceStorm(scene, renderer, materials, post) {
  const restore = Object.entries(materials).flatMap(([kind, group]) => group.map((m) => freeze(m, kind)))
  let aerial, thawAerial, modelCount
  const coated = new Set()
  const size = new T.Vector2()
  const right = new T.Vector3()
  const road = new T.WebGLRenderTarget(1, 1, {
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    depthBuffer: !post,
    samples: post ? 0 : Math.min(renderer.capabilities.maxSamples, 2),
  })
  const uniforms = {
    seconds: { value: 0 },
    darkness: { value: 0 },
    wind: { value: wind },
    eye_velocity: { value: new T.Vector3() },
    incline: { value: 0 },
    road: { value: road.texture },
    SCREEN_PIXEL_SIZE: { value: new T.Vector2() },
  }
  const drops = precipitation(uniforms)
  const pane = driverGlass(uniforms)
  scene.add(drops)
  return {
    drops,
    update(camera, p, seconds, speed, night, photo, touring) {
      // The sedan may join the group well into a drive through Troutdale.
      if (touring && touring.children.length !== modelCount) {
        modelCount = touring.children.length
        touring.traverse(({ material }) => {
          if (!material || coated.has(material)) return
          const m = material.name
          const glass = m === 'SmokedGlass' || m === 'Glass'
          if (glass || m === 'WimbledonWhite' || m.startsWith('Paint')) {
            coated.add(material)
            restore.push(freeze(material, glass ? 'glass' : 'body'))
          }
        })
      }
      // Terrain textures may arrive long after the district's first draw.
      const next = photo?.material.userData.meadow && photo.material
      if (next !== aerial) {
        thawAerial?.()
        aerial = next
        thawAerial = next && freeze(next, 'terrain')
      }
      drops.visible = !p.row?.tunnel
      uniforms.seconds.value = seconds
      uniforms.darkness.value = night
      const v = uniforms.eye_velocity.value
      v.set(Math.sin(p.dir), p.grade ?? 0, -Math.cos(p.dir))
        .normalize()
        .multiplyScalar(speed)
      right.set(1, 0, 0).applyQuaternion(camera.quaternion)
      uniforms.incline.value = (wind.dot(right) - v.dot(right)) / 11
    },
    beginGlass() {
      renderer.getDrawingBufferSize(size)
      road.setSize(size.x, size.y)
      uniforms.SCREEN_PIXEL_SIZE.value.set(1 / size.x, 1 / size.y)
      renderer.setRenderTarget(road)
    },
    drawGlass() {
      renderer.setRenderTarget(null)
      pane.render(renderer)
    },
    dispose() {
      thawAerial?.()
      restore.forEach((thaw) => thaw())
      drops.removeFromParent()
      drops.geometry.dispose()
      drops.material.dispose()
      pane.material.dispose()
      pane.dispose()
      road.dispose()
    },
  }
}
