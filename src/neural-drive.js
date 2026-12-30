// Reconstruct the observed road in camera space from a synchronized depth
// stream. All offsets are metres. Source pixels remain the texture, including
// moving vehicles, road markings, shop signs and traffic lights.
import * as T from 'three'
import { touringCar } from './touring-car.js'

const vertex = `
uniform sampler2D depthAtlas;
uniform vec2 frameCell, cellSize, atlasSize, imageSize, principal;
uniform float focal, nearZ;
uniform vec3 chassis;
uniform float heading,slope;
uniform int view;
varying vec2 st;
varying vec3 surface;
void main(){
  st=vec2(uv.x,1.-uv.y);
  vec2 lookup=(frameCell*cellSize+clamp(st*cellSize,vec2(.5),cellSize-.5))/atlasSize;
  float z=nearZ/max(.012,texture2D(depthAtlas,lookup).r);
  vec2 ray=(st*imageSize-principal)/focal;
  surface=vec3(ray.x,-ray.y,-1.)*z;
  // Estimate a local tangent from measured poses. Within a narrow band
  // around the road, move the camera ray's hit onto the tire contact plane.
  // The source UV stays fixed and real foreground occluders retain depth.
  if(view==1){
    vec2 rear=vec2(-sin(heading),cos(heading));
    vec3 normal=vec3(rear.x*slope,1.,rear.y*slope);
    float height=dot(normal,surface-chassis);
    float agreement=1.-smoothstep(.19,.43,abs(height));
    float footprint=1.-smoothstep(2.5,4.5,length(surface.xz-chassis.xz));
    float factor=dot(normal,chassis)/min(-.03,dot(normal,surface));
    surface*=mix(1.,clamp(factor,.65,1.65),agreement*footprint);
  }
  gl_Position=projectionMatrix*modelViewMatrix*vec4(surface,1.);
}`
const fragment = `
uniform sampler2D plate;
uniform vec2 imageSize;
uniform vec3 chassis;
uniform float heading,slope;
uniform int view;
varying vec2 st;
varying vec3 surface;
vec3 film(vec2 q) {
  vec2 dx=vec2(1.12/imageSize.x,0.),dy=vec2(0.,1.12/imageSize.y);
  vec3 base=texture2D(plate,q).rgb;
  vec3 blurred=(texture2D(plate,q+dx).rgb+texture2D(plate,q-dx).rgb+texture2D(plate,q+dy).rgb+texture2D(plate,q-dy).rgb)*.25;
  vec3 c=base+clamp(.67*(base-blurred),-.08,.08);
  // Lift shadow detail gently and correct the cool tint of the older sensor.
  float windowTint=1.-smoothstep(1200.,1800.,imageSize.x);
  vec3 white=mix(vec3(1.03,1.,.986),vec3(1.115,1.015,.955),windowTint);
  c=max(vec3(.001),c*white);
  c=pow(c,vec3(1.04+windowTint*.17))*(1.01+.07*windowTint);
  c=mix(vec3(dot(c,vec3(.21,.72,.07))),c,1.13);
  c=c/(vec3(.91)+.119*c);
  return c;
}
void main(){
  vec3 c=film(vec2(st.x,1.-st.y));
  if(view==1){
    float co=cos(heading),si=sin(heading);
    // Cast the viewing ray onto the contact plane of the running gear.
    // A local slope mismatch must never pull the shadow away from a tire.
    vec3 ray=surface-cameraPosition;
    vec3 n=vec3(-si*slope,1.,co*slope);
    float along=dot(n,chassis-cameraPosition)/min(-.001,dot(n,ray));
    vec3 contactPoint=cameraPosition+ray*along;
    vec2 rel=mat2(co,-si,si,co)*(contactPoint.xz-chassis.xz);
    vec2 dist=abs(rel)/vec2(1.035,2.03);
    float shadow=1.-smoothstep(.55,1.39,max(dist.x,dist.y));
    float nearRoad=1.-smoothstep(.62,.93,along-1.);
    vec2 wheels=abs(rel)-vec2(.91,1.31);
    float contact=1.-smoothstep(.10,.38,length(wheels*vec2(1.,.55)));
    c*=1.-max(.76*shadow,.89*contact)*nearRoad;
    c+=vec3(.065,.002,.001)*exp(-length((rel-vec2(0.,1.94))*vec2(1.07,3.8)))*nearRoad;
  }else if(view==2){
    // Logarithmic camera depth with metric contours.
    float z=-surface.z;
    float d=clamp(log2(max(z,4.)*.25)/5.,0.,1.);
    vec3 a=mix(vec3(.99,.47,.18),vec3(.12,.88,.78),smoothstep(.0,.42,d));
    a=mix(a,vec3(.14,.27,.66),smoothstep(.36,.81,d));
    a=mix(a,vec3(.018,.025,.073),smoothstep(.73,1.,d));
    float line=1.-smoothstep(.002,.023,abs(fract(z*.1+.5)-.5));
    c= a*(.64+.61*dot(c,vec3(.21,.72,.07)))+.088*line;
  }
  gl_FragColor=vec4(c,1.);
}`

// No flip or gamma conversion of the inverse-depth byte values. Keep just a
// few seconds of data resident, including the next two sheets across a seek.
function sheets(info, refresh) {
  const store = new Map()
  let stopped = false
  function ensure(i) {
    if (i < 0 || i >= info.sheets || stopped) return
    if (!store.has(i)) {
      const item = {}
      store.set(i, item)
      item.ready = new Promise((resolve) => {
        const texture = new T.TextureLoader().load(
          info.root + '/' + String(i).padStart(3, '0') + '.webp',
          () => {
            if (
              !stopped &&
              store.get(i) === item &&
              texture.image.width === info.width * 5 &&
              texture.image.height === (info.height * info.fps) / 5
            ) {
              item.texture = texture
              refresh()
            } else texture.dispose()
            resolve(item.texture)
          },
          undefined,
          () => {
            texture.dispose()
            resolve()
          },
        )
        texture.flipY = false
        texture.minFilter = texture.magFilter = T.LinearFilter
        texture.generateMipmaps = false
      })
    }
    return store.get(i)
  }
  return {
    start(i) {
      return ensure(i).ready
    },
    at(i) {
      const active = ensure(i)
      ensure(i + 1)
      ensure(i + 2)
      for (const [j, item] of store)
        if (j < i - 1 || j > i + 2) {
          item.texture?.dispose()
          store.delete(j)
        }
      return active?.texture
    },
    dispose() {
      stopped = true
      for (const item of store.values()) item.texture?.dispose()
      store.clear()
    },
  }
}

export async function neuralDrive(video, source, clock, refresh) {
  const info = source.neural
  const layers = sheets(info, refresh)
  const start = Math.max(0, Math.floor(clock.start))
  const [trajectory, first, exposure] = await Promise.all([
    fetch(info.root + '/trajectory.json').then((r) => r.json()),
    layers.start(start),
    fetch(info.root + '/exposure.json')
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
  ])
  if (
    !first ||
    trajectory.length !== info.frames ||
    !trajectory.every((p) => p?.length === 6 && p.every(Number.isFinite))
  ) {
    layers.dispose()
    throw Error('Incomplete street depth')
  }
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  })
  renderer.setSize(1920, 1080, false)
  const halfWidth = (Math.min(info.cx, video.videoWidth - info.cx) * 9) / 16
  const vertical =
    (2 *
      Math.atan((Math.min(halfWidth, video.videoHeight - info.cy, info.cy) / info.focal) * 0.79) *
      180) /
    Math.PI
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(T.MathUtils.clamp(vertical, 20, 50), 16 / 9, 0.05, 425)
  const plate = new T.VideoTexture(video)
  plate.colorSpace = T.NoColorSpace
  const value = (x) => ({ value: x })
  const uniforms = {
    depthAtlas: value(first),
    plate: value(plate),
    cellSize: value(new T.Vector2(info.width, info.height)),
    atlasSize: value(new T.Vector2(info.width * 5, (info.height * info.fps) / 5)),
    frameCell: value(new T.Vector2()),
    imageSize: value(new T.Vector2(video.videoWidth, video.videoHeight)),
    principal: value(new T.Vector2(info.cx, info.cy)),
    focal: value(info.focal),
    nearZ: value(info.inverseScale),
    chassis: value(new T.Vector3()),
    heading: value(0),
    slope: value(0),
    view: value(1),
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: T.DoubleSide,
  })
  const road = new T.Mesh(new T.PlaneGeometry(1, 1, info.width - 1, info.height - 1), mat)
  road.frustumCulled = false
  scene.add(road)
  const key = new T.DirectionalLight(0xfff4e6, 1.77)
  key.position.set(5, 9, 3)
  const fill = new T.HemisphereLight(0xd9edf9, 0x655c55, 1.03)
  scene.add(key, fill)
  const environment = new T.TextureLoader().load(
    '/surface/kloofendal_38d_partly_cloudy_puresky.webp',
    refresh,
  )
  environment.mapping = T.EquirectangularReflectionMapping
  environment.colorSpace = T.SRGBColorSpace
  scene.environment = environment
  scene.environmentIntensity = 0.27
  const probe = {
    reflect(material) {
      const prior = material.onBeforeCompile
      material.onBeforeCompile = function (shader, r) {
        prior.call(this, shader, r)
        shader.uniforms.drivePlate = uniforms.plate
        shader.fragmentShader =
          'uniform sampler2D drivePlate;\n' +
          shader.fragmentShader.replace(
            '#include <lights_fragment_end>',
            `
        #include <lights_fragment_end>
        vec3 incident=normalize(-vViewPosition);
        vec3 dir=reflect(incident,normal);
        vec2 coord=.5+vec2(atan(dir.x,max(.12,-dir.z))*.355,asin(clamp(dir.y,-1.,1.))*.57);
        vec3 reflection=texture2D(drivePlate,clamp(coord,.03,.97)).rgb;
        float edge=1.-abs(dot(normal,incident));
        reflectedLight.indirectSpecular+=pow(reflection,vec3(2.2))*(.135+.45*edge);
      `,
          )
      }
      material.customProgramCacheKey = () => 'byway-vehicle-photo'
    },
  }
  const car = touringCar(scene, probe, refresh)
  await car.load
  let pan = 0,
    tilt = 0
  let mode = car.ready ? 1 : 0
  const names = ['Driver', 'Chase', 'Depth']
  function draw(t) {
    const frame = T.MathUtils.clamp(Math.floor(t * info.fps + 0.001), 0, info.frames - 1)
    const map = layers.at(Math.floor(frame / info.fps))
    if (!map) return false
    const cell = frame % info.fps
    uniforms.depthAtlas.value = map
    uniforms.frameCell.value.set(cell % 5, Math.floor(cell / 5))
    const [x, down, z, yaw, pitch, brake] = trajectory[frame]
    const lane = uniforms.chassis.value.set(x, -down, -z)
    uniforms.slope.value = Math.tan(pitch)
    uniforms.heading.value = yaw
    uniforms.view.value = mode
    const chase = mode === 1
    car.update(
      {
        x: lane.x,
        y: lane.y,
        z: lane.z,
        yaw,
        pitch,
        brake,
        station: clock.meters(t),
        steer: yaw * 0.27,
      },
      chase,
      0.08,
    )
    const sunlight = exposure[frame] ?? 1
    key.intensity = 1.4 * sunlight
    fill.intensity = 0.97 * sunlight
    scene.environmentIntensity = 0.23 * sunlight
    const side = pan * (chase ? 0.24 : 0.19)
    const corner = T.MathUtils.smoothstep(Math.abs(yaw), 0.22, 0.62)
    // Only move inside the captured frustum. On a bend pan, rather than
    // pulling the edge of the reconstruction into the viewing window.
    const closing = 1 - T.MathUtils.smoothstep(z, 6.1, 8.9)
    const weight = 1 - 0.92 * corner
    const lift = chase ? 0.115 * (1 - closing) : 0.012
    // Leave a safety margin at the tighter edge of an off-axis source.
    // A long virtual lens otherwise cuts off the car on tight turns.
    const horizontal = Math.atan(Math.tan((vertical * Math.PI) / 360) * camera.aspect)
    const limit = Math.max(
      0,
      Math.min(0.108, Math.atan(((halfWidth / info.focal) * 16) / 9) - horizontal - 0.021),
    )
    const follow = chase ? T.MathUtils.clamp(Math.atan2(x, z) * 0.38, -limit, limit) : 0
    camera.position.set(side * weight + (chase ? 0.017 * x * corner : 0), lift + tilt * 0.033, 0)
    const lower = Math.max(0, (down + lift) / (z - 1.9) - Math.tan((vertical * Math.PI) / 360) * 0.66)
    camera.rotation.set(
      0.003 + tilt * 0.012 - (chase ? Math.min(0.032, lower) : 0),
      side * 0.118 * weight - follow,
      0,
      'YXZ',
    )
    renderer.render(scene, camera)
    return true
  }
  return {
    canvas: renderer.domElement,
    draw,
    turn(x, y) {
      pan = T.MathUtils.clamp(x, -1, 1)
      tilt = T.MathUtils.clamp(y, -1, 1)
      refresh()
    },
    cycle() {
      mode = (mode + 1) % 3
      if (mode === 1 && !car.ready) mode = 2
      refresh()
      return names[mode]
    },
    dispose() {
      car.dispose()
      road.geometry.dispose()
      mat.dispose()
      environment.dispose()
      plate.dispose()
      layers.dispose()
      renderer.dispose()
    },
  }
}
