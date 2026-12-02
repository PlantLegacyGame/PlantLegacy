extends Node
## Development-only end-to-end probe for the growth gesture.
##
## Unlike grow_probe.gd, which sends hand-built directions straight to the
## authority, this probe starts from the client's own seed view and runs the
## real `_inspect_node` -> HUD choice -> press/drag/release path. The first step
## arrives as a screen touch and the shoots as mouse drags, so the input wrapper
## is exercised rather than calling `_commit_aim` directly. A temporary camera
## frames the seed and supplies projected points below it (radicle) and above it
## (cotyledons), so a zero-Y or inverted aim cannot pass.

var main: Node
var camera: Camera3D
var _started := false


func _process(_delta: float) -> void:
	if _started or main == null:
		return
	_started = true
	_run()


func _run() -> void:
	await get_tree().create_timer(1.5).timeout
	var view: Node = main.plant_views.get(main.own_plant_id)
	if view == null:
		print("PL_AIM_PROBE_FAIL reason=no_plant")
		return
	camera = Camera3D.new()
	camera.fov = 70.0
	main.add_child(camera)
	camera.global_position = view.node_world_position("seed") + Vector3(0.0, 2.0, 6.0)
	camera.look_at(view.node_world_position("seed") + Vector3(0.0, 0.8, 0.0), Vector3.UP)
	camera.make_current()

	var before := int(view.node_count())
	if not await _clicks(view, "radicle", Vector3(0.0, -1.1, 0.0), true):
		return
	if int(view.node_count()) <= before:
		print("PL_AIM_PROBE_FAIL reason=radicle_not_grown")
		return
	await get_tree().create_timer(1.2).timeout
	var radicle_progress := _progress_of(view, "radicle")
	if radicle_progress <= 0.0:
		print("PL_AIM_PROBE_FAIL reason=progress_not_bound")
		return
	print("PL_AIM_PROBE_PROGRESS radicle=%.3f" % radicle_progress)

	before = int(view.node_count())
	if not await _clicks(view, "cotyledon", Vector3(2.0, 1.0, 0.0)):
		return
	if int(view.node_count()) <= before:
		print("PL_AIM_PROBE_FAIL reason=cotyledon_not_grown nodes=%d" % int(view.node_count()))
		return
	await get_tree().create_timer(1.2).timeout
	before = int(view.node_count())
	if not await _clicks(view, "cotyledon", Vector3(-2.0, 1.0, 0.0)):
		return
	if int(view.node_count()) <= before:
		print("PL_AIM_PROBE_FAIL reason=second_cotyledon_not_grown nodes=%d" % int(view.node_count()))
		return
	await get_tree().create_timer(1.2).timeout
	print("PL_AIM_PROBE_OK nodes=%d" % int(view.node_count()))


## Asks the authority for the seed menu, selects one option exactly as the HUD
## does, then presses on the seed and releases on a world-relative point through
## the real camera. With `touch`, both events are screen touches; otherwise they
## are left-button mouse events.
func _clicks(view: Node, node_type: String, offset: Vector3, touch: bool = false) -> bool:
	await main._inspect_node("seed")
	var options: Array = main.hud._options_list.get_children()
	if options.is_empty():
		print("PL_AIM_PROBE_FAIL reason=no_menu")
		return false
	main.hud._on_option_pressed(node_type)
	var start: Vector2 = camera.unproject_position(view.node_world_position("seed"))
	var target: Vector3 = view.node_world_position("seed") + offset
	var screen: Vector2 = camera.unproject_position(target)
	var viewport := main.get_viewport()
	if touch:
		var down := InputEventScreenTouch.new()
		down.index = 0
		down.position = start
		down.pressed = true
		viewport.push_input(down, true)
		await get_tree().process_frame
		var up := InputEventScreenTouch.new()
		up.index = 0
		up.position = screen
		up.pressed = false
		viewport.push_input(up, true)
	else:
		var down := InputEventMouseButton.new()
		down.button_index = MOUSE_BUTTON_LEFT
		down.button_mask = MOUSE_BUTTON_MASK_LEFT
		down.position = start
		down.pressed = true
		viewport.push_input(down, true)
		var motion := InputEventMouseMotion.new()
		motion.position = screen
		motion.relative = screen - start
		motion.button_mask = MOUSE_BUTTON_MASK_LEFT
		viewport.push_input(motion, true)
		await get_tree().process_frame
		var up := InputEventMouseButton.new()
		up.button_index = MOUSE_BUTTON_LEFT
		up.position = screen
		up.pressed = false
		viewport.push_input(up, true)
	await get_tree().create_timer(0.7).timeout
	print("PL_AIM_PROBE_STEP type=%s mode=%s screen=%s" % [node_type, "touch" if touch else "drag", str(screen)])
	return true


func _progress_of(view: Node, node_type: String) -> float:
	for id: String in view._nodes:
		var node: Dictionary = view._nodes[id]
		if String(node.type) == node_type:
			return float(node.progress)
	return 0.0
