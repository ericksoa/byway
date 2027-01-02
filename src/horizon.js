import * as T from 'three'
import { horizonHeights } from './geography.js'

// A single immutable polar grid. Draw the outer bands first so the closer
// ridgelines obscure them and retain their proper depth in post-processing.
function rings() {
  const positions = [],
    indices = []
  const sectors = 288,
    bands = 64
  for (let j = 0; j <= bands; j++) {
    const t = 1 - j / bands,
      r = 620 + 21380 * Math.pow(t, 1.65)
    for (let i = 0; i < sectors; i++) {
      const a = (i * 2 * Math.PI) / sectors
      positions.push(r * Math.cos(a), r, r * Math.sin(a))
      if (j) {
        const k = j * sectors + i,
          next = j * sectors + ((i + 1) % sectors)
        indices.push(k - sectors, next - sectors, k, k, next - sectors, next)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  return geometry
}

// Pack height in two linearly filtered channels (1/4 m steps). This avoids
// requiring float-texture filtering support, especially on mobile GPUs.
function relief(tiles) {
  const data = new Uint8Array(512 * 512 * 2)
  for (let j = 0; j < 4; j++) {
    const h = tiles[j].h
    for (let i = 0; i < h.length; i++) {
      const elevation = Math.round(4 * Math.max(-500, h[i])) + 2048
      const index = 2 * ((j % 2) * 256 + (j >> 1) * 512 * 256 + (i >> 8) * 512 + (i & 255))
      data[index] = elevation >> 8
      data[index + 1] = elevation & 255
    }
  }
  const texture = new T.DataTexture(data, 512, 512, T.RGFormat)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

const vertexShader = `
uniform sampler2D dem;
uniform vec3 tile,photoFrame;
uniform float groundLevel,roadLevel;
varying float distanceOut,altitude,fogDepth;
varying vec3 slope,viewRay;
varying vec2 terrainUV,photoUV;
float heightAt(vec2 uv){
  return dot(texture2D(dem,uv).rg,vec2(16320.,63.75))-512.;
}
void main(){
  float r=position.y;
  distanceOut=r;
  vec2 uv=.5*(tile.xy+position.xz/tile.z);
  terrainUV=uv*2.;
  // Project the same uncompressed world position as the local terrain.
  photoUV=.5+(position.xz+photoFrame.xy)*vec2(1.,-1.)/(2.*max(1.,photoFrame.z));
  vec2 stepUV=vec2(1./512.,0.);
  float h=heightAt(uv);
  altitude=h;
  float dx=heightAt(uv-stepUV.xy)-heightAt(uv+stepUV.xy);
  float dz=heightAt(uv-stepUV.yx)-heightAt(uv+stepUV.yx);
  slope=normalize(vec3(dx,tile.z/128.,dz));
  // Use absolute elevations for measured roads and decks. A route with
  // no local elevation uses the current DEM sample as vertical origin.
  float origin=mix(max(0.,heightAt(.5*tile.xy)),roadLevel,groundLevel);
  float y=max(h,0.)-origin-r*r/12742000.;
  // Tuck the leading edge under the detailed district, then gradually
  // recover the true slope. Keep distant shorelines at water level.
  y-=mix(420.,0.,smoothstep(620.,1410.,r));
  float scale=min(1.,(1200.+3000.*(1.-exp(-max(0.,r-1200.)/3000.)))/r);
  vec3 local=scale*vec3(position.x,y,position.z);
  viewRay=local;
  vec4 eye=modelViewMatrix*vec4(local,1.);
  fogDepth=max(-eye.z,0.);
  gl_Position=projectionMatrix*eye;
}
`

const fragmentShader = `
uniform vec3 solar,mist,photoFrame;
uniform sampler2D aerial;
uniform float density;
uniform bool freezing;
uniform float night;
varying float distanceOut,altitude,fogDepth;
varying vec3 slope,viewRay;
varying vec2 terrainUV,photoUV;
// Keep fine variations in the ground color locked to geographic space
// as the grid moves. The lattice repeats per tile, not per mesh.
float hash(vec2 p){
  vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float variation(vec2 p,float n){
  vec2 i=floor(p*n),f=fract(p*n);
  f=f*f*(3.-2.*f);
  vec2 a=mod(i,n), b=mod(i+1.,n);
  return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y)-.5;
}
void main() {
  vec3 n=normalize(slope);
  float light=max(0.,dot(n,solar));
  float textureScale=variation(terrainUV,298.)+.58*variation(terrainUV,1312.);
  float rock=smoothstep(.06,.37,1.-n.y+.09*textureScale);
  float coast=smoothstep(.5,4.,altitude);
  float cover=smoothstep(-.34,.38,variation(terrainUV,181.)+.61*textureScale);
  vec3 surface=mix(vec3(.201,.163,.084),vec3(.024,.048,.019),cover);
  surface=mix(surface,vec3(.174,.152,.137),rock);
  surface*=1.+textureScale*.56;
  float edge=max(abs(photoUV.x-.5),abs(photoUV.y-.5));
  if(photoFrame.z>0.){
    surface=mix(surface,texture2D(aerial,photoUV).rgb,.92*(1.-smoothstep(.358,.498,edge)));
  }
  surface=mix(vec3(.032,.078,.116),surface,coast);
  vec3 color=surface*(.45+1.26*light);
  color=mix(color,vec3(.003,.007,.013),night);
  vec3 sky=mix(mist*vec3(.36,.57,.73),mist,night);
  sky=mix(sky,vec3(.166,.158,.225),(1.-smoothstep(.015,.48,solar.y))*(1.-night));
  float sunward=pow(max(0.,dot(normalize(viewRay),solar)),6.);
  sky+=vec3(.31,.11,.052)*sunward*(1.-night);
  // Use the scene's own exponential fog through the overlap. Continue
  // with lighter atmospheric scattering on the compressed distant grid.
  float depth=freezing ? fogDepth : min(fogDepth,1220.)+690.*(1.-exp(-max(0.,fogDepth-1220.)/3600.));
  float fog=1.-exp(-pow(depth*density,2.));
  float farField=freezing?0.:smoothstep(1550.,6500.,distanceOut);
  color=mix(color,mix(mist,sky,.32*farField),fog);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`

export function horizon(scene, changed = () => {}) {
  const uniforms = {
    dem: { value: null },
    tile: { value: new T.Vector3() },
    aerial: { value: null },
    photoFrame: { value: new T.Vector3() },
    density: { value: 0 },
    solar: scene.getObjectByName('Sky')?.material?.uniforms?.solar ?? {
      value: new T.Vector3(0.4, 0.85, 0.26),
    },
    mist: { value: scene.fog?.color ?? new T.Color(0xaec4dc) },
    night: { value: 0 },
    freezing: { value: false },
    groundLevel: { value: 1 },
    roadLevel: { value: 0 },
  }
  const mesh = new T.Mesh(
    rings(),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms,
      vertexShader,
      fragmentShader,
      depthWrite: true,
    }),
  )
  mesh.frustumCulled = false
  mesh.visible = false
  mesh.name = 'Mapzen terrain horizon'
  // Draw over the sky, testing against the real road, coast and city depth.
  mesh.renderOrder = 81
  scene.add(mesh)
  let active = null,
    pending = false,
    disposed = false,
    retryAt = 0
  const tile = uniforms.tile.value
  function margin(grid, lat, lon, point = tile) {
    if (!grid) return -Infinity
    grid.locate(lat, lon, point)
    return (1 - Math.max(Math.abs(point.x - 1), Math.abs(point.y - 1))) * point.z
  }
  let latitude, longitude
  async function load(lat, lon) {
    pending = true
    try {
      const next = await horizonHeights(lat, lon)
      if (disposed) return
      if (!next) {
        retryAt = performance.now() + 30000
        return
      }
      // A route seek may land on another continent before the fetch finishes.
      // Keep the active sampler and its uniforms intact on a stale response.
      const location = new T.Vector3()
      if (margin(next, latitude, longitude, location) < 22800) return
      tile.copy(location)
      active = next
      uniforms.dem.value?.dispose()
      uniforms.dem.value = relief(next.tiles)
    } catch {
      retryAt = performance.now() + 30000
    } finally {
      pending = false
      if (!disposed) changed()
    }
  }
  return {
    get visible() {
      return mesh.visible
    },
    update(lon, lat, p, night = 0, freezing = false, aerial) {
      uniforms.freezing.value = freezing
      if (disposed) return
      longitude = lon
      latitude = lat
      const valid = Number.isFinite(lon) && Math.abs(lat) < 85
      const edge = valid ? margin(active, lat, lon) : -Infinity
      mesh.visible = edge > 22200
      if (valid && edge < 24400 && !pending && performance.now() >= retryAt) void load(lat, lon)
      mesh.position.set(p.x, p.y, p.z)
      uniforms.groundLevel.value = p.elevationKnown === false ? 0 : 1
      uniforms.roadLevel.value = p.y
      uniforms.night.value = night
      uniforms.density.value = scene.fog?.density ?? 0
      uniforms.aerial.value = aerial?.texture ?? null
      uniforms.photoFrame.value.set(
        p.x - (aerial?.x ?? 0),
        p.z - (aerial?.z ?? 0),
        aerial?.texture ? aerial.radius : 0,
      )
    },
    dispose() {
      disposed = true
      mesh.visible = false
      mesh.removeFromParent()
      mesh.geometry.dispose()
      mesh.material.dispose()
      uniforms.dem.value?.dispose()
      active = null
    },
  }
}
