extends SceneTree
## Checks the mobile overlay's touch ownership and action mapping without a
## device. It is an input test, not a mobile layout review: the touch events go
## through the viewport's production input dispatch, and the assertions are the
## same named actions the player controller reads.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/touch_controls_runner.gd

const TouchControls = preload("res://client/touch_controls.gd")

var failures: Array[String] = []


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var controls := TouchControls.new()
	root.add_child(controls)
	await process_frame
	controls.size = Vector2(1280.0, 720.0)
	controls.set_force_visible_for_testing(true)
	await process_frame

	# The display server has no notch here, so test the pure inset math with a
	# synthetic 1000x500 screen and a safe rectangle inset by 20 on three sides.
	var insets: Vector4 = TouchControls.safe_insets(Vector2i(1000, 500), Rect2i(20, 0, 960, 480))
	if not insets.is_equal_approx(Vector4(20.0, 0.0, 20.0, 20.0)):
		failures.append("safe area insets: %s" % str(insets))

	Input.action_release(&"camera_pan_forward")

	var stick := controls.get_joystick_center() as Vector2
	if stick.x >= controls.size.x * 0.5:
		failures.append("joystick origin is not on the left")

	_send_touch(controls, 0, stick, true)
	_send_drag(controls, 0, stick + Vector2(0, -72), Vector2(0, -72))
	_expect_action("joystick_forward", &"camera_pan_forward", true)

	# A second finger must not steal the stick, and there is no jump button to
	# press: the overlay owns one gesture at a time.
	_send_touch(controls, 1, Vector2(controls.size.x - 96.0, controls.size.y - 96.0), true)
	_expect_action("second_finger_ignored", &"camera_pan_forward", true)
	_send_touch(controls, 1, Vector2(controls.size.x - 96.0, controls.size.y - 96.0), false)

	_send_touch(controls, 0, stick, false)
	_expect_action("joystick_released", &"camera_pan_forward", false)

	# A pause menu or cutscene can hand input back without destroying the
	# overlay. The gate must block a new touch and clear anything still held.
	_send_touch(controls, 2, stick, true)
	controls.set_gameplay_active(false)
	_expect_action("gate_releases_held", &"camera_pan_forward", false)
	_send_touch(controls, 3, stick, true)
	_expect_action("gate_blocks_new_touch", &"camera_pan_forward", false)
	controls.set_gameplay_active(true)
	await process_frame

	controls.release_all()
	controls.queue_free()
	await process_frame

	if failures.is_empty():
		print("SUMMER_MOBILE_CONTROLS_OK multi_touch=true actions=camera_pan_*")
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_MOBILE_CONTROLS_FAIL %s" % message)
	quit(1)


func _send_touch(_control: Control, index: int, position: Vector2, pressed: bool) -> void:
	var event := InputEventScreenTouch.new()
	event.index = index
	event.position = position
	event.pressed = pressed
	root.push_input(event, true)


func _send_drag(_control: Control, index: int, position: Vector2, relative: Vector2) -> void:
	var event := InputEventScreenDrag.new()
	event.index = index
	event.position = position
	event.relative = relative
	root.push_input(event, true)


func _expect_action(label: String, action: StringName, expected: bool) -> void:
	if Input.is_action_pressed(action) != expected:
		failures.append("%s: %s is %s" % [label, action, str(Input.is_action_pressed(action))])
