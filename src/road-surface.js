// Road UVs are in six-meter increments along the actual polyline. Sample
// markings and pavement in that space so bends, seeks and district swaps
// leave cracks, tire paths and patches fixed on the ground.
const vertex = `
attribute vec4 roadSection;
varying vec4 section;
varying vec2 meters;
`
const common = `
varying vec4 section;
varying vec2 meters;

float cellHash(vec2 p) {
  vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float grain(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(cellHash(i),cellHash(i+vec2(1,0)),f.x),
             mix(cellHash(i+vec2(0,1)),cellHash(i+1.),f.x),f.y);
}
float joint(float x, float width) {
  float aa=max(.001,fwidth(x)*.62);
  return (1.-smoothstep(width-aa,width+aa,abs(x)))*min(1.,width*2./aa);
}
`

const stones = `
// Running bond in road metres. Each cell carries a mineral tint, a recessed
// joint and the two components of the worn, rounded shoulder of the stone.
vec4 pavingBlock(vec2 m, float sett, float grit) {
	vec2 span = mix(vec2(0.384, 0.192), vec2(0.212, 0.141), sett);
	vec2 footprint = max(fwidth(m), vec2(0.0001));
	vec2 coverage = footprint / span;
	float fade = 1.0 - smoothstep(0.21, 0.93, max(coverage.x, coverage.y));
	vec2 coord = m + (grit - 0.5) * mix(0.003, 0.009, sett);
	float row = floor(coord.y / span.y);
	float shift = cellHash(vec2(row, 31.0)) - 0.5;
	coord.x += span.x * (0.5 * mod(row, 2.0) + shift * mix(0.05, 0.47, sett));
	vec2 tile = floor(coord / span);
	float mineral = cellHash(tile) - 0.5;
	vec2 local = coord - (tile + 0.5) * span;
	float radius = mix(0.011, 0.024, sett) + 0.006 * mineral;
	vec2 edge = abs(local) - span * 0.5 + radius;
	vec2 rim = max(edge, vec2(0.0));
	float d = radius - length(rim) - min(max(edge.x, edge.y), 0.0);
	vec2 axis = edge.x > edge.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
	vec2 outward = sign(local) * (length(rim) > 0.0001 ? normalize(rim) : axis);
	float aa = max(0.001, dot(abs(outward), footprint) * 0.57);
	float gap = mix(0.0046, 0.0079, sett) + 0.002 * mineral;
	float mortar = 1.0 - smoothstep(gap - aa, gap + aa, d);
	float bevel = (1.0 - smoothstep(gap, gap + radius + aa, d)) * (1.0 - mortar);
	vec2 slope = outward * bevel * mix(0.26, 0.48, sett);
	return vec4(mineral * fade, mix(0.087, mortar, fade), slope * fade);
}

vec3 bevelNormal(vec3 n, vec3 point, vec2 metres, vec2 slope) {
  vec3 px=dFdx(point), py=dFdy(point);
  vec2 ux=dFdx(metres), uy=dFdy(metres);
  float winding=sign(ux.x*uy.y-uy.x*ux.y);
  vec3 t=(px*uy.y-py*ux.y)*winding;
  vec3 b=(py*ux.x-px*uy.x)*winding;
  t*=inversesqrt(max(1e-20,dot(t,t)));
  b*=inversesqrt(max(1e-20,dot(b,b)));
  return normalize(n+t*slope.x+b*slope.y);
}
`

// Texture mixing is applied to the PBR albedo before lighting, so the
// worn and unworn areas share physical shadows, reflections and normals.
const asphalt = `
#include <map_fragment>
vec2 m=meters;
float coarse=grain(m*vec2(.48,.17));
float mottled=grain(m*vec2(1.95,.63));
float fine=grain(m*vec2(4.2,2.1));
vec2 rot=mat2(.788,-.616,.616,.788)*vMapUv*1.163;
vec3 secondary=texture2D(map,rot+vec2(.133,.475)).rgb;
float mixAmount=smoothstep(.15,.81,mottled);
diffuseColor.rgb=mix(diffuseColor.rgb,secondary,mixAmount*.71);
#ifdef ROAD_DETAIL
  vec3 gravel=texture2D(fineAsphalt,vMapUv*1.62).rgb;
  float exposed=smoothstep(.12,.85,grain(m*vec2(.145,.051)));
  diffuseColor.rgb*=clamp(.79+3.65*gravel,vec3(.65),vec3(1.95));
  diffuseColor.rgb=mix(diffuseColor.rgb,gravel,exposed*.28);
#endif
float sectionWidth=max(1.7,section.z);
float lane=(m.x-section.y)/sectionWidth;
// Suppress the phantom wheel pair where an outer lane still lacks space
// for a vehicle. Keep full wear in the continuing lanes on either side.
float room=(section.x-abs(section.y+floor(lane+.5)*sectionWidth))/sectionWidth;
float driven=smoothstep(.08,.5,room);
float pitch=fract(lane+.5)-.5;
float distanceFromCurb=section.x-abs(m.x);
float lateral=pitch*sectionWidth;
float sway=(grain(vec2(floor(lane+.5),m.y*.087))-.5)*.25;
float wheel=driven*(1.-smoothstep(.068,.41,abs(abs(lateral+sway)-.79)));
float rubber=wheel*(.36+.64*coarse);
float inLane=driven*(1.-smoothstep(.57,1.5,abs(lateral)));
float edge=1.-smoothstep(.02,.64,distanceFromCurb);
float closeRange=1.-smoothstep(17.,70.,length(vViewPosition));
float route=step(.1,section.x);
float paved=step(2.5,section.w)*route;
float deck=step(1.5,section.w)*route;
float gutter=step(.5,section.w)*(1.-deck)*route;
float uneven=.79+.37*coarse+.27*(mottled-.5)+.17*(fine-.5);
float groove=joint(abs(pitch)-.499,.0051);
float seal=joint(m.x+.049*(mottled-.5)+.013*fine,.014);
float jointLine=joint(mod(m.y+2.4,4.8)-2.4,.018);
float bitumen=smoothstep(.36,.72,coarse)*(.9+.1*mottled);
float concreteJoint=max(groove,jointLine);
float repaired=max(groove,seal)*bitumen;
vec2 grid=vec2(floor(lane+.5),floor(m.y/12.));
vec2 local=vec2(lateral,mod(m.y,12.)-6.);
float seed=cellHash(grid);
vec2 box=abs(local-vec2((seed-.65)*2.,(cellHash(grid+3.)-.5)*4.))-vec2(.41+seed*.34,.37+seed*.88);
float gap=max(box.x,box.y)+(fine-.5)*.055;
float repairZone=driven*step(.785,seed)*route*(1.-deck)*closeRange;
float patchIn=(1.-smoothstep(-.01,.01,gap))*repairZone;
float patchSeam=joint(gap,.019)*repairZone;
float pan=(1.-smoothstep(.225,.256,distanceFromCurb))*gutter;
float lip=joint(distanceFromCurb-.254,.012)*gutter;
float dirt=1.-smoothstep(.002,.105,distanceFromCurb);
vec3 tar=diffuseColor.rgb*uneven;
tar*=1.+route*(.18*edge-.09*inLane-.28*rubber);
tar*=1.-.33*patchIn;
tar=mix(tar,vec3(.225,.216,.195)*(.79+.25*fine),pan*.72);
tar*=1.-.63*max(max(patchSeam,lip),route*mix(.64*repaired,concreteJoint,deck));
tar*=1.-.56*gutter*dirt;
#ifdef ROAD_DETAIL
// Flush cast-metal utility covers, contributing only a material response.
// Limit them to curb-lined streets, independent of traffic directions.
float cell=floor(m.y/53.);
float rnd=cellHash(vec2(cell,4.));
float mx=(rnd-.48)*1.32;
vec2 delta=vec2(m.x-mx,mod(m.y,53.)-13.-rnd*24.);
float r=length(delta);
float aa=max(.002,.6*fwidth(r));
float cover=(1.-smoothstep(.37-aa,.37+aa,r))*gutter*closeRange;
float ring=joint(r-.332,.014)+joint(r-.26,.007);
float tread=clamp((.049-aa)/.045,0.,1.)*joint(abs(fract((delta.x+delta.y)*19.)-.5)-.45,.065);
vec3 iron=vec3(.039,.04,.039)*(.84+fine*.5+.56*tread-.75*ring);
tar=mix(tar,iron,cover);
#endif

// Smooth road depressions accumulate water while packed wheel paths dry.
float basin=grain(m*vec2(.56,.32))*.44+grain(m*vec2(1.8,.84))*.28+coarse*.28;
float film=roadDamp*clamp(.18+.89*smoothstep(.46,.63,basin+.15*edge-.146*wheel)+.12*edge,0.,1.);
film*=route*(1.-.74*pan);
vec4 blockRelief=vec4(0.0);
if(paved>.5){
  float sett=step(3.5,section.w);
  blockRelief=pavingBlock(m,sett,fine);
  vec3 mineral=mix(vec3(.148,.141,.129),vec3(.116,.118,.122),sett);
  vec3 baseStone=mineral*(.73+.32*coarse+.17*fine+.46*blockRelief.x);
  tar=(baseStone+.56*diffuseColor.rgb)*(1.-.68*blockRelief.y-.15*rubber);
  film=mix(film,roadDamp*.89,blockRelief.y);
}
diffuseColor.rgb=tar*(1.-film*.42);
`

const marking = `
#include <map_fragment>
float grit=grain(meters*vec2(13.,8.));
float chips=grain(meters*vec2(79.,48.));
float edgeDistance=1.-abs(section.w);
float glaze=smoothstep(.11,.84,grain(meters*vec2(2.9,.59)));
float distress=grit*.45+chips*.55;
float nearPaint=1.-smoothstep(8.,39.,length(vViewPosition));
if(nearPaint>.01 && (edgeDistance<((grit-.32)*.18+chips*.12)*nearPaint ||
   distress+glaze*.17<.30*nearPaint))discard;
diffuseColor.rgb*=mix(.83,.55+.35*distress+.27*glaze,nearPaint);
`

function customize(material, albedo, finish, damp, detail) {
  // Unrouted side roads still use the shared asphalt material, with no
  // lane-specific marks or width data.
  material.defaultAttributeValues = { roadSection: [0, 0, 0, 0] }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.roadDamp = damp
    shader.uniforms.fineAsphalt = { value: detail }
    shader.vertexShader =
      vertex +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nsection=roadSection;meters=uv*6.;',
      )
    shader.fragmentShader =
      'uniform float roadDamp; uniform sampler2D fineAsphalt;\n' +
      common +
      (albedo === asphalt ? stones : '') +
      shader.fragmentShader
        .replace('#include <map_fragment>', albedo)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + finish)
    if (albedo === asphalt)
      shader.fragmentShader = shader.fragmentShader
        // Only store the film mask when the reflection pass consumes it.
        // A direct framebuffer must keep opaque alpha, including in ruts.
        .replace(
          '#include <fog_fragment>',
          `#include <fog_fragment>
          #ifdef ROAD_REFLECTION
            gl_FragColor.a=1.-.93*film;
          #endif`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          if (paved>.5) normal=bevelNormal(normal,-vViewPosition,meters,blockRelief.zw);
          normal=normalize(mix(normal,nonPerturbedNormal,.68*film));`,
        )
  }
  // Distinct shader keys prevent Three from reusing the paint program
  // for asphalt when the two temporarily have identical defines.
  material.customProgramCacheKey = () => albedo
  material.needsUpdate = true
}

export function roadSurfaces({ asphalt: road, paint, stage = 5, damp, detail }) {
  if (stage >= 2) road.defines.ROAD_DETAIL = 1
  if (stage >= 4) road.defines.ROAD_REFLECTION = 1
  customize(
    road,
    asphalt,
    `
    // Wheel traffic burnishes the asphalt. Joints, loose grit and the
    // concrete gutter scatter the specular lobe rather than acting as glass.
    roughnessFactor=clamp(.165+.82*roughnessFactor+.13*(mottled-.5)+.075*(fine-.5)
      +route*(.074*edge-.094*rubber+.12*pan+.085*deck)-.045*patchIn,.34,.84);
    if (paved>.5) roughnessFactor=.635+.13*blockRelief.x+.2*blockRelief.y-.11*rubber;
#ifdef ROAD_DETAIL
 roughnessFactor=mix(roughnessFactor,.56-.11*ring,cover);
 roughnessFactor=mix(roughnessFactor,.26,film*.83);
#endif
  `,
    damp,
    detail,
  )
  customize(
    paint,
    marking,
    'roughnessFactor=clamp(roughnessFactor+.08+.09*(grit-.5),.39,.76);',
    damp,
    detail,
  )
}
