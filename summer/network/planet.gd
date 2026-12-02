extends RefCounted
## The spherical planet, as rules rather than a scene.
##
## The browser's walkable body is a 100 km radius globe (docs/planet-scale.md):
## the play disc is the fine field, the globe is the global relief. The Summer
## port still draws its 80 m arena flat, so this module is the skeleton every
## later spherical system reads: geodetic coordinates, a seeded global height
## field, a surface frame, biomes, and the planet's gravity direction.
##
## Distances are metres and positions are planet-centred. The origin is the
## planet's centre, +Y is the north pole, and a surface point is
## `unit * (radius + height)`.

const Config = preload("res://network/config.gd")

## docs/planet-scale.md: the walkable radius stays 100 km.
const RADIUS_M := 100000.0
## The spawned play area is the browser's 620 m disc (terrain.json
## `patch_radius_m`), not the whole body.
const PLAY_DISC_RADIUS_M := 620.0
## The one site the local arena is anchored to. `planet_surface.gd` and
## `unit_from_local` both use these, so the mesh and soil cannot drift apart.
const SITE_LATITUDE := 30.0
const SITE_LONGITUDE := -120.0


static func radius() -> float:
	return RADIUS_M


static func play_disc_radius() -> float:
	return Config.number("terrain", "patch_radius_m", PLAY_DISC_RADIUS_M)


static func sea_level() -> float:
	return Config.number("water", "sea_level_m", 6.0)


static func gravity() -> float:
	return Config.number("physics", "gravity_mps2", 9.81)


## Global relief. The browser has a dedicated globe, whose scale is not a
## tunable in this config yet; until it is, the globe is the local field's
## amplitude at planet scale. A flat sea of 6 m against 26 m dunes is right for
## the play disc and wrong for a 100 km body, so this keeps a separate ceiling
## and says so instead of pretending the arena is the planet.
static func relief_m() -> float:
	return Config.number("terrain", "surface_amplitude_m", 26.0) * 100.0


## A unit vector for a point `offset` metres east/north of a chosen site. The
## arena uses this through `planet_surface.gd`; longitude shrinks toward the
## poles.
static func unit_from_local(offset: Vector2, site_latitude: float = SITE_LATITUDE, site_longitude: float = SITE_LONGITUDE) -> Vector3:
	var latitude := site_latitude + rad_to_deg(offset.y / RADIUS_M)
	var scale := maxf(0.02, cos(deg_to_rad(clampf(latitude, -89.0, 89.0))))
	var longitude := site_longitude + rad_to_deg(offset.x / (RADIUS_M * scale))
	return unit_from_lat_lon(latitude, longitude)


## Unit vector for geodetic latitude/longitude, degrees. +Y is the north pole,
## longitude 0 faces +X and grows toward +Z.
static func unit_from_lat_lon(latitude_deg: float, longitude_deg: float) -> Vector3:
	var lat := deg_to_rad(clampf(latitude_deg, -90.0, 90.0))
	var lon := deg_to_rad(longitude_deg)
	var ring := cos(lat)
	return Vector3(ring * cos(lon), sin(lat), ring * sin(lon)).normalized()


## Inverse of `unit_from_lat_lon`, degrees in [-90, 90] and [-180, 180).
static func lat_lon_from_unit(unit: Vector3) -> Vector2:
	var direction := unit.normalized()
	var latitude := rad_to_deg(asin(clampf(direction.y, -1.0, 1.0)))
	var longitude := rad_to_deg(atan2(direction.z, direction.x))
	return Vector2(latitude, longitude)


## A point on the surface, or above/below it, in planet-centred metres.
static func surface_position(unit: Vector3, height_m: float = 0.0) -> Vector3:
	return unit.normalized() * (RADIUS_M + height_m)


## Gravity at a surface point always pulls toward the centre.
static func gravity_direction(unit: Vector3) -> Vector3:
	return -unit.normalized()


## A right-handed surface frame: +X east, +Y up, +Z north. East falls back to
## +X at the poles, where every longitude is the same point; north is derived
## from east × up, so it stays perpendicular even there (the first cut chose
## another fallback and gave a pole two identical axes).
static func surface_frame(unit: Vector3) -> Basis:
	var up := unit.normalized()
	var east := up.cross(Vector3.UP)
	if east.length_squared() < 0.000001:
		east = Vector3.RIGHT
	east = east.normalized()
	var north := east.cross(up)
	if north.length_squared() < 0.000001:
		north = Vector3.BACK
	north = north.normalized()
	return Basis(east, up, north)


static func seed_value() -> int:
	return Config.integer("terrain", "seed", 1337)


## The shape inputs `height_m` reads. A save names this instead of sampling one
## elevation and hoping every other amplitude/frequency change also moved it.
static func shape_signature() -> String:
	return "seed-%d:radius-%.0f:relief-%.2f:freq-%.6f:octaves-%d:lacunarity-%.4f:gain-%.4f" % [
		seed_value(), radius(), relief_m(),
		Config.number("terrain", "surface_base_frequency", 0.02),
		Config.integer("terrain", "surface_octaves", 4),
		Config.number("terrain", "surface_lacunarity", 2.0),
		Config.number("terrain", "surface_gain", 0.5),
	]


## Seeded, coherent 3D value noise on the unit sphere. Sampling in 3D (rather
## than in lat/lon) has no seam at the antimeridian and no pinch at the poles.
static func height_m(unit: Vector3) -> float:
	# The terrain field's seed, not the world instance's: the globe must match
	# the ground the browser generates from `terrain.seed` (1337).
	var seed := seed_value()
	var frequency := Config.number("terrain", "surface_base_frequency", 0.02) * 40.0
	var octaves := maxi(1, Config.integer("terrain", "surface_octaves", 4))
	var lacunarity := Config.number("terrain", "surface_lacunarity", 2.0)
	var gain := Config.number("terrain", "surface_gain", 0.5)
	var amplitude := 1.0
	var total := 0.0
	var weight := 0.0
	var point := unit.normalized() * frequency
	for octave in octaves:
		total += _value_noise(point, seed + octave * 101) * amplitude
		weight += amplitude
		amplitude *= gain
		point *= lacunarity
	var normalized := total / maxf(weight, 0.000001)
	return (normalized * 2.0 - 1.0) * relief_m()


## Height above (positive) or below the sea, in metres.
static func elevation_m(unit: Vector3) -> float:
	return height_m(unit) - sea_level()


static func is_ocean(unit: Vector3) -> bool:
	return elevation_m(unit) < 0.0


## Biomes are the browser's vocabulary, decided from latitude, elevation and a
## second noise field standing in for moisture.
static func biome_at(unit: Vector3) -> String:
	var latitude := absf(lat_lon_from_unit(unit).x)
	var elevation := elevation_m(unit)
	if elevation < 0.0:
		return "ocean"
	if elevation < 18.0:
		return "shore"
	if latitude > 72.0:
		return "snow"
	if latitude > 52.0 and height_m(unit) > relief_m() * 0.35:
		return "snow"
	if height_m(unit) > relief_m() * 0.72:
		return "rock"
	var moisture := _value_noise(unit * 9.0, 7717)
	if moisture < 0.32:
		return "dry"
	return "grass"


## Soil resources at a surface direction, in the same units `resources.json`
## uses for a tile. A second noise field stands in for the water table and the
## mineral bed until the terrain volume owns them; growth already accepts these
## as `tile_moisture`/`tile_minerals`.
static func soil_moisture(unit: Vector3) -> float:
	var base := Config.number("resources", "tile_moisture_base", 150.0)
	var wet := _value_noise(unit * 4.5, 991)
	return maxf(0.0, base * (0.45 + wet * 0.9))


static func soil_minerals(unit: Vector3) -> float:
	var base := Config.number("resources", "tile_minerals_base", 30.0)
	var ore := _value_noise(unit * 7.0, 1777)
	return maxf(0.0, base * (0.4 + ore * 1.2))


## Soil for a point `offset` metres from the arena origin: the planet's biome
## value plus a local detail field, so an 80 m patch is a resource field and not
## one constant. The detail is seeded by the same planet seed.
static func soil_moisture_at(offset: Vector2) -> float:
	var broad := soil_moisture(unit_from_local(offset))
	var detail := _value_noise(Vector3(offset.x * 0.035, 733.0, offset.y * 0.035), 991)
	return maxf(0.0, broad * (0.8 + detail * 0.5))


static func soil_minerals_at(offset: Vector2) -> float:
	var broad := soil_minerals(unit_from_local(offset))
	var detail := _value_noise(Vector3(offset.x * 0.06, 1777.0, offset.y * 0.06), 1777)
	return maxf(0.0, broad * (0.75 + detail * 0.6))


## 0..1 fraction of the globe that is dry land, from a deterministic sample.
## A rule of thumb for the HUD and tests; not a stored value.
static func land_fraction(samples: int = 400) -> float:
	var land := 0
	var count := maxi(1, samples)
	for index in count:
		# Fibonacci sphere: even coverage without a pole pinch.
		var y := 1.0 - 2.0 * (float(index) + 0.5) / float(count)
		var ring := sqrt(maxf(0.0, 1.0 - y * y))
		var angle := float(index) * PI * (3.0 - sqrt(5.0))
		var unit := Vector3(cos(angle) * ring, y, sin(angle) * ring)
		if not is_ocean(unit):
			land += 1
	return float(land) / float(count)


static func _value_noise(point: Vector3, seed: int) -> float:
	var base := Vector3i(floori(point.x), floori(point.y), floori(point.z))
	var frac := point - Vector3(base)
	var fade := Vector3(
		frac.x * frac.x * (3.0 - 2.0 * frac.x),
		frac.y * frac.y * (3.0 - 2.0 * frac.y),
		frac.z * frac.z * (3.0 - 2.0 * frac.z),
	)
	var total := 0.0
	for dz in 2:
		for dy in 2:
			for dx in 2:
				var corner := base + Vector3i(dx, dy, dz)
				var hash := _hash(corner.x, corner.y, corner.z, seed)
				var wx := fade.x if dx == 1 else 1.0 - fade.x
				var wy := fade.y if dy == 1 else 1.0 - fade.y
				var wz := fade.z if dz == 1 else 1.0 - fade.z
				total += hash * wx * wy * wz
	return total


static func _hash(x: int, y: int, z: int, seed: int) -> float:
	var value := x * 374761393 + y * 668265263 + z * 1440662683 + seed * 1442695041
	value = (value ^ (value >> 13)) * 1274126177
	value = value ^ (value >> 16)
	return float(value & 0xFFFFFF) / 16777215.0
