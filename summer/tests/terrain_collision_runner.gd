extends SceneTree
## Checks that the rendered height field has a collision surface, not just a
## mesh. This is deliberately a physics check: a ray must hit the same ground at
## the same height the authority uses, and the old static floor must be gone.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/terrain_collision_runner.gd

const Terrain = preload("res://network/terrain.gd")
const TerrainView = preload("res://client/terrain_view.gd")

var failures: Array[String] = []


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var view := TerrainView.new()
	root.add_child(view)
	await process_frame
	await physics_frame

	var body := view.get_node_or_null("GroundBody") as StaticBody3D
	if body == null:
		failures.append("terrain has no GroundBody")
		_finish(view)
		return
	var space := view.get_world_3d().direct_space_state
	for point: Vector2 in [
		Vector2(-40.0, -40.0),
		Vector2(0.0, 0.0),
		Vector2(12.5, -27.5),
		Vector2(40.0, 40.0),
	]:
		var query := PhysicsRayQueryParameters3D.create(
			Vector3(point.x, 20.0, point.y),
			Vector3(point.x, -20.0, point.y)
		)
		var hit := space.intersect_ray(query)
		if hit.is_empty():
			failures.append("no collision at %s" % str(point))
			continue
		if hit.collider != body:
			failures.append("ray at %s hit %s, not the terrain" % [str(point), str(hit.collider)])
			continue
		var expected := Terrain.height_at(point.x, point.y)
		var actual: float = Vector3(hit.position).y
		if absf(actual - expected) > 0.02:
			failures.append("collision height at %s is %.3f, field is %.3f" % [str(point), actual, expected])

	# A ray is necessary but not sufficient: prove the player capsule itself
	# lands on the generated surface instead of falling through it.
	var player := CharacterBody3D.new()
	player.name = "ProbePlayer"
	var player_shape := CollisionShape3D.new()
	var capsule := CapsuleShape3D.new()
	capsule.radius = 0.35
	capsule.height = 1.8
	player_shape.shape = capsule
	player_shape.position = Vector3(0.0, 0.9, 0.0)
	player.add_child(player_shape)
	var ground := Terrain.height_at(0.0, 0.0)
	player.position = Vector3(0.0, ground + 3.0, 0.0)
	root.add_child(player)
	for _step in range(90):
		if player.is_on_floor():
			player.velocity = Vector3.ZERO
		else:
			player.velocity.y -= 9.8 / 60.0
		player.move_and_slide()
		await physics_frame
	if not player.is_on_floor() or player.global_position.y < ground - 0.25:
		failures.append("player capsule did not land on the field: y=%.3f floor=%s" % [player.global_position.y, str(player.is_on_floor())])
	player.queue_free()

	_finish(view)


func _finish(view: Node) -> void:
	view.queue_free()
	if failures.is_empty():
		print("SUMMER_TERRAIN_COLLISION_OK surface=true samples=4 player=true")
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_TERRAIN_COLLISION_FAIL %s" % message)
	quit(1)
