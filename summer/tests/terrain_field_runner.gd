extends SceneTree
## Checks the seeded shared height field used by both the authority and client.
## It is not a visual test: it proves the field is finite, reproducible, varied
## and bounded within the M1 arena, and that the normal is a unit vector.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/terrain_field_runner.gd

const Terrain = preload("res://network/terrain.gd")
const Planet = preload("res://network/planet.gd")
const Surface = preload("res://network/planet_surface.gd")
## The five samples this runner has always used. These are the live arena's
## exact heights after the flat field was composed with the planet patch
## (relief plus curvature at the site); a refactor that shifts the ground must
## fail here, not just stay inside the same range.
const GOLDEN_HEIGHTS: Array[float] = [
	0.125077111,
	0.220374226,
	0.0,
	0.517160092,
	-0.167243592,
]

var failures: Array[String] = []


func _initialize() -> void:
	var samples: Array[Vector2] = [
		Vector2(-39.0, -39.0),
		Vector2(-24.0, 17.0),
		Vector2(0.0, 0.0),
		Vector2(13.0, -31.0),
		Vector2(39.0, 39.0),
	]
	var first: Array[float] = []
	var minimum := INF
	var maximum := -INF
	var sample_index := 0
	for point: Vector2 in samples:
		var height := Terrain.height_at(point.x, point.y)
		if not is_finite(height):
			failures.append("non-finite height at %s" % str(point))
		if absf(height - GOLDEN_HEIGHTS[sample_index]) > 0.0001:
			failures.append("height at %s moved: %.9f, expected %.9f" % [
				str(point), height, GOLDEN_HEIGHTS[sample_index],
			])
		sample_index += 1
		first.append(height)
		minimum = minf(minimum, height)
		maximum = maxf(maximum, height)
		var normal := Terrain.normal_at(point.x, point.y)
		if not normal.is_finite() or absf(normal.length() - 1.0) > 0.0001:
			failures.append("bad normal at %s: %s" % [str(point), str(normal)])

	# The same call must return the same field. This is the non-negotiable
	# shared-world property: the authority and the client call this function,
	# not a synced mesh.
	for index in range(samples.size()):
		var point: Vector2 = samples[index]
		if not is_equal_approx(Terrain.height_at(point.x, point.y), first[index]):
			failures.append("height changed between calls at %s" % str(point))

	# A seed that changes nothing is a decorated constant, not a generated
	# world. Exercise the same field builder with the next seed and require the
	# samples to move; then restore the configured seed for the remaining checks.
	if Terrain.seed_value() != 1337:
		failures.append("configured terrain seed is %d, expected 1337" % Terrain.seed_value())
	Terrain.set_seed_for_testing(1338)
	var seed_changed := false
	for index in range(samples.size()):
		var point: Vector2 = samples[index]
		if not is_equal_approx(Terrain.height_at(point.x, point.y), first[index]):
			seed_changed = true
	if not seed_changed:
		failures.append("changing the seed did not change the field")
	Terrain.clear_seed_for_testing()
	for index in range(samples.size()):
		var point: Vector2 = samples[index]
		if not is_equal_approx(Terrain.height_at(point.x, point.y), first[index]):
			failures.append("configured field changed after the seed test at %s" % str(point))

	if maximum - minimum < 0.1:
		failures.append("field is effectively flat (range %.3f)" % (maximum - minimum))
	if minimum < -8.0 or maximum > 8.0:
		failures.append("field leaves the M1 arena height bound: %.3f..%.3f" % [minimum, maximum])
	if not is_equal_approx(Terrain.extent(), 80.0):
		failures.append("arena extent changed")

	# The arena is a patch of the planet, not a flat plane that merely happens to
	# be near one. The site is level, its normal tilts away from the tangent
	# plane, gravity follows the normal, and the sphere drops below its tangent.
	if absf(Surface.ground_height(0.0, 0.0)) > 0.0001:
		failures.append("planet patch is not level at its site")
	var site_normal := Surface.normal_at(0.0, 0.0)
	if site_normal.distance_to(Vector3.UP) > 0.0001:
		failures.append("planet site normal is not local up: %s" % str(site_normal))
	var edge_normal := Surface.normal_at(39.0, 39.0)
	if edge_normal.distance_to(Vector3.UP) < 0.0000001:
		failures.append("planet normal did not tilt across the arena")
	var gravity := Surface.gravity_at(0.0, 0.0)
	if gravity.dot(Vector3.UP) > -0.9999 or absf(gravity.length() - 1.0) > 0.0001:
		failures.append("planet gravity is not local down: %s" % str(gravity))
	if Surface.horizon_drop(80.0) <= 0.0:
		failures.append("planet curvature has no drop")
	if not is_equal_approx(Terrain.soil_moisture_at(13.0, -31.0), Planet.soil_moisture_at(Vector2(13.0, -31.0))):
		failures.append("terrain soil is not the planet patch soil")

	if failures.is_empty():
		print("SUMMER_TERRAIN_FIELD_OK seed=%d deterministic=true varied=true seed_varies=true range=%.3f..%.3f" % [Terrain.seed_value(), minimum, maximum])
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_TERRAIN_FIELD_FAIL %s" % message)
	quit(1)
