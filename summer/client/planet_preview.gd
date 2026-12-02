extends Node3D
## A playable-size proof of the spherical planet skeleton.
##
## This scene is not the game: it is the one place the port can show the globe,
## sea and procedural sky together before the arena is replaced by a planet
## surface. It reads the same `planet.gd` rules the real world will, draws a
## coarse globe via `planet_mesh.gd`, and runs an orbit camera around it. Run it
## with `PL_PLANET_CAPTURE=<png>` to assert that it rendered and quit.

const Planet = preload("res://network/planet.gd")
const PlanetMesh = preload("res://client/planet_mesh.gd")
const WaterView = preload("res://client/water_view.gd")
const SkyView = preload("res://client/sky_view.gd")
const Palette = preload("res://client/palette.gd")

const PREVIEW_RADIUS := 10.0
const PREVIEW_RELIEF := 0.4
const PREVIEW_SEA_LIFT := 0.02

var globe: MeshInstance3D
var sea: MeshInstance3D
var camera: Camera3D
var sky: WorldEnvironment


func _ready() -> void:
	sky = SkyView.new()
	sky.name = "Sky"
	add_child(sky)
	var hour_seconds := 0.0 if OS.get_environment("PL_PLANET_NIGHT") == "1" else 1080.0
	sky.set_time_seconds(hour_seconds)

	globe = MeshInstance3D.new()
	globe.name = "Globe"
	globe.mesh = PlanetMesh.build(PREVIEW_RADIUS, PREVIEW_RELIEF)
	var land := StandardMaterial3D.new()
	land.vertex_color_use_as_albedo = true
	land.roughness = 0.92
	land.metallic = 0.0
	globe.material_override = land
	add_child(globe)

	sea = MeshInstance3D.new()
	sea.name = "Sea"
	sea.mesh = WaterView.build_shell(PREVIEW_RADIUS + PREVIEW_SEA_LIFT)
	sea.material_override = WaterView.water_material()
	add_child(sea)

	camera = Camera3D.new()
	camera.name = "PreviewCamera"
	camera.fov = 45.0
	camera.near = 0.05
	camera.far = 500.0
	camera.position = Vector3(7.0, 6.0, 32.0)
	add_child(camera)
	camera.look_at(Vector3.ZERO)

	var title := Label.new()
	title.text = "PLANET LEGACY · %.0f km radius · %d%% land · %.1f m sea" % [
		Planet.radius() / 1000.0, roundi(Planet.land_fraction() * 100.0), Planet.sea_level(),
	]
	title.position = Vector2(24.0, 20.0)
	title.add_theme_font_size_override("font_size", 18)
	title.add_theme_color_override("font_color", Palette.role("paper"))
	title.add_theme_color_override("font_outline_color", Palette.role("ink"))
	title.add_theme_constant_override("outline_size", 4)
	add_child(title)

	print("PL_PLANET_PREVIEW land=%.3f radius_m=%.0f relief_m=%.0f" % [
		Planet.land_fraction(), Planet.radius(), Planet.relief_m(),
	])
	var capture := OS.get_environment("PL_PLANET_CAPTURE")
	if capture.is_empty():
		return
	for frame in 8:
		await get_tree().process_frame
	await RenderingServer.frame_post_draw
	var image := get_viewport().get_texture().get_image()
	var error := image.save_png(capture)
	print("PL_PLANET_CAPTURE %s path=%s" % ["OK" if error == OK else "FAIL", capture])
	get_tree().quit(0 if error == OK else 1)
