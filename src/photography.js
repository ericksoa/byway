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
  gl_FragColor=vec4(light*phase*reach/24.*.0031,0.,0.,1.);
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
float contact(vec3 p) {
  vec3 r=pointAt(vUv+vec2(pixel.x,0.))-p;
  vec3 l=p-pointAt(vUv-vec2(pixel.x,0.));
  vec3 t=pointAt(vUv+vec2(0.,pixel.y))-p;
  vec3 b=p-pointAt(vUv-vec2(0.,pixel.y));
  vec3 n=cross(abs(l.z)<abs(r.z)?l:r,abs(t.z)<abs(b.z)?t:b);
  n*=inversesqrt(max(1.e-13,dot(n,n)));
  float occlusion=0.;
  float reach=clamp(.48/(-p.z),pixel.y*3.,.068);
  for(int i=0;i<10;i++){
    float angle=float(i)*2.399963;
    vec2 delta=vec2(cos(angle)*pixel.x/pixel.y,sin(angle))*reach*(.1+.1*float(i));
    vec3 hit=pointAt(vUv+delta)-p;
    float r2=dot(hit,hit);
    float proximity=1.-smoothstep(.03,1.4,r2);
    occlusion+=max(0.,dot(n,hit)*inversesqrt(r2+.0001)-.085)*proximity;
  }
  return clamp(1.-occlusion*.155,.53,1.);
}
void main(){
  vec3 color=texture2D(sceneColor,vUv).rgb;

  float z=texture2D(depthMap,vUv).r;
  vec4 eye=inverseProjection*vec4(vUv*2.-1.,2.*z-1.,1.);
  vec3 ray=eye.xyz/eye.w;
  float dist=length(ray);

  #ifdef AIR_PERSPECTIVE
    if(dist<90.)color*=mix(contact(ray),1.,smoothstep(55.,90.,dist));
  #endif
  #ifdef CINEMA_LENS
    // Thin-lens circle of confusion. A small clear zone around focus keeps
    // lane markings, traffic and nearby sign text easy to read.
    float distanceToLens=max(.1,-ray.z);
    float coc=abs(1.-focus/distanceToLens);
    float radius=clamp((coc-.34)*2.4,0.,3.6);
    if(distanceToLens<focus)radius*=.47;
    radius*=min(1.75,1./(1280.*pixel.x));
    if(radius>.2) {
      vec3 sum=color;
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
      color=sum/weight;
    }
  #endif
  #ifdef AIR_PERSPECTIVE
    // Desaturate remote geometry. Retain the photographic sky and let its
    // color warm the haze in the direction of the setting sun.
    if(z<.999997){
      float farWeight=1.-exp(-max(dist-24.,0.)*.00158);
      float facing=max(0.,dot(normalize(ray),sunView));
      vec3 air=mix(vec3(.282,.351,.465),vec3(.83,.58,.361),pow(facing,6.));
      air=mix(air,vec3(.006,.013,.029),darkness);
      float luma=dot(color,vec3(.2126,.7152,.0722));
      color=mix(color,vec3(luma),farWeight*.33);
      color=mix(color,air,farWeight*.83);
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
    color+=bloom*.036*darkness;
  }
  // Preserve texture and hue in grazing reflections instead of clipping
  // all three channels to white at the display boundary.
  float luminance=dot(color,vec3(.2126,.7152,.0722));
  color=mix(color, color*vec3(.84,.96,1.09),.43*(1.-smoothstep(.0,.26,luminance)));
  color=mix(vec3(luminance),color,1.09);
  color=max(color,vec3(.0));
  vec3 high=max(color-.37,vec3(0.));
  color=min(color,vec3(.37))+.63*high/(high+.63);
  color=pow(color,vec3(1.055-.04*darkness));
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
    samples: Math.min(2, renderer.capabilities.maxSamples),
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
  let lastFocusTime = 0
  return {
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
      renderer.setRenderTarget(null)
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
