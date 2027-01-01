import { streetLighting } from './lighting.js'
import * as T from 'three'

const rad = Math.PI / 180
const smooth = T.MathUtils.smoothstep
// Local solar time already accounts for longitude. An equinox gives a
// repeatable sunrise across routes without needing a date or time zone.
export function sunDirection(hour, lat, out = new T.Vector3()) {
  const phi = T.MathUtils.clamp(lat, -89.9, 89.9) * rad
  const angle = ((hour - 12) * Math.PI) / 12
  return out.set(-Math.sin(angle), Math.cos(phi) * Math.cos(angle), Math.sin(phi) * Math.cos(angle))
}

function createSky(scene, backdrop) {
  const loader = new T.TextureLoader()
  function skyTexture(name) {
    const map = loader.load('/surface/' + name + '.webp')
    map.colorSpace = T.SRGBColorSpace
    map.wrapS = T.RepeatWrapping
    return map
  }
  const clouds = skyTexture('kloofendal_38d_partly_cloudy_puresky')
  const stars = skyTexture('qwantani_night_puresky')
  const uniforms = {
    cloudSky: { value: clouds },
    twilightSky: { value: backdrop },
    stars: { value: stars },
    solar: { value: new T.Vector3() },
    azimuth: { value: 0 },
    hourAngle: { value: 0 },
    day: { value: 1 },
    freezing: { value: false },
    night: { value: 0 },
  }
  // The sky lives at the far plane in both the driver's and the reflection
  // camera. Only the azimuth responds to the compass, never the car's yaw.
  const mesh = new T.Mesh(
    new T.BoxGeometry(),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
      varying vec3 direction;
      void main(){
        direction=position;
        vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=p.xyww;
      }`,
      fragmentShader: `
      uniform sampler2D cloudSky,twilightSky,stars;
      uniform float azimuth,hourAngle,day,night;
      uniform vec3 solar;
      uniform bool freezing;
      varying vec3 direction;
      void main(){
        vec3 ray=normalize(direction);
        float elevation=asin(clamp(ray.y,-1.,1.));
        float yaw=atan(ray.x,-ray.z);
        float turn=(yaw-azimuth)*.15915494;
        float v=.5+max(0.,elevation)*.31830989;
        float alignment=max(0.,dot(ray,solar));
        float disk=1.-smoothstep(.004,.007,length(ray-solar));
        float rays=pow(alignment,70.);
        float warm=pow(alignment,5.);
        float horizon=exp(-max(elevation,0.)*3.5);

        // atan jumps at the back meridian. Derive the footprint from
        // continuous ray directions so a narrow sky strip cannot pick
        // the last mip level as the car turns through due south.
        vec2 dx=vec2(dot(dFdx(ray.xz),vec2(-ray.z,ray.x))*.15915494/max(.001,dot(ray.xz,ray.xz)),dFdx(v));
        vec2 dy=vec2(dot(dFdy(ray.xz),vec2(-ray.z,ray.x))*.15915494/max(.001,dot(ray.xz,ray.xz)),dFdy(v));
        vec3 clouds=textureGrad(cloudSky,vec2(turn+.60,v),dx,dy).rgb;
        vec3 dusk=textureGrad(twilightSky,vec2(turn+.635,v),dx,dy).rgb;
        vec3 sunset=mix(dusk*vec3(1.10,.92,.90),vec3(1.18,.49,.13),warm*horizon*.53);
        sunset+=vec3(.47,.182,.05)*warm*horizon+vec3(.72,.40,.16)*rays;
        vec3 daylight=mix(sunset,clouds*vec3(1.,1.04,1.14),day);
        float diskVisibility=smoothstep(-.024,.014,solar.y);
        daylight+=diskVisibility*(vec3(3.3,2.9,2.4)*disk+vec3(.25,.21,.16)*pow(alignment,1100.));

        vec3 stellar=textureGrad(stars,vec2(yaw*.15915494+hourAngle,max(v,.545)),dx,dy).rgb;
        float luma=dot(stellar,vec3(.30,.59,.11));
        vec3 midnight=vec3(.0015,.0035,.012)+vec3(.02,.032,.075)*horizon;
        midnight+=stellar*vec3(.045,.084,.186)+vec3(1.,.94,.85)*smoothstep(.26,.8,luma)*.41*smoothstep(.565,.625,v);
        vec3 blueHour=vec3(.029,.052,.139)*(1.+horizon)+warm*horizon*vec3(.36,.086,.04);
        vec3 sky=mix(daylight,blueHour,smoothstep(0.,.86,night));
        sky=mix(sky,midnight,smoothstep(.52,1.,night));
        if(freezing){
          float grey=dot(min(clouds,vec3(1.65)),vec3(.25,.6,.15));
          vec3 ceiling=mix(vec3(.34,.42,.51),vec3(.76,.85,.95),smoothstep(.07,1.36,grey));
          sky=ceiling*mix(1.32,.63,smoothstep(.0,.9,elevation))*mix(1.,.07,night);
        }
        gl_FragColor=vec4(sky,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  mesh.name = 'Sky'
  mesh.frustumCulled = false
  mesh.renderOrder = 80
  scene.add(mesh)
  return {
    uniforms,
    dispose() {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
      clouds.dispose()
      stars.dispose()
    },
  }
}

// The material atlas supplies glass masks. Light selected rooms and vary
// their color temperatures using a stable hash of the bay and wall position.
function officeLights(wall, level) {
  const original = wall.onBeforeCompile
  const cache = wall.customProgramCacheKey
  wall.customProgramCacheKey = () => cache.call(wall) + '-night'
  wall.onBeforeCompile = function (shader, renderer) {
    original.call(this, shader, renderer)
    shader.uniforms.officeNight = level
    shader.vertexShader =
      'flat out float wallID;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nwallID=floor(abs(dot(position,normal))+.5);',
      )
    shader.fragmentShader =
      'flat in float wallID; uniform float officeNight;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      #if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
        float windowMask=1.-smoothstep(.24,.43,texelRoughness.g);
        vec2 bay=floor(vMapUv*5.);
        float seed=fract(sin(dot(bay,vec2(41.59,13.623))+wallID)*1978.91);
        vec3 warm=mix(vec3(.72,.78,.89),vec3(1.,.53,.217),fract(seed*15.87));
        float on=smoothstep(.67,.75,seed);
        float interior=.055+.68*texture2D(map,vMapUv).r;
        totalEmissiveRadiance+=warm*interior*on*officeNight*windowMask;
      #endif`,
      )
  }
  wall.needsUpdate = true
  return () => {
    wall.onBeforeCompile = original
    wall.customProgramCacheKey = cache
    wall.needsUpdate = true
  }
}

// Low beams are asymmetric. The reflector diffuses the light at the edge
// of the lane and sharply limits illumination above the horizon.
function lowBeam() {
  const n = 128,
    bytes = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const lateral = (x + 0.5) / n - 0.5,
        rise = (y + 0.5) / n
      const shoulder = Math.exp(-lateral * lateral * 15)
      // The optical axis is aimed down the road. Diffuse the foreground
      // and bias the useful beam just under the horizontal cutoff.
      const band =
        (0.031 * smooth(rise, 0.05, 0.32) +
          0.195 * smooth(rise, 0.351, 0.502) +
          0.774 * smooth(rise, 0.43, 0.525)) *
        (1 - smooth(rise, 0.521, 0.553))
      const energy = Math.round(255 * shoulder * band)
      bytes.set([energy, energy, energy, 255], 4 * (x + y * n))
    }
  const texture = new T.DataTexture(bytes, n, n)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

export function daylight({ scene, sun, hemi, walls, backdrop }) {
  const background = scene.background
  scene.background = null
  const sky = createSky(scene, backdrop)
  const { solar, azimuth, day, night, hourAngle } = sky.uniforms
  const undo = walls.slice(0, 4).map((w) => officeLights(w, night))
  const originalFog = scene.fog?.color.clone()
  const clearDensity = scene.fog?.density
  const frozenFog = new T.Color(0xc7d6e4)
  const street = streetLighting(scene)
  const cookie = lowBeam()
  const headlights = [-1, 1].map(() => {
    const spot = new T.SpotLight(0xfff4e2, 0, 65, 0.79, 0.75, 1.83)
    spot.map = cookie
    scene.add(spot, spot.target)
    return spot
  })
  const dayFog = new T.Color(0xaec4dc),
    sunsetFog = new T.Color(0xe4b6a0),
    nightFog = new T.Color(0x1d2c45)
  const sunDay = new T.Color(0xfff4df),
    sunset = new T.Color(0xff984e)
  const blue = new T.Color(0xc9d9ff),
    pale = new T.Color(0xdceaff),
    moonlit = new T.Color(0x95aadd)
  const groundDay = new T.Color(0xb4ada8),
    groundNight = new T.Color(0x666887)
  return {
    update(hour, lat, lon, p, heading, freezing = false) {
      sky.uniforms.freezing.value = freezing
      const vector = sunDirection(hour, lat, solar.value)
      const elevation = Math.asin(vector.y) / rad
      day.value = smooth(elevation, 1, 29)
      night.value = 1 - smooth(elevation, -12, 3)
      const dark = night.value
      const sunshine = smooth(elevation, -0.6, 5)
      const horizon = smooth(elevation, -8, 3)
      azimuth.value = Math.atan2(vector.x, -vector.z)
      hourAngle.value = hour / 24 + lon / 360
      const y = p.y ?? 0
      sun.target.position.set(p.x, y, p.z)
      sun.position.copy(sun.target.position).addScaledVector(vector, 272)
      sun.intensity = sunshine * (3.65 + 0.22 * day.value)
      sun.color.copy(sunset).lerp(sunDay, smooth(elevation, 0, 22))
      hemi.intensity = 0.53 + 0.68 * horizon + 0.26 * day.value
      hemi.color.copy(blue).lerp(pale, day.value).lerp(moonlit, dark)
      hemi.groundColor.copy(groundDay).lerp(groundNight, dark)
      scene.environmentIntensity = 0.066 + 0.38 * horizon + 0.17 * day.value
      scene.environmentRotation.y = azimuth.value + 0.72
      scene.fog?.color.copy(sunsetFog).lerp(dayFog, day.value).lerp(nightFog, dark)
      if (scene.fog) scene.fog.density = freezing ? 0.0046 : clearDensity
      if (freezing) {
        scene.fog?.color.copy(frozenFog).lerp(nightFog, dark)
        sun.intensity *= 0.23
        sun.color.setHex(0xe3f1ff)
        hemi.intensity *= 1.35
        hemi.groundColor.copy(pale).lerp(groundNight, dark)
        scene.environmentIntensity *= 0.72
      }
      for (const [i, wall] of walls.entries()) {
        const pbr = !!wall.roughnessMap
        wall.emissiveIntensity =
          i >= 4
            ? (pbr ? 0.32 : 0.075) + dark * (pbr ? 1.44 : 0.72)
            : (pbr ? 0.08 : 0.013) + dark * (pbr ? 0.89 : 0.068)
      }
      street.update(p, heading, dark)
      const side = Math.cos(heading),
        forward = Math.sin(heading),
        lane = p.offset ?? 1.94
      const grade = p.grade ?? 0
      for (let i = 0; i < 2; i++) {
        const lamp = headlights[i],
          offset = lane + (i - 0.5) * 1.28
        lamp.position.set(
          p.x + side * offset + forward * 2.26,
          y + 0.68 + grade * 2.26,
          p.z + forward * offset - side * 2.26,
        )
        const aim = lane + (i - 0.5) * 2.2
        lamp.target.position.set(
          p.x + side * aim + forward * 22,
          y + grade * 22 - 0.69,
          p.z + forward * aim - side * 22,
        )
        lamp.intensity = 895 * (freezing ? Math.max(0.39, dark) : dark)
      }
      return dark
    },
    dispose() {
      for (const restore of undo) restore()
      for (const lamp of headlights) {
        lamp.removeFromParent()
        lamp.target.removeFromParent()
        lamp.dispose()
      }
      street.dispose()
      cookie.dispose()
      sky.dispose()
      scene.background = background
      if (originalFog) {
        scene.fog.color.copy(originalFog)
        scene.fog.density = clearDensity
      }
    },
  }
}
