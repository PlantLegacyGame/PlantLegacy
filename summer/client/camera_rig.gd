extends Node3D
## The port's orbit camera, built to the browser rig's conventions.
##
## The browser's `OrbitControls` gives it: a target the eye always looks at, a
## damped orbit around that target, screen-space pan on the right button, wheel
## zoom between `camera_min_distance` and `camera_max_distance`, and `Space`
## returning the view to the player's own plant. All of those numbers are in
## `config/render.json`; this file only carries the algebra.
##
## Three OrbitControls behaviours are reproduced rather than re-invented:
##
## - **Rotate speed is angular per viewport height.** OrbitControls turns
##   2π · dy / clientHeight radians per drag, so a 720 px window and a phone turn
##   the same amount of view for the same fraction of the screen. Copying a
##   pixels-per-radian number would make the phone spin.
## - **Pan speed scales with distance.** OrbitControls' screen-space pan moves
##   the target by 2 · distance · dy / clientHeight, so a pan near the plant and a
##   pan far away shift the picture by the same amount.
## - **Damping is per frame at 60 Hz.** `camera_smoothing` is an OrbitControls
##   `dampingFactor`, and the browser's own docs warn that a per-frame factor
##   changes with frame rate. Here it is converted to a time constant
##   (`k = -60 · ln(1 - factor)`), so the glide is the same on a 30 fps machine as
##   on a 144 fps one — the browser's intended feel without its frame-rate bug.
##
## The camera follows the player's body, because this build has no spectator
## camera: the target is the body plus `camera_pivot_height_m`, plus whatever the
## player panned away from it. Recentring clears that pan.

const Config = preload("res://network/config.gd")
const InputActions = preload("res://client/input_actions.gd")

## OrbitControls' rotateSpeed default, in "screen heights per turn".
const ROTATE_SPEED := 1.0
## OrbitControls pans at this factor when `panSpeed` is 1.
const PAN_SPEED := 1.0
## OrbitControls' wheel step: one notch multiplies the distance by
## `0.95 ^ zoomSpeed`, with zoomSpeed 1. This is the control's own algorithm
## constant, not a tune; `camera_zoom_speed` is the browser's keyboard-dolly
## speed and does not belong to the wheel.
const ORBIT_ZOOM_STEP := 0.95
## The browser's lens: `PerspectiveCamera(60, …, 0.1, 2500)`. A lens is a
## rendering choice, not a gameplay tunable, so it is copied rather than config.
const BROWSER_FOV := 60.0
const BROWSER_NEAR := 0.1
const BROWSER_FAR := 2500.0
## A press that moves less than this is a click, not a drag. The browser's
## click-to-select and click-to-cancel both have to survive a shaky hand.
const DRAG_SLOP_PX := 4.0
## Damping is specified against 60 fps; see the header.
const REFERENCE_FPS := 60.0
## Never let a pan walk the target away from the player into another province.
const PAN_LIMIT_M := 200.0

var body: Node3D
var camera: Camera3D

var _yaw := 0.0
var _pitch := 0.0
var _distance := 6.0
var _target := Vector3.ZERO
var _pan := Vector3.ZERO

var _yaw_goal := 0.0
var _pitch_goal := 0.0
var _distance_goal := 6.0
var _pan_goal := Vector3.ZERO

var _start_distance := 6.0
var _min_distance := 1.0
var _max_distance := 2000.0
var _pivot_height := 1.6
var _recenter_elevation := 0.27
var _smoothing := 0.14
var _min_elevation := -1.53
var _max_elevation := 1.45
var _collision_enabled := true
var _collision_margin := 0.3
## The spring arm's current shorten distance while something blocks the eye.
## It is taken instantly on a hit and given back through the camera's damping.
var _arm_active := false
var _arm_distance := 0.0

var _drag_button := MOUSE_BUTTON_NONE
var _drag_origin := Vector2.ZERO
var _drag_moved := false

## Touch ownership, as `bindings_touch` declares it: one finger pans, two orbit,
## a pinch zooms and a double tap recentres. The stick overlay claims its own
## touches first, so a thumb on the stick never drags the camera.
var _touches := {}
var _touch_start := {}
var _last_tap_ms := -10000
var _last_tap_pos := Vector2.ZERO
const DOUBLE_TAP_MS := 300
const DOUBLE_TAP_PX := 40.0

var _orbit_button := MOUSE_BUTTON_LEFT
var _pan_button := MOUSE_BUTTON_RIGHT


func _ready() -> void:
	name = "CameraRig"
	process_priority = 10
	_read_config()
	camera = Camera3D.new()
	camera.name = "Camera3D"
	camera.fov = BROWSER_FOV
	camera.near = BROWSER_NEAR
	camera.far = BROWSER_FAR
	add_child(camera)
	camera.current = true
	_yaw_goal = 0.0
	_pitch_goal = _recenter_elevation
	_distance_goal = _start_distance
	snap()


## The rig reads the same rows the browser does, so tuning the camera is a
## config edit in one place rather than a literal here.
func _read_config() -> void:
	_start_distance = Config.number("render", "camera_start_distance", 6.0)
	_min_distance = Config.number("render", "camera_min_distance", 1.0)
	_max_distance = Config.number("render", "camera_max_distance", 2000.0)
	_pivot_height = Config.number("render", "camera_pivot_height_m", 1.6)
	_recenter_elevation = Config.number("render", "camera_recenter_elevation", 0.27)
	_smoothing = clampf(Config.number("render", "camera_smoothing", 0.14), 0.0, 0.99)
	# OrbitControls' polar angle is measured from +Y; this rig stores elevation
	# from the horizon, so the config's maximum polar angle is mirrored.
	var max_polar := Config.number("render", "camera_max_polar_angle", 3.1)
	_min_elevation = clampf(PI * 0.5 - max_polar, -1.5, 0.0)
	var render := Config.system("render")
	_collision_enabled = bool(render.get("camera_collision_enabled", true))
	_collision_margin = Config.number("render", "camera_collision_margin", 0.3)
	_distance_goal = _start_distance
	_set_drag_buttons_from_config()


## The mouse rows in `config/controls.json`, not raw buttons: left-drag orbits,
## right-drag pans, wheel zooms, exactly as the browser table declares them.
func _set_drag_buttons_from_config() -> void:
	_orbit_button = _button_for("camera_orbit", MOUSE_BUTTON_LEFT)
	_pan_button = _button_for("camera_pan", MOUSE_BUTTON_RIGHT)


func _button_for(config_action: String, fallback: int) -> int:
	match InputActions.mouse_binding(config_action):
		"left_drag":
			return MOUSE_BUTTON_LEFT
		"right_drag":
			return MOUSE_BUTTON_RIGHT
		"middle_drag":
			return MOUSE_BUTTON_MIDDLE
	return fallback


## Latch onto the body the camera follows. Called once the player's own entity
## exists; the camera stays where it is until then.
func follow(node: Node3D) -> void:
	body = node
	_target = _base_target()
	_target += _pan
	snap()


func has_body() -> bool:
	return body != null and is_instance_valid(body)


func distance() -> float:
	return _distance


func azimuth() -> float:
	return _yaw


func elevation() -> float:
	return _pitch


func target_point() -> Vector3:
	return _target


func snap() -> void:
	_yaw = _yaw_goal
	_pitch = _pitch_goal
	_distance = _distance_goal
	_pan = _pan_goal
	_target = _base_target() + _pan
	_place_camera()


func recenter() -> void:
	# The browser's Space keeps the azimuth the player is already looking along
	# (a fixed one is what made Space spin the view) and resets the rise and the
	# distance. A pan is cleared with the target.
	_pan_goal = Vector3.ZERO
	_pitch_goal = _recenter_elevation
	_distance_goal = _start_distance


## Frame a plant part the player clicked, as the browser's Normal-Mode select
## does. The eye keeps its orbit; an eye already closer than the start distance
## stays closer rather than pulling back. This is a framing, not a lock: the
## target is body-relative, so the part drifts if the body walks.
func focus_on(point: Vector3) -> void:
	_pan_goal = (point - _base_target()).limit_length(PAN_LIMIT_M)
	_distance_goal = minf(_distance_goal, _start_distance)


## A drag of `pixels` across a viewport `height` px tall. Same angular rate as
## OrbitControls: one full drag of the window turns the view a full circle.
func orbit_by(pixels: Vector2, height: float) -> void:
	var step := TAU / maxf(height, 1.0) * ROTATE_SPEED
	_yaw_goal -= pixels.x * step
	_pitch_goal = clampf(_pitch_goal - pixels.y * step, _min_elevation, _max_elevation)


## Screen-space pan: the target moves so the picture shifts with the hand, and
## the shift is proportional to the orbit distance (OrbitControls' rule).
func pan_by(pixels: Vector2, viewport: Vector2) -> void:
	var scale := 2.0 * _distance / maxf(viewport.y, 1.0) * PAN_SPEED
	var basis := camera.global_transform.basis
	var offset := (-basis.x * pixels.x + basis.y * pixels.y) * scale
	_pan_goal = (_pan_goal + offset).limit_length(PAN_LIMIT_M)


## Keyboard/stick pan, in the browser's `camera_pan_*` language: a rooted plant
## cannot walk, so its movement keys move the eye instead. The offset scales
## with the orbit distance (the same rule as a screen pan) and is clamped to the
## orbit's own pan limit.
func pan_world(direction: Vector2, delta: float) -> void:
	if direction.length_squared() < 0.000001 or not is_finite(delta):
		return
	var forward := -camera.global_transform.basis.z
	forward.y = 0.0
	var right := camera.global_transform.basis.x
	right.y = 0.0
	var offset := right * direction.x + forward * (-direction.y)
	if offset.length_squared() < 0.000001:
		return
	var scale := PAN_SPEED * delta * maxf(_distance / maxf(_start_distance, 0.0001), 0.4)
	_pan_goal = (_pan_goal + offset.normalized() * scale).limit_length(PAN_LIMIT_M)


## `steps` is positive when the player scrolls to zoom in, and one notch is
## OrbitControls' own `0.95 ^ zoomSpeed` with zoomSpeed 1, so a notch feels the
## same here as in the browser at any distance.
func zoom_by(steps: float) -> void:
	if is_zero_approx(steps):
		return
	_distance_goal = clampf(
		_distance_goal * pow(ORBIT_ZOOM_STEP, steps),
		_min_distance,
		_max_distance,
	)


## A press on a camera button starts a possible drag. Returns true when the
## event belongs to the camera, so the caller does not also treat it as a click.
func press(button: int, position: Vector2) -> bool:
	if button != _orbit_button and button != _pan_button:
		return false
	_drag_button = button
	_drag_origin = position
	_drag_moved = false
	return true


## A pointer move during a press. Returns true when the camera consumed it.
func motion(position: Vector2, viewport: Vector2) -> bool:
	if _drag_button == MOUSE_BUTTON_NONE:
		return false
	if not _drag_moved and position.distance_to(_drag_origin) <= DRAG_SLOP_PX:
		return false
	_drag_moved = true
	var delta := position - _drag_origin
	_drag_origin = position
	if _drag_button == _orbit_button:
		orbit_by(delta, viewport.y)
	else:
		pan_by(delta, viewport)
	return true


## Touch input for the camera, in the browser's `bindings_touch` language: one
## finger pans, two fingers orbit, the pinch between them zooms, and a double
## tap recentres. Returns true when the camera used the event. A plain tap is
## left to the click handlers (select a part) exactly like a mouse click.
func touch(event: InputEvent, viewport: Vector2) -> bool:
	if event is InputEventScreenTouch:
		if event.pressed:
			_touches[event.index] = event.position
			_touch_start[event.index] = event.position
			if _touches.size() == 1 and Time.get_ticks_msec() - _last_tap_ms <= DOUBLE_TAP_MS \
					and event.position.distance_to(_last_tap_pos) <= DOUBLE_TAP_PX:
				recenter()
				_last_tap_ms = -10000
				return true
			return _touches.size() >= 2
		# A lift only counts as a tap when that finger did not travel: otherwise
		# the end of a pan or a pinch armed a double tap and the next touch
		# recentred the camera by surprise.
		var origin: Vector2 = _touch_start.get(event.index, event.position)
		var travelled := origin.distance_to(event.position)
		_touches.erase(event.index)
		_touch_start.erase(event.index)
		if _touches.is_empty() and travelled <= DRAG_SLOP_PX:
			_last_tap_ms = Time.get_ticks_msec()
			_last_tap_pos = event.position
		return false
	if event is InputEventScreenDrag:
		if not _touches.has(event.index):
			return false
		var others: Array = _touches.keys().filter(func(index: int) -> bool: return index != event.index)
		if not others.is_empty():
			var other: Vector2 = _touches[others[0]]
			var previous: Vector2 = _touches[event.index]
			var old_separation := maxf(previous.distance_to(other), 1.0)
			var old_midpoint := (previous + other) * 0.5
			_touches[event.index] = event.position
			var new_separation: float = event.position.distance_to(other)
			var midpoint: Vector2 = (event.position + other) * 0.5
			# OrbitControls' own relation: fingers apart (`end > start`) dolly in,
			# so the step is `ln(start / end) / ln(0.95)` — positive means closer.
			zoom_by(log(old_separation / new_separation) / log(ORBIT_ZOOM_STEP))
			orbit_by(midpoint - old_midpoint, viewport.y)
			return true
		_touches[event.index] = event.position
		pan_by(event.relative, viewport)
		return true
	return false


## Ends the press. Returns true when it was a real drag rather than a click.
func release(button: int) -> bool:
	if button != _drag_button:
		return false
	var moved := _drag_moved
	_drag_button = MOUSE_BUTTON_NONE
	_drag_moved = false
	return moved


func _process(delta: float) -> void:
	# The rig moves before the player has a body too, so the camera can be looked
	# around while the seed sheet is up; the target is then the origin.
	var alpha := _damping_alpha(delta)
	_yaw = lerp_angle(_yaw, _yaw_goal, alpha)
	_pitch = lerpf(_pitch, _pitch_goal, alpha)
	_distance = lerpf(_distance, _distance_goal, alpha)
	_pan = _pan.lerp(_pan_goal, alpha)
	_target = _target.lerp(_base_target() + _pan, alpha)
	# The arm gives distance back slowly; a hit takes it in one frame below.
	if _arm_active:
		_arm_distance = lerpf(_arm_distance, _distance, alpha)
		if _arm_distance >= _distance - 0.01:
			_arm_active = false
	_place_camera()


## OrbitControls' per-frame damping factor, expressed as a time constant so the
## glide does not depend on the frame rate (see the header).
func _damping_alpha(delta: float) -> float:
	if _smoothing <= 0.0:
		return 1.0
	var rate := -REFERENCE_FPS * log(1.0 - _smoothing)
	return clampf(1.0 - exp(-rate * delta), 0.0, 1.0)


func _base_target() -> Vector3:
	if has_body():
		return body.global_position + Vector3.UP * _pivot_height
	return Vector3.UP * _pivot_height


static func _direction(yaw: float, pitch: float) -> Vector3:
	var horizontal := cos(pitch)
	return Vector3(sin(yaw) * horizontal, sin(pitch), cos(yaw) * horizontal)


## The browser's spring arm, with its stated asymmetry: a solid between the
## target and the eye is taken in the same frame, and the distance comes back
## through the camera's damping. Without any arm the eye sat inside a hillside
## on the first windowed join and the whole world rendered black.
func _place_camera() -> void:
	if camera == null:
		return
	var direction := _direction(_yaw, _pitch)
	if _collision_enabled:
		var clear := _clear_distance(direction)
		if clear < _distance:
			_arm_distance = clear
			_arm_active = true
	var distance := minf(_distance, _arm_distance) if _arm_active else _distance
	var eye := _target + direction * distance
	camera.global_position = eye
	camera.look_at(_target, Vector3.UP)


## How far the eye can stand along `direction` before a solid stops it. Returns
## INF when nothing is in the way. The player's own body is never the obstacle.
func _clear_distance(direction: Vector3) -> float:
	var space := get_world_3d().direct_space_state
	if space == null:
		return INF
	var eye := _target + direction * _distance
	var query := PhysicsRayQueryParameters3D.create(_target, eye)
	query.collision_mask = 1
	if has_body() and body is CollisionObject3D:
		query.exclude = [(body as CollisionObject3D).get_rid()]
	var hit := space.intersect_ray(query)
	if hit.is_empty():
		return INF
	var point: Vector3 = hit.position
	return maxf(_target.distance_to(point) - _collision_margin, _min_distance * 0.5)
