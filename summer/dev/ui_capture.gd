extends Node
## Development-only: render the HUD once and save the frame to a PNG, so a
## windowed run can be checked without a human watching the screen.
##
## It is never part of a release: client/main.gd loads it only in a debug build
## with `PL_CAPTURE_PATH` set, and the export excludes `dev/*`.
##
## Two frames are written: the action bar, key card and aim readout together,
## then the settings sheet, which is a modal and would hide the first frame.

const InputActions = preload("res://client/input_actions.gd")

var _elapsed := 0.0
var _taken := false
var _path := ""


func _ready() -> void:
	_path = OS.get_environment("PL_CAPTURE_PATH")
	process_mode = Node.PROCESS_MODE_ALWAYS


func _process(delta: float) -> void:
	if _taken or _path.is_empty():
		return
	_elapsed += delta
	if _elapsed < 2.0:
		return
	_taken = true
	var main := get_parent()
	var hud: Control = main.get("hud")
	if hud == null:
		print("PL_UI_CAPTURE FAIL reason=no_hud")
		get_tree().quit(1)
		return
	# The seed sheet is modal and would sit over everything being checked.
	var sow: Control = main.get("sow_panel")
	if sow != null:
		sow.visible = false
	hud.visible = true
	hud.aiming = true
	hud.selected_parent = "stem_1"
	hud.selected_type = "leaf"
	hud.toggle_hints(true)
	hud.set_aim_preview("leaf · sideways · release to grow")
	await get_tree().process_frame
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var first := await _save(_path)
	print("PL_UI_CAPTURE %s path=%s hints=%s aim=%s grow_button=%s hints_rows=%d" % [
		"OK" if first else "FAIL",
		_path,
		str(hud.hints_visible),
		hud.aim_preview_text,
		hud.grow_badge_text(),
		hud.hint_row_count(),
	])

	# Second frame: the settings sheet on top of the same HUD.
	var settings: Control = main.get("settings")
	if settings != null:
		hud.toggle_hints(false)
		settings.set_open(true)
		await get_tree().process_frame
		await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var settings_path := _path.replace(".png", "-settings.png")
		var second := await _save(settings_path)
		print("PL_UI_CAPTURE_SETTINGS %s path=%s rebind_rows=%d" % [
			"OK" if second else "FAIL", settings_path, settings.row_count(),
		])
	# Third frame: rebind Grow to J. The bar and the card are built once, so this
	# frame is what proves they are rebuilt when the table changes.
	if settings != null:
		settings.set_open(false)
		var rebind := InputActions.rebind("grow_mode_toggle", "KeyJ")
		hud.toggle_hints(true)
		await get_tree().process_frame
		await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var rebind_path := _path.replace(".png", "-rebind.png")
		var third := await _save(rebind_path)
		print("PL_UI_CAPTURE_REBIND %s path=%s ok=%s grow_button=%s" % [
			"OK" if third else "FAIL", rebind_path,
			str(rebind.get("ok", false)), hud.grow_badge_text(),
		])
	# Fourth frame: a real key press through the viewport's input dispatch, not a
	# direct call into the sheet, so the whole path (input -> sheet -> store ->
	# InputMap -> HUD) is exercised the way a player's key press is.
	if settings != null:
		settings.set_open(true)
		settings.begin_rebind("grow_mode_toggle")
		await get_tree().process_frame
		# Input.parse_input_event is the engine's own input pipe: it updates action
		# state and routes the event to the nodes, which is what an OS key press
		# does. Viewport.push_input only routes to controls.
		Input.parse_input_event(_key(KEY_L, true))
		Input.parse_input_event(_key(KEY_L, false))
		await get_tree().process_frame
		await get_tree().process_frame
		var still_capturing: String = settings.capturing()
		var status: String = settings.status_text()
		# The first press only rebound the action; press the same key again to
		# prove the engine now reports the action as held through the new key.
		Input.parse_input_event(_key(KEY_L, true))
		await get_tree().process_frame
		var held: bool = Input.is_action_pressed(&"grow_mode_toggle")
		Input.parse_input_event(_key(KEY_L, false))
		await get_tree().process_frame
		settings.set_open(false)
		hud.toggle_hints(true)
		await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var dispatch_path := _path.replace(".png", "-dispatch.png")
		var fourth := await _save(dispatch_path)
		print("PL_UI_CAPTURE_DISPATCH %s path=%s capturing=%s status=%s grow_button=%s action_held=%s" % [
			"OK" if fourth else "FAIL", dispatch_path, still_capturing, status,
			hud.grow_badge_text(), str(held),
		])
		# The dispatch frame is the proof of the rebind; put the capture profile
		# back to the configured key immediately so later frames show Grow [G].
		InputActions.reset_action("grow_mode_toggle")
	# Fifth frame: the camera's own controls, driven through the engine's input
	# pipe exactly as a mouse would: a left drag orbits, the wheel zooms. This is
	# the only check that the browser rig is wired to real input, not just to its
	# own functions.
	var rig: Node3D = main.get("camera_rig") if main != null else null
	var orbit_ok := true
	if rig != null:
		hud.toggle_hints(false)
		# The first frame left the HUD in its aim state; an aim drag owns the left
		# button, so the orbit would be swallowed as "begin aiming" without this.
		hud.cancel_aim()
		await get_tree().process_frame
		var yaw_before: float = rig.azimuth()
		var distance_before: float = rig.distance()
		_push_mouse_button(MOUSE_BUTTON_LEFT, true, Vector2(640.0, 360.0))
		for step in 6:
			_push_mouse_motion(Vector2(640.0 + 30.0 * (step + 1), 360.0))
		_push_mouse_button(MOUSE_BUTTON_LEFT, false, Vector2(820.0, 360.0))
		_push_mouse_button(MOUSE_BUTTON_WHEEL_UP, true, Vector2(640.0, 360.0))
		_push_mouse_button(MOUSE_BUTTON_WHEEL_UP, false, Vector2(640.0, 360.0))
		await get_tree().process_frame
		await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var orbit_path := _path.replace(".png", "-orbit.png")
		var fifth := await _save(orbit_path)
		# A frame that looks fine proves nothing if the drag was swallowed (this
		# check first printed yaw 0.000->0.000 as OK). The drag has to have moved
		# the view, and the wheel has to have changed the distance.
		var turned: float = absf(angle_difference(yaw_before, rig.azimuth()))
		var zoomed: bool = not is_equal_approx(distance_before, rig.distance())
		orbit_ok = fifth and turned > 0.01 and zoomed
		print("PL_UI_CAPTURE_ORBIT %s path=%s yaw=%.3f->%.3f distance=%.2f->%.2f" % [
			"OK" if orbit_ok else "FAIL", orbit_path, yaw_before, rig.azimuth(),
			distance_before, rig.distance(),
		])
	# Sixth frame: the browser's Normal-Mode click frames a part. Only a joined
	# client has a plant to click, so a standalone capture says SKIP rather than
	# pretending it checked anything.
	var focus_ok := true
	var views: Dictionary = main.get("plant_views") if main != null else {}
	var own_id := String(main.get("own_plant_id")) if main != null else ""
	if rig != null and views.has(own_id):
		var view: Node = views[own_id]
		var camera: Camera3D = get_viewport().get_camera_3d()
		if camera != null:
			var point: Vector3 = view.node_world_position("seed")
			var screen := camera.unproject_position(point)
			var before_target: Vector3 = rig.target_point()
			_push_mouse_button(MOUSE_BUTTON_LEFT, true, screen)
			_push_mouse_button(MOUSE_BUTTON_LEFT, false, screen)
			await get_tree().process_frame
			await get_tree().process_frame
			focus_ok = rig.target_point().distance_to(before_target) > 0.05
			await RenderingServer.frame_post_draw
			var focus_path := _path.replace(".png", "-focus.png")
			var sixth := await _save(focus_path)
			focus_ok = focus_ok and sixth
			print("PL_UI_CAPTURE_FOCUS %s path=%s own=%s target=%.2f,%.2f,%.2f" % [
				"OK" if focus_ok else "FAIL", focus_path, own_id,
				rig.target_point().x, rig.target_point().y, rig.target_point().z,
			])
	else:
		print("PL_UI_CAPTURE_FOCUS SKIP no joined plant")
	# Seventh frame: the touch gestures through the engine's input pipe, the way
	# a phone sends them. One finger pans; the assertion is the moved target, not
	# the absence of an error.
	var touch_ok := true
	if rig != null:
		hud.cancel_aim()
		var target_before_touch: Vector3 = rig.target_point()
		_push_touch(0, Vector2(700.0, 400.0), true)
		_push_touch_drag(0, Vector2(740.0, 400.0), Vector2(40.0, 0.0))
		_push_touch(0, Vector2(740.0, 400.0), false)
		await get_tree().process_frame
		await get_tree().process_frame
		touch_ok = rig.target_point().distance_to(target_before_touch) > 0.01
		print("PL_UI_CAPTURE_TOUCH %s target=%.2f,%.2f,%.2f" % [
			"OK" if touch_ok else "FAIL",
			rig.target_point().x, rig.target_point().y, rig.target_point().z,
		])
	# Eighth frame: the growth panel itself. It is driven with the authority's
	# option shape, so the card layout and the gene-sector line are what a real
	# inspect reply produces.
	hud.cancel_aim()
	hud.show_options({"p": "seed", "o": [
		["radicle", 1, 20, 1.0, 5],
		["cotyledon", 1, 20, 1.0, 5],
	]})
	await get_tree().process_frame
	await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var options_path := _path.replace(".png", "-options.png")
	var options_ok := await _save(options_path)
	print("PL_UI_CAPTURE_OPTIONS %s path=%s visible=%s" % [
		"OK" if options_ok else "FAIL", options_path, str(hud.grow_mode),
	])

	# Ninth frame: the gene-sector gizmo over a real part. Only a joined client
	# has a plant, and only it can show the fan in the world.
	var gizmo_ok := true
	if rig != null and views.has(own_id):
		var view: Node = views[own_id]
		hud.set_grow_mode(false)
		hud.cancel_aim()
		hud.selected_parent = "seed"
		# A shoot, not a root: a radicle fan points into the ground and is
		# correctly hidden there, which proves nothing in a screenshot.
		hud.selected_type = "cotyledon"
		hud.aiming = true
		await get_tree().process_frame
		await get_tree().process_frame
		await RenderingServer.frame_post_draw
		var gizmo: Node = main.get("growth_gizmo")
		gizmo_ok = gizmo != null and bool(gizmo.get("visible"))
		var gizmo_path := _path.replace(".png", "-gizmo.png")
		var ninth := await _save(gizmo_path)
		gizmo_ok = gizmo_ok and ninth
		print("PL_UI_CAPTURE_GIZMO %s path=%s parent=%s type=cotyledon" % [
			"OK" if gizmo_ok else "FAIL", gizmo_path, str(view != null),
		])
	else:
		print("PL_UI_CAPTURE_GIZMO SKIP no joined plant")
	get_tree().quit(0 if first and (rig == null or (orbit_ok and focus_ok and touch_ok and options_ok and gizmo_ok)) else 1)


func _push_mouse_button(button: MouseButton, pressed: bool, position: Vector2) -> void:
	var event := InputEventMouseButton.new()
	event.button_index = button
	event.pressed = pressed
	event.position = position
	Input.parse_input_event(event)


func _push_touch(index: int, position: Vector2, pressed: bool) -> void:
	var event := InputEventScreenTouch.new()
	event.index = index
	event.position = position
	event.pressed = pressed
	Input.parse_input_event(event)


func _push_touch_drag(index: int, position: Vector2, relative: Vector2) -> void:
	var event := InputEventScreenDrag.new()
	event.index = index
	event.position = position
	event.relative = relative
	Input.parse_input_event(event)


func _push_mouse_motion(position: Vector2) -> void:
	var event := InputEventMouseMotion.new()
	event.position = position
	event.button_mask = MOUSE_BUTTON_MASK_LEFT
	Input.parse_input_event(event)


func _key(code: int, pressed: bool) -> InputEventKey:
	var event := InputEventKey.new()
	event.keycode = code
	event.pressed = pressed
	return event


func _save(path: String) -> bool:
	var image := get_viewport().get_texture().get_image()
	var error := image.save_png(path)
	if error != OK:
		print("PL_UI_CAPTURE_SAVE_FAIL path=%s error=%s" % [path, error])
	return error == OK
