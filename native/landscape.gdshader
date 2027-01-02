shader_type spatial;
#include "res://relief.gdshaderinc"
#include "res://ice.gdshaderinc"
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx;

uniform sampler2D aerial : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform sampler2D pavers : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D paving_data : filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D paving_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D litter : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D grass : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D foothills : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D cliff : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D cliff_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D stone : source_color, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D stone_normal : hint_normal, filter_linear_mipmap_anisotropic, repeat_enable;
uniform sampler2D trunks : filter_nearest, repeat_disable;
uniform bool has_photo;
uniform float daylight = 1.0;
uniform bool flip_y;
uniform bool country;
uniform bool outcrop;
uniform vec2 tree_origin;
uniform float tree_cell = 0.0;
varying vec3 ground;

void vertex() {
	ground = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

float hash(vec2 p) {
	vec3 h = fract(p.xyx * vec3(.1031, .103, .0973));
	h += dot(h, h.yzx + 19.83);
	return fract((h.x + h.y) * h.z);
}

float line(float d, float width) {
	float aa = max(.001, .6 * fwidth(d));
	return (1.0 - smoothstep(width-aa, width+aa, abs(d))) * min(1.0, width * 2.0 / aa);
}

vec3 strata(sampler2D scan, vec3 pt, vec3 weight) {
	return texture(scan, pt.zy).rgb * weight.x + texture(scan, pt.xz).rgb * weight.y +
		texture(scan, pt.xy).rgb * weight.z;
}

vec3 bumps(sampler2D scan, vec3 pt, vec3 weight) {
	vec2 a = texture(scan, pt.zy).xy*2.0-1.0;
	vec2 b = texture(scan, pt.xz).xy*2.0-1.0;
	vec2 c = texture(scan, pt.xy).xy*2.0-1.0;
	return vec3(0.0, a.y, a.x)*weight.x + vec3(b.x,0.0,b.y)*weight.y + vec3(c,0.0)*weight.z;
}

void fragment() {
	vec2 m = ground.xz;
	float d = length(VERTEX);
	vec3 n = normalize(mat3(INV_VIEW_MATRIX) * NORMAL);
	n *= n.y < 0.0 ? -1.0 : 1.0;
	float grade = 1.0 - n.y;
	// The export stores park/woodland cover as green excess. In urban
	// areas red encodes sky visibility and blue/red is the sidewalk mask.
	float planted = country ? 1.0 : smoothstep(.025,.225,COLOR.g-COLOR.r);
	float woodland = 1.0 - smoothstep(.13,.30,COLOR.b);
	float paved = smoothstep(.87,1.22,COLOR.b/max(.01,COLOR.r))*(1.0-planted);
	float contact = mix(clamp(COLOR.r/.74,.16,1.0),1.0,planted);
	float near_field = 1.0 - smoothstep(24.0,175.0,d);
	vec2 photo_uv = vec2(UV.x, flip_y ? 1.0-UV.y : UV.y);
	float in_photo = has_photo ? 1.0-smoothstep(.465,.5,max(abs(UV.x-.5),abs(UV.y-.5))) : 0.0;
	vec3 photo = texture(aerial, photo_uv).rgb;

	// Only the unmarked, open-ground band is eligible. Do not paint a road,
	// a facade shadow, or a mapped field a second time from the aerial.
	float ratio = COLOR.b/max(.01,COLOR.r);
	float open_land = daylight*in_photo*smoothstep(.94,.996,contact);
	open_land *= smoothstep(.76,.824,ratio)*(1.0-smoothstep(.846,.87,ratio));
	open_land *= 1.0-smoothstep(.0,.015,planted);
	// Two low-pass footprints suppress parked vehicles and lane markings.
	vec3 patch_color = textureLod(aerial,photo_uv,1.35).rgb;
	vec3 area_color = textureLod(aerial,photo_uv,2.75).rgb;
	float green = (patch_color.g-max(patch_color.r,patch_color.b))/max(.035,patch_color.g);
	float broad_green = (area_color.g-max(area_color.r,area_color.b))/max(.035,area_color.g);
	float field_cover = open_land*smoothstep(.045,.21,green)*smoothstep(.015,.135,broad_green);
	planted = max(planted,field_cover);

	// A continuous aggregate layer with long mottling breaks up short scan
	// repeats. World coordinates keep joints aligned across mesh boundaries.
	vec2 slab = m/1.8;
	mat2 orient = mat2(vec2(.8,.6),vec2(-.6,.8));
	vec3 concrete = texture(pavers,slab).rgb;
	vec3 wear = texture(pavers,orient*m/7.9).rgb;
	vec3 arm = texture(paving_data,slab).rgb;
	vec2 relief = texture(paving_normal,slab).rg*2.0-1.0;
	vec2 fine = abs(fract(m/3.6+.5)-.5)*3.6;
	float score = max(line(fine.x,.011),line(fine.y,.011));
	float lip = max(line(fine.x-.024,.009),line(fine.y-.024,.009));
	float shade = hash(floor(m/3.6));
	vec3 plaza = concrete * vec3(.67,.83,1.04) * (.81+.24*shade);
	plaza *= clamp(.62+1.55*wear,vec3(.64),vec3(1.37));
	plaza *= 1.0 - score*.62 + lip*.16;
	vec3 surface = mix(plaza, photo, in_photo*(1.0-.87*paved)*mix(.86,.08,near_field));
	vec3 low_color = mix(area_color,patch_color,.55);
	surface = mix(surface,low_color*(.81+.84*wear),.66*open_land*near_field);
	float visibility = (.54+.46*arm.r)*contact;
	float rough = clamp(.24+.71*arm.g+.08*shade,.55,.94);
	vec3 delta = vec3(relief.x,0.0,relief.y)*.72;
	float metal = 0.0;

	if (planted > .001 || grade > .11 || outcrop) {
		vec3 weights = pow(abs(n),vec3(4.0));
		weights /= max(.0001,dot(weights,vec3(1.0)));
		vec3 field = strata(foothills,ground/90.0,weights);
		vec3 floor_cover = texture(litter,m/3.0).rgb;
		vec3 turf = texture(grass,orient*m/3.15).rgb;
		vec3 meadow = mix(turf*vec3(.68,.84,.55),floor_cover,.68*woodland);
		meadow = mix(meadow,field,clamp(.34+.41*(1.0-near_field)+1.1*wear.r,.35,.86));
		// Planted vertices carry the same climate mix as the browser mesh.
		float dry_cover = mix(clamp((COLOR.r-.20)/.34,0.,1.),.16,field_cover);
		float dry_patch = smoothstep(.06,.97,dry_cover+.21*(field.r-field.g));
		vec3 grass_tone = mix(vec3(.73,1.06,.78),vec3(1.64,.96,.48),dry_patch);
		meadow *= grass_tone;
		meadow = mix(meadow,photo,in_photo*mix(.69,.08,near_field));
		vec3 bedrock = strata(cliff,ground/20.0,weights);
		vec3 scree = strata(stone,ground/2.7,weights);
		float rock = outcrop ? 1.0 : smoothstep(.05,.35,grade+.31*(field.r-.12));
		float land = max(planted,rock);
		vec3 cliff_face = mix(bedrock*vec3(.67,.73,.81),scree,near_field*.41);
		cliff_face *= clamp(.73+3.2*field.r,.67,1.28);
		surface = mix(surface,mix(meadow,cliff_face,rock),land);
		vec3 grit = bumps(stone_normal,ground/2.7,weights);
		delta = mix(delta,grit*(.25+.49*rock)+bumps(cliff_normal,ground/20.0,weights)*rock,land);
		rough = mix(rough,.91,land);
		visibility = mix(visibility,.93,land);
	}

	if (tree_cell > 0.0) {
		ivec2 cell = ivec2(floor((m-tree_origin)/tree_cell));
		ivec2 size = textureSize(trunks,0);
		if (all(greaterThanEqual(cell,ivec2(0))) && all(lessThan(cell,size))) {
			vec4 tree = texelFetch(trunks,cell,0);
			vec2 local = m-tree.xy;
			float r = length(local);
			float cast = tree.a*(1.0-smoothstep(.12,2.3,r));
			visibility *= 1.0-.63*cast;
			float well = tree.a*(1.0-planted)*(1.0-smoothstep(.78,.81,r));
			float ring = line(r-.76,.042)+line(r-.34,.028);
			float angle = atan(local.y,local.x);
			float spokes = line(fract(angle*7.639437+.5)-.5,.11);
			float grate = clamp(ring+spokes,0.0,1.0)*smoothstep(.27,.32,r);
			vec3 soil = vec3(.046,.031,.018)*(.60+1.32*wear.r);
			surface = mix(surface,mix(soil,vec3(.108,.103,.092),grate),well);
			metal = well*grate*.72;
			rough = mix(rough,.48,well*grate);
		}
	}
	// Fade the close-range stone and paving detail into the same sampled
	// ground as the outer rings before either mesh can cover the other.
	float fringe = smoothstep(650., 1050., d);
	if (fringe > 0.) {
		vec3 distant = relief_ground(m, n, ground.y, photo_uv, photo, has_photo);
		surface = mix(surface, distant, fringe);
		delta *= 1. - fringe;
		visibility = mix(visibility, 1., fringe);
		rough = mix(rough, .9, fringe);
	}
	delta -= n*dot(n,delta);
	NORMAL = normalize(mat3(VIEW_MATRIX)*(n+delta));
	ALBEDO = surface * mix(vec3(.58,.65,.75), vec3(1.0),visibility);
	AO = visibility;
	AO_LIGHT_AFFECT = .29;
	ROUGHNESS = rough;
	METALLIC = metal;
	SPECULAR = .31;

 if(byway_ice>.001){
  float drift=ice_frost(ground);
  float ice=byway_ice*smoothstep(.14,.8,n.y+.16*n.x+.43*(drift-.5));
  vec3 cover=mix(vec3(.32,.43,.52),vec3(.73,.84,.95),drift)*(.49+.55*visibility);
  ALBEDO=mix(ALBEDO,cover,ice*(.65+.26*drift));
  ROUGHNESS=mix(ROUGHNESS,.25+.4*drift,ice);
  SPECULAR=mix(SPECULAR,.52,ice);
 }

}
