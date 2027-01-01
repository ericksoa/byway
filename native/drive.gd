extends Node3D
## Byway's native game runs in metres with a fixed, route-relative clock.
## Each adjacent section shares its last pose with the next section's first.
const City = preload("res://scene_loader.gd")
const Horizon = preload("res://horizon.gd")
const Hud = preload("res://hud.gd")
var fleet = preload("res://fleet.gd").new()
var atmosphere = preload("res://atmosphere.gd").new()
var walkers = preload("res://walkers.gd").new()
var camera := Camera3D.new()
var hud
var active: Dictionary
var scene: Dictionary
var options: Dictionary = {}
var assets := ""
var stream := ""
var section_index := 0
var loader := Thread.new()
var following: Dictionary = {}
var reserve: Dictionary = {}
var position_s := 0.0
var stopped := false
var mode := "chase"
var film_camera
var storm
var weather_epoch := 0.0
var ready_to_play := false
var fps := 30.0
var speed := 1.0
var rate_serial := 0
var welcome_serial := 0
var welcome_banner = preload("res://welcome.gd").new()
var capture_dir := ""
var next_report := 0
var seek_serial := 0
var ask_serial := 0
var ask_enabled := false
var asked_sight = null
var asked_at := 0.
var asked_seek := 0
var sights: Array = []
var probe
var orbit := Vector2.ZERO
var dragging := false
var focus_time := -10.0
var focus_position := Vector3.ZERO
var focus_opening := false
var focus_fov := 44.
var wetness := .45
var pending_label: Label
var frame_count := 0
var render_start := 0
var last_frame_us := 0
var frame_deltas := PackedInt64Array()
var stations := PackedFloat64Array()
var section_elapsed := 0.0
var solar_hour := 16.45
var clock_rate := 0.0


func _ready():
	for arg in OS.get_cmdline_user_args():
		var values = arg.trim_prefix("--").split("=", true, 1)
		options[values[0]] = values[1] if values.size() > 1 else true
	var folder: String = options.get(
		"scene", ProjectSettings.globalize_path("res://../.cache/native")
	)
	stream = options.get("stream", "")
	if not FileAccess.file_exists(folder.path_join("scene.json")):
		_fail("Use npm run native to prepare a drive or specify --scene=/absolute/path")
		return
	var api = RenderingServer.get_current_rendering_driver_name()
	print(
		"BYWAY renderer: ",
		RenderingServer.get_current_rendering_method(),
		" / ",
		api,
		" / ",
		RenderingServer.get_video_adapter_name(),
		" / ",
		RenderingServer.get_video_adapter_api_version()
	)
	if OS.get_name() == "macOS" and api != "metal":
		_fail("Byway needs --rendering-driver metal for this macOS project")
		return
	assets = ProjectSettings.globalize_path("res://").path_join("../public").simplify_path()
	solar_hour = float(options.get("hour", 16.45))
	clock_rate = clampf(float(options.get("cycle", 0)), 0., 720.)
	var size = Vector2i(int(options.get("width", 1600)), int(options.get("height", 900)))
	get_window().content_scale_size = size
	get_window().size = size
	get_viewport().use_taa = true
	get_viewport().use_debanding = true
	camera.near = .16
	camera.far = 5200.
	add_child(camera)
	camera.current = true
	mode = options.get("camera", "chase")
	speed = clampf(float(options.get("rate", 1.)), .25, 3.)
	capture_dir = options.get("output", "")
	wetness = clampf(float(options.get("damp", .45)), 0, 1)
	if capture_dir:
		DirAccess.make_dir_recursive_absolute(capture_dir)
	else:
		pending_label = Label.new()
		pending_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		pending_label.set_anchors_and_offsets_preset(Control.PRESET_CENTER_TOP)
		pending_label.position.y = 24
		pending_label.add_theme_font_size_override("font_size", 18)
		pending_label.add_theme_color_override("font_shadow_color", Color.BLACK)
		add_child(pending_label)
	var initial = _read_scene(folder)
	if initial.is_empty():
		_fail("Invalid drive scene")
		return
	if options.get("weather", "") == "ice":
		RenderingServer.global_shader_parameter_set("byway_ice", 1.)
		atmosphere.ice = true
		fleet.ice_storm = true
		wetness = 1.
		weather_epoch = float(options.get("weather-time", 0))
		storm = preload("res://ice_storm.gd").new()
		storm.install(self, options.has("stuck-wipers"))
	atmosphere.install(self, initial.center[0], solar_hour, not options.has("fast"))
	add_child(walkers)
	add_child(fleet)
	add_child(welcome_banner)
	if not fleet.setup(assets):
		_fail("Player model could not be loaded")
		return
	var first = _build_section(folder, initial)
	if first.is_empty():
		_fail("Could not build the first section")
		return
	_enter_section(first)
	position_s = clampf(float(options.get("at", 0)), 0., scene.frames[-1].timeS)
	_pose(position_s)
	print(
		"BYWAY ready: ",
		scene.get("city", "Road connection"),
		"; ",
		scene.meshes.size(),
		" batches, ",
		scene.frames.size(),
		" poses"
	)
	if options.has("hud-still"):
		for i in 36:
			await RenderingServer.frame_post_draw
		var frame = get_viewport().get_texture().get_image()
		get_tree().quit(0 if frame.save_jpg(options["hud-still"], .97) == OK else 1)
	elif capture_dir:
		_capture()
	else:
		for i in 12:
			_next_ready()
			await RenderingServer.frame_post_draw
		ready_to_play = true
		render_start = Time.get_ticks_usec()
		last_frame_us = render_start


func _fail(reason: String):
	push_error(reason)
	print("BYWAY_STATUS " + JSON.stringify({"state": "error", "message": reason}))
	get_tree().quit(1)


func _read_scene(folder: String) -> Dictionary:
	var text = FileAccess.get_file_as_string(folder.path_join("scene.json"))
	var chunk = JSON.parse_string(text)
	if (
		not chunk is Dictionary
		or chunk.get("schema", "") != "byway.native.v1"
		or chunk.frames.size() < 2
	):
		return {}
	return chunk


func _build_section(folder: String, chunk: Dictionary) -> Dictionary:
	if chunk.is_empty():
		return {}
	var root := Node3D.new()
	var city = City.new()
	if not city.install(root, chunk, folder, assets, atmosphere.night, wetness):
		root.free()
		return {}
	preload("res://tunnel_lights.gd").install(root, chunk)
	var horizon = Horizon.new()
	horizon.install(root, chunk, folder, atmosphere.night)
	return {"data": chunk, "root": root, "city": city, "horizon": horizon}


func _prepare_section(folder: String) -> Dictionary:
	return _build_section(folder, _read_scene(folder))


func _enter_section(section: Dictionary):
	if not active.is_empty():
		section_elapsed += scene.frames[-1].timeS
		remove_child(active.root)
		active.root.queue_free()
		section_index += 1
	active = section
	scene = section.data
	fleet.set_plates(scene.get("plates", {}), active.city)
	probe = null
	camera.compositor = null
	sights = []
	if stream and not scene.get("sightTargets", []).is_empty():
		probe = preload("res://sights.gd").new()
		probe.install(camera, scene.sightTargets)
	add_child(section.root)
	walkers.setup(scene)
	fps = scene.fps
	focus_time = -10.0
	if section_index == 0 and options.has("landmark"):
		var at = float(options.get("at", 0))
		var origin = _vec(
			scene.frames[clampi(roundi(at * scene.fps), 0, scene.frames.size() - 1)].position
		)
		if not _sight(origin, at, options.landmark):
			_fail("The requested landmark is unavailable from this camera.")
			return
	elif section_index == 0 and mode == "driver" and scene.get("openingView") and not options.has("at"):
		focus_position = _vec(scene.openingView.position)
		focus_fov = clampf(scene.openingView.fov, 14., 60.)
		focus_time = 0.
		focus_opening = true
	stations.clear()
	for pose in scene.frames:
		stations.append(pose.distanceM)
	position_s = 0
	if not capture_dir and not options.has("no-hud"):
		if hud:
			hud.set_section(scene, assets, section_elapsed)
		else:
			hud = Hud.new()
			add_child(hud)
			hud.setup(scene, assets, not stream.is_empty())
			hud.ask.connect(_ask)
			hud.toggle_pause.connect(_pause)
			hud.toggle_camera.connect(_camera)
			hud.cycle_rate.connect(_cycle_rate)
			hud.exit_drive.connect(_exit_drive)
			hud.seek_seconds.connect(_seek)
			pending_label.move_to_front()
		_update_badge()
	print(
		"BYWAY_SECTION ",
		section_index,
		" ",
		scene.frames[0].distanceM,
		" ",
		scene.frames[-1].distanceM
	)


func _vec(p) -> Vector3:
	return Vector3(p[0], p[1], p[2])


func _rot(q) -> Quaternion:
	return Quaternion(q[0], q[1], q[2], q[3]).normalized()


func _traffic(a: Array, b: Array, f: float) -> Array:
	if f < .00001:
		return a
	var by_id = {}
	for car in b:
		by_id[car.id] = car
	var list = []
	for car in a:
		var final = by_id.get(car.id)
		if final == null:
			list.append(car)
			continue
		var pose = car.duplicate()
		for field in ["x", "y", "z", "pitch", "steer", "brake", "station", "opacity"]:
			pose[field] = lerpf(car[field], final[field], f)
		pose.yaw = lerp_angle(car.yaw, final.yaw, f)
		list.append(pose)
	return list


# Use the actual exported mesh bounds in the current map projection.
# An optional opening shot begins on the requested sight. A live glance
# eases both ways and is cancelled by a camera change or manual drag.
func _sight(origin: Vector3, t: float, requested: String = "") -> bool:
	var best = 175.0
	var found = false
	for node in active.root.get_children():
		if not node is MeshInstance3D or not node.has_meta("landmark"):
			continue
		if requested and node.get_meta("landmark") != requested:
			continue
		var box = node.get_aabb()
		if box.size.y < 5.:
			continue
		var target = node.transform * box.get_center()
		var distance = origin.distance_to(target)
		if distance >= best or distance < 5.:
			continue
		best = distance
		focus_position = target
		found = true
	if found:
		focus_time = t
		focus_fov = 44.
		focus_opening = not requested.is_empty()
	return found


func _pose(t: float):
	active.city.update_signals(t)
	var elapsed = section_elapsed + t
	var hour = fposmod(solar_hour + elapsed * clock_rate / 3600., 24.)
	if atmosphere.set_hour(scene.center[0], hour) or t == 0.:
		active.horizon.set_night(atmosphere.night)
		active.city.set_night(atmosphere.night)
	var f = clampf(t * fps, 0., scene.frames.size() - 1.)
	var i = mini(int(f), scene.frames.size() - 2)
	var s = scene.frames[i]
	var b = scene.frames[i + 1]
	var alpha = f - i
	var center = _vec(s.position).lerp(_vec(b.position), alpha)
	var orient = _rot(s.quaternion).slerp(_rot(b.quaternion), alpha)
	var forward = orient * Vector3.FORWARD
	walkers.update(elapsed, center)
	fleet.update(_traffic(s.cars, b.cars, alpha), maxf(.69, atmosphere.night) if storm else atmosphere.night, mode != "driver")
	if mode == "chase":
		var behind = 6.82 * cos(orbit.x)
		var aim = lerpf(s.distanceM, b.distanceM, alpha) - behind
		var k = clampi(stations.bsearch(aim) - 1, 0, stations.size() - 2)
		var weight = clampf(inverse_lerp(stations[k], stations[k + 1], aim), 0., 1.)
		var previous = _vec(scene.frames[k].position).lerp(
			_vec(scene.frames[k + 1].position), weight
		)
		var pad = maxf(0., stations[0] - aim)
		# Sample the previous metres in the same local coordinate frame
		# when a section begins part way around a bend.
		if pad > 0 and scene.has("approach") and scene.approach.size() > 1:
			var history = scene.approach
			var past = clampf(history.size() - 1 - pad / .25, 0., history.size() - 1.)
			var m = mini(int(past), history.size() - 2)
			previous = _vec(history[m]).lerp(_vec(history[m + 1]), past - m)
			pad = maxf(0., pad - .25 * (history.size() - 1))
		var lateral = (orient * Vector3.RIGHT) * sin(orbit.x) * 6.82
		var p = previous - forward * pad + Vector3.UP * (.69 + orbit.y) + lateral
		camera.position = p
		camera.look_at(center - Vector3.UP * .90)
		camera.rotation.x += .112
		camera.fov = 53.
	else:
		camera.position = center
		camera.quaternion = (
			orient * Quaternion(Vector3.UP, orbit.x) * Quaternion(Vector3.RIGHT, -orbit.y * .18)
		)
		camera.fov = scene.fov
		var age = t - focus_time
		if age >= 0 and age < 6.:
			var blend = 1. - smoothstep(1.7, 6., age)
			if not focus_opening:
				blend *= smoothstep(0., 1.45, age)
			var delta = focus_position - center
			if Vector2(delta.x, delta.z).length() > 2.:
				var target = Basis.looking_at(delta, Vector3.UP).get_rotation_quaternion()
				# Keep the horizon level on the return from a side view.
				var aim = camera.quaternion.slerp(target, blend)
				camera.quaternion = (
					Basis.looking_at(aim * Vector3.FORWARD, Vector3.UP).get_rotation_quaternion()
				)
				camera.fov = lerpf(camera.fov, focus_fov, blend)
	atmosphere.refresh(center)
	if film_camera:
		film_camera.place(camera, fleet.player.global_transform, t)
	if storm:
		var velocity := (_vec(b.position) - _vec(s.position)) * fps
		storm.update(
			camera, elapsed + weather_epoch, velocity, mode == "driver", atmosphere.night,
			s.get("tunnel", false)
		)
	active.horizon.update(camera.global_position, elapsed)
	if active.city.leaves:
		active.city.leaves.update(elapsed)
	if hud:
		hud.reveal_classic(fleet.player.name == "GranTorino1974")
		hud.update(t, mode, stopped, speed)


func _update_badge() -> void:
	if stream.is_empty():
		return
	var path := stream.path_join("roadlore.json")
	if FileAccess.file_exists(path):
		var badge = JSON.parse_string(FileAccess.get_file_as_string(path))
		if badge is Dictionary:
			# A planner command applies exactly once. Later badge updates and
			# section changes must preserve the driver's local speed choice.
			if int(badge.get("rateSerial", 0)) > rate_serial:
				rate_serial = int(badge.rateSerial)
				_set_rate(float(badge.rate))
			var arrival = badge.get("welcome")
			if arrival is Dictionary and int(arrival.serial) > welcome_serial:
				welcome_serial = int(arrival.serial)
				if int(arrival.seekSerial) == seek_serial:
					welcome_banner.welcome(arrival.kind, arrival.name, arrival.country, arrival.get("art", {}))
			ask_enabled = badge.has("answerTitle")
			if hud:
				hud.set_badge(badge.get("speaker", ""), ask_enabled, badge.get("answerTitle", ""))
				# The flag and its moving artwork have priority over the local guide.
				hud.set_area(badge.get("area"), welcome_banner.is_processing())
			return
	if hud:
		hud.set_area(null, false)


func _ask():
	if not ask_enabled or not ready_to_play:
		return
	# Preserve the displayed subject while the browser polls and we drive on.
	ask_serial += 1
	asked_at = _distance_m()
	asked_seek = seek_serial
	var visible: Array = probe.visible(camera) if probe else []
	asked_sight = null if visible.is_empty() else visible[0]
	next_report = 0


func _next_ready():
	if stream.is_empty() or scene.frames[-1].distanceM >= scene.route.distance - .05:
		return
	if loader.is_started():
		if not loader.is_alive():
			var loaded = loader.wait_to_finish()
			if loaded.is_empty():
				_fail("Failed to prepare the next road section")
			elif following.is_empty():
				following = loaded
			else:
				reserve = loaded
		return
	if not reserve.is_empty():
		return
	# Hold one more ready-to-render scene at fast playback. The larger
	# on-disk reserve is deliberately never decoded all at once.
	var ahead := 1
	if not following.is_empty():
		if speed < 1.5 or following.data.frames[-1].distanceM >= scene.route.distance - .05:
			return
		ahead = 2
	var folder := stream.path_join(str(section_index + ahead))
	if FileAccess.file_exists(folder.path_join("READY")):
		if loader.start(_prepare_section.bind(folder), Thread.PRIORITY_NORMAL) != OK:
			_fail("Cannot start scene loading")


func _process(delta):
	if not ready_to_play:
		return
	_next_ready()
	if not dragging and not stopped:
		orbit = orbit.lerp(Vector2.ZERO, 1. - exp(-4. * delta))
	var previous = position_s
	var advance := 0.
	if not stopped:
		advance = minf(delta, .1) * speed
		position_s = minf(scene.frames[-1].timeS, previous + advance)
	var buffering = false
	if position_s >= scene.frames[-1].timeS and not stopped:
		if not following.is_empty():
			# Carry the remainder of this frame across a ready boundary.
			# Never jump forward to catch up on time spent buffering.
			var remainder := maxf(0., previous + advance - position_s)
			_enter_section(following)
			following = reserve
			reserve = {}
			position_s = minf(remainder, scene.frames[-1].timeS)
			next_report = 0
		elif stream and scene.frames[-1].distanceM < scene.route.distance - .05:
			if FileAccess.file_exists(stream.path_join("error.txt")) and not FileAccess.file_exists(
				stream.path_join(str(section_index + 1)).path_join("READY")
			):
				_fail("The next section was unavailable")
				return
			buffering = true
		else:
			stopped = true
			_report("done")
			if stream:
				_exit_drive()
				return
	if pending_label:
		pending_label.text = (
			"Loading the next stretch…"
			if buffering
			else ("Destination reached" if stopped and position_s >= scene.frames[-1].timeS else "")
		)
	if previous != position_s or not stopped:
		_pose(position_s)
	frame_count += 1
	var now = Time.get_ticks_msec()
	if now >= next_report:
		_update_badge()
		_report("buffering" if buffering else "driving")
		next_report = now + 200
	if options.has("benchmark"):
		var now_us = Time.get_ticks_usec()
		frame_deltas.append(now_us - last_frame_us)
		last_frame_us = now_us
		if frame_count >= int(options.benchmark):
			frame_deltas.sort()
			print(
				"BYWAY_BENCH ",
				frame_count,
				" frames, ",
				1000000. * frame_count / maxi(1, now_us - render_start),
				" fps, p95 ",
				frame_deltas[int(.95 * (frame_count - 1))] / 1000.,
				" ms, worst ",
				frame_deltas[-1] / 1000.,
				" ms, at ",
				position_s,
				" seconds, paused ",
				stopped,
				", buffering ",
				buffering
			)
			_exit_drive()


func _distance_m() -> float:
	var f = position_s * fps
	var k = clampi(int(f), 0, stations.size() - 2)
	return lerpf(stations[k], stations[k + 1], clampf(f - k, 0., 1.))


func _report(state: String):
	if not stream:
		return
	sights = probe.visible(camera) if probe else []
	if hud:
		hud.set_target("" if sights.is_empty() else sights[0].name)
	var distance := _distance_m()
	print(
		(
			"BYWAY_STATUS "
			+ JSON.stringify(
				{
					"state": state,
					"paused": stopped,
					"distanceM": distance,
					"rate": speed,
					"rateSerial": rate_serial,
					"seekSerial": seek_serial,
					"sights": sights,
					"askSerial": ask_serial,
					"askedSight": asked_sight,
					"askedAt": asked_at,
					"askedSeek": asked_seek,
					"index": section_index
				}
			)
		)
	)


func _exit_drive():
	get_tree().quit()


func _exit_tree():
	if loader.is_started():
		var pending = loader.wait_to_finish()
		if not pending.is_empty():
			pending.root.free()
	if not following.is_empty():
		following.root.free()
	if not reserve.is_empty():
		reserve.root.free()


func _set_rate(value: float):
	speed = clampf(value, .25, 3.)
	if hud:
		hud.update(position_s, mode, stopped, speed)
	next_report = 0


func _cycle_rate():
	for choice in [.5, 1., 2., 3.]:
		if choice > speed:
			_set_rate(choice)
			return
	_set_rate(.5)


func _seek(t: float):
	seek_serial += 1
	welcome_banner.dismiss()
	position_s = clampf(t, 0., scene.frames[-1].timeS)
	_pose(position_s)


func _pause():
	if stopped and stream.is_empty() and position_s >= scene.frames[-1].timeS:
		position_s = 0
	stopped = not stopped
	_pose(position_s)


func _camera():
	focus_time = -10.0
	mode = "driver" if mode == "chase" else "chase"
	orbit = Vector2.ZERO
	_pose(position_s)


func _unhandled_input(event):
	if not ready_to_play:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		dragging = event.pressed
	if event is InputEventMouseMotion and dragging:
		focus_time = -10.
		var limit = 1.85 if mode == "driver" else .39
		orbit.x = clampf(orbit.x - event.relative.x * .005, -limit, limit)
		orbit.y = clampf(orbit.y + event.relative.y * .006, -.56, 1.8)
		_pose(position_s)


func _unhandled_key_input(event):
	if not ready_to_play or not event.pressed or event.echo:
		return
	match event.keycode:
		KEY_ESCAPE:
			_exit_drive()
		KEY_SPACE:
			_pause()
		KEY_C:
			_camera()
		KEY_Q:
			if not event.is_command_or_control_pressed() and not event.alt_pressed:
				_ask()
		KEY_G:
			if hud and not event.is_command_or_control_pressed() and not event.alt_pressed:
				hud.toggle_area()
		KEY_RIGHT:
			_seek(position_s + 2.)
		KEY_LEFT:
			_seek(position_s - 2.)
		KEY_UP:
			_set_rate(speed + .25)
		KEY_DOWN:
			_set_rate(speed - .25)
		KEY_L:
			if mode == "driver" and _sight(camera.position, position_s):
				orbit = Vector2.ZERO
				if stopped:
					focus_time -= 1.5
				_pose(position_s)
		KEY_R:
			focus_time = -10.
			orbit = Vector2.ZERO
			_pose(position_s)


func _capture():
	# A local encoder can receive raw rendered frames over loopback. Blocking
	# writes keep the simulation clock independent of hardware throughput.
	var encoder: StreamPeerTCP
	if options.has("encoder-port"):
		encoder = StreamPeerTCP.new()
		if encoder.connect_to_host("127.0.0.1", int(options["encoder-port"])) != OK:
			_fail("Could not open movie encoder")
			return
		for attempt in 180:
			encoder.poll()
			if encoder.get_status() == StreamPeerTCP.STATUS_CONNECTED:
				break
			await get_tree().process_frame
		if encoder.get_status() != StreamPeerTCP.STATUS_CONNECTED:
			_fail("Local movie encoder unavailable")
			return
	var sample_times = options.get("stills", "").split(",", false)
	var total = int(options.get("frames", scene.frames.size() - 1))
	if options.has("tracking"):
		film_camera = preload("res://film_camera.gd").new()
		if mode != "chase" or not film_camera.setup(options, fps, total):
			_fail("Supply a chase camera and two valid tracking positions.")
			return
	if sample_times.size():
		total = sample_times.size()
	var warmup = int(options.get("warmup", 28))
	var begin = Time.get_ticks_msec()
	for i in total:
		var t = float(sample_times[i]) if sample_times.size() else position_s + i / fps
		if options.has("fit"):
			var moving = maxi(1, total - int(options.get("hold", 0)))
			t = scene.frames[-1].timeS * minf(1., float(i) / moving)
		_pose(t)
		if options.has("lift"):
			camera.position += Vector3.UP * float(options.lift)
			camera.rotation.x -= float(options.get("tilt", 0))
		if options.has("fov"):
			camera.fov = float(options.fov)
		if not i or sample_times.size():
			for j in warmup:
				await RenderingServer.frame_post_draw
			if i == 0:
				begin = Time.get_ticks_msec()
		await RenderingServer.frame_post_draw
		var frame = get_viewport().get_texture().get_image()
		if encoder:
			if frame.get_format() != Image.FORMAT_RGBA8:
				frame.convert(Image.FORMAT_RGBA8)
			if encoder.put_data(frame.get_data()) != OK:
				_fail("Encoder disconnected")
				return
		elif frame.save_jpg(capture_dir.path_join("%06d.jpg" % i), .97) != OK:
			get_tree().quit(1)
			return
		if i % 30 == 0:
			print("BYWAY frame ", i, " at ", t, " size ", frame.get_size())
	print("BYWAY wrote ", total, " frames in ", (Time.get_ticks_msec() - begin) / 1000.0, " s")
	get_tree().quit()
