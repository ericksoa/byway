extends RefCounted

## The scene's DEM is independent of the renderer and may be absent on older
## captures. A camera-relative outer mesh preserves angular height at 22 km.
const HORIZON := preload("res://horizon.gdshader")
const BANDS := 116
const SECTORS := 384
var _layers := []
var _water: ShaderMaterial


func _grid() -> ArrayMesh:
	var points := PackedVector3Array()
	var indices := PackedInt32Array()
	for band in BANDS + 1:
		var t := float(band) / BANDS
		var radius := 22000.0 * pow(t, 2.05)
		for i in SECTORS:
			var a := TAU * i / SECTORS
			points.append(Vector3(cos(a) * radius, 0.0, sin(a) * radius))
			if band > 0:
				var k := band * SECTORS + i
				var j := band * SECTORS + (i + 1) % SECTORS
				indices.append_array(
					PackedInt32Array([k - SECTORS, j - SECTORS, k, k, j - SECTORS, j])
				)
	var buffers := []
	buffers.resize(Mesh.ARRAY_MAX)
	buffers[Mesh.ARRAY_VERTEX] = points
	buffers[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, buffers)
	return mesh


# The foreground already owns the georeferenced photo. Reuse it without
# decoding a second image, and recover UV coefficients after projection.
func _match_terrain(root: Node3D, mat: ShaderMaterial) -> void:
	for node in root.get_children():
		if not node is MeshInstance3D:
			continue
		var source := node.get_active_material(0) as ShaderMaterial
		if source == null or source.resource_name not in ["terrain", "earth"]:
			continue
		if not source.get_shader_parameter("has_photo"):
			continue
		var data: Array = node.mesh.surface_get_arrays(0)
		var uv: PackedVector2Array = data[Mesh.ARRAY_TEX_UV]
		var vertices: PackedVector3Array = data[Mesh.ARRAY_VERTEX]
		if uv.size() < 2 or vertices.size() != uv.size():
			continue
		var a: Vector3 = node.transform * vertices[0]
		var b: Vector3 = node.transform * vertices[-1]
		var span := Vector2(b.x - a.x, b.z - a.z)
		if absf(span.x) < 1.0 or absf(span.y) < 1.0:
			continue
		var factor := (uv[-1] - uv[0]) / span
		var offset := uv[0] - Vector2(a.x, a.z) * factor
		mat.set_shader_parameter("photo_uv", Vector4(factor.x, factor.y, offset.x, offset.y))
		mat.set_shader_parameter("aerial", source.get_shader_parameter("aerial"))
		mat.set_shader_parameter("flip_y", source.get_shader_parameter("flip_y"))
		mat.set_shader_parameter("has_photo", true)
		return


func install(root: Node3D, scene: Dictionary, folder: String, night: float) -> void:
	var record = scene.get("horizon")
	var valid: bool = record is Dictionary and record.get("format") == "byway.horizon.v1"
	# Use the detailed land/water coverage flag when available. A negative
	# elevation alone cannot distinguish coastlines from inland depressions.
	var coastal: bool = scene.get("coastal", valid and record.get("water", false))
	var dem: ImageTexture
	if valid and FileAccess.file_exists(folder.path_join("horizon.png")):
		var source := Image.load_from_file(folder.path_join("horizon.png"))
		if source != null and source.get_size() == Vector2i(768, 768):
			dem = ImageTexture.create_from_image(source)
	if dem == null:
		if not coastal:
			return
		# A missing Terrarium tile does not remove the mapped sea surface.
		var flat := Image.create(1, 1, false, Image.FORMAT_RGB8)
		flat.fill(Color(8.0 / 255.0, 0.0, 0.0))
		dem = ImageTexture.create_from_image(flat)
		record = {"origin": [0, 0], "tile": [1, 1], "tileMetres": 30000.0}
		valid = false
	var grid := _grid()
	for water in [false, true]:
		if (water and not coastal) or (not water and not valid):
			continue
		var mat := ShaderMaterial.new()
		mat.shader = HORIZON
		mat.set_shader_parameter("elevation", dem)
		mat.set_shader_parameter("sea", water)
		if not water:
			_match_terrain(root, mat)
		mat.set_shader_parameter("night", night)
		mat.set_shader_parameter("anchor", Vector2(record.origin[0], record.origin[1]))
		mat.set_shader_parameter("tile", Vector3(record.tile[0], record.tile[1], record.tileMetres))
		var mesh := MeshInstance3D.new()
		mesh.name = "Sea surface" if water else "Distant terrain"
		mesh.mesh = grid
		mesh.material_override = mat
		mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		mesh.gi_mode = GeometryInstance3D.GI_MODE_DISABLED
		mesh.custom_aabb = AABB(Vector3(-5000, -5000, -5000), Vector3(10000, 10000, 10000))
		root.add_child(mesh)
		_layers.append(mesh)
		if water:
			_water = mat


func update(camera_position: Vector3, time_s: float) -> void:
	for layer in _layers:
		layer.global_position = camera_position
	if _water != null:
		_water.set_shader_parameter("seconds", time_s)


func set_night(amount: float) -> void:
	for layer in _layers:
		layer.material_override.set_shader_parameter("night", amount)
