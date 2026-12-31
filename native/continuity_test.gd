extends SceneTree
## Headless checks for stream handoffs. Does not load the Metal player.

const Hud = preload("res://hud.gd")
const Walkers = preload("res://walkers.gd")
const Lights = preload("res://tunnel_lights.gd")


func _initialize():
	_test.call_deferred()


func _clip(index: int) -> Dictionary:
	var start := index * 300.
	return {
		"route": {
			"from": {"name": "Start"}, "to": {"name": "End"},
			"distance": 3000., "roads": [], "coordinates": [[-122., 37.], [-122., 37.027]],
		},
		"startM": start, "endM": start + 300., "center": [37., -122.],
		"frames": [
			{"timeS": 0., "distanceM": start},
			{"timeS": 27.73, "distanceM": start + 300.}
		],
		"timeOffsetS": start / 12.,
		"mapRoads": [],
		"walkers": [],
	}


func _test():
	var hud := Hud.new()
	root.add_child(hud)
	hud.setup(_clip(0), "", true)
	var elapsed := 0.
	var hidden := 0
	for i in 9:
		hud.update(27.73, "driver", false, 3.)
		hud._process(4.)
		elapsed += 27.73
		hud.set_section(_clip(i + 1), "", elapsed)
		hud.update(.02, "driver", false, 3.)
		hud._process(.01)
		if hud._opacity == 0. and is_equal_approx(hud._time, elapsed + .02) and hud._station > 300. * (i+1):
			hidden += 1

	var walkers := Walkers.new()
	root.add_child(walkers)
	var prior := _clip(0)
	var path := []
	for i in 20:
		path.append([4., 0., -i])
	prior.walkers.append({
		"id": 300300, "scale": 1., "speed": 1.2, "path": path,
		"startM": 300., "endM": 319.
	})
	walkers.setup(prior)
	walkers.update(27.73, Vector3.ZERO)
	var pose := walkers.root_pose
	# A tiled rebuild may omit this sidewalk. The resident still needs to be
	# standing on the original path when the next projection becomes active.
	var following := _clip(1)
	following.center[0] += 25. / 111320.
	walkers.setup(following)
	walkers.update(27.73, Vector3.ZERO)
	pose.origin.z += 25.
	var same_walk := walkers.residents.size() == 1 and walkers.root_pose.is_equal_approx(pose)
	walkers.setup(_clip(2))
	walkers.update(55.46, Vector3.ZERO)

	var tunnel := Node3D.new()
	root.add_child(tunnel)
	Lights.install(tunnel, {"tunnelFixtures": [
		{"at": 1530., "center": [0., 4., -30.], "forward": [0., .02, -1.], "width": 12.},
	]})
	print("CONTINUITY ", JSON.stringify({
		"hidden": hidden, "routePoints": hud._path.size(), "sampleCount": hud._times.size(),
		"walker": same_walk, "retired": walkers.residents.is_empty(),
		"fixtures": tunnel.get_child(0).get_child_count(),
	}))
	quit()
