extends Node3D
## World-space traffic poses. X east, Y up, heading zero toward -Z.
## Strada: Car Concept by Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0.
## See public/vehicle/credits.html. Trim and traffic reuse Byway's own meshes.

const SCALE := 0.935
const WHEEL_RADIUS := 0.384 * SCALE
const SHAPES := {
	"sedan": Vector2(0.967, 1.066),
	"crossover": Vector2(1.0, 1.0),
	"wagon": Vector2(1.012, 1.082),
	"van": Vector2(1.036, 1.177)
}
const CAPACITY := 32
var player := Node3D.new()
var _standard: Node3D
var _sedan: Node3D
var _torino_path := ""
var _classic_wheels: Array[Node3D] = []
var _classic_rims: Array[Node3D] = []
var _classic_lights := {}
var ice_storm := false
var _using_classic := false
var _wheels: Array[Node3D] = []
var _rolls: Array[Node3D] = []
var _brakes: Array[StandardMaterial3D] = []
var _lamps: Array[SpotLight3D] = []
var _headlights := Node3D.new()
var _rear: Array[OmniLight3D] = []
var _traffic_beams: Array[SpotLight3D] = []
var _front: StandardMaterial3D
var _signals: StandardMaterial3D
var _plate: StandardMaterial3D
var _plate_mesh: MeshInstance3D
var _registrations := {}
var _regional := ShaderMaterial.new()
var _batches := {}
var _counts := {}
var _surface := ShaderMaterial.new()
var _loaded := false

# UV.x stores the finish from vehicleBody(). The instance channels encode
# the enamel and current brake pressure. All body finishes share one draw.
const SHELL := """
shader_type spatial;
render_mode cull_disabled;
uniform float darkness = 0.;
varying flat vec4 state;
varying flat float finish;
void vertex() {
    state = INSTANCE_CUSTOM;
    finish = UV.x;
}
void fragment(){
    vec3 tint = COLOR.rgb;
    float brake = fract(state.w) * 2.;
    float coverage = floor(state.w) / 255.;
    if(coverage < .999 && coverage < fract(52.982*fract(dot(FRAGCOORD.xy,vec2(.06711056,.00583715))))) discard;
    if(finish<.5){
        tint *= state.rgb;
        ROUGHNESS=.215; METALLIC=.54; CLEARCOAT=.92; CLEARCOAT_ROUGHNESS=.16;
    }else if(finish<1.5){
        ROUGHNESS=.105; METALLIC=.52; CLEARCOAT=.65; CLEARCOAT_ROUGHNESS=.09;
    }else if(finish<2.5){
        ROUGHNESS=.64; METALLIC=.04;
    }else {
        ROUGHNESS=.27; METALLIC=.69;
        if(finish>3.5){
            float power=finish<4.5?.52+darkness*7.9:(tint.g>.36?.1+darkness*.31:.38+darkness*2.68+brake*4.4);
            EMISSION=tint*power;
        }
    }
    ALBEDO = tint;
}
"""
# Baked from the same local photographs, marks and vinyl geometry as
# src/livery.js. Two side panels and both rear doors share one instance.
const VINYL := """
shader_type spatial;
render_mode cull_disabled;
uniform sampler2D vinyl : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
varying flat vec3 placement;
void vertex() {
    placement = INSTANCE_CUSTOM.rgb;
}
void fragment() {
    float coverage = placement.y;
    if (coverage < .999 && coverage < fract(52.982*fract(dot(FRAGCOORD.xy,vec2(.06711056,.00583715))))) discard;
    vec2 cell=vec2(mod(placement.x,3.),floor(placement.x/3.));
    vec2 resolution=vec2(textureSize(vinyl,0));
    vec2 cell_size=resolution/vec2(3.,2.);
    // Leave 16 px of bleed per border when sampling the atlas.
    vec2 uv=(cell_size*cell+16.+UV*(cell_size-32.))/resolution;
    vec3 color=texture(vinyl,uv).rgb;
    ALBEDO=color;
    ROUGHNESS=.38;
    METALLIC=.06;
    EMISSION=color*(.084+placement.z*.076);
}
"""
# One opaque fleet draw for fronts and rears. XY selects a cell in the same
# top-origin canvas atlas used for the browser and curbside vehicles.
const REGISTRATION := """
shader_type spatial;
uniform sampler2D sheet : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform float rows = 1.;
varying flat vec4 fitted;
void vertex() {
    fitted=INSTANCE_CUSTOM;
}
void fragment(){
    float coverage=fitted.z;
    if(coverage<.999 && coverage<fract(52.982*fract(dot(FRAGCOORD.xy,vec2(.06711056,.00583715))))) discard;
    vec2 uv=(fitted.xy+.01+.98*UV)/vec2(8.,rows);
    vec3 paint=texture(sheet,uv).rgb;
    ALBEDO=paint;
    ROUGHNESS=.39;
    METALLIC=.07;
    EMISSION=paint*vec3(1.,.87,.66)*(.085+fitted.w*.28);
}
"""

const CONTACT := """
shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled;
uniform bool parked=false;
varying float opacity;
void vertex(){opacity=parked?1.:INSTANCE_CUSTOM.r;}
void fragment(){
    vec2 d=abs(UV*2.-1.);
    float shadow=1.-smoothstep(.31,1.,pow(d.x,3.)+pow(d.y,4.));
    float footprint=1.-smoothstep(.01,.14,length((d-vec2(.60,.49))*vec2(1.,1.45)));
    ALBEDO=vec3(.002,.003,.005);
    ALPHA=opacity*max(.44*shadow,.83*footprint);
}
"""


func _asset(path: String) -> Node3D:
	var document := GLTFDocument.new()
	var state := GLTFState.new()
	var status := document.append_from_file(path, state)
	if status != OK:
		push_error("Cannot load Byway model %s (%s)" % [path, error_string(status)])
		return null
	return document.generate_scene(state) as Node3D


func _finish(model: Node3D, folder: String) -> void:
	var seen := {}
	for mesh: MeshInstance3D in model.find_children("*", "MeshInstance3D", true, false):
		mesh.layers = 2
		for i in mesh.mesh.get_surface_count():
			var material := mesh.get_active_material(i) as StandardMaterial3D
			if not material:
				continue
			var label := material.resource_name
			if label == "License":
				mesh.hide()
			if label == "Glass":
				mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if seen.has(material):
				continue
			seen[material] = true
			match label:
				"Paint 1 Carmine", "Paint 2 Carmine":
					var main := label == "Paint 1 Carmine"
					material.albedo_color = Color("ab0f0d") if main else Color("353941")
					material.metallic = .48 if main else .66
					material.roughness = .215 if main else .31
					material.clearcoat_enabled = true
					material.clearcoat = 1.
					material.clearcoat_roughness = .108
					material.normal_scale = .105
				"Glass":
					material.albedo_color = Color("15273a", .83)
					material.roughness = .065
					material.metallic = .36
					material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
				"Brakelight", "strip":
					material.emission_enabled = true
					material.emission = Color("ff0401")
					_brakes.append(material)
				"Headlight":
					_front = material
				"Signallight":
					_signals = material
				"plate":
					_plate = material
					_plate_mesh = mesh
					var image := Image.load_from_file(folder.path_join("plate.png"))
					if image:
						# PlaneGeometry has UV.y = 1 at the upper edge.
						image.flip_y()
						image.generate_mipmaps()
						_plate.roughness = .63
						_plate.albedo_color = Color("d2d4d5")
						_plate.albedo_texture = ImageTexture.create_from_image(image)
						_plate.emission_texture = _plate.albedo_texture
						_plate.emission = Color("ffefd7")
						_plate.emission_enabled = true
						_plate.texture_filter = (
							BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
						)


func _articulate(car: Node3D) -> void:
	# The source uses Z-up artwork and posed, pre-rotated wheels. Preserve
	# translation only. Brake calipers steer with the hub but never spin.
	var body := car.find_child("BodyUnderside", true, false) as Node3D
	body.basis = Basis(Vector3.LEFT, Vector3.BACK, Vector3.UP)
	body.position.y = -.019
	for label in ["WheelFrontL", "WheelFrontR", "WheelRearL", "WheelRearR"]:
		var joint := body.find_child(label, true, false) as Node3D
		joint.basis = Basis.IDENTITY
		var rim := Node3D.new()
		rim.name = "Rolling assembly"
		for child in joint.get_children():
			if not child.name.contains("BrakePad"):
				child.reparent(rim, false)
		joint.add_child(rim)
		_wheels.append(joint)
		_rolls.append(rim)


# Smooth projector cutoff at the road horizon. Weaken short grazing
# rays to keep the two lamps from drawing hard circles on the asphalt.
func _beam_profile() -> ImageTexture:
	const SIDE := 96
	var image := Image.create(SIDE, SIDE, false, Image.FORMAT_RGBA8)
	for y in SIDE:
		var v := .5 - (y + .5) / SIDE
		var vertical := (
			(.022 + .978 * pow(smoothstep(-.154, .028, v), 2.5)) * (1. - smoothstep(.026, .056, v))
		)
		for x in SIDE:
			var u := (x + .5) / SIDE - .5
			var energy := vertical * exp(-u * u * 16.)
			image.set_pixel(x, y, Color(energy, energy, energy).linear_to_srgb())
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)


func _lights() -> void:
	# The headlights live on a separate rig so hiding the exterior for
	# the driver's camera cannot suppress light on the pavement.
	_headlights.name = "Low beams"
	add_child(_headlights)
	var profile := _beam_profile()
	for side in [-1., 1.]:
		var beam := SpotLight3D.new()
		beam.position = Vector3(side * .655, .571, -2.14)
		beam.rotation = Vector3(-.083, -side * .045, 0.)
		beam.light_color = Color("fff4df")
		beam.spot_range = 57.
		beam.spot_angle = 47.
		beam.spot_angle_attenuation = .61
		beam.shadow_enabled = true
		beam.light_projector = profile
		beam.spot_attenuation = 1.16
		beam.light_volumetric_fog_energy = .13
		beam.light_specular = .53
		beam.light_cull_mask = 1
		beam.light_energy = 0.
		_headlights.add_child(beam)
		_lamps.append(beam)
		var tail := OmniLight3D.new()
		tail.position = Vector3(side * .68, .58, 2.04)
		tail.light_cull_mask = 1
		tail.omni_range = 2.72
		tail.light_color = Color("ff2410")
		tail.light_energy = 0.
		player.add_child(tail)
		_rear.append(tail)
	# A single broad low beam per nearby road user. Keep shadowed, textured
	# projectors on the player's vehicle only.
	for i in 4:
		var traffic_beam := SpotLight3D.new()
		traffic_beam.light_color = Color("e8efff")
		traffic_beam.light_specular = .16
		traffic_beam.light_volumetric_fog_energy = .08
		traffic_beam.spot_angle = 36.
		traffic_beam.spot_range = 22.
		traffic_beam.spot_angle_attenuation = .34
		traffic_beam.spot_attenuation = 1.16
		traffic_beam.hide()
		add_child(traffic_beam)
		_traffic_beams.append(traffic_beam)


func _batch(label: String, mesh: Mesh, material: Material, capacity: int) -> void:
	var node := MultiMeshInstance3D.new()
	node.name = label
	var batch := MultiMesh.new()
	batch.transform_format = MultiMesh.TRANSFORM_3D
	batch.use_custom_data = true
	batch.mesh = mesh
	batch.instance_count = capacity
	batch.visible_instance_count = 0
	node.multimesh = batch
	node.material_override = material
	if label in ["contact", "wrap", "plates"]:
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	else:
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_DOUBLE_SIDED
	add_child(node)
	_batches[label] = batch


func _delivery_graphics(folder: String) -> void:
	var panels := _asset(folder.path_join("wrap.glb"))
	if not panels:
		return
	var meshes := panels.find_children("*", "MeshInstance3D", true, false)
	var image := Image.load_from_file(folder.path_join("van-atlas.webp"))
	if meshes.size() == 1 and image and image.get_size() == Vector2i(3168, 1408):
		image.generate_mipmaps()
		var material := ShaderMaterial.new()
		material.shader = Shader.new()
		material.shader.code = VINYL
		material.set_shader_parameter("vinyl", ImageTexture.create_from_image(image))
		_batch("wrap", meshes[0].mesh, material, CAPACITY)
	panels.free()


func setup(public_root: String) -> bool:
	if _loaded:
		return true
	var folder := ProjectSettings.globalize_path("res://vehicles")
	var car := _asset(public_root.path_join("vehicle/strada.glb"))
	var trim := _asset(folder.path_join("trim.glb"))
	var traffic := _asset(folder.path_join("traffic.glb"))
	if not car or not trim or not traffic:
		for part in [car, trim, traffic]:
			if part:
				part.free()
		return false
	player.name = "Strada"
	add_child(player)
	var shell := Node3D.new()
	_standard = shell
	_torino_path = public_root.path_join("vehicle/torino-74.glb")
	player.add_child(shell)
	shell.add_child(car)
	shell.add_child(trim)
	shell.scale = Vector3.ONE * SCALE
	_articulate(car)
	_finish(shell, folder)
	_lights()
	_surface.shader = Shader.new()
	_surface.shader.code = SHELL
	for node: MeshInstance3D in traffic.find_children("*", "MeshInstance3D", true, false):
		_batch(node.name, node.mesh, _surface, CAPACITY * 4 if node.name == "wheel" else CAPACITY)
	traffic.free()
	_delivery_graphics(folder)
	_regional.shader = Shader.new()
	_regional.shader.code = REGISTRATION
	var panel := QuadMesh.new()
	panel.size = Vector2.ONE
	_batch("plates", panel, _regional, CAPACITY * 2)
	var contact := ShaderMaterial.new()
	contact.shader = Shader.new()
	contact.shader.code = CONTACT
	var patch := PlaneMesh.new()
	patch.size = Vector2(2.8, 5.32)
	_batch("contact", patch, contact, CAPACITY + 1)
	_loaded = true
	return true


func _load_sedan() -> void:
	if _sedan or _torino_path.is_empty():
		return
	var car := _asset(_torino_path)
	_torino_path = ""
	if not car:
		return
	for label in ["FrontL", "FrontR", "RearL", "RearR"]:
		var wheel := car.find_child(label, true, false) as Node3D
		var rim := car.find_child("Roll" + label, true, false) as Node3D
		if not wheel or not rim:
			push_warning("Missing sedan wheel joint")
			car.free()
			return
		_classic_wheels.append(wheel)
		_classic_rims.append(rim)
	for mesh: MeshInstance3D in car.find_children("*", "MeshInstance3D", true, false):
		mesh.layers = 2
		for i in mesh.mesh.get_surface_count():
			var material := mesh.get_active_material(i) as StandardMaterial3D
			if not material:
				continue
			if ice_storm and material.resource_name in ["WimbledonWhite", "SmokedGlass"] and not material.next_pass:
				var ice := ShaderMaterial.new()
				ice.shader = preload("res://rime.gdshader")
				ice.set_shader_parameter("glass", material.resource_name == "SmokedGlass")
				ice.render_priority = 1
				material.next_pass = ice
			match material.resource_name:
				"WimbledonWhite":
					material.clearcoat_enabled = true
					material.clearcoat = .91
					material.clearcoat_roughness = .13
				"SmokedGlass":
					mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
					material.cull_mode = BaseMaterial3D.CULL_BACK
				"RubyLens", "SealedBeam", "Signal", "OregonGold":
					material.emission_enabled = true
					_classic_lights[material.resource_name] = material
					if material.resource_name == "RubyLens":
						material.emission = Color("ed1108")
					elif material.resource_name == "SealedBeam":
						material.emission = Color("fff1c8")
					elif material.resource_name == "OregonGold":
						material.emission = Color("fbcc6c")
					else:
						material.emission = Color("ff7703")
	_sedan = car
	car.hide()
	player.add_child(car)


func set_plates(spec: Dictionary, city) -> void:
	if spec.get("torino", false):
		_load_sedan()
	_registrations.clear()
	if _plate_mesh:
		_plate_mesh.show()
	if not spec.get("map") or not spec.get("slots") or spec.get("rows",0) <= 0:
		return
	var atlas: Texture2D = city._image(spec.map)
	if not atlas:
		return
	_regional.set_shader_parameter("sheet", atlas)
	_regional.set_shader_parameter("rows", float(spec.rows))
	for key in spec.slots:
		var mounts := []
		for panel in spec.slots[key]:
			var offset := Vector3(0., panel[0], panel[1])
			var face := Basis(Vector3.UP, PI if offset.z < 0. else 0.)
			var basis := face * Basis.from_scale(Vector3(panel[2], panel[3], 1.))
			var cell := int(panel[4])
			mounts.append([Transform3D(basis,offset),cell % 8, floori(float(cell)/8.)])
		_registrations[int(key)] = mounts
	if _plate_mesh and _registrations.has(0):
		_plate_mesh.hide()


func _append(kind: String, pose: Transform3D, params: Color) -> void:
	var batch: MultiMesh = _batches[kind]
	var at: int = _counts.get(kind, 0)
	if at >= batch.instance_count:
		return
	batch.set_instance_transform(at, pose)
	batch.set_instance_custom_data(at, params)
	_counts[kind] = at + 1


func _select_car(classic: bool) -> void:
	if classic and not _sedan:
		_load_sedan()
	_using_classic = classic and _sedan != null
	if _standard.visible == (not _using_classic):
		return
	_standard.visible = not _using_classic
	if _sedan:
		_sedan.visible = _using_classic
	player.name = "GranTorino1974" if _using_classic else "Strada"
	for i in _lamps.size():
		var side := -1. if i == 0 else 1.
		_lamps[i].position = Vector3(side * .742, .70, -2.62) if _using_classic else Vector3(side * .655, .571, -2.14)
		_rear[i].position = Vector3(side * .742, .73, 2.65) if _using_classic else Vector3(side * .68, .58, 2.04)


func _hero(pose: Transform3D, station: float, steer: float, brake: float, night: float) -> void:
	player.transform = pose
	if _using_classic:
		for label in _classic_lights:
			var lamp: StandardMaterial3D = _classic_lights[label]
			match label:
				"RubyLens":
					lamp.emission_energy_multiplier = .19 + night * .64 + brake * 3.6
				"SealedBeam":
					lamp.emission_energy_multiplier = .095 + night * 5.78
				"Signal":
					lamp.emission_energy_multiplier = .07 + night * .65
				"OregonGold":
					lamp.emission_energy_multiplier = .025 + night * .22
		for i in _classic_wheels.size():
			_classic_wheels[i].rotation.y = -steer if i < 2 else 0.
			var flip := Basis(Vector3.UP, PI) if i % 2 == 0 else Basis.IDENTITY
			_classic_rims[i].basis = Basis(Vector3.RIGHT, -station / .351) * flip
		for tail in _rear:
			tail.light_energy = night * (.137 + .45 * brake)
		return
	for lamp in _brakes:
		lamp.emission_energy_multiplier = .56 + night * 1.02 + brake * 3.75
	if _front:
		_front.emission_energy_multiplier = .48 + night * 7.9
	if _signals:
		_signals.emission_energy_multiplier = .025 + night * .11
	if _plate:
		_plate.emission_energy_multiplier = .025 + night * .204
	for tail in _rear:
		tail.light_energy = night * (.137 + .45 * brake)
	for i in _wheels.size():
		var joint := _wheels[i]
		joint.rotation.z = -steer if i < 2 else 0.
		_rolls[i].rotation.x = fmod(station / WHEEL_RADIUS, TAU)


func update(cars: Array, night: float, show_player: bool = true) -> void:
	if not _loaded:
		return
	var hero_visible := false
	_counts.clear()
	var power := smoothstep(.01, .74, night)
	var car_present := false
	var beam_count := 0
	_surface.set_shader_parameter("darkness", power)
	for c: Dictionary in cars:
		var own := int(c.get("id", 0)) == 0
		var opacity := clampf(c.get("opacity", 1.), 0., 1.)
		if opacity < .002:
			continue
		var yaw: float = c.get("yaw", 0.)
		var pitch: float = c.get("pitch", 0.)
		var station: float = c.get("station", 0.)
		var steer := clampf(c.get("steer", 0.), -.59, .59)
		var brake := clampf(c.get("brake", 0.), 0., 1.)
		var position_m := Vector3(c.x, c.y, c.z)
		var pose := Transform3D(Basis(Vector3.UP, -yaw) * Basis(Vector3.RIGHT, pitch), position_m)
		if own:
			_select_car(c.get("torino", false))
			car_present = true
			_headlights.transform = pose.translated(Vector3.DOWN * .018)
			if not show_player:
				continue
		var kind: String = c.get("kind", "sedan")
		var size: Vector2 = SHAPES.get(kind, SHAPES.sedan)
		var track := Vector3(size.x, 1., size.y) if not own else Vector3(1.02, 1., .88)
		if own and _using_classic:
			track = Vector3(1.06, 1., 1.15)
		_append(
			"contact",
			pose.translated_local(Vector3.UP * .028).scaled_local(track),
			Color(opacity, 0, 0)
		)
		if not (own and _using_classic) and _registrations.has(int(c.id)):
			for mount in _registrations[int(c.id)]:
				_append("plates", pose * mount[0], Color(mount[1], mount[2], opacity, power))
		if own:
			pose.origin.y -= .018
			hero_visible = true
			_hero(pose, station, steer, brake, power)
			continue
		if not SHAPES.has(kind):
			kind = "sedan"
		var tint = c.get("tint", 0x4a5c73)
		var paint: Color = tint if tint is Color else Color.hex((int(tint) << 8) | 255)
		paint = paint.srgb_to_linear()
		paint.a = roundf(opacity * 255.) + brake * .5
		_append(kind, pose, paint)
		if power > .001 and beam_count < _traffic_beams.size() and car_present:
			var d := position_m.distance_to(_headlights.position)
			if d < 49.:
				var head := _traffic_beams[beam_count]
				beam_count += 1
				head.transform = (
					pose * Transform3D(Basis(Vector3.RIGHT, -.10), Vector3(0, .64, -2.29 * size.y))
				)
				head.light_energy = power * opacity * 7.5 * (1. - smoothstep(28., 49., d))
				head.visible = true
		if kind == "van" and _batches.has("wrap") and int(c.get("livery",0)) >= 0:
			# Match Math.imul(id,31) in the web player, including int32 rollover.
			var key := wrapi(int(c.id) * 31, -2147483648, 2147483648)
			var slot := int(c.get("livery",absi(key + 3) % 6))
			_append("wrap", pose, Color(slot, floorf(paint.a) / 255., night))
		var roll := fmod(station / .339, TAU) * (1. if c.get("against", false) else -1.)
		for side in [-1., 1.]:
			for axle in [-1.36, 1.38]:
				var rotation_y := (-steer if axle < 0. else 0.) + (PI if side < 0. else 0.)
				var local := Transform3D(
					Basis(Vector3.UP, rotation_y) * Basis(Vector3.RIGHT, roll * side),
					Vector3(side * .803 * size.x, .339, axle * size.y)
				)
				_append("wheel", pose * local, Color(0, 0, 0, paint.a))
	_headlights.visible = car_present and power > .001
	for lamp in _lamps:
		lamp.light_energy = 37. * power
	for i in range(beam_count, _traffic_beams.size()):
		_traffic_beams[i].visible = false
	player.visible = hero_visible
	for label in _batches:
		_batches[label].visible_instance_count = _counts.get(label, 0)
