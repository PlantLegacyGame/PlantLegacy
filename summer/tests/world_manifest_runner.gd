extends SceneTree
## Checks the v2 grove save's manifest guard against the field the game is
## actually standing on. It proves the comparison, its refusal reasons and the
## authority gate on `Terrain.live_field()`, not a separate 620 m preset.

const Field = preload("res://network/grove_field.gd")
const Terrain = preload("res://network/terrain.gd")
const Manifest = preload("res://network/world_manifest.gd")
const Surface = preload("res://network/planet_surface.gd")
const Authority = preload("res://authority/main.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var field = Terrain.live_field()
	var manifest: Dictionary = Manifest.build(field)
	if String(manifest.schema) != Manifest.SCHEMA:
		failures.append("manifest schema is %s" % String(manifest.schema))
	if int(manifest.version) != Manifest.VERSION:
		failures.append("manifest version is %d" % int(manifest.version))
	if int(manifest.seed) != 1337:
		failures.append("manifest seed is %d" % int(manifest.seed))
	if not String(manifest.signature).contains("seed-1337"):
		failures.append("manifest signature does not name the seed")
	if String(manifest.get("planet", "")) != Surface.signature():
		failures.append("manifest does not name the planet patch")

	var same = Terrain.live_field()
	_expect(Manifest.validate(manifest, same), true, "", "same field")
	var other = Field.grove(1338)
	_expect(Manifest.validate(manifest, other), false, "seed", "different seed")

	var params: Dictionary = Field.LEGACY_FIELD_PARAMS.duplicate(true)
	params.broad.frequency = float(params.broad.frequency) + 0.0001
	var moved = Field.new(1337, 40.0, params, false, 0.0, Field.LEGACY_NORMAL_EPSILON, 2.0)
	_expect(Manifest.validate(manifest, moved), false, "signature", "changed live parameters")

	var wrong_planet := manifest.duplicate(true)
	wrong_planet.planet = "planet-v1:site-0.0-0.0"
	_expect(Manifest.validate(wrong_planet, same), false, "planet", "different planet patch")

	# A save written before the planet block stays loadable as a migration; the
	# next write adds the block.
	var legacy_manifest := manifest.duplicate(true)
	legacy_manifest.erase("planet")
	_expect(Manifest.validate(legacy_manifest, same), true, "", "legacy save without planet")

	var wrong_checksum := manifest.duplicate(true)
	wrong_checksum.height_checksum = int(wrong_checksum.height_checksum) ^ 1
	_expect(Manifest.validate(wrong_checksum, same), false, "checksum", "tampered checksum")

	var missing := manifest.duplicate(true)
	missing.erase("height_checksum")
	_expect(Manifest.validate(missing, same), false, "checksum", "missing checksum")

	var wrong_version := manifest.duplicate(true)
	wrong_version.version = Manifest.VERSION + 1
	_expect(Manifest.validate(wrong_version, same), false, "version", "newer version")

	var wrong_radius := manifest.duplicate(true)
	wrong_radius.radius_m = 621.0
	_expect(Manifest.validate(wrong_radius, same), false, "radius", "wrong radius")

	var wrong_schema := manifest.duplicate(true)
	wrong_schema.schema = "plant_legacy.world.v0"
	_expect(Manifest.validate(wrong_schema, same), false, "schema", "wrong schema")

	# The authority's actual restore gate, not just the library: it must accept
	# the matching block, refuse a moved field and refuse a legacy save with no
	# block. The two refusals intentionally log `worldgen_mismatch`/`legacy_grove`.
	var authority := Authority.new()
	if not authority._validate_worldgen({"worldgen": manifest}):
		failures.append("authority rejected its own manifest")
	var moved_manifest := manifest.duplicate(true)
	moved_manifest.signature = "grove-v1|moved"
	if authority._validate_worldgen({"worldgen": moved_manifest}):
		failures.append("authority accepted a moved field")
	if authority._validate_worldgen({}):
		failures.append("authority accepted a legacy save with no worldgen block")
	# A different live field (the test seed hook) must fail the same gate. This is
	# the regression that a 620 m-only guard could not catch.
	Terrain.set_seed_for_testing(1338)
	if authority._validate_worldgen({"worldgen": manifest}):
		failures.append("authority accepted a save after the live field changed")
	Terrain.clear_seed_for_testing()
	authority.free()

	if failures.is_empty():
		print("SUMMER_WORLD_MANIFEST_OK schema=%s radius=%d signature=%d checksum=%d" % [
			Manifest.SCHEMA, int(field.radius_m), int(field.signature_hash()), int(manifest.height_checksum),
		])
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_WORLD_MANIFEST_FAIL %s" % message)
	quit(1)


func _expect(result: Dictionary, ok: bool, reason: String, label: String) -> void:
	if bool(result.get("ok", false)) != ok:
		failures.append("%s: ok=%s, expected %s" % [label, str(result.get("ok")), str(ok)])
		return
	if String(result.get("reason", "")) != reason:
		failures.append("%s: reason=%s, expected %s" % [label, String(result.get("reason")), reason])
