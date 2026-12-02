extends Node
## Development-only harness: autopilot and the anti-cheat probe.
##
## It is never part of a release. client/main.gd loads it only when
## OS.is_debug_build() is true and PL_DEV_PROBE=1, and the summer.games export
## must exclude dev/* so the script is not even in the players' pack. Shipped
## gameplay code (client/player_owner.gd) has no path that moves a player
## outside the authority's rules.

const OWNER_SCRIPT := "player_owner.gd"
const CHEAT_OFFSET := 30.0

var _owner: CharacterBody3D
var _elapsed := 0.0
var _cheat_seconds := 0.0
var _cheated := false
var _walk_start := Vector3.INF
var _walk_reported := false


func _ready() -> void:
	var raw := OS.get_environment("PL_CHEAT_SECONDS")
	if raw != "":
		_cheat_seconds = float(raw)


func _process(delta: float) -> void:
	if _owner == null or not is_instance_valid(_owner):
		_owner = _find_owner(get_parent())
		if _owner == null:
			return
	_elapsed += delta
	if _autopilot():
		_drive()
		_report_walk()
	if _cheat_seconds > 0.0 and not _cheated and _elapsed >= _cheat_seconds:
		_cheated = true
		_owner.global_position += Vector3(CHEAT_OFFSET, 0.0, 0.0)
		print("PLANT_LEGACY_CHEAT_SENT offset=%.1f" % CHEAT_OFFSET)


func _autopilot() -> bool:
	return OS.get_environment("PL_AUTOPILOT") == "1"


## Presses the ordinary movement actions, so the client controller runs exactly
## the path a key press would and the pose check sees nothing special.
func _drive() -> void:
	var direction := Vector2(cos(_elapsed * 0.8), sin(_elapsed * 0.8))
	_axis(&"camera_pan_left", maxf(-direction.x, 0.0))
	_axis(&"camera_pan_right", maxf(direction.x, 0.0))
	_axis(&"camera_pan_forward", maxf(-direction.y, 0.0))
	_axis(&"camera_pan_backward", maxf(direction.y, 0.0))


## Says how far autopilot actually moved the body, so a headless run can tell a
## working camera-pan binding from a table that simply does not move anyone.
func _report_walk() -> void:
	if _walk_reported:
		return
	# Wait past the spawn reset: an owner is created at the world origin and the
	# authority moves it to its seed site, so a sample taken at the first frame
	# would report that snap as walking.
	if _walk_start == Vector3.INF:
		if _elapsed >= 1.0:
			_walk_start = _owner.global_position
			print("PL_AUTOPILOT_STATE motile=%s control=%s" % [
				str(_owner.get("_motile")), str(_owner.get("control_enabled"))])
		return
	if _elapsed < 5.0:
		return
	_walk_reported = true
	print("PL_AUTOPILOT_MOVED distance=%.2f" % _owner.global_position.distance_to(_walk_start))


func _axis(action: StringName, strength: float) -> void:
	if strength > 0.0:
		Input.action_press(action, strength)
	else:
		Input.action_release(action)


func _find_owner(node: Node) -> CharacterBody3D:
	for child in node.get_children():
		if child is CharacterBody3D:
			var script := child.get_script() as Script
			if script != null and str(script.resource_path).ends_with(OWNER_SCRIPT):
				return child
		var found := _find_owner(child)
		if found != null:
			return found
	return null
