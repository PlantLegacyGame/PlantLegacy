class_name GroveField
extends RefCounted
## The shared grove field for the Summer port. One implementation, two presets:
## `legacy_arena()` pins the live 80 m square M1 arena exactly, and `grove()` is
## the 620 m cap the measured generation contract describes. Both sides call the
## same pure function, so no terrain mesh crosses the network.
##
## The 620 m preset carries the generation contract: one parameter table, a
## versioned signature, biomes, hash-placed scatter, an indexed chunk mesh and a
## compact authoritative table. The 80 m preset keeps the M1 arena running while
## G1 builds the body and streamer that will use the larger preset.

const Config = preload("res://network/config.gd")
const VERSION := 1
const CELL_M := 2.0
const RIM_FADE_FRACTION := 0.28
const LEGACY_RADIUS_M := 40.0
const LEGACY_NORMAL_EPSILON := 0.25
const SCATTER_SALT := 0x5ca77e
const CHECKSUM_SPACING_M := 5.0
const HEIGHT_QUANTIZE := 256.0

## The gameplay soil grid mirrors config/resources.json: 248 x 248 cells of 5 m
## by default, 1240 m across, with the same maxima. The size, spacing and maxima
## are read at construction; a non-square config is rejected, not stretched.
## Values are uint16 in those units, not a separate 0-255 encoding, so
## Growth.absorb_resources can read a cell without inventing a scale.
const SOIL_GRID_CELLS := 248
const SOIL_CELL_M := 5.0
const SOIL_MAX_LIGHT := 500
const SOIL_MAX_MOISTURE := 500
const SOIL_MAX_MINERALS := 500
const SOIL_MAX_GROUNDWATER := 400

const BIOME_WET := 0.22
const BIOME_COLD := -0.22
const BIOME_DRY_TEMP := 0.24
const BIOME_DRY_MOISTURE := -0.12

## One owner for the field's numbers. The signature is built from the active
## table, so a changed frequency, amplitude, octave count or gain cannot leave
## the signature unchanged.
const GROVE_FIELD_PARAMS := {
	"macro": {"offset": 11, "frequency": 0.0016, "octaves": 4, "gain": 0.52, "amplitude": 12.0},
	"hills": {"offset": 47, "frequency": 0.008, "octaves": 4, "gain": 0.48, "amplitude": 4.0},
	"detail": {"offset": 71, "frequency": 0.045, "octaves": 3, "gain": 0.42, "amplitude": 0.6},
	"grain": {"offset": 97, "frequency": 0.22, "octaves": 2, "gain": 0.40, "amplitude": 0.08},
	"temperature": {"offset": 131, "frequency": 0.0012, "octaves": 3, "gain": 0.50, "amplitude": 0.0},
	"moisture": {"offset": 157, "frequency": 0.0016, "octaves": 3, "gain": 0.50, "amplitude": 0.0},
}

## The live M1 arena's exact three-field table. It is deliberately separate from
## the 620 m table: replacing the arena is G1's body work, not a silent change to
## the playable slice.
const LEGACY_FIELD_PARAMS := {
	"broad": {"offset": 11, "frequency": 0.026, "octaves": 4, "gain": 0.52, "amplitude": 1.15},
	"hills": {"offset": 47, "frequency": 0.085, "octaves": 3, "gain": 0.48, "amplitude": 0.38},
	"detail": {"offset": 71, "frequency": 0.31, "octaves": 2, "gain": 0.42, "amplitude": 0.09},
}

var seed_value: int
var radius_m: float
var field_params: Dictionary
var circular := true
var rim_fade_fraction := RIM_FADE_FRACTION
var cell_m := CELL_M
var normal_epsilon := 0.5
var soil_cells := SOIL_GRID_CELLS
var soil_spacing := SOIL_CELL_M
var soil_square := true
var soil_maxima: Array[int] = [SOIL_MAX_LIGHT, SOIL_MAX_MOISTURE, SOIL_MAX_MINERALS, SOIL_MAX_GROUNDWATER]

var _noises: Dictionary = {}
var _layers: Array[FastNoiseLite] = []
var _amplitudes := PackedFloat32Array()
## Direct slots for the 3- and 4-layer presets. Array indexing in the inner
## sampling loop is measurably slower than these members.
var _layer0: FastNoiseLite
var _layer1: FastNoiseLite
var _layer2: FastNoiseLite
var _layer3: FastNoiseLite
var _amp0 := 0.0
var _amp1 := 0.0
var _amp2 := 0.0
var _amp3 := 0.0
var _temperature: FastNoiseLite
var _moisture: FastNoiseLite
var _checksum_cache: Dictionary = {}


## The 620 m playable cap. G1 replaces the live arena with this preset once the
## ring streamer and save guard exist. The radius and rim come from the canonical
## terrain config; the layered table stays here until G1 maps every layer to a
## config key.
static func grove(world_seed: int = -1, grove_radius_m: float = -1.0) -> GroveField:
	var actual_seed := world_seed if world_seed >= 0 else Config.integer("terrain", "seed", 1337)
	var radius := grove_radius_m if grove_radius_m > 0.0 else Config.number("terrain", "patch_radius_m", 620.0)
	var rim := Config.number("terrain", "rim_fade_fraction", RIM_FADE_FRACTION)
	return GroveField.new(actual_seed, radius, GROVE_FIELD_PARAMS, true, rim, 0.5, CELL_M)


## The 80 m square arena, preserved exactly for the current playable slice.
static func legacy_arena(world_seed: int) -> GroveField:
	return GroveField.new(world_seed, LEGACY_RADIUS_M, LEGACY_FIELD_PARAMS, false, 0.0, LEGACY_NORMAL_EPSILON, CELL_M)


func _init(
	world_seed: int,
	grove_radius_m: float,
	params: Dictionary = GROVE_FIELD_PARAMS,
	is_circular := true,
	rim_fade := RIM_FADE_FRACTION,
	normal_eps := 0.5,
	scatter_cell_m := CELL_M,
) -> void:
	seed_value = world_seed
	radius_m = grove_radius_m
	field_params = params
	circular = is_circular
	rim_fade_fraction = rim_fade
	normal_epsilon = normal_eps
	cell_m = scatter_cell_m
	# The soil grid mirrors config/resources.json, the owner of grid size and
	# maxima. A width/height mismatch is a hard error, not a stretched grid.
	soil_cells = Config.integer("resources", "grid_width", SOIL_GRID_CELLS)
	var soil_height := Config.integer("resources", "grid_height", soil_cells)
	if soil_height != soil_cells:
		soil_square = false
		push_error("resources grid is %d x %d, the field needs a square grid" % [soil_cells, soil_height])
		soil_cells = 0
	soil_spacing = Config.number("resources", "tile_size", SOIL_CELL_M)
	soil_maxima = [
		Config.integer("resources", "max_light", SOIL_MAX_LIGHT),
		Config.integer("resources", "max_moisture", SOIL_MAX_MOISTURE),
		Config.integer("resources", "max_minerals", SOIL_MAX_MINERALS),
		Config.integer("resources", "groundwater_capacity", SOIL_MAX_GROUNDWATER),
	]
	for name: String in field_params:
		var noise := _field_for(name)
		_noises[name] = noise
		var amplitude := float(field_params[name].amplitude)
		# Height sampling is the hot path: keep the active layers in arrays, not
		# a dictionary lookup and a string key per sample.
		if amplitude != 0.0:
			_layers.append(noise)
			_amplitudes.append(amplitude)
	if _layers.size() > 0:
		_layer0 = _layers[0]
		_amp0 = _amplitudes[0]
	if _layers.size() > 1:
		_layer1 = _layers[1]
		_amp1 = _amplitudes[1]
	if _layers.size() > 2:
		_layer2 = _layers[2]
		_amp2 = _amplitudes[2]
	if _layers.size() > 3:
		_layer3 = _layers[3]
		_amp3 = _amplitudes[3]
	if _noises.has("temperature"):
		_temperature = _noises["temperature"]
	if _noises.has("moisture"):
		_moisture = _noises["moisture"]


func _field_for(name: String) -> FastNoiseLite:
	var params: Dictionary = field_params[name]
	var noise := FastNoiseLite.new()
	noise.seed = seed_value + int(params.offset)
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = float(params.frequency)
	noise.fractal_type = FastNoiseLite.FRACTAL_FBM
	noise.fractal_octaves = int(params.octaves)
	noise.fractal_gain = float(params.gain)
	noise.fractal_lacunarity = 2.0
	return noise


## The one surface both sides evaluate. Metres in the flat play frame; the
## planet is a placement, not a second coordinate system.
func height_at(x: float, z: float) -> float:
	if not is_finite(x) or not is_finite(z):
		return 0.0
	var distance := sqrt(x * x + z * z)
	if circular and distance >= radius_m:
		return 0.0
	var height := 0.0
	# The two presets have three and four height layers. Unrolling those keeps
	# the measured field within a few percent of the original direct calls;
	# the generic loop is the fallback for any future preset.
	if _layers.size() == 4:
		height = _layer0.get_noise_2d(x, z) * _amp0
		height += _layer1.get_noise_2d(x, z) * _amp1
		height += _layer2.get_noise_2d(x, z) * _amp2
		height += _layer3.get_noise_2d(x, z) * _amp3
	elif _layers.size() == 3:
		height = _layer0.get_noise_2d(x, z) * _amp0
		height += _layer1.get_noise_2d(x, z) * _amp1
		height += _layer2.get_noise_2d(x, z) * _amp2
	else:
		for index in range(_layers.size()):
			height += _layers[index].get_noise_2d(x, z) * _amplitudes[index]
	# The cap has to meet the coarse planet at its rim. The relief fades to the
	# base sphere over the last quarter of the radius, so the seam is a change of
	# sampling density, not a cliff. The arena preset has no fade.
	if rim_fade_fraction > 0.0:
		var fade_start := radius_m * (1.0 - rim_fade_fraction)
		var fade := smoothstep(fade_start, radius_m, distance)
		height *= 1.0 - fade
	return height


func normal_at(x: float, z: float) -> Vector3:
	var e := normal_epsilon
	var dx := height_at(x + e, z) - height_at(x - e, z)
	var dz := height_at(x, z + e) - height_at(x, z - e)
	var normal := Vector3(-dx, 2.0 * e, -dz)
	if normal.length_squared() < 0.0000001:
		return Vector3.UP
	return normal.normalized()


## Four coarse climate/cover labels. A biome is a content rule: it changes
## palette and scatter, never whether a gameplay value is legal.
func biome_at(x: float, z: float) -> String:
	if _temperature == null or _moisture == null:
		return "meadow"
	var temperature := _temperature.get_noise_2d(x, z)
	var moisture := _moisture.get_noise_2d(x, z)
	if moisture > BIOME_WET:
		return "wet"
	if temperature < BIOME_COLD:
		return "cold"
	if temperature > BIOME_DRY_TEMP and moisture < BIOME_DRY_MOISTURE:
		return "dry"
	return "meadow"


## One square chunk of heights, including both edges. Neighbouring chunks call
## this with global coordinates, so their shared edge is bit-identical without a
## weld pass or a merge tolerance.
func chunk_heights(chunk_x: int, chunk_z: int, chunk_m: float, cells: int) -> PackedFloat32Array:
	var step := chunk_m / float(cells)
	var count := cells + 1
	var heights := PackedFloat32Array()
	heights.resize(count * count)
	var index := 0
	for iz in range(count):
		for ix in range(count):
			var x := float(chunk_x) * chunk_m + float(ix) * step
			var z := float(chunk_z) * chunk_m + float(iz) * step
			heights[index] = height_at(x, z)
			index += 1
	return heights


## An indexed 64 m / 2 m chunk: 1,089 vertices and 2,048 triangles. The
## production client builds these arrays off the main thread and attaches only
## the finished resource. Normals come from the height grid, so each vertex is
## sampled once.
func build_chunk_mesh(chunk_x: int, chunk_z: int, chunk_m: float, cells: int) -> ArrayMesh:
	var step := chunk_m / float(cells)
	var origin_x := float(chunk_x) * chunk_m
	var origin_z := float(chunk_z) * chunk_m
	var count := cells + 1
	var heights := PackedFloat32Array()
	heights.resize(count * count)
	for iz in range(count):
		for ix in range(count):
			heights[iz * count + ix] = height_at(
				origin_x + float(ix) * step,
				origin_z + float(iz) * step,
			)

	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for iz in range(count):
		for ix in range(count):
			var x := origin_x + float(ix) * step
			var z := origin_z + float(iz) * step
			var height := heights[iz * count + ix]
			var left := heights[iz * count + maxi(ix - 1, 0)]
			var right := heights[iz * count + mini(ix + 1, cells)]
			var down := heights[maxi(iz - 1, 0) * count + ix]
			var up := heights[mini(iz + 1, cells) * count + ix]
			var normal := Vector3(left - right, 2.0 * step, down - up)
			if normal.length_squared() < 0.0000001:
				normal = Vector3.UP
			else:
				normal = normal.normalized()
			st.set_normal(normal)
			st.set_uv(Vector2(float(ix) / float(cells), float(iz) / float(cells)))
			st.add_vertex(Vector3(x, height, z))
	for iz in range(cells):
		for ix in range(cells):
			var i00 := iz * count + ix
			var i10 := i00 + 1
			var i01 := i00 + count
			var i11 := i01 + 1
			st.add_index(i00)
			st.add_index(i01)
			st.add_index(i11)
			st.add_index(i00)
			st.add_index(i11)
			st.add_index(i10)
	return st.commit()


## A stable id for a generated cell. Scatter may be recomputed on any client;
## it may not depend on draw order, frame time or a random source.
static func hash32(a: int, b: int, c: int, salt: int) -> int:
	var h := (a * 0x1f1f1f1f) & 0xffffffff
	h = (h ^ (b * 0x85ebca6b)) & 0xffffffff
	h = (h ^ (c * 0xc2b2ae35)) & 0xffffffff
	h = (h ^ (salt * 0x27d4eb2f)) & 0xffffffff
	h = (h ^ (h >> 13)) & 0xffffffff
	h = (h * 0x5bd1e995) & 0xffffffff
	h = (h ^ (h >> 15)) & 0xffffffff
	return h


static func unit(hash_value: int) -> float:
	return float(hash_value & 0xffffff) / 16777216.0


## Scatter is scenery, not state: a stone or a tussock has no id and no server
## record. A wild plant a player can harvest is promoted to a server record
## instead, with its own id; this function must never be the only owner of
## something a rule reads.
##
## The hash and the biome are both taken from the cell centre, so a query
## anywhere inside one 2 m cell returns the same object.
func scatter_at(x: float, z: float) -> Dictionary:
	var cell_x := int(floor(x / cell_m))
	var cell_z := int(floor(z / cell_m))
	var center_x := (float(cell_x) + 0.5) * cell_m
	var center_z := (float(cell_z) + 0.5) * cell_m
	var h := hash32(cell_x, cell_z, seed_value, SCATTER_SALT)
	var roll := unit(h)
	var biome := biome_at(center_x, center_z)
	var density := 0.10
	if biome == "wet":
		density = 0.16
	elif biome == "dry":
		density = 0.05
	elif biome == "cold":
		density = 0.07
	var kind := "none"
	if roll < density * 0.35:
		kind = "stone"
	elif roll < density:
		kind = "tussock"
	elif roll < density * 1.08:
		kind = "wild_flower"
	return {
		"cell": Vector2i(cell_x, cell_z),
		"kind": kind,
		"yaw": unit(h >> 8) * TAU,
		"scale": 0.8 + unit(h >> 16) * 0.5,
	}


## Samples a whole disc at one spacing and returns its cost. This is the
## arithmetic the generator plan is built on, measured rather than assumed.
func sample_disc(spacing_m: float) -> Dictionary:
	var count := int(floor(2.0 * radius_m / spacing_m)) + 1
	var start := -radius_m
	var samples := 0
	var begin := Time.get_ticks_usec()
	for iz in range(count):
		for ix in range(count):
			var x := start + float(ix) * spacing_m
			var z := start + float(iz) * spacing_m
			if x * x + z * z > radius_m * radius_m:
				continue
			var height := height_at(x, z)
			if not is_finite(height):
				return {"samples": samples, "ms": -1.0}
			samples += 1
	var elapsed := Time.get_ticks_usec() - begin
	return {"samples": samples, "ms": float(elapsed) / 1000.0}


## The compact authoritative height table: 5 m spacing, 1/256 m quantisation,
## deflated. It is the fallback when a seed alone is not trusted across
## platforms; the base world is never stored as a mesh or as JSON rows.
func coarse_table(spacing_m: float) -> Dictionary:
	var count := int(floor(2.0 * radius_m / spacing_m)) + 1
	var start := -radius_m
	var quantized := PackedByteArray()
	quantized.resize(count * count * 2)
	var begin := Time.get_ticks_usec()
	var index := 0
	var h := 2166136261
	for iz in range(count):
		for ix in range(count):
			var x := start + float(ix) * spacing_m
			var z := start + float(iz) * spacing_m
			var value := int(round(height_at(x, z) * HEIGHT_QUANTIZE))
			quantized.encode_s16(index * 2, value)
			h = (h ^ (value & 0xffffffff)) & 0xffffffff
			h = (h * 16777619) & 0xffffffff
			index += 1
	var compressed := quantized.compress(FileAccess.COMPRESSION_DEFLATE)
	_checksum_cache["%.3f" % spacing_m] = h
	var elapsed := Time.get_ticks_usec() - begin
	return {
		"samples": count * count,
		"raw_bytes": quantized.size(),
		"deflate_bytes": compressed.size(),
		"spacing_m": spacing_m,
		"checksum": h,
		"ms": float(elapsed) / 1000.0,
	}


## The 5 m soil grid the plant loop needs. Four uint16 values per cell in the
## units config/resources.json already uses (light/moisture/minerals 0-500,
## groundwater 0-400): 480.5 KiB raw for the whole grid. Unlike terrain this is
## state once players touch it, so the production port saves the packed grid;
## this preset proves the generation cost, the size and the units.
## A field with an invalid soil configuration cannot produce a save or a
## manifest. Callers fail closed instead of committing a field they cannot use.
func valid() -> bool:
	return soil_square and soil_cells > 0


func soil_grid(spacing_m: float = -1.0) -> Dictionary:
	if not soil_square or soil_cells <= 0:
		push_error("soil_grid refused: resources grid must be square")
		return {}
	if _moisture == null or _temperature == null:
		push_error("soil_grid requires the climate layers; the legacy arena has none")
		return {}
	var cells := soil_cells
	var spacing := spacing_m if spacing_m > 0.0 else soil_spacing
	var start := -float(cells) * spacing * 0.5
	var heights := PackedFloat32Array()
	heights.resize(cells * cells)
	var begin := Time.get_ticks_usec()
	for iz in range(cells):
		for ix in range(cells):
			heights[iz * cells + ix] = height_at(
				start + (float(ix) + 0.5) * spacing,
				start + (float(iz) + 0.5) * spacing,
			)
	var bytes := PackedByteArray()
	bytes.resize(cells * cells * 8)
	for iz in range(cells):
		for ix in range(cells):
			var index := iz * cells + ix
			var x := start + (float(ix) + 0.5) * spacing
			var z := start + (float(iz) + 0.5) * spacing
			var height := heights[index]
			var left := heights[iz * cells + maxi(ix - 1, 0)]
			var right := heights[iz * cells + mini(ix + 1, cells - 1)]
			var down := heights[maxi(iz - 1, 0) * cells + ix]
			var up := heights[mini(iz + 1, cells - 1) * cells + ix]
			var slope := maxf(absf(left - right), absf(down - up)) / maxf(spacing, 0.001)
			var moisture_noise := _moisture.get_noise_2d(x, z)
			var temperature := _temperature.get_noise_2d(x, z)
			var wet := clampf(0.55 + moisture_noise * 0.35 - maxf(height, 0.0) * 0.015, 0.0, 1.0)
			var light := clampf(0.90 - slope * 0.5 + temperature * 0.05, 0.0, 1.0)
			var minerals := clampf(0.50 + temperature * 0.2 + (1.0 - wet) * 0.1, 0.0, 1.0)
			var groundwater := clampf(wet * 0.8 + maxf(-height, 0.0) * 0.03, 0.0, 1.0)
			bytes.encode_u16(index * 8, _quantize_unit(light, soil_maxima[0]))
			bytes.encode_u16(index * 8 + 2, _quantize_unit(wet, soil_maxima[1]))
			bytes.encode_u16(index * 8 + 4, _quantize_unit(minerals, soil_maxima[2]))
			bytes.encode_u16(index * 8 + 6, _quantize_unit(groundwater, soil_maxima[3]))
	var compressed := bytes.compress(FileAccess.COMPRESSION_DEFLATE)
	var elapsed := Time.get_ticks_usec() - begin
	return {
		"encoding": "soil.v1",
		"samples": cells * cells,
		"bytes": bytes,
		"raw_bytes": bytes.size(),
		"deflate_bytes": compressed.size(),
		"spacing_m": spacing,
		"maxima": soil_maxima.duplicate(),
		"ms": float(elapsed) / 1000.0,
	}


static func _quantize_unit(value: float, maximum: int) -> int:
	return clampi(int(round(value * float(maximum))), 0, maximum)


## The save guard. A persisted grove stores this with the seed and generator
## version; a restore that recomputes a different checksum must stop rather than
## shift the ground under plants that were placed on the old field.
func height_checksum(spacing_m: float = CHECKSUM_SPACING_M) -> int:
	var key := "%.3f" % spacing_m
	if _checksum_cache.has(key):
		return int(_checksum_cache[key])
	var count := int(floor(2.0 * radius_m / spacing_m)) + 1
	var start := -radius_m
	var h := 2166136261
	for iz in range(count):
		for ix in range(count):
			var x := start + float(ix) * spacing_m
			var z := start + float(iz) * spacing_m
			var value := int(round(height_at(x, z) * HEIGHT_QUANTIZE))
			h = (h ^ (value & 0xffffffff)) & 0xffffffff
			h = (h * 16777619) & 0xffffffff
	_checksum_cache[key] = h
	return h


## A seed is not a contract by itself: a code or config change can move the same
## seed's field. Store the version and this signature with the save, and refuse a
## silent regeneration when they differ.
func signature_with_version(version_number: int) -> String:
	var parts: Array[String] = [
		"grove-v%d" % version_number,
		"seed-%d" % seed_value,
		"radius-%d" % int(radius_m),
		"circular-%s" % str(circular),
		"cell-%.3f" % cell_m,
		"rim-%.4f" % rim_fade_fraction,
		"scatter-%d" % SCATTER_SALT,
		"checksum-%.3f" % CHECKSUM_SPACING_M,
		"quant-%.1f" % HEIGHT_QUANTIZE,
		"soil-%dx%d-%.3f-%d-%d-%d-%d" % [
			soil_cells, soil_cells, soil_spacing,
			soil_maxima[0], soil_maxima[1], soil_maxima[2], soil_maxima[3],
		],
		"biome-%.3f-%.3f-%.3f-%.3f" % [
			BIOME_WET, BIOME_COLD, BIOME_DRY_TEMP, BIOME_DRY_MOISTURE,
		],
	]
	for name: String in field_params:
		var params: Dictionary = field_params[name]
		parts.append("%s-%.6f-%.4f-%d-%.3f-%.3f" % [
			name, float(params.frequency), float(params.amplitude),
			int(params.octaves), float(params.gain), float(params.offset),
		])
	var text := ""
	for part: String in parts:
		if not text.is_empty():
			text += "|"
		text += part
	return text


func signature() -> String:
	return signature_with_version(VERSION)


func extent() -> float:
	return radius_m * 2.0


func signature_hash() -> int:
	return hash(signature()) & 0xffffffff
