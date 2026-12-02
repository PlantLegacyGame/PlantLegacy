extends RefCounted
## The live 80 m arena's ground, shared by both sides.
##
## The local field lives in `network/grove_field.gd`; `network/planet_surface.gd`
## places that 80 m patch on the planet and supplies relief, curvature, normals
## and gravity. Both the authority and the client call the same pure functions,
## so no terrain mesh crosses the network.

const Field = preload("res://network/grove_field.gd")
const Planet = preload("res://network/planet.gd")
const Surface = preload("res://network/planet_surface.gd")
const Config = preload("res://network/config.gd")
const DEFAULT_SEED := 1337

static var _field: GroveField
static var _seed_override := -1


## The canonical seed lives in `config/terrain.json`, not a second project
## setting: the same mirror the TypeScript build and the Summer loader read.
static func seed_value() -> int:
	if _seed_override >= 0:
		return _seed_override
	return Config.integer("terrain", "seed", DEFAULT_SEED)


## The one field the live game is standing on. The save guard and the terrain
## adapter both read this, so a field swap cannot leave the save hashing a
## different preset than the one that produced the plants.
static func live_field() -> GroveField:
	return _configured()


static func _configured() -> GroveField:
	if _field == null:
		_field = Field.legacy_arena(seed_value())
	return _field


## Test-only seed hook. Production reads the config; this lets the field test
## prove two seeds produce different terrain without a second project setting.
static func set_seed_for_testing(value: int) -> void:
	_seed_override = value
	_field = null


static func clear_seed_for_testing() -> void:
	_seed_override = -1
	_field = null


## The ground the game stands on: the local grove field plus the planet patch's
## relief and curvature. One function for mesh, collider and authority spawn.
static func height_at(x: float, z: float) -> float:
	return _configured().height_at(x, z) + Surface.ground_height(x, z)


## The combined surface normal, measured from the composed height field rather
## than the flat field's own normal (which knows nothing about the planet).
static func normal_at(x: float, z: float) -> Vector3:
	var e := 0.25
	var dx := height_at(x + e, z) - height_at(x - e, z)
	var dz := height_at(x, z + e) - height_at(x, z - e)
	return Vector3(-dx, 2.0 * e, -dz).normalized()


static func extent() -> float:
	return _configured().extent()


## Soil under a local point. The authority reads the ground adapter, not the
## planet directly, so replacing the patch cannot leave growth on old soil.
static func soil_moisture_at(x: float, z: float) -> float:
	return Planet.soil_moisture_at(Vector2(x, z))


static func soil_minerals_at(x: float, z: float) -> float:
	return Planet.soil_minerals_at(Vector2(x, z))
