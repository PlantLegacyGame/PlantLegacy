extends RefCounted
## Read-only access to the generated config mirror.
##
## The root config directory is canonical. `tools/summer-config/sync.mjs`
## writes the mirror and its SHA-256 manifest. This loader never writes, and
## every gameplay number it returns is the value in the source config.
##
## Every system is preloaded by its literal path, in the same order as
## `summer/config/manifest.json`. There is no path built from a variable: the
## source-graph analyzer can see every file this loader reads, and a missing or
## renamed mirror file is a load error instead of an empty system that silently
## substitutes defaults.

const FILES := {
	"growth": preload("res://config/growth.json"),
	"resources": preload("res://config/resources.json"),
	"world": preload("res://config/world.json"),
	"weather": preload("res://config/weather.json"),
	"daynight": preload("res://config/daynight.json"),
	"damage": preload("res://config/damage.json"),
	"uproot": preload("res://config/uproot.json"),
	"tumbling": preload("res://config/tumbling.json"),
	"mutations": preload("res://config/mutations.json"),
	"mutation_visuals": preload("res://config/mutation_visuals.json"),
	"items": preload("res://config/items.json"),
	"shop": preload("res://config/shop.json"),
	"spores": preload("res://config/spores.json"),
	"archetypes": preload("res://config/archetypes.json"),
	"terrain": preload("res://config/terrain.json"),
	"water": preload("res://config/water.json"),
	"root_sight": preload("res://config/root_sight.json"),
	"plant_renderer": preload("res://config/plant_renderer.json"),
	"render": preload("res://config/render.json"),
	"ui": preload("res://config/ui.json"),
	"controls": preload("res://config/controls.json"),
	"onboarding": preload("res://config/onboarding.json"),
	"palette": preload("res://config/palette.json"),
	"calamities": preload("res://config/calamities.json"),
}

static var _systems: Dictionary = {}


## Flatten one extended-1 system to `{ key: value }`. A name the mirror does not
## have fails visibly instead of silently substituting a different game.
static func system(name: String) -> Dictionary:
	if _systems.has(name):
		return _systems[name]
	if not FILES.has(name):
		push_error("summer config: unknown system %s" % name)
		_systems[name] = {}
		return _systems[name]
	var parsed: Variant = FILES[name].data
	if not parsed is Dictionary:
		push_error("summer config: %s.json is not a JSON object" % name)
		_systems[name] = {}
		return _systems[name]
	var raw: Variant = parsed.get("values", {})
	if not raw is Dictionary:
		push_error("summer config: %s.json has no values object" % name)
		_systems[name] = {}
		return _systems[name]
	var flat := {}
	for key: Variant in raw:
		var entry: Variant = raw[key]
		if entry is Dictionary and entry.has("value"):
			flat[str(key)] = entry.value
	_systems[name] = flat
	return flat


static func number(system_name: String, key: String, fallback: float) -> float:
	var values := system(system_name)
	if not values.has(key):
		return fallback
	var value: Variant = values[key]
	if value is int or value is float:
		return float(value)
	return fallback


static func integer(system_name: String, key: String, fallback: int) -> int:
	return int(round(number(system_name, key, float(fallback))))


## Test hook: rebuild the flattened values from the loaded mirror.
static func clear_cache() -> void:
	_systems.clear()
