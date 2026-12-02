extends RefCounted
## The small manifest that binds a grove save to the field that produced it.
##
## It is deliberately narrow: schema, generator version, seed, radius, signature
## and the 5 m height checksum. The v2 save embeds this dictionary and a restore
## rebuilds `Terrain.live_field()` and calls `validate` before admitting a player.

const SCHEMA := "plant_legacy.world.v1"
const VERSION := 1
const Surface = preload("res://network/planet_surface.gd")


static func build(field: GroveField) -> Dictionary:
	if not field.valid():
		push_error("world manifest: field has an invalid soil configuration")
		return {}
	return {
		"schema": SCHEMA,
		"version": VERSION,
		"seed": field.seed_value,
		"radius_m": field.radius_m,
		"signature": field.signature(),
		"height_checksum": field.height_checksum(),
		# The local field is now composed with a planet patch. A save must name
		# the site and planet generator too, or a restore could stand plants on
		# different ground while the flat-field checksum still matched.
		"planet": Surface.signature(),
	}


## Returns `{ok, reason}`. The reason is a short code, safe to log; the caller
## decides whether a mismatch is a migration or a hard stop. The checksum is the
## expensive part, so call this once per restore, not per frame.
static func validate(manifest: Dictionary, field: GroveField) -> Dictionary:
	if not field.valid():
		return _result("field")
	if String(manifest.get("schema", "")) != SCHEMA:
		return _result("schema")
	if int(manifest.get("version", -1)) != VERSION:
		return _result("version")
	if int(manifest.get("seed", -1)) != field.seed_value:
		return _result("seed")
	if not is_equal_approx(float(manifest.get("radius_m", -1.0)), field.radius_m):
		return _result("radius")
	if String(manifest.get("signature", "")) != field.signature():
		return _result("signature")
	# A pre-planet v1 save has no planet block. It stays loadable as a migration;
	# every save written now carries the patch identity.
	if manifest.has("planet") and String(manifest.get("planet", "")) != Surface.signature():
		return _result("planet")
	if int(manifest.get("height_checksum", 0)) != field.height_checksum():
		return _result("checksum")
	return {"ok": true, "reason": ""}


static func _result(reason: String) -> Dictionary:
	return {"ok": false, "reason": reason}
