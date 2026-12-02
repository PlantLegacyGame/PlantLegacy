extends SceneTree
## The skeleton checks for the systems that make the port a plant on a planet:
## mutation genes and the locomotion gate, the spherical planet's geodesy and
## seeded relief, palette roles, the day/night sky curve, the water shell, the
## procedural organ meshes, the growth gizmo's gene-sector fan and the UI theme.
##
## These are rules tests, not screenshot tests: every number comes from the
## config mirror the runtime reads, so a green run means the modules and the
## shipped config agree.

const Config = preload("res://network/config.gd")
const Genes = preload("res://network/genes.gd")
const Planet = preload("res://network/planet.gd")
const Palette = preload("res://client/palette.gd")
const SkyView = preload("res://client/sky_view.gd")
const WaterView = preload("res://client/water_view.gd")
const PlantMesh = preload("res://client/plant_mesh.gd")
const GrowthGizmo = preload("res://client/growth_gizmo.gd")
const Growth = preload("res://network/growth.gd")
const UiTheme = preload("res://client/ui_theme.gd")
const InputActions = preload("res://client/input_actions.gd")
const PLAYER_SCENE := "res://client/player_owner.tscn"

var failures: Array[String] = []
var checks := 0


func _init() -> void:
	_run.call_deferred()


func _run() -> void:
	await process_frame
	_genes()
	_ui_copy()
	await _movement_gate()
	_planet()
	_palette()
	_sky()
	_water()
	_plant_meshes()
	_gizmo()
	_theme()
	if failures.is_empty():
		print("SUMMER_FOUNDATIONS_OK checks=%d genes=%d" % [checks, Genes.catalog().size()])
		quit(0)
	else:
		for failure in failures:
			printerr("foundations: %s" % failure)
		quit(1)


func _genes() -> void:
	_check(Genes.catalog().size() >= 20, "mutation catalog is empty")
	_check(Genes.exists("motile_crown"), "motile_crown is missing from the catalog")
	_check(not Genes.can_locomote([]), "an empty genome could move")
	_check(Genes.can_locomote(["motile_crown"]), "motile_crown did not grant locomotion")
	var starters := Genes.starters()
	_check(not starters.is_empty(), "no starter mutations")
	for id: String in starters:
		_check(not bool(Genes.mutation(id).get("movement", {}).get("translocate", false)), "starter %s translocates" % id)
	_check(Genes.genome_from_csv("motile_crown, not_a_gene").size() == 1, "csv genome kept an unknown id")
	_check(Genes.unlocked_types(["flowering_primordia"]).has("flower"), "unlock_node_types was not read")
	_check(Genes.upkeep(["motile_crown"]).energy_per_second > 0.0, "mutation upkeep is zero")
	_check(Genes.reroot_multiplier(["motile_crown"]) > 1.0, "motile crown did not raise the reroot speed")
	_check(Genes.describe(["motile_crown"]).contains("motile"), "genome summary hides locomotion")
	var chance := Config.number("mutations", "mutation_chance_per_growth", 0.08)
	var rolled := Genes.roll_for_growth(0.0, [])
	_check(not rolled.is_empty() and Genes.exists(rolled), "mutation roll returned no catalog gene")
	_check(Genes.roll_for_growth(0.99, []).is_empty(), "a roll above the chance granted a mutation")
	# Browser parity: the first mutation comes from the starter pool; only an
	# already-mutated plant can roll the wider catalog.
	_check(rolled in Genes.starters(), "the first roll was not a starter mutation")
	for step in 9:
		var pick := Genes.roll_for_growth(chance * float(step) / 10.0, [])
		_check(pick.is_empty() or pick in Genes.starters(), "a first roll selected non-starter %s" % pick)
	var later := Genes.roll_for_growth(0.0, ["ashen_cuticle"])
	_check(not later.is_empty() and not later in Genes.starters(), "a later roll selected starter %s" % later)


## The gate is in the client body, not only in the catalog: build the real
## PlayerOwner once rooted and once motile and read the flag it will enforce.
func _ui_copy() -> void:
	_check(InputActions.hint_text("camera_pan_forward", false).begins_with("Pan the camera"), "rooted hint does not pan the camera")
	_check(InputActions.hint_text("camera_pan_forward", true) == "Move away", "motile hint still says pan the camera")
	var rows := InputActions.hints(true)
	_check(not rows.is_empty() and String(rows[0].get("hint", "")).begins_with("Move"), "the key card did not switch to movement")
	var settings_rows := InputActions.rows(true)
	_check(not settings_rows.is_empty() and String(settings_rows[0].get("hint", "")) == "Move away", "the settings sheet still says pan the camera")
	var gizmo := GrowthGizmo.new()
	root.add_child(gizmo)
	gizmo.show_for(Vector3.ZERO, "stem")
	gizmo.set_aim(Vector3.UP)
	_check(gizmo.aim_direction().is_equal_approx(Vector3.UP), "the gizmo dropped the live aim")


func _movement_gate() -> void:
	OS.set_environment("PL_GENE", "")
	var rooted: Node = load(PLAYER_SCENE).instantiate()
	root.add_child(rooted)
	await process_frame
	_check(not bool(rooted.get("_motile")), "PlayerOwner was motile without a genome")
	var body := rooted.get_node_or_null("Body") as MeshInstance3D
	_check(body != null and body.mesh != null, "PlayerOwner has no seeded body mesh")
	if body != null and body.mesh != null:
		var bottom := body.position.y + body.mesh.get_aabb().position.y * body.scale.y
		_check(absf(bottom) < 0.02, "seed body does not meet the ground (bottom %.2f)" % bottom)
	rooted.queue_free()
	OS.set_environment("PL_GENE", "motile_crown")
	var motile: Node = load(PLAYER_SCENE).instantiate()
	root.add_child(motile)
	await process_frame
	_check(bool(motile.get("_motile")), "PlayerOwner ignored a motile genome")
	motile.queue_free()
	OS.set_environment("PL_GENE", "")
	await process_frame


func _planet() -> void:
	var radius := Planet.radius()
	_check(is_equal_approx(radius, 100000.0), "planet radius is not the documented 100 km")
	_check(Planet.play_disc_radius() > 0.0, "play disc radius is missing")
	var unit := Planet.unit_from_lat_lon(34.0, -118.0)
	var round_trip := Planet.lat_lon_from_unit(unit)
	_check(absf(round_trip.x - 34.0) < 0.001 and absf(round_trip.y + 118.0) < 0.001, "lat/lon round trip drifted")
	var frame := Planet.surface_frame(unit)
	_check(absf(frame.x.length() - 1.0) < 0.0001 and absf(frame.y.length() - 1.0) < 0.0001, "surface frame is not unit")
	_check(absf(frame.x.dot(frame.y)) < 0.0001 and absf(frame.x.dot(frame.z)) < 0.0001, "surface frame is not orthogonal")
	_check(Planet.gravity_direction(unit).dot(unit) < -0.999, "gravity does not point at the centre")
	var relief := Planet.relief_m()
	var tallest := 0.0
	for index in 120:
		var y := 1.0 - 2.0 * (float(index) + 0.5) / 120.0
		var ring := sqrt(maxf(0.0, 1.0 - y * y))
		var angle := float(index) * PI * (3.0 - sqrt(5.0))
		var sample := Vector3(cos(angle) * ring, y, sin(angle) * ring)
		var height := Planet.height_m(sample)
		tallest = maxf(tallest, absf(height))
		_check(height >= -relief - 0.001 and height <= relief + 0.001, "height outside the relief ceiling")
		_check(Planet.biome_at(sample) in ["ocean", "shore", "grass", "dry", "rock", "snow"], "unknown biome")
	_check(tallest > relief * 0.2, "relief noise is nearly flat")
	var land := Planet.land_fraction(200)
	_check(land > 0.02 and land < 0.98, "land fraction is not a mix: %f" % land)
	var position := Planet.surface_position(unit, 100.0)
	_check(absf(position.length() - (radius + 100.0)) < 0.001, "surface position ignored altitude")
	_check(Planet.soil_moisture(unit) > 0.0, "soil moisture is missing")
	_check(Planet.soil_minerals(unit) > 0.0, "soil minerals are missing")
	var wet_a := Planet.soil_moisture_at(Vector2(4.0, 2.0))
	var wet_b := Planet.soil_moisture_at(Vector2(44.0, 22.0))
	_check(absf(wet_a - wet_b) > 0.05, "arena soil has no local variation")
	_check(Planet.soil_minerals_at(Vector2(10.0, 0.0)) > 0.0, "local soil minerals are missing")
	var local := Planet.unit_from_local(Vector2(0.0, 0.0))
	var other_local := Planet.unit_from_local(Vector2(1000.0, 500.0))
	_check(local.distance_to(other_local) > 0.000001, "local offsets did not move a planet point")
	for pole_lat: float in [90.0, -90.0]:
		var pole := Planet.unit_from_lat_lon(pole_lat, 0.0)
		var pole_frame := Planet.surface_frame(pole)
		_check(absf(pole_frame.determinant() - 1.0) < 0.001, "pole frame is not right-handed at %.0f" % pole_lat)
		_check(absf(pole_frame.x.dot(pole_frame.y)) < 0.001 and absf(pole_frame.y.dot(pole_frame.z)) < 0.001, "pole frame axes are not orthogonal")


func _palette() -> void:
	for role: String in ["paper", "sky_zenith", "sky_horizon", "water_body", "soil_mid", "accent_sprout"]:
		var colour := Palette.role(role)
		_check(colour != Color.WHITE, "palette role %s fell back to white" % role)
	var lit := Palette.ramp_color("soil", 100)
	var shade := Palette.ramp_color("soil", 900)
	_check(Palette.luminance(lit) > Palette.luminance(shade), "soil ramp is not light-to-dark")
	var leaf := Palette.role("leaf_body")
	_check(leaf.g > leaf.b, "leaf_body is not green")


func _sky() -> void:
	_check(absf(SkyView.sun_elevation(0.25)) < 0.001, "sunrise is not at 0.25")
	_check(absf(SkyView.sun_elevation(0.5) - 1.0) < 0.001, "noon is not at 0.5")
	_check(absf(SkyView.sun_elevation(0.0) + 1.0) < 0.001, "midnight is not at 0.0")
	var day := SkyView.sky_colours(1.0)
	var night := SkyView.sky_colours(-1.0)
	_check(day.daylight > 0.95, "full day is not daylight")
	_check(night.daylight < 0.05, "full night is not night")
	_check(day.sun_energy > night.sun_energy, "the sun is not dimmer at night")
	_check(Palette.luminance(day.ambient) > Palette.luminance(night.ambient), "ambient does not fall at night")


func _water() -> void:
	var radius := Planet.RADIUS_M + Planet.sea_level()
	var mesh := WaterView.build_shell(radius)
	_check(mesh.get_surface_count() == 1, "water shell has no surface")
	var box := mesh.get_aabb()
	_check(absf(box.size.x - radius * 2.0) < radius * 0.02, "water shell is not planet-sized")
	var wave := WaterView.wave_height(Vector3.UP, 1.0)
	var strength := Config.number("water", "sea_wave_strength", 1.2)
	_check(absf(wave) <= strength, "wave exceeds its configured strength")


func _plant_meshes() -> void:
	for node_type: String in Growth.CONSTRAINTS.keys():
		var mesh := PlantMesh.mesh_for(node_type)
		_check(mesh.get_surface_count() >= 1, "no mesh for %s" % node_type)
		_check(mesh.get_aabb().size.length() > 0.01, "empty mesh for %s" % node_type)
	var stem := PlantMesh.mesh_for("stem").get_aabb()
	var leaf := PlantMesh.mesh_for("leaf").get_aabb()
	var seed := PlantMesh.mesh_for("seed").get_aabb()
	_check(stem.size.y > stem.size.x, "stem is not taller than it is wide")
	_check(leaf.size.x > 0.1, "leaf has no blade width")
	_check(absf(seed.size.y - 1.0) < 0.05, "seed coat is not unit-sized")


func _gizmo() -> void:
	for node_type: String in Growth.CONSTRAINTS.keys():
		var directions := GrowthGizmo.directions(node_type)
		_check(not directions.is_empty(), "no gizmo directions for %s" % node_type)
		for direction: Vector3 in directions:
			_check(bool(Growth.validate_direction(node_type, direction).get("ok", false)), "gizmo direction invalid for %s" % node_type)
	var stem_directions := GrowthGizmo.directions("stem")
	var root_directions := GrowthGizmo.directions("radicle")
	_check(float(stem_directions[0].y) > 0.0, "stem gizmo points down")
	_check(float(root_directions[0].y) < 0.0, "radicle gizmo points up")


func _theme() -> void:
	var theme := UiTheme.build()
	_check(theme != null, "theme did not build")
	_check(theme.default_font_size >= 10, "theme font size is unreadable")
	_check(theme.has_stylebox("normal", "Button"), "theme has no button style")
	_check(theme.has_stylebox("panel", "PanelContainer"), "theme has no panel style")


func _check(condition: bool, message: String) -> void:
	checks += 1
	if not condition:
		failures.append(message)
