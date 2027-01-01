shader_type canvas_item;
render_mode unshaded;
uniform sampler2D road : hint_screen_texture, repeat_disable, filter_linear_mipmap;
uniform float seconds;
uniform float chill = 1.;
uniform bool stuck = false;
uniform float darkness;
uniform float incline;
const float CYCLE = 2.32;

float hash(vec2 p) {
 vec3 q=fract(vec3(p.xyx)*vec3(.1031,.11369,.13787));
 q+=dot(q,q.yzx+19.19);
 return fract((q.x+q.y)*q.z);
}
float mist(vec2 p){
 vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float rubber(vec2 p,vec2 a,vec2 b,float r){
 vec2 v=b-a;
 float d=length(p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,1.));
 return 1.-smoothstep(r-.0014,r+.0014,d);
}
// The last outward or return pass at this angle determines how much
// water can have accumulated. Nothing clears beyond the blade's ends.
vec4 sweep(vec2 p,vec2 pivot,float phase){
 vec2 d=p-pivot;
 float r=length(d);
 float angle=atan(d.x,-d.y);
 float t=clamp((angle+1.47)/1.68,.0,1.);
 float when=acos(1.-2.*t)/TAU*1.74;
 float since=min(mod(phase-when+CYCLE,CYCLE),mod(phase-(1.74-when)+CYCLE,CYCLE));
 float pass=smoothstep(.254,.264,r)*(1.-smoothstep(.978,.988,r))*step(-1.47,angle)*step(angle,.21);
 float th=-1.47+.84*(1.-cos(min(phase/1.74,1.)*TAU));
 if(stuck){
  // Offline comic take. The motor stalls partway through the first
  // stroke and two loaded blades flex against the ice out of phase.
  float far_side=step(1.,pivot.x);
  float age=max(0.,seconds-1.04-.12*far_side);
  float flex=sin(16.8*age)*(.108+.07*sin(age*6.3))+.021*sin(56.*age);
  th=-1.47+smoothstep(0.,.6,age)*(1.18+.09*far_side+flex);
  pass=0.;
 }
 vec2 u=vec2(sin(th),-cos(th)),w=vec2(-u.y,u.x);
 vec2 mount=pivot+u*.606;
 float blade=rubber(p,pivot+u*.256,pivot+u*.984,.007);
 float arm=rubber(p,pivot,mount-w*.039,.0095);
 arm=max(arm,rubber(p,mount-w*.039,mount,.014));
 for(int j=0;j<2;j++){
  float sign_j=j==0?-1.:1.;
  arm=max(arm,rubber(p,mount-w*.033,mount+sign_j*u*.218-w*.011,.0041));
  arm=max(arm,rubber(p,mount+sign_j*u*.218-w*.011,mount+sign_j*u*.305,.0036));
 }
 float wipe=pass*exp(-since*1.03);
 float arc=sin(r*1550.+mist(d*54.))*.5+.5;
 return vec4(wipe,pass,max(arm,blade),arc*pass);
}
vec3 bead(vec2 p,float scale,float tick){
 vec2 g=p*scale;
 float r0=hash(floor(g));
 float age=fract(tick*.36+r0);
 vec2 v=fract(g)-.22-.54*vec2(hash(floor(g)+56.3),hash(floor(g)+14.7));
 v.y+=.19*(.45-age);
 v.x+=incline*v.y*.32;
 v.y*=.8;
 float r=.045+.21*pow(r0,4.);
 float spot=1.-smoothstep(.65,1.,length(v)/r);
 return vec3(v/r*spot,spot)*smoothstep(.02,.12,age)*(1.-smoothstep(.91,1.,age));
}
void fragment(){
 vec2 uv=SCREEN_UV;
 float ar=SCREEN_PIXEL_SIZE.y/SCREEN_PIXEL_SIZE.x;
 vec2 p=uv*vec2(ar,1.);
 float phase=mod(seconds,CYCLE);
 vec4 near=sweep(p,vec2(.464*ar,1.118),phase);
 vec4 far=sweep(p,vec2(.908*ar,1.118),phase);
 float last=max(near.x,far.x),path=max(near.y,far.y);
 float scratch=near.x>far.x?near.w:far.w;
 float outside=min(min(p.x,ar-p.x)*.83,min(p.y,1.-p.y));
 float wind=mist(p*vec2(9.,13.));
 vec2 skew=p+vec2(.044*wind,.023*mist(p*19.));
 float patch=.42*mist(skew*18.)+.24*mist(p*40.)+.19*mist(skew*116.)+.15*mist(p*642.);
 float filaments=abs(mist(skew*235.+patch)-.5);
 float frozen=1.-smoothstep(.016,.164,outside+.134*(patch-.5)-.052*wind);
 frozen=max(frozen,.28*(1.-path)*smoothstep(.27,.66,patch));
 frozen=clamp(frozen*(1.-path*.77)*chill,0.,1.);
 vec3 drops=bead(p,47.,seconds)+.86*bead(p+vec2(.024,.017),91.,seconds)+.54*bead(p,151.,seconds);
 drops*=max(.0,1.-.97*last)*(1.-.77*frozen);
 vec2 optical=vec2(mist(skew*85.),mist(skew*91.+11.))-.5;
 vec2 st=uv+optical*(.00016+frozen*.021)-.012*drops.xy;
 float blur=.08+frozen*3.64+drops.z*.74;
 vec3 tint=textureLod(road,clamp(st,.001,.999),blur).rgb;
 vec3 light=vec3(.79,.89,1.)*(1.-.64*darkness);
 tint*=1.-.19*drops.z;
 tint+=light*(.40*max(.0,-drops.y)+.135*drops.z+.028*scratch*last);
 vec3 crystal=light*(.48+.64*patch+.45*filaments);
 tint=mix(tint,crystal,frozen*(.48+.49*patch));
 float blade=max(near.z,far.z);
 tint=mix(tint,vec3(.014,.021,.025)+.03*patch,blade);
 float seal=1.-smoothstep(.005,.011,min(p.x,ar-p.x)-.049*pow(1.-uv.y,3.));
 float dash=.966-.013*pow(abs(uv.x-.5)*2.,2.);
 seal=max(seal,smoothstep(dash-.002,dash,uv.y));
 tint=mix(tint,vec3(.021,.032,.041)*(.78+patch),seal);
 COLOR=vec4(tint,1.);
}
