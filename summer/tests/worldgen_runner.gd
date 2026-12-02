extends SceneTree
## Proves the Summer grove-generation contract before the 620 m body is wired in.
##
## What it checks:
##   - the same seed and version produce the same field and the same checksum;
##   - a different seed moves the field;
##   - neighbouring chunks share an edge exactly, in heights and in mesh vertices;
##   - every drawn mesh vertex equals the field it claims to sample;
##   - scatter is stable across a whole cell, varies across cells and uses
##     several kinds;
##   - the signature names every field parameter and changes with the version;
##   - the measured cost of the 620 m disc, the 5 m authority table and one
##     64 m / 2 m indexed chunk mesh.
##
## It is not a visual test and it does not touch a live World. The field it
## exercises is the production `network/grove_field.gd`; the 620 m body and its
## streamer remain G1 work.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/worldgen_runner.gd

const Field = preload("res://network/grove_field.gd")
const RADIUS := 620.0
const CHUNK_M := 64.0
const CHUNK_CELLS := 32

var failures: Array[String] = []


func _initialize() -> void:
	var grove = Field.grove()
	if grove.seed_value != 1337:
		failures.append("configured seed is %d, expected 1337" % grove.seed_value)
	if not is_equal_approx(grove.radius_m, RADIUS):
		failures.append("configured radius is %.1f, expected %.1f" % [grove.radius_m, RADIUS])
	# Warm the noise caches so the budget is not measuring first-call setup.
	for index in range(100):
		grove.height_at(float(index), float(index % 17))

	_check_determinism(grove)
	_check_seed_variation(grove)
	_check_chunk_seams(grove)
	_check_mesh(grove)
	_check_scatter(grove)
	_check_signature(grove)
	_check_checksum(grove)
	_check_soil(grove)

	var near_budget: Dictionary = grove.sample_disc(2.0)
	var gameplay_budget: Dictionary = grove.sample_disc(5.0)
	var table: Dictionary = grove.coarse_table(5.0)
	if int(table.checksum) != grove.height_checksum(5.0):
		failures.append("coarse table checksum disagrees with height_checksum")
	var soil: Dictionary = grove.soil_grid(5.0)
	var mesh_budget := _measure_mesh(grove)
	var collider_budget := _measure_collider(grove)

	if int(near_budget.samples) < 250000:
		failures.append("2 m disc sampled only %d points" % int(near_budget.samples))
	if int(gameplay_budget.samples) < 45000:
		failures.append("5 m disc sampled only %d points" % int(gameplay_budget.samples))
	if float(near_budget.ms) < 0.0 or float(gameplay_budget.ms) < 0.0:
		failures.append("disc sampling produced a non-finite height")
	if int(table.samples) < 50000:
		failures.append("coarse table has only %d samples" % int(table.samples))
	if int(table.deflate_bytes) <= 0 or int(table.deflate_bytes) >= int(table.raw_bytes):
		failures.append("coarse table did not compress: %d -> %d" % [int(table.raw_bytes), int(table.deflate_bytes)])
	if int(mesh_budget.triangles) != 2048:
		failures.append("64 m / 2 m chunk built %d triangles, expected 2048" % int(mesh_budget.triangles))
	if int(mesh_budget.vertices) != (CHUNK_CELLS + 1) * (CHUNK_CELLS + 1):
		failures.append("64 m / 2 m chunk built %d vertices, expected 1089" % int(mesh_budget.vertices))
	if int(soil.samples) != 61504:
		failures.append("soil grid has %d cells, expected 61504" % int(soil.samples))
	if soil.bytes.size() != 61504 * 8:
		failures.append("soil grid has %d bytes, expected 492032" % soil.bytes.size())

	if failures.is_empty():
		print("SUMMER_WORLDGEN_OK version=%d seed=1337 radius=%.0f signature=%d samples_2m=%d ms_2m=%.1f samples_5m=%d ms_5m=%.1f table_samples=%d table_ms=%.1f table_raw_kb=%.1f table_deflate_kb=%.1f soil_samples=%d soil_ms=%.1f soil_raw_kb=%.1f soil_deflate_kb=%.1f chunk_tris=%d chunk_verts=%d chunk_ms=%.2f collider_ms=%.2f deterministic=true seams=true mesh_parity=true scatter=true checksum=%d" % [
			Field.VERSION,
			RADIUS,
			int(grove.signature_hash()),
			int(near_budget.samples),
			float(near_budget.ms),
			int(gameplay_budget.samples),
			float(gameplay_budget.ms),
			int(table.samples),
			float(table.ms),
			float(table.raw_bytes) / 1024.0,
			float(table.deflate_bytes) / 1024.0,
			int(soil.samples),
			float(soil.ms),
			float(soil.raw_bytes) / 1024.0,
			float(soil.deflate_bytes) / 1024.0,
			int(mesh_budget.triangles),
			int(mesh_budget.vertices),
			float(mesh_budget.ms),
			float(collider_budget.ms),
			int(grove.height_checksum(5.0)),
		])
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_WORLDGEN_FAIL %s" % message)
	quit(1)


func _check_determinism(grove) -> void:
	var points: Array[Vector2] = []
	for index in range(64):
		var angle := TAU * float(index) / 64.0
		var distance := 37.0 + float(index % 11) * 50.0
		points.append(Vector2(cos(angle) * distance, sin(angle) * distance))
	for point: Vector2 in points:
		var first: float = grove.height_at(point.x, point.y)
		var second: float = grove.height_at(point.x, point.y)
		if first != second:
			failures.append("height changed between calls at %s" % str(point))
		if not is_finite(first):
			failures.append("non-finite height at %s" % str(point))
		var normal: Vector3 = grove.normal_at(point.x, point.y)
		if not normal.is_finite() or absf(normal.length() - 1.0) > 0.0001:
			failures.append("bad normal at %s: %s" % [str(point), str(normal)])


func _check_seed_variation(grove) -> void:
	var other = Field.grove(1338)
	var changed := 0
	for index in range(64):
		var angle := TAU * float(index) / 64.0
		var distance := 37.0 + float(index % 11) * 50.0
		var point := Vector2(cos(angle) * distance, sin(angle) * distance)
		if grove.height_at(point.x, point.y) != other.height_at(point.x, point.y):
			changed += 1
	if changed < 16:
		failures.append("a new seed changed only %d of 64 samples" % changed)


func _check_chunk_seams(grove) -> void:
	var left: PackedFloat32Array = grove.chunk_heights(0, 0, CHUNK_M, CHUNK_CELLS)
	var right: PackedFloat32Array = grove.chunk_heights(1, 0, CHUNK_M, CHUNK_CELLS)
	for iz in range(CHUNK_CELLS + 1):
		var left_index := iz * (CHUNK_CELLS + 1) + CHUNK_CELLS
		var right_index := iz * (CHUNK_CELLS + 1)
		if left[left_index] != right[right_index]:
			failures.append("chunk seam differs at row %d: %.6f vs %.6f" % [
				iz, left[left_index], right[right_index],
			])
			return
	# The other axis is the same contract; check one point pair so a transposed
	# index cannot pass the first edge.
	var below: PackedFloat32Array = grove.chunk_heights(0, 1, CHUNK_M, CHUNK_CELLS)
	var last_row := CHUNK_CELLS * (CHUNK_CELLS + 1)
	for ix in range(CHUNK_CELLS + 1):
		if left[last_row + ix] != below[ix]:
			failures.append("chunk seam differs across z at column %d" % ix)
			return


## The heights test above can pass while the mesh is offset. This reads the
## drawn vertices back and compares each one with the field, then compares the
## shared edge of two neighbouring meshes.
func _check_mesh(grove) -> void:
	var left: ArrayMesh = grove.build_chunk_mesh(0, 0, CHUNK_M, CHUNK_CELLS)
	var arrays: Array = left.surface_get_arrays(0)
	if arrays.is_empty():
		failures.append("left chunk has no surface")
		return
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var normals: PackedVector3Array = arrays[Mesh.ARRAY_NORMAL]
	if vertices.size() != (CHUNK_CELLS + 1) * (CHUNK_CELLS + 1):
		failures.append("left chunk has %d vertices, expected %d" % [
			vertices.size(), (CHUNK_CELLS + 1) * (CHUNK_CELLS + 1),
		])
		return
	if normals.size() != vertices.size():
		failures.append("left chunk has %d normals for %d vertices" % [normals.size(), vertices.size()])
	for index in range(vertices.size()):
		var vertex := vertices[index]
		if not vertex.is_finite():
			failures.append("left chunk vertex %d is not finite" % index)
			return
		if absf(vertex.y - grove.height_at(vertex.x, vertex.z)) > 0.0001:
			failures.append("left chunk vertex %d is off the field: %.6f vs %.6f" % [
				index, vertex.y, grove.height_at(vertex.x, vertex.z),
			])
			return
		if absf(normals[index].length() - 1.0) > 0.0001:
			failures.append("left chunk normal %d is not unit length" % index)
			return

	var right: ArrayMesh = grove.build_chunk_mesh(1, 0, CHUNK_M, CHUNK_CELLS)
	var right_arrays: Array = right.surface_get_arrays(0)
	var right_vertices: PackedVector3Array = right_arrays[Mesh.ARRAY_VERTEX]
	for iz in range(CHUNK_CELLS + 1):
		var left_index := iz * (CHUNK_CELLS + 1) + CHUNK_CELLS
		var right_index := iz * (CHUNK_CELLS + 1)
		if not vertices[left_index].is_equal_approx(right_vertices[right_index]):
			failures.append("mesh seam differs at row %d" % iz)
			return

	var negative: ArrayMesh = grove.build_chunk_mesh(-1, -1, CHUNK_M, CHUNK_CELLS)
	if negative.get_faces().size() / 3 != 2048:
		failures.append("negative chunk built %d triangles" % (negative.get_faces().size() / 3))


func _check_scatter(grove) -> void:
	var first: Dictionary = grove.scatter_at(12.0, -7.0)
	# These points are in the same 2 m cell but not at its centre. The biome
	# read must come from the centre too, or a threshold can change the object
	# inside one cell.
	var same_cell: Dictionary = grove.scatter_at(13.9, -6.1)
	if first != same_cell:
		failures.append("scatter changed inside one cell: %s vs %s" % [str(first), str(same_cell)])
		return
	var kinds := {}
	var placed := 0
	for iz in range(100):
		for ix in range(100):
			var point := Vector2(-100.0 + float(ix) * 2.0, -100.0 + float(iz) * 2.0)
			var scatter: Dictionary = grove.scatter_at(point.x, point.y)
			var kind := String(scatter.kind)
			kinds[kind] = true
			if kind != "none":
				placed += 1
	if placed < 400 or placed > 2200:
		failures.append("scatter density placed %d of 10,000 cells outside 400..2200" % placed)
	if kinds.size() < 3:
		failures.append("scatter produced only %d kinds" % kinds.size())
	var other = Field.grove(1338)
	var changed := 0
	for index in range(100):
		var point := Vector2(-100.0 + float(index) * 2.0, 40.0)
		if grove.scatter_at(point.x, point.y) != other.scatter_at(point.x, point.y):
			changed += 1
	if changed < 20:
		failures.append("a new seed changed only %d of 100 scatter cells" % changed)


func _check_signature(grove) -> void:
	var signature: String = grove.signature()
	if not signature.contains("seed-1337"):
		failures.append("signature does not name the seed: %s" % signature)
	for name in ["macro", "hills", "detail", "grain", "temperature", "moisture"]:
		if not signature.contains(name + "-"):
			failures.append("signature omits field %s: %s" % [name, signature])
	if signature.length() < 200:
		failures.append("signature is only %d characters; it cannot cover the parameters" % signature.length())
	if signature == grove.signature_with_version(Field.VERSION + 1):
		failures.append("signature ignores the generator version")
	if signature != grove.signature():
		failures.append("signature changed between calls")
	var same = Field.grove()
	if signature != same.signature():
		failures.append("the same seed produced a different signature")


func _check_checksum(grove) -> void:
	var first: int = grove.height_checksum(5.0)
	if first != grove.height_checksum(5.0):
		failures.append("height checksum changed between calls")
		return
	var other = Field.grove(1338)
	if first == other.height_checksum(5.0):
		failures.append("height checksum ignores the seed")


func _check_soil(grove) -> void:
	var first: Dictionary = grove.soil_grid(5.0)
	var again: Dictionary = grove.soil_grid(5.0)
	if first.bytes != again.bytes:
		failures.append("soil grid changed between calls")
		return
	if String(first.encoding) != "soil.v1":
		failures.append("soil encoding is %s, expected soil.v1" % String(first.encoding))
		return
	var maxima: Array = first.maxima
	if maxima != [500, 500, 500, 400]:
		failures.append("soil maxima are %s, expected 500/500/500/400" % str(maxima))
		return
	var kinds := {}
	for index in range(0, mini(first.bytes.size(), 80000), 8):
		kinds[first.bytes.decode_u16(index)] = true
		for channel in range(4):
			if first.bytes.decode_u16(index + channel * 2) > int(maxima[channel]):
				failures.append("soil cell %d channel %d exceeds its maximum" % [index / 8, channel])
				return
	if kinds.size() < 10:
		failures.append("soil light channel has only %d values in 10,000 cells" % kinds.size())
	var other = Field.grove(1338)
	if first.bytes == other.soil_grid(5.0).bytes:
		failures.append("soil grid ignores the seed")


func _measure_mesh(grove) -> Dictionary:
	var begin := Time.get_ticks_usec()
	var mesh: ArrayMesh = grove.build_chunk_mesh(0, 0, CHUNK_M, CHUNK_CELLS)
	var elapsed := Time.get_ticks_usec() - begin
	var arrays: Array = mesh.surface_get_arrays(0)
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	return {
		"triangles": mesh.get_faces().size() / 3,
		"vertices": vertices.size(),
		"ms": float(elapsed) / 1000.0,
	}


func _measure_collider(grove) -> Dictionary:
	var mesh: ArrayMesh = grove.build_chunk_mesh(0, 0, CHUNK_M, CHUNK_CELLS)
	var begin := Time.get_ticks_usec()
	var shape: ConcavePolygonShape3D = mesh.create_trimesh_shape()
	var elapsed := Time.get_ticks_usec() - begin
	if shape == null or shape.get_faces().is_empty():
		failures.append("chunk collider is empty")
	return {"ms": float(elapsed) / 1000.0}
