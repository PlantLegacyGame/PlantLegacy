extends RefCounted
## Seed archetypes, read from the canonical `config/archetypes.json` mirror.
##
## The port uses the traits that have systems here: growth speed and stored
## water/mineral capacity. Photosynthesis, upkeep and mutation bias stay in the
## record for the later systems that own them; nothing invents a multiplier.

const Config = preload("res://network/config.gd")

const DEFAULT := "verdant"


static func definitions() -> Array:
	var raw: Variant = Config.system("archetypes").get("definitions", [])
	return raw if raw is Array else []


static func definition(seed_id: String) -> Dictionary:
	for raw: Variant in definitions():
		if raw is Dictionary and String(raw.get("id", "")) == seed_id:
			return raw
	return {}


static func resolve(seed_id: String) -> Dictionary:
	var found := definition(seed_id)
	if not found.is_empty():
		return found
	return definition(DEFAULT)


static func exists(seed_id: String) -> bool:
	return not definition(seed_id).is_empty()


static func growth_speed(seed_id: String) -> float:
	return maxf(0.1, float(resolve(seed_id).get("growth_speed", 1.0)))


static func seed_scale(seed_id: String) -> float:
	return clampf(float(resolve(seed_id).get("seed_scale", 1.0)), 0.5, 2.0)


static func water_capacity(seed_id: String) -> float:
	return maxf(0.1, float(resolve(seed_id).get("water_capacity", 1.0)))


static func mineral_capacity(seed_id: String) -> float:
	return maxf(0.1, float(resolve(seed_id).get("mineral_capacity", 1.0)))
