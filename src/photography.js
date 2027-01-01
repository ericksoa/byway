import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

const vertexShader = `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
`
// Integrate sunlight through airborne particles. A depth test at every step
// lets real tree branches, buildings and overpasses block the light shafts.
const scatter = `
uniform sampler2D depthMap;
uniform highp sampler2DShadow shadowDepth;
uniform mat4 inverseProjection, eyeToShadow;
uniform vec3 sunView;
varying vec2 vUv;
void main(){
  float z = texture2D(depthMap,vUv).r;
  vec4 eye=inverseProjection*vec4(vUv*2.-1.,2.*z-1.,1.);
  vec3 ray=eye.xyz/eye.w;
  float reach=min(length(ray),98.);
  vec3 dir=normalize(ray);
  float mu=max(0.,dot(dir,sunView));
  float phase=.42+.7*mu*mu+2.5*pow(mu,11.);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float light=0.;
  for(int i=0;i<24;i++){
    float t=(float(i)+jitter)*reach/24.;
    vec3 p=(eyeToShadow*vec4(dir*t,1.)).xyz;
    float visible=texture(shadowDepth,p-vec3(0.,0.,.00025));
    light+=visible*exp(-t*.018);
  }
  gl_FragColor=vec4(light*phase*reach/24.*.00178,0.,0.,1.);
}
`
const composite = `
uniform sampler2D sceneColor, depthMap, scatterMap;
uniform vec2 pixel;
uniform float focus, darkness, solarStrength;
uniform vec3 sunView;
uniform mat4 inverseProjection;
varying vec2 vUv;
vec3 pointAt(vec2 uv) {
  float z=texture2D(depthMap,uv).r;
  vec4 ray=inverseProjection*vec4(uv*2.-1.,z*2.-1.,1.);
  return ray.xyz/ray.w;
}
// Reconstruct surface normals from the closest valid depth derivatives.
// Range rejection keeps the sky and distant blocks out of foreground seams.
vec3 surfaceNormal(vec3 p) {
  vec3 r=pointAt(vUv+vec2(pixel.x,0.))-p;
  vec3 l=p-pointAt(vUv-vec2(pixel.x,0.));
  vec3 t=pointAt(vUv+vec2(0.,pixel.y))-p;
  vec3 b=p-pointAt(vUv-vec2(0.,pixel.y));
  vec3 n=cross(abs(l.z)<abs(r.z)?l:r,abs(t.z)<abs(b.z)?t:b);
  n*=inversesqrt(max(1.e-13,dot(n,n)));
  return n;
}
float contact(vec3 p,vec3 n) {
  float occlusion=0.;
  // Project the probe radius through the actual vertical field of view.
  // Offset the samples toward the contact so thin posts and tires have
  // a tight shadow core and the sides of buildings get a softer penumbra.
  float reach=clamp(.64/(-p.z*inverseProjection[1][1]),pixel.y*3.,.09);
  for(int i=0;i<10;i++){
    float angle=float(i)*2.399963;
    float radius=(float(i)+.65)/10.;
    vec2 delta=vec2(cos(angle)*pixel.x/pixel.y,sin(angle))*reach*(.041+.959*radius*radius);
    vec3 hit=pointAt(vUv+delta)-p;
    float r2=dot(hit,hit);
    float proximity=1.-smoothstep(.04,1.52,r2);
    occlusion+=max(0.,dot(n,hit)*inversesqrt(r2+.0001)-.052)*proximity;
  }
  return max(.23,exp(-.37*occlusion));
}
#ifdef ROAD_REFLECTION
// Ray march in view space, testing the visible depth at each projection.
// Opaque road pixels carry the film coverage in the unused alpha channel.
// Reject silhouettes and hits behind an intervening vehicle.
vec3 roadReflection(vec3 start,vec3 normal,vec3 base,float film) {
  vec3 v=normalize(start);
  float glancing=1.-max(0.,dot(-v,normal));
  vec3 r=reflect(v,normal);
  if(r.z>-.1 || r.y<.006)return base;
  float previous=0.,dist=.18;
  vec3 light=mix(vec3(.30,.405,.54),vec3(.016,.024,.045),darkness);
  float quality=0.;
  for(int i=0;i<29;i++){
    vec3 hit=start+dist*r;
    vec2 st=.5-.5*hit.xy/(hit.z*vec2(inverseProjection[0][0],inverseProjection[1][1]));
    if(any(lessThan(st,vec2(.002))) || any(greaterThan(st,vec2(.998))))break;
    float sceneZ=pointAt(st).z;
    if(hit.z<sceneZ-.012){
      float a=previous,b=dist;
      for(int j=0;j<5;j++){
        float stepSize=(a+b)*.5;
        hit=start+r*stepSize;
        st=.5-.5*hit.xy/(hit.z*vec2(inverseProjection[0][0],inverseProjection[1][1]));
        sceneZ=pointAt(st).z;
        if(hit.z<sceneZ)b=stepSize;else a=stepSize;
      }
      quality=(1.-smoothstep(.20,1.5,abs(hit.z-sceneZ)))*smoothstep(.012,.15,min(min(st.x,1.-st.x),1.-st.y));
      vec2 radius=pixel*(1.1+min(9.,b*.14))*(1.53-film);
      vec3 blurred=texture2D(sceneColor,st).rgb*.28;
      for(int j=0;j<6;j++){
        float theta=float(j)*2.39996;
        vec2 delta=vec2(sin(theta)*.6,cos(theta))*sqrt(float(j)+1.)*.63;
        blurred+=texture2D(sceneColor,st+delta*radius).rgb*.12;
      }
      light=mix(light,min(blurred,vec3(3.)),quality);
      break;
    }
    previous=dist;
    dist=dist*1.19+.141;
  }
  float strength=film*(.16+.73*glancing*glancing);
  return mix(base,light,strength*mix(.24,1.,quality));
}
#endif
void main(){
  vec4 raw=texture2D(sceneColor,vUv);
  vec3 color=raw.rgb;

  float z=texture2D(depthMap,vUv).r;
  vec4 eye=inverseProjection*vec4(vUv*2.-1.,2.*z-1.,1.);
  vec3 ray=eye.xyz/eye.w;
  float dist=length(ray);

  #ifdef AIR_PERSPECTIVE
    if(dist<95.){
      vec3 n=surfaceNormal(ray);
      color*=mix(contact(ray,n),1.,smoothstep(55.,95.,dist));
      #ifdef ROAD_REFLECTION
        if(raw.a<.991 && n.y>.68){
          float wet=1.-raw.a;
          color=mix(color,roadReflection(ray,n,color,wet),1.-smoothstep(55.,90.,dist));
        }
      #endif
    }
  #endif
  #ifdef CINEMA_LENS
    // Thin-lens circle of confusion. A small clear zone around focus keeps
    // lane markings, traffic and nearby sign text easy to read.
    float distanceToLens=max(.1,-ray.z);
    float coc=abs(1.-focus/distanceToLens);
    float radius=clamp((coc-.82)*1.15,0.,1.55);
    if(distanceToLens<focus)radius*=.55;
    radius*=min(1.75,1./(1280.*pixel.x));
    if(radius>.2) {
      vec3 sum=raw.rgb;
      float weight=1.;
      // Golden-angle aperture samples with a depth guard at silhouettes.
      for(int i=0;i<12;i++){
        float a=float(i)*2.399963;
        vec2 uv=vUv+vec2(cos(a),sin(a))*sqrt((float(i)+.5)/12.)*pixel*radius;
        float depth=texture2D(depthMap,uv).r;
        float tap=1./(inverseProjection[2][3]*(2.*depth-1.)+inverseProjection[3][3]);
        float w=smoothstep(.25,.75,tap/distanceToLens);
        sum+=texture2D(sceneColor,uv).rgb*w;
        weight+=w;
      }
      // Blur the base exposure, preserving reflections and ambient shadows.
      // Fade from zero radius continuously to avoid a line across the lane.
      color+=(sum/weight-raw.rgb)*smoothstep(.20,.84,radius);
    }
  #endif
  #ifdef AIR_PERSPECTIVE
    // Desaturate remote geometry. Retain the photographic sky and let its
    // color warm the haze in the direction of the setting sun.
    if(z<.999997){
      float groundDistance=max(dist-24.,0.);
      float farWeight=1.-exp(-groundDistance*.00152);
      float facing=max(0.,dot(normalize(ray),sunView));
      vec3 air=mix(vec3(.218,.324,.473),vec3(.77,.565,.382),pow(facing,7.)*solarStrength);
      air=mix(air,vec3(.014,.023,.052),darkness);
      float luma=dot(color,vec3(.2126,.7152,.0722));
      color=mix(color,vec3(luma),farWeight*.33);
      color=mix(color,air,farWeight*.77);
    }
  #endif
  vec2 stepUV=pixel*1.45;
  float beam=texture2D(scatterMap,vUv).r*.4;
  beam+=.15*(texture2D(scatterMap,vUv+stepUV).r+texture2D(scatterMap,vUv-stepUV).r+
    texture2D(scatterMap,vUv+vec2(stepUV.x,-stepUV.y)).r+texture2D(scatterMap,vUv+vec2(-stepUV.x,stepUV.y)).r);
  float facingSun=max(0.,dot(normalize(ray),sunView));
  color+=vec3(1.,.65,.31)*beam*solarStrength*(.66+.24*facingSun);
  // Energy-conserving highlight shoulder, with a small warm multiple-scatter
  // halo around bright details sampled on a spiral in screen space.
  #ifdef CINEMA_LENS
  vec3 halation=vec3(0.);
  for(int i=0;i<12;i++){
    float theta=2.399963*float(i);
    vec2 o=vec2(cos(theta),sin(theta))*pixel.xy*float(i+1)*1.83;
    vec3 light=texture2D(sceneColor,vUv+o).rgb;
    halation+=min(vec3(1.65),max(light-.82,vec3(0.)));
  }
  color+=vec3(1.,.68,.44)*halation*.0095;
  #endif
  // Small amber blooms around night-time streetlights and headlamps.
  if(darkness>.01){
    vec3 bloom=vec3(0.);
    for(int i=0;i<10;i++){
      float phi=float(i)*2.399963;
      vec2 uv=vUv+vec2(cos(phi),sin(phi))*pixel*(1.2+float(i)*.83);
      vec3 light=texture2D(sceneColor,uv).rgb;
      bloom+=max(light-.46,vec3(0.));
    }
    color+=bloom*.024*darkness;
  }
  #ifdef CINEMA_LENS
    // A bounded unsharp mask retains fine facade joints and aggregate while
    // preserving smooth skies and avoiding halos along high-contrast edges.
    vec2 d=pixel*1.28;
    vec3 local=(texture2D(sceneColor,vUv+d).rgb+texture2D(sceneColor,vUv-d).rgb+
      texture2D(sceneColor,vUv+vec2(-d.x,d.y)).rgb+texture2D(sceneColor,vUv+vec2(d.x,-d.y)).rgb)*.25;
    vec3 detail=raw.rgb-local;
    color+=clamp(detail*.63,-.23*raw.rgb,.28*raw.rgb)*(.94-.57*darkness);
  #endif
  // Preserve texture and hue in grazing reflections instead of clipping
  // all three channels to white at the display boundary.
  float luminance=dot(color,vec3(.2126,.7152,.0722));
  color=mix(color, color*vec3(.84,.96,1.09),.43*(1.-smoothstep(.0,.26,luminance)));
  color=mix(vec3(luminance),color,1.09);
  color=max(color,vec3(.0));
  vec3 high=max(color-.37,vec3(0.));
  color=min(color,vec3(.37))+.63*high/(high+.63);
  color=pow(color,vec3(1.102-.09*darkness));
  color*=1.02-.31*dot(vUv-.5,vUv-.5);
  gl_FragColor=vec4(color,1.);
  #include <colorspace_fragment>
}
`
export function photography(renderer, scene, camera, sun, stage) {
  const size = new T.Vector2()
  const hdr = renderer.extensions.has('EXT_color_buffer_float')
  const source = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    samples: Math.min(stage >= 6 ? 4 : 2, renderer.capabilities.maxSamples),
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  })
  const air = new T.WebGLRenderTarget(1, 1, {
    depthBuffer: false,
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
  })
  const uniforms = {
    inverseProjection: { value: camera.projectionMatrixInverse },
    eyeToShadow: { value: new T.Matrix4() },
    focus: { value: 26 },
    darkness: { value: 0 },
    solarStrength: { value: 1 },
    sunView: { value: new T.Vector3() },
    shadowDepth: { value: null },
    depthMap: { value: source.depthTexture },
    sceneColor: { value: source.texture },
    scatterMap: { value: air.texture },
    pixel: { value: new T.Vector2() },
  }
  const pass = (fragmentShader) =>
    new FullScreenQuad(
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      }),
    )
  const rays = pass(scatter),
    lens = pass(composite)
  if (stage >= 4) lens.material.defines.AIR_PERSPECTIVE = 1
  if (stage >= 5) lens.material.defines.CINEMA_LENS = 1
  if (stage >= 4) lens.material.defines.ROAD_REFLECTION = 1
  let lastFocusTime = 0
  return {
    get depthTexture() {
      return source.depthTexture
    },
    draw(targetFocus = 26, night = 0) {
      uniforms.darkness.value = night
      uniforms.solarStrength.value = Math.min(1, sun.intensity / 3.5) * (1 - night)
      const now = performance.now()
      const blend = 1 - Math.exp(-Math.min(1000, now - lastFocusTime) / 185)
      uniforms.focus.value += (targetFocus - uniforms.focus.value) * blend
      lastFocusTime = now
      renderer.getDrawingBufferSize(size)
      if (source.width !== size.x || source.height !== size.y) {
        source.setSize(size.x, size.y)
        air.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2))
        uniforms.pixel.value.set(1 / size.x, 1 / size.y)
      }
      const destination = renderer.getRenderTarget()
      renderer.setRenderTarget(source)
      renderer.render(scene, camera)
      uniforms.sunView.value
        .subVectors(sun.position, sun.target.position)
        .transformDirection(camera.matrixWorldInverse)
      uniforms.shadowDepth.value = sun.shadow.map.depthTexture
      uniforms.eyeToShadow.value.multiplyMatrices(sun.shadow.matrix, camera.matrixWorld)
      if (uniforms.solarStrength.value > 0) {
        renderer.setRenderTarget(air)
        rays.render(renderer)
      }
      renderer.setRenderTarget(destination)
      lens.render(renderer)
    },
    dispose() {
      for (const pass of [rays, lens]) {
        pass.material.dispose()
        pass.dispose()
      }
      source.dispose()
      air.dispose()
    },
  }
}
