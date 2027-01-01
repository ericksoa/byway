// Ice accretes fastest on upward and east-facing surfaces. Coordinates
// are metres in the renderer's east/up/south frame.
global uniform float byway_ice;
float ice_h(vec2 p) {
 vec3 h=fract(vec3(p.xyx)*vec3(.1031,.0973,.1099));
 h+=dot(h,h.yzx+33.33);
 return fract((h.x+h.y)*h.z);
}
float ice_noise(vec2 p) {
 vec2 v=floor(p),f=fract(p);
 f=f*f*(3.-2.*f);
 return mix(mix(ice_h(v),ice_h(v+vec2(1,0)),f.x),mix(ice_h(v+vec2(0,1)),ice_h(v+1.),f.x),f.y);
}
float ice_frost(vec3 p) {
 vec2 st=p.xz+vec2(.44,-.73)*p.y;
 return .48*ice_noise(st*.4)+.27*ice_noise(st*vec2(1.2,2.35))+.15*ice_noise(st*8.2)+.10*ice_noise(st*36.);
}
