shader_type spatial;
global uniform float byway_ice;
render_mode cull_disabled, fog_disabled, diffuse_burley, specular_schlick_ggx;

uniform sampler2D elevation : repeat_disable, filter_linear;
uniform vec2 anchor;
uniform vec3 tile;
uniform bool sea;
uniform float night;
uniform float seconds;
varying float distance_out;
varying float altitude;
varying vec3 slope;
varying vec2 metres;

// The exported Terrarium elevation texture retains quarter-metre precision.
float height_at(vec2 st) {
	return dot(textureLod(elevation,st,0.0).rg, vec2(16320.0,63.75)) - 512.0;
}

void vertex(){
	vec3 eye = MODEL_MATRIX[3].xyz;
	metres = eye.xz + VERTEX.xz;
	vec2 st = (tile.xy + (metres - anchor) / tile.z) / 3.0;
	float r = length(VERTEX.xz);
	distance_out = r;
	altitude = height_at(st);
	float height = altitude;
	if (sea) {
		height = -0.12 + .047 * sin(dot(metres,vec2(.32,.41)) - seconds*1.53)
			+ .028 * sin(dot(metres,vec2(.64,-.38)) - seconds*1.17);
		slope = vec3(0.,1.,0.);
	} else {
		vec2 dx = vec2(1.0/768.0,0.);
		slope = normalize(vec3(height_at(st-dx)-height_at(st+dx),
			tile.z/128.,height_at(st-dx.yx)-height_at(st+dx.yx)));
		// Tuck the coarser terrain underneath the foreground elevation mesh.
		height -= (1.-smoothstep(660.,1280.,r))*520.;
	}
	height -= r*r/12742000.;
	float radial = 1350. + 3210. * (1.-exp(-max(0.,r-1350.)/3210.));
	float projection = min(1.,radial/max(1.,r));
	VERTEX = vec3(VERTEX.x, height-eye.y, VERTEX.z)*projection;
}

float field(vec2 p){
	vec3 h = fract(p.xyx*vec3(.1031,.1030,.0973));
	h += dot(h,h.yzx+33.33);
	return fract((h.x+h.y)*h.z);
}

float texture_noise(vec2 p){
	vec2 a=floor(p), b=fract(p);
	b=b*b*(3.-2.*b);
	return mix(mix(field(a),field(a+vec2(1.,0.)),b.x),
		mix(field(a+vec2(0.,1.)),field(a+1.),b.x),b.y);
}

void fragment(){
	vec3 n=normalize(slope);
	float haze = 1.-exp(-distance_out/12700.);
	vec3 mist=mix(vec3(.21,.32,.45),vec3(.006,.011,.022),night);
	float rough = .9;
	float spec = .27;
	vec3 pigment;
	if(sea){
		float detail=1.-smoothstep(60.,560.,distance_out);
		float swell=texture_noise(metres*vec2(.086,.22)+vec2(seconds*.14,0.));
		float ripple=texture_noise(metres*vec2(.45,1.62)-vec2(seconds*.36,seconds*.16));
		float chop=texture_noise(metres*vec2(2.18,4.87)+vec2(.34,-.15)*seconds);
		n=normalize(vec3(.116*(swell-.5)+.13*detail*(chop-.5),
			1.,.17*(ripple-.5)+.12*detail*(chop-.5)));
		vec3 shallows=vec3(.018,.097,.103);
		pigment=mix(vec3(.009,.045,.064),shallows,smoothstep(-22.,0.,altitude)*.45);
		pigment*=.84+.27*ripple+.15*swell;
		rough=.206 + .074*ripple + .082*detail;
		spec=.29;
	}else{
		if(distance_out<650.)discard;
		float broad=texture_noise(metres/186.);
		float grain=texture_noise(metres/37.);
		float rock=smoothstep(.06,.42,1.-n.y + .07*(broad-.5));
		pigment=mix(vec3(.027,.063,.046),vec3(.154,.122,.097),rock);
		pigment*=.69+.42*broad+.24*grain;
		pigment=mix(pigment,vec3(.64,.68,.73),smoothstep(2490.,3300.,altitude)*(1.-rock));
		haze+=.15;
	}
	haze=min(.90,haze);
	if(byway_ice>.01){
		haze=mix(haze,.992,byway_ice*smoothstep(120.,720.,distance_out));
		mist=mix(vec3(.435,.486,.545),vec3(.054,.081,.112),night);
	}
	NORMAL=normalize(mat3(VIEW_MATRIX)*n);
	ALBEDO=pigment*(1.-haze);
	EMISSION=mist*haze;
	SPECULAR=spec*(1.-.56*haze);
	ROUGHNESS=rough;
}
