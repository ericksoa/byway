extends SceneTree
## Optional Metal regression fixture for server/native-sights.test.mjs.


func _initialize():
	_run.call_deferred()


func _box(center: Vector3) -> MeshInstance3D:
	var box := MeshInstance3D.new()
	box.mesh = BoxMesh.new()
	box.position = center
	root.add_child(box)
	return box


func _run():
	var camera := Camera3D.new()
	root.add_child(camera)
	camera.near = .16
	camera.far = 5200.
	var targets := []
	var positions := {
		"visible": Vector3(4, 2, -10),
		"blocked": Vector3(0, 0, -15),
		"outside": Vector3(-30, 0, -10),
		"behind": Vector3(0, 0, 5),
		"sky": Vector3(-4, 1, -10)
	}
	for id in positions:
		var p: Vector3 = positions[id]
		if id != "sky":
			_box(p + Vector3(0, 0, -.5))
		targets.append({
			"key": id, "name": id, "kind": "landmark", "point": [0, 0],
			"samples": [[p.x - .3, p.y, p.z], [p.x + .3, p.y, p.z]]
		})
	var blocker := _box(Vector3(0, 0, -5))
	var probe := preload("res://sights.gd").new()
	probe.install(camera, targets)
	for stage in 2:
		var timeout := Time.get_ticks_msec() + 3000
		while probe.visible(camera).size() < stage + 1 and Time.get_ticks_msec() < timeout:
			await RenderingServer.frame_post_draw
		print("SIGHTS ", JSON.stringify(probe.visible(camera)))
		blocker.hide()
	quit()
