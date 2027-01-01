extends CanvasLayer
## One HUD per drive. Only the local street geometry and samples rotate.
signal seek_seconds(value: float)
signal toggle_pause
signal toggle_camera
signal cycle_rate
signal ask
signal exit_drive

const INK := Color("111b20eb")
const WHITE := Color("fffaf1")
const MUTED := Color("c5cfca")
const AMBER := Color("ffb453")
const EDGE := Color("ffffff37")
const R := 79.
const BAR := 558.
var _ui: Control
var _strip: Control
var _normal := SystemFont.new()
var _bold := SystemFont.new()
var _route: Dictionary
var _times := PackedFloat64Array()
var _meters := PackedFloat64Array()
var _path := PackedVector2Array()
var _stations := PackedFloat64Array()
var _streets := PackedVector2Array()
var _city_center: Array
var _duration := 0.
var _time := 0.
var _elapsed_before := 0.
var _streaming := false
var _station := 0.
var _speed := 0
var _unit := "MPH"
var _initial_unit := "MPH"
var _unit_changes: Array = []
var _paused := false
var _mode := ""
var _rate := 1.
var _hover := ""
var _seeking := false
var _idle := 0.
var _opacity := 1.
var _origin := Vector2.ZERO
var _scale := 1.
var _buttons := {}
var _mark: ImageTexture
var _speaker := ""
var _answer := ""
var _target := ""
var _classic_until := 0
var _ask_enabled := false
var _ask_rect := Rect2()
var _area_rect := Rect2()
var _area_data: Dictionary = {}
var _area_rows: Array = []
var _area_open := false
var _area_hidden := false
var _area_height := 0.


func setup(scene_data: Dictionary, public_root: String, streaming := false) -> void:
	if OS.has_feature("movie") or OS.get_cmdline_args().has("--write-movie"):
		hide()
		return
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--output="):
			hide()
			return
	layer = 50
	_ui = Control.new()
	_strip = Control.new()
	_ui.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_ui)
	_strip.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ui.add_child(_strip)
	_strip.draw.connect(_controls)
	_normal.font_names = PackedStringArray(["Helvetica Neue", "Segoe UI", "Noto Sans", "Arial"])
	_bold.font_names = _normal.font_names
	_bold.font_weight = 700
	var mark := Image.new()
	var logo := public_root.path_join("mark.svg")
	if (
		FileAccess.file_exists(logo)
		and mark.load_svg_from_string(FileAccess.get_file_as_string(logo), 2.) == OK
	):
		_mark = ImageTexture.create_from_image(mark)
	_streaming = streaming
	_ui.draw.connect(_draw_hud)
	get_viewport().size_changed.connect(_layout)
	_layout()
	set_section(scene_data, public_root, 0.)
	update(0., "chase", false, 1.)


func set_section(scene_data: Dictionary, public_root: String, elapsed_before: float) -> void:
	if not _ui:
		return
	_elapsed_before = elapsed_before
	_times.clear()
	_meters.clear()
	_streets.clear()
	var previous := _city_center
	_route = scene_data.route
	_city_center = scene_data.center if scene_data.get("center") is Array else []
	if _city_center.size() < 2:
		var first: Array = _route.coordinates[0]
		_city_center = [first[1], first[0]]
	if _city_center != previous:
		_stations.clear()
		_path.clear()
	for frame in scene_data.frames:
		_times.append(frame.timeS)
		_meters.append(frame.distanceM)
	_duration = _times[-1]
	# Legacy scenes predate the per-road unit metadata.
	var fallback := "km/h"
	if (
		str(scene_data.get("city", "")).get_slice("/", 0) in ["us", "gb"]
		or "United States" in _route.from.get("detail", "")
	):
		fallback = "mph"
	_initial_unit = "MPH" if scene_data.get("speedUnit", fallback) == "mph" else "KM/H"
	_unit_changes = scene_data.get("unitChanges", [])
	for arg in OS.get_cmdline_user_args():
		if arg == "--units=mi" or arg == "--units=km":
			_initial_unit = "MPH" if arg == "--units=mi" else "KM/H"
			_unit_changes = []
	_make_map(scene_data, public_root)


func _layout() -> void:
	var size := get_viewport().get_visible_rect().size
	_scale = minf(size.x / 1080., size.y / 720.)
	_ui.scale = Vector2.ONE * _scale
	_ui.size = size / _scale
	_origin = Vector2((_ui.size.x - BAR) * .5, _ui.size.y - 84)
	_ask_rect = Rect2(_ui.size.x - 294, 29, 264, 57)
	_place_area()
	_strip.position = _origin
	_strip.size = Vector2(BAR, 54)
	_buttons = {
		"pause": Rect2(4, 4, 52, 46),
		"seek": Rect2(107, 4, 199, 46),
		"rate": Rect2(350, 4, 68, 46),
		"camera": Rect2(422, 4, 86, 46),
		"exit": Rect2(512, 4, 43, 46)
	}
	_ui.queue_redraw()
	_strip.queue_redraw()


func _map_xy(lon: float, lat: float) -> Vector2:
	return (
		Vector2(
			wrapf(lon - _city_center[1], -180., 180.) * cos(deg_to_rad(_city_center[0])),
			_city_center[0] - lat
		)
		* 111320.
	)


func _make_map(scene_data: Dictionary, public_root: String) -> void:
	if _path.is_empty():
		# Measure stations in the same frame as trackFor. A new projection
		# changes map coordinates but never the driver's route distance.
		var total := 0.
		var prev_ll: Array = _route.coordinates[0]
		for ll in _route.coordinates:
			var east := wrapf(ll[0] - prev_ll[0], -180., 180.) * cos(deg_to_rad((ll[1] + prev_ll[1]) * .5))
			var north: float = ll[1] - prev_ll[1]
			total += sqrt(east * east + north * north)
			_path.append(_map_xy(ll[0], ll[1]))
			_stations.append(total)
			prev_ll = ll
		for i in _stations.size():
			_stations[i] *= _route.distance / maxf(.00000001, total)
	var origin := _locate(_meters[0])
	if scene_data.has("mapRoads"):
		for road in scene_data.mapRoads:
			var prev := Vector2.ZERO
			for i in road.line.size():
				var v := Vector2(road.line[i][0], road.line[i][1])
				if i:
					_add_segment(prev, v, origin)
				prev = v
		return
	# Older exports can reuse the local OpenCities data. Roads are
	# half-metre east/north pairs, after the encoded width field.
	var city := str(scene_data.get("city", "")).replace("/", "-")
	var path := public_root.path_join("cities/" + city + ".json.gz")
	if not FileAccess.file_exists(path):
		return
	var bytes := FileAccess.get_file_as_bytes(path).decompress_dynamic(
		64000000, FileAccess.COMPRESSION_GZIP
	)
	var raw = JSON.parse_string(bytes.get_string_from_utf8())
	if raw is Dictionary:
		for line in raw.get("roads", []):
			for i in range(3, line.size() - 1, 2):
				_add_segment(
					Vector2(line[i - 2], -line[i - 1]) * .5,
					Vector2(line[i], -line[i + 1]) * .5,
					origin
				)


func _add_segment(a: Vector2, b: Vector2, origin: Vector2) -> void:
	if (
		Geometry2D.get_closest_point_to_segment(origin, a, b).distance_squared_to(origin)
		< 810. * 810.
	):
		_streets.append(a)
		_streets.append(b)


func _locate(at: float) -> Vector2:
	var i := clampi(_stations.bsearch(at), 1, _stations.size() - 1)
	return _path[i - 1].lerp(
		_path[i],
		clampf((at - _stations[i - 1]) / maxf(.001, _stations[i] - _stations[i - 1]), 0., 1.)
	)


func update(t_seconds: float, mode: String, paused: bool, rate: float) -> void:
	if _times.size() < 2:
		return
	var local := clampf(t_seconds, 0., _duration)
	var elapsed := _elapsed_before + local
	if paused != _paused or mode != _mode or rate != _rate or absf(elapsed - _time) > .6:
		_idle = 0.
	_time = elapsed
	_mode = mode
	_paused = paused
	_rate = rate
	var i := clampi(_times.bsearch(local), 1, _times.size() - 1)
	var dt := maxf(.0001, _times[i] - _times[i - 1])
	_station = lerpf(_meters[i - 1], _meters[i], (local - _times[i - 1]) / dt)
	# Re-evaluate from the start on seeks in either direction.
	_unit = _initial_unit
	for change in _unit_changes:
		if change.at > _station:
			break
		_unit = "MPH" if change.speedUnit == "mph" else "KM/H"
	# Read vehicle speed from the trajectory, independent of playback rate.
	var lo := maxi(0, i - 5)
	var hi := mini(_times.size() - 1, i + 4)
	var velocity := (_meters[hi] - _meters[lo]) / maxf(.001, _times[hi] - _times[lo])
	_speed = 0 if paused else roundi(velocity * (2.236936 if _unit == "MPH" else 3.6))
	_ui.queue_redraw()
	_strip.queue_redraw()


func _process(delta: float) -> void:
	if not visible or _times.is_empty():
		return
	_idle += delta
	var next := 1. if _paused or _seeking or _hover != "" else 1. - smoothstep(2.8, 3.44, _idle)
	if next != _opacity:
		_opacity = next
		_strip.modulate.a = next
		_strip.position = _origin + Vector2(0, (1. - next) * 12.)


func _input(event: InputEvent) -> void:
	if not visible or _times.is_empty():
		return
	if event is InputEventKey and event.pressed:
		_idle = 0.
		return
	if not (event is InputEventMouseMotion or event is InputEventMouseButton):
		return
	var local: Vector2 = event.position / _scale - _strip.position
	_idle = 0.
	_hover = ""
	for action in _buttons:
		if _buttons[action].has_point(local):
			_hover = action
			break
	if _ask_enabled and _ask_rect.has_point(event.position / _scale):
		_hover = "ask"
	if _area_rect.has_point(event.position / _scale):
		_hover = "area"
	_ui.queue_redraw()
	_strip.queue_redraw()
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			match _hover:
				"pause":
					toggle_pause.emit()
				"camera":
					toggle_camera.emit()
				"rate":
					cycle_rate.emit()
				"ask":
					ask.emit()
				"area":
					toggle_area()
				"exit":
					exit_drive.emit()
				"seek":
					_seeking = true
		elif _seeking:
			_seeking = false
			get_viewport().set_input_as_handled()
	if _seeking:
		seek_seconds.emit(_duration * clampf((local.x - 113.) / 187., 0., 1.))
	if _seeking or _hover in ["ask", "area"] or Rect2(0, 0, BAR, 54).has_point(local):
		get_viewport().set_input_as_handled()


func _panel(canvas: Control, rect: Rect2, radius: int, color: Color = INK) -> void:
	var style := StyleBoxFlat.new()
	style.set_corner_radius_all(radius)
	style.bg_color = color
	style.set_border_width_all(1)
	style.border_color = EDGE
	style.shadow_size = 6
	style.shadow_color = Color(0, 0, 0, .19)
	canvas.draw_style_box(style, rect)


func _text(
	value: String,
	at: Vector2,
	height: int,
	color: Color = WHITE,
	bold: bool = false,
	center: bool = false,
	width: float = -1.
) -> void:
	var font := _bold if bold else _normal
	if center:
		at.x -= font.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1., height).x * .5
	_ui.draw_string(font, at.round(), value, HORIZONTAL_ALIGNMENT_LEFT, width, height, color)


# Clip a projected road to the compass disk, including crossings where
# both endpoints are outside of the map.
func _segment(out: PackedVector2Array, a: Vector2, b: Vector2, o: Vector2) -> void:
	var d := b - a
	var length := d.length()
	if length < .01:
		return
	d /= length
	var along := -a.dot(d)
	var h := R * R - a.length_squared() + along * along
	if h < 0.:
		return
	var left := maxf(0., along - sqrt(h))
	var right := minf(length, along + sqrt(h))
	if left >= right:
		return
	out.append(o + a + d * left)
	out.append(o + a + d * right)


func _mini(o: Vector2) -> void:
	var center := _locate(_station)
	var ahead := _locate(_station + 5.) - _locate(_station - 5.)
	var angle := ahead.angle() + PI / 2.
	var mag := .34
	_ui.draw_circle(o, R + 6., INK)
	_ui.draw_circle(o, R, Color("253137"))
	var lanes := PackedVector2Array()
	for i in range(0, _streets.size(), 2):
		_segment(lanes, (_streets[i] - center) * mag, (_streets[i + 1] - center) * mag, o)
	if lanes.size() > 0:
		_ui.draw_multiline(lanes, Color("606967"), 2., true)
	var line := PackedVector2Array()
	var history := PackedVector2Array()
	var begin := maxi(1, _stations.bsearch(_station - 320.))
	var end := mini(_path.size(), _stations.bsearch(_station + 320.) + 1)
	for i in range(begin, end):
		var a := (_path[i - 1] - center) * mag
		var b := (_path[i] - center) * mag
		if _stations[i] <= _station:
			_segment(history, a, b, o)
		elif _stations[i - 1] >= _station:
			_segment(line, a, b, o)
		else:
			_segment(history, a, Vector2.ZERO, o)
			_segment(line, Vector2.ZERO, b, o)
	if history.size() > 0:
		_ui.draw_multiline(history, INK, 7., true)
		_ui.draw_multiline(history, Color("bebbad"), 3., true)
	if line.size() > 0:
		_ui.draw_multiline(line, INK, 8., true)
		_ui.draw_multiline(line, AMBER, 4.5, true)
		for p in line:
			_ui.draw_circle(p, 2.23, AMBER)
	_ui.draw_arc(o, R + 2., 0., TAU, 96, EDGE, 1., true)
	_ui.draw_circle(o + Vector2(0, -R), 11., INK)
	_text("N", o + Vector2(0, -R + 4), 11, WHITE, true, true)
	_ui.draw_circle(o, 15., Color("112439cb"))
	var arrow := PackedVector2Array()
	for v in [Vector2(0, -12), Vector2(8, 9), Vector2(0, 5), Vector2(-8, 9)]:
		arrow.append(o + v.rotated(angle))
	_ui.draw_colored_polygon(arrow, WHITE)


func _dial(o: Vector2) -> void:
	_ui.draw_circle(o, 64., INK)
	var begin := .75 * PI
	var end := 2.25 * PI
	var u := clampf(float(_speed) / (100. if _unit == "MPH" else 160.), 0., 1.)
	_ui.draw_arc(o, 55., begin, end, 88, Color("ffffff33"), 3., true)
	if u > 0.:
		_ui.draw_arc(o, 55., begin, lerpf(begin, end, u), 88, AMBER, 4., true)
	for i in 21:
		var ray := Vector2.RIGHT.rotated(lerpf(begin, end, float(i) / 20.))
		_ui.draw_line(
			o + ray * (45. if i % 5 == 0 else 49.),
			o + ray * 51.,
			WHITE if i % 5 == 0 else MUTED,
			1.2,
			true
		)
	if _rate != 1.:
		_text(String.num(_rate, 2) + "×", o + Vector2(0, -22), 14, AMBER, true, true)
	_text(str(_speed), o + Vector2(0, 12), 42, WHITE, true, true)
	_text(_unit, o + Vector2(0, 34), 12, AMBER, true, true)


func _stamp(t: float) -> String:
	if t >= 3600.:
		return "%d:%02d:%02d" % [floori(t / 3600.), floori(t / 60.) % 60, floori(t) % 60]
	return "%d:%02d" % [floori(t / 60.), floori(t) % 60]


func _caption(value: String, x: float, h: int = 14, c: Color = WHITE) -> void:
	var w := _bold.get_string_size(value, HORIZONTAL_ALIGNMENT_LEFT, -1., h).x
	_strip.draw_string(
		_bold, Vector2(roundf(x - w * .5), 32), value, HORIZONTAL_ALIGNMENT_LEFT, -1., h, c
	)


func _controls() -> void:
	const o := Vector2.ZERO
	_panel(_strip, Rect2(o, Vector2(BAR, 54)), 27)
	var home := o + Vector2(29, 27)
	_strip.draw_circle(home, 18., WHITE if _hover == "pause" else AMBER)
	if _paused:
		_strip.draw_colored_polygon(
			PackedVector2Array(
				[home + Vector2(-4, -7), home + Vector2(8, 0), home + Vector2(-4, 7)]
			),
			INK
		)
	else:
		for x in [-4, 1]:
			_strip.draw_rect(Rect2(home + Vector2(x, -6), Vector2(3, 12)), INK)
	_caption(_stamp(_time), 82, 11 if _time >= 3600. else 15)
	var a := o + Vector2(113, 27)
	var b := a + Vector2(187, 0)
	var section := (_time - _elapsed_before) / maxf(_duration, .001)
	var progress := clampf(_station / maxf(_route.distance, .001), 0., 1.) if _streaming else section
	var scrubbing := _hover == "seek" or _seeking
	# A drive's elapsed time and distance never reset at a section boundary.
	# While dragging, also show the finer time range available for local seeks.
	if _streaming and scrubbing:
		a.y -= 6.
		b.y -= 6.
		var offset := Vector2(0., 13.)
		_strip.draw_line(a + offset, b + offset, Color("ffffff77"), 2., true)
		_strip.draw_circle(a.lerp(b, section) + offset, 5., WHITE)
	var thumb := a.lerp(b, progress)
	_strip.draw_line(a, b, Color("ffffff55"), 3., true)
	_strip.draw_line(a, thumb, AMBER, 3., true)
	_strip.draw_circle(thumb, 6. if scrubbing and not _streaming else 4., AMBER)
	var label := "%d%%" % floori(progress * 100.) if _streaming else _stamp(ceilf(_duration))
	_caption(label, 328, 14, MUTED)
	var highlighted := _hover == "rate"
	var pill := StyleBoxFlat.new()
	pill.set_corner_radius_all(14)
	pill.bg_color = AMBER if highlighted else Color("ffb45326")
	_strip.draw_style_box(pill, Rect2(352, 12, 64, 30))
	var ink := INK if highlighted else AMBER
	for x in [362, 367]:
		_strip.draw_polyline(
			PackedVector2Array([Vector2(x, 23), Vector2(x + 4, 27), Vector2(x, 31)]), ink, 1.7, true
		)
	_caption(String.num(_rate, 2) + "×", 393, 13, ink)
	var cam := AMBER if _hover == "camera" else WHITE
	_strip.draw_rect(Rect2(429, 22, 15, 11), cam, false, 1.5, true)
	_strip.draw_rect(Rect2(433, 19, 6, 3), cam)
	_strip.draw_circle(Vector2(436.5, 27.5), 2.8, cam, false, 1.3, true)
	_caption(_mode.capitalize(), 477, 14, cam)
	_strip.draw_line(o + Vector2(510, 16), o + Vector2(510, 38), EDGE, 1.)
	for s in [-1, 1]:
		_strip.draw_line(
			o + Vector2(528, 27 + 6 * s),
			o + Vector2(540, 27 - 6 * s),
			AMBER if _hover == "exit" else WHITE,
			2.,
			true
		)


func set_badge(display_name: String, can_ask: bool, answer: String) -> void:
	if not _ui or (_speaker == display_name and can_ask == _ask_enabled and answer == _answer):
		return
	_speaker = display_name
	_ask_enabled = can_ask
	_answer = answer
	_ui.queue_redraw()


# Reflow plain text only when the badge changes. Preserve the driver's
# choice when crossing a section boundary or yielding to a welcome banner.
func set_area(data, hidden: bool) -> void:
	if not _streaming or not _ui:
		return
	var next: Dictionary = data if data is Dictionary else {}
	if next == _area_data and _area_hidden == hidden:
		return
	_area_hidden = hidden
	_area_data = next
	_area_rows.clear()
	_area_height = 44.
	for field in ["title", "stats", "nearby", "source"]:
		var value = next.get(field)
		if not value is String or value.strip_edges().is_empty():
			continue
		var heading: bool = field == "title"
		var source: bool = field == "source"
		var line := TextParagraph.new()
		line.width = 300.
		line.alignment = HORIZONTAL_ALIGNMENT_LEFT
		line.break_flags = TextServer.BREAK_MANDATORY | TextServer.BREAK_WORD_BOUND | TextServer.BREAK_ADAPTIVE
		line.max_lines_visible = 3
		line.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		line.add_string(value.strip_edges(), _bold if heading else _normal, 17 if heading else (12 if source else 14))
		var color := AMBER if heading else (MUTED if source else WHITE)
		_area_rows.append({"text": line, "top": _area_height, "color": color})
		_area_height += ceilf(line.get_size().y) + 8.
	_area_height += 7.
	_place_area()


func toggle_area() -> void:
	if _area_rows.is_empty():
		return
	_area_open = not _area_open
	_place_area()


func _place_area() -> void:
	_area_rect = Rect2()
	if not _area_hidden and not _area_rows.is_empty():
		var w := 332. if _area_open else 155.
		_area_rect = Rect2(_ui.size.x - 30. - w, 98., w, _area_height if _area_open else 38.)
	_ui.queue_redraw()


func _area_guide() -> void:
	var o := _area_rect.position
	_panel(_ui, _area_rect, 16)
	var key := o + Vector2(22, 19)
	_ui.draw_circle(key, 11., WHITE if _hover == "area" else AMBER)
	_text("G", key + Vector2(0, 4), 13, INK, true, true)
	_text("Area guide", o + Vector2(43, 24), 14, WHITE, true)
	var arrow := o + Vector2(_area_rect.size.x - 20., 19.)
	var dy := 2. if _area_open else -2.
	for sign in [-1., 1.]:
		_ui.draw_line(arrow + Vector2(5. * sign, dy), arrow - Vector2(0, dy), MUTED, 1.6, true)
	if _area_open:
		for row in _area_rows:
			row.text.draw(_ui.get_canvas_item(), o + Vector2(16., row.top), row.color)


func set_target(value: String) -> void:
	if _target != value and _ui:
		_target = value
		_ui.queue_redraw()


func _ask_button() -> void:
	var o := _ask_rect.position
	var key := o + Vector2(28, 28)
	_panel(_ui, _ask_rect, 17)
	_ui.draw_circle(key, 14., WHITE if _hover == "ask" else AMBER)
	_text("Q", key + Vector2(0, 5), 15, INK, true, true)
	_text("What’s that?", o + Vector2(52, 24), 15, WHITE, true)
	var subject := "Ask about this stretch" if _target.is_empty() else _target
	_text(subject, o + Vector2(52, 43), 14, MUTED, false, false, _ask_rect.size.x - 66.)


func _speaker_badge() -> void:
	var label := "RoadLore  ·  "
	var x := 68. + _bold.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1., 14).x
	var message := _speaker
	if _answer:
		message += ("  ·  " if message else "") + _answer
	var width := minf(440., _bold.get_string_size(message, HORIZONTAL_ALIGNMENT_LEFT, -1., 14).x)
	_panel(_ui, Rect2(30, 107, x + width - 14., 32), 16)
	for i in 5:
		var bar := Vector2(45 + i * 4, 123)
		var reach := Vector2(0, [2, 5, 7, 4, 2][i])
		_ui.draw_line(bar - reach, bar + reach, AMBER, 2., true)
	_text(label, Vector2(68, 128), 14, AMBER, true)
	_text(message, Vector2(x, 128), 14, WHITE, true, false, width + 1.)


func reveal_classic(active: bool) -> void:
	if active and _classic_until == 0:
		_classic_until = Time.get_ticks_msec() + 5500
	elif not active and _classic_until > 0:
		_classic_until = -1


func _draw_hud() -> void:
	var road_name: String = _route.from.name
	for road in _route.roads:
		if road.at > _station:
			break
		road_name = road.name
	var size := _ui.size
	_mini(Vector2(115, size.y - 115))
	_dial(Vector2(size.x - 95, size.y - 95))
	var destination: String = _route.to.name
	var subtitle := "To " + destination
	if Time.get_ticks_msec() < _classic_until:
		subtitle = "1974 Ford Gran Torino" + ("   ·   C for chase" if _mode == "driver" else "")
	var w := clampf(
		(
			maxf(
				_bold.get_string_size(road_name, HORIZONTAL_ALIGNMENT_LEFT, -1., 21).x,
				_normal.get_string_size(subtitle, HORIZONTAL_ALIGNMENT_LEFT, -1., 14).x + 30.
			)
			+ 88.
		),
		222.,
		size.x * .54
	)
	_panel(_ui, Rect2(30, 29, w, 70), 17)
	if _mark:
		_ui.draw_texture_rect(_mark, Rect2(46, 47, 40, 30), false)
	_text(road_name, Vector2(99, 59), 21, WHITE, true, false, w - 83.)
	_text(subtitle, Vector2(99, 82), 14, MUTED, false, false, w - 83.)
	if _ask_enabled:
		_ask_button()
	if _speaker or _answer:
		_speaker_badge()
	if _area_rect.has_area():
		_area_guide()
