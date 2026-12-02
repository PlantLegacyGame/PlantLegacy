extends MeshInstance3D
## A procedural water shell, the skeleton of the browser's ocean.
##
## The browser's sea is a sphere at `water.sea_level_m` with a wave field and a
## shallow body colour from the palette. Summer's arena has no ocean yet, so
## this node draws the global shell the spherical planet needs: a low-poly
## sphere at `Planet.RADIUS_M + sea_level`, slightly transparent, no imported
## texture. Wave displacement is a pure function of direction and time so a
## later mesh or shader can share it and tests can sample it.

const Config = preload("res://network/config.gd")
const Palette = preload("res://client/palette.gd")
const Planet = preload("res://network/planet.gd")

const SEGMENTS := 64
const RINGS := 32

var radius_m := Planet.RADIUS_M


func _ready() -> void:
	name = "Water"
	radius_m = Planet.RADIUS_M + Planet.sea_level()
	mesh = build_shell(radius_m)
	material_override = water_material()


## The shell's material, shared with the planet preview so both draw the same
## sea from the same palette roles.
static func water_material() -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = Palette.role("water_body")
	material.albedo_color.a = 0.30
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.roughness = 0.18
	material.metallic = 0.0
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.emission_enabled = true
	material.emission = Palette.role("water_shallow")
	material.emission_energy_multiplier = 0.12
	return material


## A UV sphere at `radius`, in metres, with shared vertices per ring. The poles
## are single vertices, so a 64x32 shell is 2,048 triangles, not 4,096.
static func build_shell(radius: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rings := maxi(3, RINGS)
	var segments := maxi(3, SEGMENTS)
	for ring in rings:
		var v0 := PI * float(ring) / float(rings)
		var v1 := PI * float(ring + 1) / float(rings)
		for segment in segments:
			var u0 := TAU * float(segment) / float(segments)
			var u1 := TAU * float(segment + 1) / float(segments)
			var a := _point(v0, u0, radius)
			var b := _point(v1, u0, radius)
			var c := _point(v1, u1, radius)
			var d := _point(v0, u1, radius)
			_triangle(st, a, b, c)
			if ring > 0 and ring < rings - 1:
				_triangle(st, a, c, d)
	return st.commit()


## The sea surface's height at a direction, in metres above the shell. A low
## amplitude travelling swell; the browser's ocean uses the same idea with more
## octaves. The amplitude and wavelength are `water.json` values.
static func wave_height(unit: Vector3, time_s: float) -> float:
	var strength := Config.number("water", "sea_wave_strength", 1.2)
	var scale := maxf(0.001, Config.number("water", "sea_wave_scale_m", 5.5))
	var phase := (unit.x + unit.z) * TAU / scale + time_s
	return sin(phase) * strength * 0.5


static func _point(polar: float, azimuth: float, radius: float) -> Vector3:
	var ring := sin(polar)
	return Vector3(ring * cos(azimuth), cos(polar), ring * sin(azimuth)) * radius


static func _triangle(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3) -> void:
	var normal := (b - a).cross(c - a).normalized()
	for point in [a, b, c]:
		st.set_normal(normal)
		st.add_vertex(point)
