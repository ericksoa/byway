import { Vector3 } from 'three'

// Aerial photographs only describe the top of steep terrain. Project the
// cliff and scree textures in all three axes, steering by the DEM normal.
// The texture repeat lengths (90 m, 20 m and 2.7 m) follow the source scans.
export function reliefMaps(load, stage) {
  const maps = {
    shelf: load('marble_cliff_05'),
    foothill: load('rocky_terrain_02'),
    fractured: load('rock_face_03'),
    shift: new Vector3(0, 0, 1),
  }
  if (stage >= 2) {
    maps.shelfNormal = load('marble_cliff_05-normal', false)
    maps.foothillNormal = load('rocky_terrain_02-normal', false)
    maps.fracturedNormal = load('rock_face_03-normal', false)
  }
  return maps
}

// Pin UVs to a geographic reference, even when the active neighbourhood's
// local origin changes. Wrap on a common multiple to retain float precision.
export function terrainOrigin(maps, city) {
  if (!city) return
  const [lat, lon] = city.unproject(0, 0)
  if (!maps.anchor || Math.abs(lat - maps.anchor[0]) > 4) maps.anchor = [lat, lon]
  const [y, x] = maps.anchor
  const scale = Math.cos((y * Math.PI) / 180)
  const offset = ((lon - x + 540) % 360) - 180
  maps.shift.set(
    (offset * 111320 * scale) % 2160,
    ((y - lat) * 111320) % 2160,
    scale / Math.max(0.001, Math.cos((lat * Math.PI) / 180)),
  )
}

const declarations = `
varying vec3 reliefPosition;
uniform sampler2D shelf, foothill, fractured;
vec3 stoneColor(sampler2D image,vec3 p,vec3 axis){
  return texture2D(image,p.zy).rgb*axis.x+
         texture2D(image,p.xz).rgb*axis.y+
         texture2D(image,p.xy).rgb*axis.z;
}
#ifdef BYWAY_RELIEF_NORMALS
uniform sampler2D shelfNormal, foothillNormal, fracturedNormal;
// Tangent offsets for the three projection planes. Project each back onto
// the actual sloping surface before combining with the geometric normal.
vec3 slopeDelta(sampler2D image,vec3 p,vec3 axis){
  vec2 a=texture2D(image,p.zy).xy*2.-1.;
  vec2 b=texture2D(image,p.xz).xy*2.-1.;
  vec2 c=texture2D(image,p.xy).xy*2.-1.;
  return vec3(0.,a.y,a.x)*axis.x+vec3(b.x,0.,b.y)*axis.y+vec3(c,0.)*axis.z;
}
#endif
`
const relief = `
#include <normal_fragment_maps>
float landscape=smoothstep(.035,.18,vColor.g-vColor.r);
if(landscape>.001){
 vec3 n=inverseTransformDirection(normal,viewMatrix);
 vec3 blend=pow(abs(n),vec3(5.));
 blend/=max(.0001,dot(blend,vec3(1.)));
 vec3 broad=reliefPosition/90.;
 vec3 cliff=reliefPosition/20.;
 vec3 chips=reliefPosition/2.7;
 vec3 base=stoneColor(foothill,broad,blend);
 vec3 rock=stoneColor(shelf,cliff,blend);
 vec3 gravel=stoneColor(fractured,chips,blend);
 float distanceToEye=length(vViewPosition);
 float nearby=1.-smoothstep(9.,125.,distanceToEye);
 float cut=max(step(1.1,vColor.b),smoothstep(.04,.345,1.-abs(n.y)+.48*(base.r-.091)));
 float face=smoothstep(.09,.31,1.-abs(n.y));
 float strata=clamp(.64+3.5*base.r+.58*base.g,.62,1.4);
 vec3 weathered=mix(rock*vec3(.72,.78,.84),gravel*vec3(.83,.91,1.08),nearby*.46)*strata;
 vec3 groundCover=mix(diffuseColor.rgb,base*vec3(1.12,1.3,.93),.39+.26*nearby);
 // Green excess selects the terrain channel. Preserve the surveyed aerial
 // colour in the distance; vary grass and litter only at ground level.
 float dryCover=clamp((vColor.r-.20)/.34,0.,1.);
 float dryPatch=smoothstep(.06,.97,dryCover+.21*(base.r-base.g));
 vec3 grassTone=mix(vec3(.73,1.06,.78),vec3(1.64,.96,.48),dryPatch);
 groundCover*=mix(vec3(1.),grassTone,.36+.64*nearby);
 float horizon=1.-smoothstep(380.,1400.,distanceToEye);
 vec3 surface=mix(groundCover,weathered,cut);
 diffuseColor.rgb=mix(diffuseColor.rgb,surface,landscape*mix(horizon,.96,face));
 roughnessFactor=mix(roughnessFactor,.89,cut*landscape);
 #ifdef BYWAY_RELIEF_NORMALS
 vec3 offset=mix(slopeDelta(foothillNormal,broad,blend)*.64,
       slopeDelta(shelfNormal,cliff,blend)*.96+slopeDelta(fracturedNormal,chips,blend)*nearby*.68,cut);
 offset-=n*dot(offset,n);
 normal=normalize(normal+mat3(viewMatrix)*offset*horizon*landscape);
 #endif
}
`

export function applyRelief(material, maps) {
  if (!maps || material.userData.relief === maps) return
  material.userData.relief = maps
  const prior = material.onBeforeCompile
  const key = material.customProgramCacheKey() + '-terrain-relief-' + Boolean(maps.shelfNormal)
  material.customProgramCacheKey = () => key
  material.onBeforeCompile = function (shader, renderer) {
    prior.call(this, shader, renderer)
    for (const name of [
      'shelf',
      'foothill',
      'fractured',
      'shelfNormal',
      'foothillNormal',
      'fracturedNormal',
    ]) {
      if (maps[name]) shader.uniforms[name] = { value: maps[name] }
    }
    shader.uniforms.terrainShift = { value: maps.shift }
    shader.vertexShader =
      'varying vec3 reliefPosition;uniform vec3 terrainShift;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    reliefPosition=vec3(position.x*terrainShift.z+terrainShift.x,position.y,position.z+terrainShift.y);
   `,
      )
    shader.fragmentShader =
      (maps.shelfNormal ? '#define BYWAY_RELIEF_NORMALS\n' : '') +
      declarations +
      shader.fragmentShader.replace('#include <normal_fragment_maps>', relief)
  }
  material.needsUpdate = true
}

// Sun-facing chips and ledges break up the straight edge of a terrain cut.
// The lower rim follows the DEM. The upper rim fractures along the contour.
export function outcrop(batch, x, y, z, gx, gz, r, seed, ground) {
  const norm = Math.hypot(gx, gz)
  const dx = gx / norm,
    dz = gz / norm
  const base = [],
    cap = []
  const peak = [x, y + r * 0.71, z]
  const color = [0.44, 0.72, 1.12]
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 + seed * 1.4
    const l = r * Math.cos(a) * (0.84 + 0.16 * Math.sin(k * 19 + seed * 5)),
      w = r * Math.sin(a) * 0.54
    const u = dx * w + dz * l,
      v = dz * w - dx * l
    base.push([x + u, ground(x + u, z + v) - r * 0.43, z + v])
    cap.push([
      x + u * 0.65,
      y + w * 0.29 + r * (0.44 + 0.13 * Math.cos(5 * k + seed * 18)),
      z + v * 0.65,
    ])
  }
  const emit = (p) => batch.vertex(p, p[0] / 2.7, p[2] / 2.7, color)
  for (let k = 0; k < 6; k++) {
    const j = (k + 1) % 6
    batch.quad(base[k], base[j], cap[j], cap[k], 1, 1, color)
    emit(cap[k])
    emit(cap[j])
    emit(peak)
  }
}
