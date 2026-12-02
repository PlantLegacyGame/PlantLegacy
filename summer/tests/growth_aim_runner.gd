extends SceneTree
## The growth gesture is only real if a click produces the direction the
## authority's node sector accepts. This runner drives the same aim function
## the client uses with synthetic camera rays and checks both sides of the
## plant. Run:
##   Summer.exe --headless --path summer --script res://tests/growth_aim_runner.gd

const Growth = preload("res://network/growth.gd")
const GrowthAim = preload("res://client/growth_aim.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var origin := Vector3.ZERO
	# Camera in front of the node (+Z), ray aimed above it: a shoot.
	var up := GrowthAim.direction(
		origin, Vector3(0, 0, 5), Vector3(0.5, 0.4, -0.77).normalized(), Vector3.BACK)
	_expect_bool("up_ok", bool(up.get("ok", false)), true)
	if up.get("ok", false):
		_expect_bool("up_y", float(up.direction.y) > 0.2, true)
		_expect_bool("up_cotyledon", Growth.validate_direction("cotyledon", up.direction).ok, true)
		_expect_bool("up_stem", Growth.validate_direction("stem", up.direction).ok, true)

	# Same camera, ray aimed below it: a root.
	var down := GrowthAim.direction(
		origin, Vector3(0, 0, 5), Vector3(0.5, -0.5, -0.707).normalized(), Vector3.BACK)
	_expect_bool("down_ok", bool(down.get("ok", false)), true)
	if down.get("ok", false):
		_expect_bool("down_y", float(down.direction.y) < -0.2, true)
		_expect_bool("down_radicle", Growth.validate_direction("radicle", down.direction).ok, true)

	# A ray that hits the selected point itself has no direction to offer.
	var centre := GrowthAim.direction(
		origin, Vector3(0, 0, 5), Vector3(0, 0, -1), Vector3.BACK)
	_expect_bool("centre_refused", bool(centre.get("ok", true)), false)
	# A ray parallel to the camera-facing plane cannot define an aim.
	var parallel := GrowthAim.direction(
		origin, Vector3(0, 0, 5), Vector3(1, 0, 0), Vector3.BACK)
	_expect_bool("parallel_refused", bool(parallel.get("ok", true)), false)

	if failures.is_empty():
		print("SUMMER_GROWTH_AIM_OK up=%s down=%s" % [
			Vector3(up.direction).snapped(Vector3.ONE * 0.01),
			Vector3(down.direction).snapped(Vector3.ONE * 0.01),
		])
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_GROWTH_AIM_FAIL %s" % message)
	quit(1)


func _expect_bool(label: String, actual: bool, expected: bool) -> void:
	if actual != expected:
		failures.append("%s: got %s, expected %s" % [label, str(actual), str(expected)])
