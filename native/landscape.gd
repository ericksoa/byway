extends RefCounted

const LANDSCAPE := preload("res://landscape.gdshader")
const MAPS := {
	"pavers": "surface/concrete_pavement_02.webp",
	"paving_data": "surface/concrete_pavement_02_arm.webp",
	"paving_normal": "surface/concrete_pavement_02_nor_gl.webp",
	"litter": "surface/forest.webp",
	"grass": "vegetation/meadow.webp",
	"foothills": "vegetation/rocky_terrain_02.webp",
	"cliff": "vegetation/marble_cliff_05.webp",
	"cliff_normal": "vegetation/marble_cliff_05-normal.webp",
	"stone": "vegetation/rock_face_03.webp",
	"stone_normal": "vegetation/rock_face_03-normal.webp",
}
var _folder: String
var _surfaces := []
var _textures := {}
var _share: Callable


func setup(public_root: String, share := Callable()) -> void:
	_share = share
	if _folder != public_root:
		_folder = public_root
		_textures.clear()
	_surfaces.clear()


static func _decode(path: String, normal: bool) -> ImageTexture:
	var img := Image.load_from_file(path)
	if img == null or img.is_empty():
		push_warning("Missing landscape scan: " + path)
		return null
	img.generate_mipmaps(normal)
	return ImageTexture.create_from_image(img)


func material(role: String, aerial: Texture2D, flip_y: bool) -> Material:
	if role not in ["terrain", "earth", "crags"]:
		return null
	var mat := ShaderMaterial.new()
	mat.resource_name = role
	mat.shader = LANDSCAPE
	for key in MAPS:
		if not _textures.has(key):
			var path := _folder.path_join(MAPS[key])
			var normal: bool = key.ends_with("_normal")
			var decode := _decode.bind(path, normal)
			var profile := "normal:" if normal else ""
			_textures[key] = _share.call(path, decode, profile) if _share.is_valid() else decode.call()
		if _textures[key]:
			mat.set_shader_parameter(key, _textures[key])
	mat.set_shader_parameter("has_photo", aerial != null)
	mat.set_shader_parameter("aerial", aerial)
	mat.set_shader_parameter("flip_y", flip_y)
	mat.set_shader_parameter("country", role == "earth")
	mat.set_shader_parameter("outcrop", role == "crags")
	_surfaces.append(mat)
	return mat


# The central layer of each detailed crown is centred on the surveyed trunk.
# A sparse world-space field gives the shader an O(1) nearest-trunk lookup.
func set_night(night: float) -> void:
	for mat in _surfaces:
		mat.set_shader_parameter("daylight", 1.0 - night)


# Wells shade the underlying terrain only. Roads and sidewalks remain separate.
func tree_wells(root: Node3D) -> void:
	var points := PackedVector2Array()
	var bounds := Rect2()
	for obj in root.get_children():
		var broadleaf := str(obj.name).begins_with("broadleaf")
		if not obj is MeshInstance3D or not (broadleaf or str(obj.name).begins_with("canopies")):
			continue
		var data: Array = obj.mesh.surface_get_arrays(0)
		var uv: PackedVector2Array = data[Mesh.ARRAY_TEX_UV]
		var xyz: PackedVector3Array = data[Mesh.ARRAY_VERTEX]
		# After mesh compaction a quad shares the two vertices on the
		# diagonal. Only one triangle contains the complete bottom edge.
		var indices: PackedInt32Array = data[Mesh.ARRAY_INDEX]
		for i in range(0, indices.size() - 2, 3):
			var a := indices[i]
			var b := indices[i + 1]
			var c := indices[i + 2]
			if uv[a].y > uv[c].y:
				var swap := a
				a = c
				c = swap
			if uv[b].y > uv[c].y:
				var swap := b
				b = c
				c = swap
			if not is_equal_approx(uv[a].y, uv[b].y) or uv[c].y <= uv[a].y:
				continue
			if broadleaf:
				# The middle cell at the foot of the first projection's
				# central depth grid straddles the trunk.
				if absf(uv[a].y - .75) > .002:
					continue
				var midpoint := fposmod((uv[a].x + uv[b].x) * 2.0, 1.0)
				if absf(midpoint - .5) > .01:
					continue
			elif uv[a].y < .5 or uv[a].y >= .75:
				continue
			var p: Vector3 = obj.transform * ((xyz[a] + xyz[b]) * 0.5)
			var point := Vector2(p.x, p.z)
			if points.is_empty():
				bounds.position = point
			bounds = bounds.expand(point)
			points.append(point)
	if points.is_empty():
		return
	bounds = bounds.grow(3.0)
	var cell := maxf(1.0, maxf(bounds.size.x, bounds.size.y) / 1024.0)
	var size := Vector2i((bounds.size / cell).ceil())
	var grid := Image.create(size.x, size.y, false, Image.FORMAT_RGBAF)
	for point in points:
		var local := (point - bounds.position) / cell
		for x in range(maxi(0, int(local.x) - 3), mini(size.x, int(local.x) + 4)):
			for y in range(maxi(0, int(local.y) - 3), mini(size.y, int(local.y) + 4)):
				var hit := grid.get_pixel(x, y)
				var distance := local.distance_squared_to(Vector2(x + 0.5, y + 0.5))
				if hit.a == 0.0 or distance < hit.b:
					grid.set_pixel(x, y, Color(point.x, point.y, distance, 1.0))
	var field := ImageTexture.create_from_image(grid)
	for mat in _surfaces:
		mat.set_shader_parameter("trunks", field)
		mat.set_shader_parameter("tree_origin", bounds.position)
		mat.set_shader_parameter("tree_cell", cell)
