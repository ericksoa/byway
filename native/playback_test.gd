extends SceneTree
## Exercise the real HUD and playback clock against two short local sections.
var drive
var readings := []


func _initialize():
	_run.call_deferred()


func _click_rate():
	var hud = drive.hud
	for down in [true, false]:
		var event := InputEventMouseButton.new()
		event.position = (hud._strip.position + Vector2(384, 27)) * hud._scale
		event.button_index = MOUSE_BUTTON_LEFT
		event.pressed = down
		root.push_input(event, true)
	readings.append(drive.hud._rate)


func _press(code):
	for down in [true, false]:
		var event := InputEventKey.new()
		event.keycode = code
		event.pressed = down
		root.push_input(event, true)


func _run():
	drive = preload("res://drive.tscn").instantiate()
	root.add_child(drive)
	while not drive.ready_to_play:
		await RenderingServer.frame_post_draw
	drive.set_process(false)
	drive._seek(0.)
	_click_rate()
	drive._process(.05)
	var advanced: float = drive.position_s
	_press(KEY_SPACE)
	_press(KEY_UP)
	readings.append(drive.hud._rate)
	drive._process(.05)
	var held: float = drive.position_s
	_click_rate()
	_click_rate()
	_click_rate()
	_click_rate()
	_press(KEY_SPACE)
	while drive.following.is_empty():
		drive._next_ready()
		await process_frame
	drive._seek(drive.scene.frames[-1].timeS - .025)
	drive._process(.05)
	readings.append(drive.hud._rate)
	_click_rate()
	var weather := {}
	if drive.storm:
		var weather_glass = drive.storm.glass
		var wind = drive.storm.rain.get_shader_parameter("wind")
		weather.driver = drive.storm.screen.visible
		weather.elapsed = weather_glass.get_shader_parameter("seconds")
		weather.wind = [wind.x, wind.y, wind.z]
		drive._camera()
		weather.chase = drive.storm.screen.visible
	print("PLAYBACK ", JSON.stringify({
		"weather": weather,
		"rates": readings, "moved": advanced, "paused": held, "section": drive.section_index,
		"remainder": drive.position_s, "seeks": drive.seek_serial
	}))
	quit()
