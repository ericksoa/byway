// Both terrain meshes can be visible in the same valley. Use one ground
// treatment where they overlap, fading the survey before its texture edge.
float relief_hash(vec2 p) {
	vec3 h = fract(p.xyx*vec3(.1031,.1030,.0973));
	h += dot(h,h.yzx+33.33);
	return fract((h.x+h.y)*h.z);
}

float ridge_noise(vec2 p) {
	vec2 a = floor(p), b = fract(p);
	b = b*b*(3.-2.*b);
	return mix(mix(relief_hash(a),relief_hash(a+vec2(1.,0.)),b.x),
	  mix(relief_hash(a+vec2(0.,1.)),relief_hash(a+1.),b.x),b.y);
}

vec3 relief_ground(vec2 m, vec3 n, float h, vec2 uv, vec3 image_color, bool mapped) {
	float broad = ridge_noise(m/225.);
	float thicket = ridge_noise(m/63.+broad*1.6);
	float detail = ridge_noise(m/12.+thicket*.72);
	float rock = smoothstep(.09,.42,1.-n.y+.12*(broad-.5));
	float cover = smoothstep(.27,.74, .48*broad+.32*thicket+.20*detail);
	vec3 hills = mix(vec3(.218,.171,.087),vec3(.024,.048,.019),cover);
	hills = mix(hills,vec3(.20,.153,.118),rock);
	hills *= .61+.48*detail+.32*thicket;
	float edge = max(abs(uv.x-.5),abs(uv.y-.5));
	float weight = mapped ? 1.-smoothstep(.358,.498,edge) : 0.;
	hills = mix(hills,image_color,weight*.92);
	return mix(hills,vec3(.64,.68,.73),smoothstep(2490.,3300.,h)*(1.-rock));
}
