extends SceneTree
## Checks the port's orbit camera against the browser's rig conventions:
## the framing numbers come from `config/render.json`, one window-height drag
## turns the view a full circle, the polar bound holds, zoom clamps to the
## configured distances, a screen-space pan scales with distance, recentring
## returns to the body, and damping is a time constant rather than a per-frame
## factor (the browser's own known frame-rate trap).

const Config = preload("res://network/config.gd")
const CameraRig = preload("res://client/camera_rig.gd")

var failures: Array[String] = []


func _init() -> void:
	_run.call_deferred()


func _run() -> void:
	await process_frame
	var rig: Node3D = CameraRig.new()
	root.add_child(rig)
	await process_frame
	var body := Node3D.new()
	body.position = Vector3(10.0, 0.0, 20.0)
	root.add_child(body)
	rig.follow(body)
	rig.snap()

	var start_distance := Config.number("render", "camera_start_distance", 6.0)
	var pivot := Config.number("render", "camera_pivot_height_m", 1.6)
	var min_distance := Config.number("render", "camera_min_distance", 1.0)
	var max_distance := Config.number("render", "camera_max_distance", 2000.0)
	var recenter_elevation := Config.number("render", "camera_recenter_elevation", 0.27)
	var smoothing := Config.number("render", "camera_smoothing", 0.14)
	var start: float = rig.distance()
	if not is_equal_approx(start, start_distance):
		_fail("start distance is %f, config says %f" % [start, start_distance])
	var expected_target := Vector3(10.0, pivot, 20.0)
	if not rig.target_point().is_equal_approx(expected_target):
		_fail("target is %s" % str(rig.target_point()))
	if not is_equal_approx(rig.camera.global_position.distance_to(expected_target), start):
		_fail("the eye is not on the orbit sphere")

	# One window-height of horizontal drag is one full turn, OrbitControls' rate.
	var yaw: float = rig.azimuth()
	rig.orbit_by(Vector2(0.0, 0.0), 720.0)
	if not is_equal_approx(rig.azimuth(), yaw):
		_fail("a zero drag moved the view")
	# A quarter window of drag is a quarter turn (a full turn wraps to zero, so
	# the assertion asks for the quarter to stay readable).
	rig.orbit_by(Vector2(180.0, 0.0), 720.0)
	rig.snap()
	var turned: float = absf(angle_difference(yaw, rig.azimuth()))
	if absf(turned - PI * 0.5) > 0.01:
		_fail("a quarter-window drag turned %f rad, expected %f" % [turned, PI * 0.5])

	# Drag far down: the polar limit from camera_max_polar_angle must hold.
	rig.orbit_by(Vector2(0.0, 100000.0), 720.0)
	rig.snap()
	if rig.elevation() < -1.54 or rig.elevation() > -1.5:
		_fail("the low orbit bound is %f" % rig.elevation())
	rig.orbit_by(Vector2(0.0, -200000.0), 720.0)
	rig.snap()
	if rig.elevation() > 1.46 or rig.elevation() < 1.44:
		_fail("the high orbit bound is %f" % rig.elevation())

	# Zoom clamps at the configured distances, from either end.
	rig.zoom_by(100000.0)
	rig.snap()
	if not is_equal_approx(rig.distance(), min_distance):
		_fail("zoom-in clamps at %f, not camera_min_distance" % rig.distance())
	rig.zoom_by(-100000.0)
	rig.snap()
	if not is_equal_approx(rig.distance(), max_distance):
		_fail("zoom-out clamps at %f, not camera_max_distance" % rig.distance())
	rig.recenter()
	rig.snap()

	# A pan shifts the target, and the shift is proportional to the distance.
	var before: Vector3 = rig.target_point()
	rig.pan_by(Vector2(100.0, 0.0), Vector2(1280.0, 720.0))
	rig.snap()
	var near_shift: float = rig.target_point().distance_to(before)
	if near_shift <= 0.0:
		_fail("the pan did not move the target")
	rig.recenter()
	rig.snap()
	rig.zoom_by(-10.0)
	rig.snap()
	var far_distance: float = rig.distance()
	rig.pan_by(Vector2(100.0, 0.0), Vector2(1280.0, 720.0))
	rig.snap()
	var far_shift: float = rig.target_point().distance_to(expected_target)
	if far_shift <= near_shift:
		_fail("a farther pan moved %f, a nearer one %f" % [far_shift, near_shift])
	if far_shift > far_distance * 0.5:
		_fail("the pan is not bounded by the orbit distance: %f" % far_shift)

	# Recentring returns to the body, its pivot height and the start distance.
	rig.orbit_by(Vector2(300.0, 40.0), 720.0)
	rig.pan_by(Vector2(-80.0, 30.0), Vector2(1280.0, 720.0))
	rig.zoom_by(6.0)
	rig.recenter()
	rig.snap()
	if not is_equal_approx(rig.distance(), start_distance):
		_fail("recenter distance is %f" % rig.distance())
	if not rig.target_point().is_equal_approx(expected_target):
		_fail("recenter target is %s" % str(rig.target_point()))
	if not is_equal_approx(rig.elevation(), recenter_elevation):
		_fail("recenter elevation is %f" % rig.elevation())

	# A click on a part frames it: the target moves to the part, the eye keeps
	# its orbit. This is the browser's Normal-Mode select.
	var part := expected_target + Vector3(1.0, 0.4, 1.0)
	rig.focus_on(part)
	rig.snap()
	if not rig.target_point().is_equal_approx(part):
		_fail("focus_on target is %s, expected %s" % [str(rig.target_point()), str(part)])

	# Damping: one 60 fps frame should move the view by exactly the config's
	# factor, and a 30 fps frame should move it further, not the same.
	var alpha_60: float = rig._damping_alpha(1.0 / 60.0)
	var alpha_30: float = rig._damping_alpha(1.0 / 30.0)
	if absf(alpha_60 - smoothing) > 0.005:
		_fail("60 fps damping is %f, camera_smoothing is %f" % [alpha_60, smoothing])
	if alpha_30 <= alpha_60:
		_fail("damping did not grow with the frame time: %f vs %f" % [alpha_30, alpha_60])

	# A click is not a drag: the caller relies on this to keep selecting parts.
	var viewport := Vector2(1280.0, 720.0)
	rig.press(MOUSE_BUTTON_LEFT, Vector2(100.0, 100.0))
	if rig.motion(Vector2(101.0, 101.0), viewport):
		_fail("a 1 px wobble was treated as an orbit")
	if rig.release(MOUSE_BUTTON_LEFT):
		_fail("a click was reported as a drag")
	rig.press(MOUSE_BUTTON_LEFT, Vector2(100.0, 100.0))
	if not rig.motion(Vector2(140.0, 100.0), viewport):
		_fail("a 40 px drag did not orbit")
	if not rig.release(MOUSE_BUTTON_LEFT):
		_fail("a real drag was not reported")

	# Touch, in the browser's `bindings_touch` language: one finger pans, two
	# fingers orbit and pinch, and a double tap recentres.
	var touch_viewport := Vector2(1280.0, 720.0)
	rig.recenter()
	rig.snap()
	var pan_before: Vector3 = rig.target_point()
	rig.touch(_touch(0, Vector2(600.0, 300.0), true), touch_viewport)
	if not rig.touch(_touch_drag(0, Vector2(640.0, 300.0), Vector2(40.0, 0.0)), touch_viewport):
		_fail("a one-finger drag was not taken by the camera")
	rig.snap()
	if rig.target_point().is_equal_approx(pan_before):
		_fail("a one-finger drag did not pan")
	rig.touch(_touch(0, Vector2(640.0, 300.0), false), touch_viewport)

	var yaw_before_touch: float = rig.azimuth()
	var distance_before_touch: float = rig.distance()
	rig.touch(_touch(0, Vector2(500.0, 300.0), true), touch_viewport)
	rig.touch(_touch(1, Vector2(700.0, 300.0), true), touch_viewport)
	rig.touch(_touch_drag(0, Vector2(540.0, 300.0), Vector2(40.0, 0.0)), touch_viewport)
	rig.snap()
	if absf(angle_difference(yaw_before_touch, rig.azimuth())) < 0.01:
		_fail("a two-finger drag did not orbit")
	# Fingers moving together is a dolly out (the browser's `end < start`), so the
	# distance must grow. A test that only asked "changed" let an inverted pinch
	# through once already.
	if rig.distance() <= distance_before_touch:
		_fail("closing the pinch did not zoom out: %f -> %f" % [distance_before_touch, rig.distance()])
	rig.touch(_touch(0, Vector2(540.0, 300.0), false), touch_viewport)
	rig.touch(_touch(1, Vector2(700.0, 300.0), false), touch_viewport)

	rig.recenter()
	rig.snap()
	rig.zoom_by(-5.0)
	rig.snap()
	var zoomed_out: float = rig.distance()
	rig.touch(_touch(0, Vector2(640.0, 360.0), true), touch_viewport)
	rig.touch(_touch(0, Vector2(640.0, 360.0), false), touch_viewport)
	if not rig.touch(_touch(0, Vector2(640.0, 360.0), true), touch_viewport):
		_fail("a double tap was not taken by the camera")
	rig.snap()
	if is_equal_approx(rig.distance(), zoomed_out):
		_fail("a double tap did not recentre")
	rig.touch(_touch(0, Vector2(640.0, 360.0), false), touch_viewport)

	# The spring arm: a solid between the target and the eye pulls the eye in.
	# Measured after a windowed join put the eye inside a hillside and the whole
	# world rendered black.
	rig.recenter()
	rig.snap()
	# Put the wall on the line the eye is actually on: recentring keeps the
	# azimuth, so the orbit is not guaranteed to point down +Z any more.
	var eye_line: Vector3 = (rig.camera.global_position - rig.target_point()).normalized()
	var wall := StaticBody3D.new()
	var collider := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(4.0, 4.0, 4.0)
	collider.shape = box
	wall.add_child(collider)
	wall.position = rig.target_point() + eye_line * 3.0
	root.add_child(wall)
	await physics_frame
	rig.recenter()
	rig.snap()
	var pulled: float = rig.camera.global_position.distance_to(rig.target_point())
	if pulled > 4.0 or pulled < 0.4:
		_fail("the wall did not pull the eye in: distance %f" % pulled)
	# It eases back out, not snaps: one frame after the wall is gone the eye is
	# still shortened, and after a second it is back on the orbit sphere.
	wall.queue_free()
	await physics_frame
	rig._process(1.0 / 60.0)
	var eased: float = rig.camera.global_position.distance_to(rig.target_point())
	if eased >= rig.distance() - 0.01:
		_fail("the arm snapped out in one frame: %f" % eased)
	for frame in 120:
		rig._process(1.0 / 60.0)
	var restored: float = rig.camera.global_position.distance_to(rig.target_point())
	if absf(restored - rig.distance()) > 0.05:
		_fail("the arm did not give the distance back: %f of %f" % [restored, rig.distance()])

	rig.queue_free()
	body.queue_free()
	await process_frame

	if failures.is_empty():
		print("SUMMER_CAMERA_RIG_OK start=6 orbit=tau clamp=true zoom=1..2000 pan=distance recenter=true damping=time-constant drag=slop")
		quit(0)
		return
	for message: String in failures:
		printerr("camera rig: %s" % message)
	print("SUMMER_CAMERA_RIG_FAIL %s" % "; ".join(failures))
	quit(1)


func _touch(index: int, position: Vector2, pressed: bool) -> InputEventScreenTouch:
	var event := InputEventScreenTouch.new()
	event.index = index
	event.position = position
	event.pressed = pressed
	return event


func _touch_drag(index: int, position: Vector2, relative: Vector2) -> InputEventScreenDrag:
	var event := InputEventScreenDrag.new()
	event.index = index
	event.position = position
	event.relative = relative
	return event


func _fail(message: String) -> void:
	failures.append(message)
