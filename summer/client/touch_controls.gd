extends Control
## Multi-touch movement for the mobile builds.
##
## This is deliberately small: it maps a left-thumb stick to the named movement
## actions the keyboard controller already uses. It does not add a second
## movement model, and it sends no authority state. There is no jump button: a
## player is a rooted plant, not a body that hops.
##
## Adapted from the multi-touch ownership pattern in SummerEngine's MIT
## template-3d-procedural-road-world (one touch index per stick/button, release
## clears exactly that action), but the car, look and menu controls are not
## copied because PlantLegacy does not have those actions yet.

const InputActions = preload("res://client/input_actions.gd")

const JOYSTICK_RADIUS := 76.0

var _available := false
var _gameplay_active := true
var _safe := Vector4.ZERO   # left, top, right, bottom insets in viewport pixels
var _joystick_touch := -1
var _joystick_origin := Vector2.ZERO
var _joystick_value := Vector2.ZERO


func _ready() -> void:
	InputActions.ensure()
	name = "TouchControls"
	process_mode = Node.PROCESS_MODE_ALWAYS
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_available = OS.has_feature("mobile") \
		or OS.get_environment("PL_TOUCH_CONTROLS") == "1" \
		or bool(ProjectSettings.get_setting("debug/mobile/force_touch_controls", false))
	visible = _available and _gameplay_active
	set_process_input(_available and _gameplay_active)
	_refresh_safe_area()
	_reset_joystick_origin()
	queue_redraw()


func _notification(what: int) -> void:
	if what == NOTIFICATION_RESIZED:
		_refresh_safe_area()
		if _joystick_touch < 0:
			_reset_joystick_origin()
	elif what == NOTIFICATION_APPLICATION_FOCUS_OUT:
		release_all()


func _draw() -> void:
	if not _available:
		return
	var base := Color(0.04, 0.09, 0.08, 0.58)
	var edge := Color(0.59, 0.86, 0.58, 0.72)
	var thumb := Color(0.55, 0.89, 0.55, 0.75)
	draw_circle(_joystick_origin, JOYSTICK_RADIUS, base)
	draw_arc(_joystick_origin, JOYSTICK_RADIUS, 0.0, TAU, 40, edge, 2.0, true)
	draw_circle(_joystick_origin + _joystick_value * JOYSTICK_RADIUS, 28.0, thumb)
	draw_arc(_joystick_origin + _joystick_value * JOYSTICK_RADIUS, 28.0, 0.0, TAU, 28, Color.WHITE, 2.0, true)


func _input(event: InputEvent) -> void:
	if not _available or not _gameplay_active or not is_visible_in_tree():
		return
	if event is InputEventScreenTouch:
		if _handle_touch(event):
			get_viewport().set_input_as_handled()
	elif event is InputEventScreenDrag:
		if _handle_drag(event):
			get_viewport().set_input_as_handled()


func set_force_visible_for_testing(value: bool) -> void:
	_available = value
	visible = value and _gameplay_active
	set_process_input(value and _gameplay_active)
	queue_redraw()


## A pause menu, a modal or a cutscene can hand input back to the UI without
## destroying the overlay. Leaving gameplay releases every action, so a paused
## player cannot keep walking with a finger that is no longer being tracked.
func set_gameplay_active(value: bool) -> void:
	if _gameplay_active == value:
		return
	_gameplay_active = value
	if not value:
		release_all()
	visible = _available and value
	set_process_input(_available and value)
	queue_redraw()


func get_joystick_center() -> Vector2:
	return _joystick_origin


func release_all() -> void:
	_joystick_touch = -1
	_joystick_value = Vector2.ZERO
	for action: StringName in [&"camera_pan_left", &"camera_pan_right", &"camera_pan_forward", &"camera_pan_backward"]:
		Input.action_release(action)
	_reset_joystick_origin()
	queue_redraw()


func _handle_touch(event: InputEventScreenTouch) -> bool:
	if event.pressed:
		if _joystick_touch < 0 and event.position.x < size.x * 0.5:
			_joystick_touch = event.index
			var min_x := JOYSTICK_RADIUS + 20.0 + _safe.x
			var max_x := maxf(min_x, size.x * 0.42)
			var max_y := maxf(size.y * 0.52, size.y - JOYSTICK_RADIUS - 20.0 - _safe.w)
			_joystick_origin = Vector2(
				clampf(event.position.x, min_x, max_x),
				clampf(event.position.y, size.y * 0.52, max_y)
			)
			_update_joystick(event.position)
			return true
		return false
	if event.index == _joystick_touch:
		_joystick_touch = -1
		_joystick_value = Vector2.ZERO
		_apply_joystick()
		_reset_joystick_origin()
		queue_redraw()
		return true
	return false


func _handle_drag(event: InputEventScreenDrag) -> bool:
	if event.index != _joystick_touch:
		return false
	_update_joystick(event.position)
	return true


func _update_joystick(point: Vector2) -> void:
	_joystick_value = (point - _joystick_origin).limit_length(JOYSTICK_RADIUS) / JOYSTICK_RADIUS
	if _joystick_value.length() < 0.12:
		_joystick_value = Vector2.ZERO
	_apply_joystick()
	queue_redraw()


func _apply_joystick() -> void:
	for action: StringName in [&"camera_pan_left", &"camera_pan_right", &"camera_pan_forward", &"camera_pan_backward"]:
		Input.action_release(action)
	_press_with_strength(&"camera_pan_left", maxf(-_joystick_value.x, 0.0))
	_press_with_strength(&"camera_pan_right", maxf(_joystick_value.x, 0.0))
	_press_with_strength(&"camera_pan_forward", maxf(-_joystick_value.y, 0.0))
	_press_with_strength(&"camera_pan_backward", maxf(_joystick_value.y, 0.0))


func _press_with_strength(action: StringName, strength: float) -> void:
	if strength > 0.01:
		Input.action_press(action, strength)


func _reset_joystick_origin() -> void:
	if size.x <= 1.0 or size.y <= 1.0:
		return
	var min_x := minf(104.0 + _safe.x, size.x * 0.42)
	_joystick_origin = Vector2(
		clampf(size.x * 0.14, min_x, 164.0 + _safe.x),
		size.y - clampf(size.y * 0.20, 104.0 + _safe.w, 148.0 + _safe.w)
	)


## Safe-area insets are in screen pixels. The canvas is 1:1 on the mobile
## builds, and a zero-sized rectangle means the platform did not report one.
func _refresh_safe_area() -> void:
	_safe = Vector4.ZERO
	if not OS.has_feature("mobile"):
		return
	_safe = safe_insets(DisplayServer.window_get_size(), DisplayServer.get_display_safe_area())


## Pure inset math, kept separate so a desktop test can cover it without a
## display server that reports a notch.
static func safe_insets(window: Vector2i, safe: Rect2i) -> Vector4:
	if window.x <= 0 or window.y <= 0 or safe.size.x <= 0 or safe.size.y <= 0:
		return Vector4.ZERO
	return Vector4(
		clampf(float(safe.position.x), 0.0, float(window.x)),
		clampf(float(safe.position.y), 0.0, float(window.y)),
		clampf(float(window.x - (safe.position.x + safe.size.x)), 0.0, float(window.x)),
		clampf(float(window.y - (safe.position.y + safe.size.y)), 0.0, float(window.y)),
	)
