extends CanvasLayer
## Independent of the 300 m section HUD. All animation uses display time,
## so fast playback cannot cut a welcome short at the next road section.

const GOLD := Color("ffbd6b")
const PAPER := Color("fff9eb")
const INK := Color("11201fee")
const HEIGHTS := [62., 84., 114.]
const TITLES := [24, 33, 45]
const DURATION := [3.2, 4.0, 5.2]
const PADDING := [14., 18., 22.]

var _panel := Control.new()
var _title := SystemFont.new()
var _caption := SystemFont.new()
var _shape := StyleBoxFlat.new()
var _flag: Texture2D
var _atlas: Image
var _index: Dictionary = {}
var _folder := ""
var _place := ""
var _code := ""
var _tier := 0
var _elapsed := 0.
var _size := 0
var _margin := 0.
var _offset := 0.
var _flag_size := Vector2.ZERO
var _origin := Vector2.ZERO


func _ready() -> void:
	layer = 52
	_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_panel.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	_panel.draw.connect(_paint)
	add_child(_panel)
	_title.font_names = PackedStringArray(["Georgia", "Iowan Old Style", "Noto Serif", "Times New Roman"])
	_caption.font_names = PackedStringArray(["Helvetica Neue", "Segoe UI", "Noto Sans", "Arial"])
	_caption.font_weight = 700
	_shape.bg_color = INK
	_shape.border_color = Color("fff7d841")
	_shape.set_border_width_all(1)
	_shape.shadow_color = Color("060d1066")
	_shape.shadow_size = 9
	_shape.shadow_offset = Vector2(0, 4)
	_folder = ProjectSettings.globalize_path("res://").path_join("../public/flags").simplify_path()
	# Native SVG importers differ on compound clip paths, gradients and masks.
	# Keep the lossless raster in CPU memory and upload only the active cell.
	var path := _folder.path_join("index.json")
	if FileAccess.file_exists(path) and FileAccess.file_exists(_folder.path_join("atlas.webp")):
		var index = JSON.parse_string(FileAccess.get_file_as_string(path))
		if index is Dictionary and index.get("codes") is Array:
			_index = index
			_atlas = Image.load_from_file(_folder.path_join("atlas.webp"))
	get_viewport().size_changed.connect(_layout)
	dismiss()


func _country_flag(country: String) -> Texture2D:
	var code := country.to_lower().strip_edges().get_slice("-", 0)
	# A malformed or unsupported country should never show the previous flag.
	if code.length() != 2 or code == "xx":
		return null
	for i in 2:
		if code.unicode_at(i) < 97 or code.unicode_at(i) > 122:
			return null
	var image: Image
	if _atlas and not _atlas.is_empty():
		var slot: int = _index.codes.find(code)
		if slot >= 0:
			var columns := int(_index.columns)
			var w := int(_index.width)
			var h := int(_index.height)
			var area := Rect2i(slot % columns * w, floori(float(slot) / columns) * h, w, h)
			image = _atlas.get_region(area)
	if image == null or image.is_empty():
		var path := _folder.path_join(code + ".svg")
		if not FileAccess.file_exists(path):
			return null
		image = Image.new()
		if image.load_svg_from_string(FileAccess.get_file_as_string(path), .5) != OK:
			return null
	image.generate_mipmaps()
	return ImageTexture.create_from_image(image)


func welcome(kind: String, place: String, country: String, art: Dictionary = {}) -> void:
	var clean := place.replace("\n", " ").replace("\r", " ").strip_edges()
	if clean.is_empty():
		return
	var tier := 2 if kind in ["country", "international"] else (0 if kind == "city" else 1)
	# A national border can coincide with a provincial or city boundary.
	if _panel.visible and tier < _tier and _elapsed < DURATION[_tier] - .5:
		return
	_tier = tier
	_art = art
	_place = clean
	if country != _code:
		_code = country
		_flag = _country_flag(country)
	_elapsed = 0.
	_panel.show()
	_layout()
	_animate()
	set_process(true)


func dismiss() -> void:
	_panel.hide()
	set_process(false)


func _layout() -> void:
	if not _panel.visible:
		return
	var viewport := get_viewport().get_visible_rect().size
	var scale := minf(viewport.x / 1080., viewport.y / 720.)
	if scale <= 0.:
		return
	_panel.scale = Vector2.ONE * scale
	var height: float = HEIGHTS[_tier]
	_margin = PADDING[_tier]
	var flag_height := height - _margin * 2.
	_flag_size = Vector2(flag_height * 4. / 3., flag_height)
	_offset = _margin + (_flag_size.x + _margin * 1.6 if _flag else 4.)
	_size = TITLES[_tier]
	var max_width := minf(viewport.x / scale * .72, 740.) - _offset - _margin
	var width := _title.get_string_size(_place, HORIZONTAL_ALIGNMENT_LEFT, -1, _size).x
	while width > max_width and _size > 15:
		_size -= 1
		width = _title.get_string_size(_place, HORIZONTAL_ALIGNMENT_LEFT, -1, _size).x
	width = clampf(width, 107. + _tier * 35., max_width)
	_panel.size = Vector2(_offset + width + _margin * 1.25, height)
	_shape.set_corner_radius_all(14 + 3 * _tier)
	# Leave the road badge, narrator and Q control unobstructed.
	_origin = Vector2((viewport.x - _panel.size.x * scale) * .5, 152. * scale)
	_animate()


func _process(delta: float) -> void:
	_elapsed += delta
	if _elapsed >= DURATION[_tier]:
		dismiss()
	else:
		_animate()


func _animate() -> void:
	var enter := smoothstep(0., .32, _elapsed)
	var leave := 1. - smoothstep(DURATION[_tier] - .58, DURATION[_tier], _elapsed)
	_panel.position = (_origin - Vector2(0, _panel.scale.y * (14. * (1. - enter) + 8. * (1. - leave)))).round()
	_panel.modulate.a = enter * leave
	_panel.queue_redraw()


func _paint() -> void:
	var size := _panel.size
	_flourish(size)
	_panel.draw_style_box(_shape, Rect2(Vector2.ZERO, size))
	if _flag:
		var reveal := smoothstep(.04, .49, _elapsed)
		var rect := Rect2(Vector2(_margin, _margin), _flag_size)
		var shown := Rect2(rect.position, Vector2(rect.size.x * reveal, rect.size.y))
		if reveal > 0.:
			var source := Rect2(Vector2.ZERO, _flag.get_size() * Vector2(reveal, 1.))
			_panel.draw_texture_rect_region(_flag, shown, source)
			_panel.draw_rect(shown, Color("fff8ec59"), false, 1., true)
		var edge := _offset - .8 * _margin
		_panel.draw_line(Vector2(edge, _margin), Vector2(edge, size.y - _margin), Color("ffffff31"))
	var small := 10 + _tier * 2
	var typography := smoothstep(.08, .43, _elapsed)
	var line := _offset + 8. * (1. - typography)
	var caption := "W E L C O M E   T O"
	var baseline := _margin + small - 2.
	_panel.draw_string(_caption, Vector2(line, baseline).round(), caption,
			HORIZONTAL_ALIGNMENT_LEFT, -1, small, Color(GOLD, typography))
	var center := .5 * (size.y + small + 5.)
	var y := center + (_title.get_ascent(_size) - _title.get_descent(_size)) * .5
	_panel.draw_string(_title, Vector2(line, y).round(), _place,
			HORIZONTAL_ALIGNMENT_LEFT, size.x - line - _margin, _size, Color(PAPER, typography))
	var span := minf(68. + 12. * _tier, size.x * .26) * smoothstep(.14, .67, _elapsed)
	_panel.draw_line(Vector2(_offset, size.y - 1.), Vector2(_offset + span, size.y - 1.), GOLD, 2., true)

# The planner supplies a normalized layout. Use the very same cut-paper
# artwork and palette as the web view, with GPU-side rotation and scaling.
var _art: Dictionary = {}
var _icons: Dictionary = {}

func _cutout(id: String):
	if not _icons.has(id):
		if not id.is_valid_identifier():
			return null
		var file := _folder.path_join("art/" + id + ".svg")
		if not FileAccess.file_exists(file):
			return null
		var image := Image.new()
		if image.load_svg_from_string(FileAccess.get_file_as_string(file)) != OK:
			return null
		image.generate_mipmaps()
		_icons[id] = ImageTexture.create_from_image(image)
	return _icons[id]

func _flourish(size: Vector2):
	if _art.is_empty():
		return
	var scale := size.y / 100.
	var origin := Vector2(size.x * .5, -94. * scale)
	var span := float(_art.span)
	if span > 0:
		var cord := PackedVector2Array()
		for i in 41:
			var u := i / 20. - 1.
			cord.append(origin + Vector2((span + 23.) * u, 37.5 - 35.5 * u * u) * scale)
		_panel.draw_polyline(cord, Color("ffedb5"), scale * 2., true)
	for piece in _art.paper:
		var texture = _cutout(piece.icon)
		if not texture:
			continue
		var t := clampf((_elapsed - piece.delay) / .62, 0., 1.)
		var h := (1. - pow(1. - t, 3.) + .16 * sin(t * PI * 1.7) * (1. - t))
		var w := float(piece.size) * scale
		var rect := Rect2(-.5 * w, 0., w, w * h)
		var pos := origin + Vector2(piece.x, piece.y) * scale
		_panel.draw_set_transform(pos, deg_to_rad(piece.angle))
		_panel.draw_texture_rect(texture, Rect2(rect.position + Vector2(0, 2), rect.size), false, Color(0., 0., 0., .33 * t))
		_panel.draw_texture_rect(texture, rect, false, Color(Color(piece.color), minf(1., 5. * t)))
	_panel.draw_set_transform(Vector2.ZERO)
	for spark in _art.sparks:
		var t := float((_elapsed - spark.delay) / spark.duration)
		if t <= 0. or t >= 1.:
			continue
		var x := float(spark.side * spark.x) * (2. * t - t * t)
		var y := float(spark.y) * (4.8 * t * t - 3.95 * t)
		var base := Vector2(0 if spark.side < 0 else size.x, size.y * .42)
		var tint := Color(Color(spark.color), minf(1., minf(t * 8., 3. * (1. - t))))
		_panel.draw_set_transform(base + Vector2(x, y) * scale, deg_to_rad(spark.angle * t))
		if spark.glint:
			var radius := 11. * sin(t * PI) * scale
			var star = _cutout("glint")
			if star:
				_panel.draw_texture_rect(star, Rect2(-radius,-radius,2.*radius,2.*radius),false,tint)
		else:
			var radius := scale * (.55 + absf(cos(t * 8.)) * .58)
			_panel.draw_rect(Rect2(-2.*radius,-5.*radius,4.*radius,10.*radius),tint)
	_panel.draw_set_transform(Vector2.ZERO)
