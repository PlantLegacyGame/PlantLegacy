extends RefCounted
## A procedural globe: the missing spherical planet as one mesh.
##
## The browser's world is a 100 km globe, not a plane. `network/planet.gd` owns
## the rules (geodesy, seeded relief, biomes); this file turns them into a UV
## sphere with per-vertex colours, the way the browser's globe is built from its
## terrain field. It is deliberately coarse — the play disc keeps the fine
## field, this is the body seen from far enough that 2 m cells are sub-pixel.

const Planet = preload("res://network/planet.gd")
const Palette = preload("res://client/palette.gd")

const SEGMENTS := 96
const RINGS := 48

const BIOME_ROLES := {
	"ocean": "water_deep",
	"shore": "soil_lit",
	"dry": "soil_mid",
	"rock": "soil_shade",
	"snow": "paper",
	"grass": "leaf_body",
}


## Build a globe of `radius` with relief exaggerated to `relief` world units.
## `ocean_floor` sinks water-covered vertices below the sea shell so a
## translucent sea never z-fights the land.
static func build(radius: float, relief: float, ocean_floor: float = 0.02) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var relief_m := maxf(1.0, Planet.relief_m())
	for ring in RINGS:
		var v0 := PI * float(ring) / float(RINGS)
		var v1 := PI * float(ring + 1) / float(RINGS)
		for segment in SEGMENTS:
			var u0 := TAU * float(segment) / float(SEGMENTS)
			var u1 := TAU * float(segment + 1) / float(SEGMENTS)
			var p00 := _vertex(v0, u0, radius, relief, relief_m, ocean_floor)
			var p10 := _vertex(v1, u0, radius, relief, relief_m, ocean_floor)
			var p01 := _vertex(v0, u1, radius, relief, relief_m, ocean_floor)
			var p11 := _vertex(v1, u1, radius, relief, relief_m, ocean_floor)
			_quad(st, p00, p01, p11, p10)
	return st.commit()


## The direction and colour of one vertex, pre-lit a little by latitude so the
## globe reads as a sphere under a single sun instead of a flat disc.
static func _vertex(polar: float, azimuth: float, radius: float, relief: float, relief_m: float, ocean_floor: float) -> Dictionary:
	var ring := sin(polar)
	var unit := Vector3(ring * cos(azimuth), cos(polar), ring * sin(azimuth)).normalized()
	var biome := Planet.biome_at(unit)
	var normalized := clampf(Planet.height_m(unit) / relief_m, -1.0, 1.0)
	var height := normalized * relief
	if biome == "ocean":
		height = -ocean_floor
	var colour := Palette.role(String(BIOME_ROLES.get(biome, "soil_mid")))
	# The sun comes from +X: the lit face is warmer, the far limb cooler.
	var light := 0.72 + 0.28 * clampf(unit.x * 0.5 + 0.5, 0.0, 1.0)
	return {
		"position": unit * (radius + height),
		"normal": unit,
		"colour": Color(colour.r * light, colour.g * light, colour.b * light),
	}


static func _quad(st: SurfaceTool, a: Dictionary, b: Dictionary, c: Dictionary, d: Dictionary) -> void:
	_triangle(st, a, b, c)
	_triangle(st, a, c, d)


static func _triangle(st: SurfaceTool, a: Dictionary, b: Dictionary, c: Dictionary) -> void:
	var normal: Vector3 = (b.position - a.position).cross(c.position - a.position).normalized()
	for point: Dictionary in [a, b, c]:
		st.set_color(point.colour)
		st.set_normal(normal)
		st.add_vertex(point.position)
