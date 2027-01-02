extends RefCounted

const Pavement = preload("res://pavement.gd")
const SURFACE = preload("res://material.gdshader")
const GLASS = preload("res://glass.gdshader")

# Only immutable texture data is shared across districts. Materials, transforms
# and shader parameters still belong to the individual section.
const POOL_LIMIT := 512
static var _pool := {}
static var _pool_lock := Mutex.new()
var _texture_ids: Dictionary = {}
var pavement := Pavement.new()
var leaves
var landscape = preload("res://landscape.gd").new()
var cached := {}
var mats := {}
var data: PackedByteArray
var folder: String
var public_root: String
var night: float
var _root: Node3D
var _forecourt: Array[SpotLight3D] = []
var _lamp_layer = preload("res://street_lamps.gd").new()
var _glass: Array[ShaderMaterial] = []
var _towers: Array[ShaderMaterial] = []
var _lamps: Dictionary = {}
var _signs: Dictionary = {}
var _traffic_lights: Array = []


func update_signals(t: float) -> void:
	# Times are in local playback seconds. Pausing, seeking and changing the
	# playback rate affect the driver and both signal heads together.
	for lamp in _traffic_lights:
		var phase: Dictionary = lamp.phase
		var aspect := 2
		if t >= phase.amber and t < phase.green:
			aspect = 1 if t < phase.red else 0
		if lamp.aspect == aspect:
			continue
		lamp.aspect = aspect
		var tint: Color = [Color("ff2014"), Color("ffad0b"), Color("3cffbd")][aspect].srgb_to_linear()
		var rgb := Vector3(tint.r, tint.g, tint.b)
		lamp.mesh.position.y = lamp.base_y + (2 - aspect) * .4
		lamp.mat.set_shader_parameter("tint", rgb)
		lamp.mat.set_shader_parameter("emit", rgb * 1.2)


# A fixture is one indexed quad in district coordinates. Use one light
# per fixture, aiming down at the pump apron. Distance culling keeps the
# next two blocks from spending the active street's lighting budget.
func _pump_lights(root: Node3D, item: Dictionary):
	var points = _v3(item.position)
	var order = _bytes(item.index).to_int32_array()
	for i in range(0, order.size() - 5, 6):
		var light=SpotLight3D.new()
		light.position=(points[order[i]]+points[order[i+1]])*.5+Vector3.DOWN*.08
		light.rotation.x=-PI/2
		light.spot_range=10.
		light.spot_angle=62.
		light.spot_attenuation=2.1
		light.light_specular=.72
		light.light_volumetric_fog_energy=.24
		light.light_color=Color("fff1d8")
		light.distance_fade_enabled=true
		light.distance_fade_begin=100.
		light.distance_fade_length=52.
		light.light_energy=21.*night
		light.visible=night>.01
		_forecourt.append(light)
		root.add_child(light)

func set_night(amount: float) -> void:
	var next = clampf(amount, 0.0, 1.0)
	if is_equal_approx(next, night):
		return
	night = next
	for mat in _towers:
		mat.set_shader_parameter("night", night)
	for lamp in _forecourt:
		lamp.visible=night>.01
		lamp.light_energy=21.*night
	for mat in _glass:
		mat.set_shader_parameter("darkness", night)
	for mat in _lamps:
		mat.set_shader_parameter("emit", _lamps[mat] * night)
	for mat in _signs:
		mat.set_shader_parameter("emit", _signs[mat] * (.12 + night * .88))
	_lamp_layer.set_night(_root, night)
	landscape.set_night(night)


# Never hold the lock during file access, decoding or GPU resource creation.
# A concurrent publisher can win the race, in which case use its texture.
static func _pooled(key: String, candidate: ImageTexture = null) -> ImageTexture:
	if key.is_empty():
		return candidate
	_pool_lock.lock()
	var entry: WeakRef = _pool.get(key)
	var texture: ImageTexture = entry.get_ref() if entry else null
	if entry:
		_pool.erase(key)
	if not texture:
		texture = candidate
	if texture:
		if _pool.size() >= POOL_LIMIT:
			_pool.erase(_pool.keys()[0])
		_pool[key] = weakref(texture)
	_pool_lock.unlock()
	return texture


static func _shared_image(
	path: String, decode: Callable, profile: String = "", digest = null
) -> ImageTexture:
	# Exported files reuse ordinal names for different images. Older exports
	# and the public scan library lack a manifest, so hash the bytes locally.
	if not (digest is String and digest.length() == 64 and digest.is_valid_hex_number()):
		digest = FileAccess.get_sha256(path)
	# Some scans use renormalized mipmaps or alpha bleeding. Never substitute
	# a texture decoded with a different treatment of the same source bytes.
	var key: String = profile + digest if digest else ""
	var shared := _pooled(key)
	return shared if shared else _pooled(key, decode.call())


static func _decode_surface(path: String) -> ImageTexture:
	var image := Image.load_from_file(path)
	if image == null or image.is_empty():
		push_error("Cannot load surface " + path)
		return null
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)


func _texture(path: String, digest = null) -> Texture2D:
	if not cached.has(path):
		cached[path] = _shared_image(path, _decode_surface.bind(path), "", digest)
	return cached[path]


func _image(record) -> Texture2D:
	var path: String = record.path
	if path.get_file() != path.trim_prefix("textures/") or not path.begins_with("textures/"):
		push_error("Unexpected texture path")
		return null
	return _texture(folder.path_join(path), _texture_ids.get(path))


func _rgb(a: Array) -> Vector3:
	return Vector3(a[0], a[1], a[2])


func _material(spec: Dictionary, item: Dictionary) -> Material:
	var role: String = spec.name
	if role == "solid" and item.layer == "road":
		return pavement.material("curb")
	if role == "asphalt" or role == "paint" or role == "concrete":
		return pavement.material(role, item.roadSection != null)
	if leaves:
		var leaf_mat = leaves.material(role)
		if leaf_mat != null:
			return leaf_mat
	if role in ["terrain", "earth", "crags"]:
		return landscape.material(
			role,
			_image(spec.map) if spec.map != null else null,
			spec.map.flipY if spec.map != null else true
		)
	var key = str(item.material)
	if mats.has(key):
		return mats[key]
	var m = ShaderMaterial.new()
	m.resource_name = role
	mats[key] = m
	# The portable mesh format keeps RGB and drops the browser's fourth
	# contact-shadow channel. Evaluate the same soft tire patch as traffic.
	if role == "parking" and spec.transparent:
		m.shader = Shader.new()
		m.shader.code = preload("res://fleet.gd").CONTACT
		m.set_shader_parameter("parked", true)
		return m
	if role == "glazing":
		_glass.append(m)
		m.shader = GLASS
		m.set_shader_parameter("rooms", _texture(public_root.path_join("architecture/rooms.webp")))
		m.set_shader_parameter("stores", _texture(public_root.path_join("surface/stores.webp")))
		m.set_shader_parameter("shops", _texture(public_root.path_join("surface/shops.webp")))
		m.set_shader_parameter("darkness", night)
		return m
	m.shader = SURFACE
	m.set_shader_parameter("tint", _rgb(spec.color))
	if role in ["lightbox","tube","forecourtLamp"]:
		m.set_shader_parameter("panel_power",{"lightbox":1.09,"tube":1.56,"forecourtLamp":3.0}[role])
		m.set_shader_parameter("night",night)
		_towers.append(m)
	if role == "transit-metal":
		m.set_shader_parameter("transit_screen", true)
		m.set_shader_parameter("night", night)
		_towers.append(m)
	if spec.get("towerStone") and spec.get("towerGlass"):
		m.set_shader_parameter("tower", true)
		m.set_shader_parameter("stone_facade", _image(spec.towerStone))
		m.set_shader_parameter("glass_facade", _image(spec.towerGlass))
		m.set_shader_parameter("night", night)
		_towers.append(m)
	var emission = _rgb(spec.emissive) * spec.emissiveIntensity
	if role == "road" and _rgb(spec.emissive).x > 0:
		_lamps[m] = _rgb(spec.emissive) * 5.
		emission = _lamps[m] * night
	if role.begins_with("store:/landmarks/") or role.begins_with("store:/geography/"):
		m.set_shader_parameter("survey_wall",role.begins_with("store:/geography/"))
		# Photographed stone and windows receive the light of the street.
		emission = _rgb(spec.emissive) * 0.027
	elif role in ["placards", "signs", "traffic-sign"] or role.begins_with("store:"):
		_signs[m] = _rgb(spec.emissive)
		emission = _signs[m] * (.12 + night * .88)
		m.set_shader_parameter("painted", true)
		if role == "traffic-sign":
			m.set_shader_parameter("sheeting", true)
	m.set_shader_parameter("emit", emission)
	m.set_shader_parameter("gloss", spec.roughness)
	m.set_shader_parameter("metal", spec.metalness)
	m.set_shader_parameter("cutout", spec.alphaTest)
	m.set_shader_parameter("glazing", role.begins_with("walls"))
	m.set_shader_parameter("scatter", role in ["terrain", "earth"])
	for fields in [
		["map", "texture_on", "base"],
		["normalMap", "relief_on", "relief"],
		["roughnessMap", "packed_on", "packed"],
		["emissiveMap", "emit_on", "emission_map"]
	]:
		var ref = spec[fields[0]]
		if ref == null:
			continue
		m.set_shader_parameter(fields[1], true)
		m.set_shader_parameter(fields[2], _image(ref))
	var tex = spec.map if spec.map != null else spec.normalMap
	if tex != null:
		m.set_shader_parameter("tiling", Vector2(tex.repeat[0], tex.repeat[1]))
		m.set_shader_parameter("shift", Vector2(tex.offset[0], tex.offset[1]))
		m.set_shader_parameter("flip_y", tex.flipY)
		m.set_shader_parameter("clamped", not tex.wrap)
	return m


func _bytes(range_pair) -> PackedByteArray:
	return data.slice(int(range_pair[0]), int(range_pair[0]) + int(range_pair[1]))


func _v3(block) -> PackedVector3Array:
	return _bytes(block).to_vector3_array()


func _v2(block) -> PackedVector2Array:
	return _bytes(block).to_vector2_array()


func _colors(block, gain: float = 1.) -> PackedColorArray:
	var rgb := _bytes(block).to_float32_array()
	var c = PackedColorArray()
	c.resize(rgb.size() / 3)
	for i in c.size():
		var j = i * 3
		c[i] = Color(rgb[j] * gain, rgb[j + 1] * gain, rgb[j + 2] * gain)
	return c


func _transform(a: PackedFloat32Array, j: int) -> Transform3D:
	return Transform3D(
		Vector3(a[j], a[j + 1], a[j + 2]),
		Vector3(a[j + 4], a[j + 5], a[j + 6]),
		Vector3(a[j + 8], a[j + 9], a[j + 10]),
		Vector3(a[j + 12], a[j + 13], a[j + 14])
	)


func _instance(item: Dictionary, spec: Dictionary) -> GeometryInstance3D:
	var mesh := ArrayMesh.new()
	var buffers = []
	buffers.resize(Mesh.ARRAY_MAX)
	buffers[Mesh.ARRAY_VERTEX] = _v3(item.position)
	buffers[Mesh.ARRAY_INDEX] = _bytes(item.index).to_int32_array()
	if item.normal != null:
		buffers[Mesh.ARRAY_NORMAL] = _v3(item.normal)
	if item.uv != null:
		buffers[Mesh.ARRAY_TEX_UV] = _v2(item.uv)
	if item.color != null and spec.vertexColors:
		buffers[Mesh.ARRAY_COLOR] = _colors(item.color, 1. / 3. if spec.name == "paint" else 1.)
	var flags = 0
	if item.roadSection != null:
		buffers[Mesh.ARRAY_CUSTOM0] = _bytes(item.roadSection).to_float32_array()
		flags = Mesh.ARRAY_CUSTOM_RGBA_FLOAT << Mesh.ARRAY_FORMAT_CUSTOM0_SHIFT
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, buffers, [], {}, flags)
	mesh.surface_set_material(0, _material(spec, item))
	var instances := _bytes(item.instances).to_float32_array()
	if instances.size() == 16 and item.instanceColors == null:
		var obj := MeshInstance3D.new()
		obj.mesh = mesh
		obj.transform = _transform(instances, 0)
		return obj
	var many := MultiMesh.new()
	many.transform_format = MultiMesh.TRANSFORM_3D
	many.use_colors = item.instanceColors != null
	many.mesh = mesh
	many.instance_count = instances.size() / 16
	var colors = PackedColorArray()
	if many.use_colors:
		colors = _colors(item.instanceColors)
	for i in many.instance_count:
		many.set_instance_transform(i, _transform(instances, 16 * i))
		if many.use_colors:
			many.set_instance_color(i, colors[i])
	var obj := MultiMeshInstance3D.new()
	obj.multimesh = many
	return obj


func install(
	root: Node3D, scene: Dictionary, dir: String, assets: String, darkness: float, wetness: float
) -> bool:
	_root = root
	folder = dir
	public_root = assets
	_texture_ids = scene.textureIds if scene.get("textureIds") is Dictionary else {}
	night = darkness
	landscape.setup(public_root, _shared_image)
	pavement.setup(public_root, _shared_image)
	pavement.set_dampness(wetness)
	if FileAccess.file_exists("res://leaves.gd"):
		leaves = load("res://leaves.gd").new()
		leaves.setup(public_root, _shared_image)
	data = FileAccess.get_file_as_bytes(dir.path_join("scene.bin"))
	if data.size() != int(scene.byteLength):
		push_error("Missing or incomplete scene.bin")
		return false
	var phases := {}
	for phase in scene.get("signalPhases", []):
		phases["traffic-light-" + str(int(phase.id))] = phase
	for item in scene.meshes:
		var spec = scene.materials[int(item.material)]
		var obj = _instance(item, spec)
		obj.name = item.name.validate_node_name()
		if phases.has(item.name):
			# Each signal gets independent uniforms, even when the exporter
			# shared its initial green material across all the intersections.
			var mat := _material(spec, item).duplicate() as ShaderMaterial
			obj.material_override = mat
			_traffic_lights.append({
				"mesh": obj, "mat": mat, "phase": phases[item.name],
				"aspect": 2, "base_y": obj.position.y
			})
		if item.layer == "landmarks" and spec.name != "Paving stone":
			obj.set_meta("landmark", item.name)
		obj.cast_shadow = (
			GeometryInstance3D.SHADOW_CASTING_SETTING_DOUBLE_SIDED
			if item.castShadow
			else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		)
		obj.gi_mode = GeometryInstance3D.GI_MODE_STATIC
		root.add_child(obj)
		if spec.name=="forecourtLamp":
			_pump_lights(root,item)
		if spec.name == "road" and _rgb(spec.emissive).x > 0:
			_lamp_layer.collect(obj, Color(_rgb(spec.emissive).x, _rgb(spec.emissive).y, _rgb(spec.emissive).z).linear_to_srgb())
	_lamp_layer.set_night(root, night)
	landscape.set_night(night)
	landscape.tree_wells(root)
	data.clear()
	return true
