shader_type sky;
uniform sampler2D cloud : source_color, filter_linear_mipmap,repeat_enable;
uniform sampler2D midday : source_color, filter_linear_mipmap,repeat_enable;
uniform float day_sky;
uniform vec3 solar;
uniform float light_level;
uniform float dark;
global uniform float byway_ice;
uniform float altitude;
void sky(){
 vec3 ray = normalize(EYEDIR);
 float yaw = atan(ray.x,-ray.z)-atan(solar.x,-solar.z);
 float phi=asin(clamp(ray.y,-1.,1.));
 float elevation=max(.0,phi);
 // Align the HDR sky's solar peak to the scene's actual sun. Avoid a
 // second sun in the radiance map, the directional source provides its energy.
 vec2 st=vec2(.606+yaw/TAU,.5-elevation/PI);
 vec3 photo=mix(textureLod(cloud,st,0.).rgb,textureLod(midday,st,0.).rgb,day_sky);
 float alignment=max(0.,dot(ray,solar));
 float disk=1.-smoothstep(.0044,.0061,length(ray-solar));
 vec3 daylight=min(photo,vec3(2.2))*light_level;
 daylight+=vec3(1.,.66,.39)*.25*pow(alignment,36.);
 float blue=exp(-max(.0,phi)*4.);
 vec3 twilight=mix(vec3(.015,.034,.076),vec3(.13,.17,.28),blue);
 vec3 sky=mix(daylight,twilight,dark);
 sky+=vec3(6.0,4.5,2.8)*disk*(1.-dark);
 sky=mix(sky,vec3(.28,.32,.36)*mix(.95,.14,dark),smoothstep(.0,.19,-phi));
 float cloud_luma=dot(min(photo,vec3(1.65)),vec3(.25,.6,.15));
 vec3 ceiling=mix(vec3(.34,.42,.51),vec3(.76,.85,.95),smoothstep(.07,1.36,cloud_luma));
 ceiling*=mix(1.32,.63,smoothstep(.0,.9,elevation));
 sky=mix(sky,ceiling*mix(1.,.18,dark),byway_ice);
 COLOR=sky;
}
