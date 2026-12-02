extends RefCounted
## Mutation genes, read from the canonical `config/mutations.json` mirror.
##
## A plant is rooted. The only gene that lets the body leave the soil is
## `motile_crown` (`movement.translocate: true`), which is also what the browser
## uses for the reroot crawl. This file is the skeleton of the browser's
## mutation system: the catalog, the gene tags, the node types a mutation
## unlocks, its upkeep, and the locomotion gate. The authority rolls a gene on
## a committed growth and carries the genome in the garden document; `PL_GENE`
## remains a development seed for a body that starts mutated.

const Config = preload("res://network/config.gd")

const LOCOMOTION_FLAG := "translocate"
const MOTION_PREFIX := "mutation_"


## Every mutation record. The config also holds scalar tunables (chance,
## pressure), which have no `id` and are not genes.
static func catalog() -> Array:
	var found: Array = []
	var values := Config.system("mutations")
	for key: Variant in values:
		var entry: Variant = values[key]
		if entry is Dictionary and entry.has("id") and entry.has("name"):
			found.append(entry)
	found.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return String(a.get("id", "")) < String(b.get("id", "")))
	return found


static func mutation(id: String) -> Dictionary:
	var wanted := id.trim_prefix(MOTION_PREFIX)
	for entry: Variant in catalog():
		if entry is Dictionary and String(entry.get("id", "")) == wanted:
			return entry
	return {}


static func exists(id: String) -> bool:
	return not mutation(id).is_empty()


## The starter mutations the browser offers on a fresh plant. They are cosmetic
## or small metabolic trades; none of them translocates.
static func starters() -> Array[String]:
	var found: Array[String] = []
	for entry: Variant in catalog():
		if entry is Dictionary and bool(entry.get("starter", false)):
			found.append(String(entry.get("id", "")))
	return found


## A saved/garden array, validated against the catalog. Returns a typed array
## so callers do not have to assign an untyped JSON array to `Array[String]`.
static func genome_from_array(raw: Variant) -> Array[String]:
	var found: Array[String] = []
	if not raw is Array:
		return found
	for entry: Variant in raw:
		if not entry is String:
			continue
		var id := String(entry).trim_prefix(MOTION_PREFIX)
		if exists(id) and not found.has(id):
			found.append(id)
	return found


## A comma-separated genome, validated against the catalog. Unknown names are
## dropped rather than inventing a mutation the config does not define.
static func genome_from_csv(csv: String) -> Array[String]:
	var found: Array[String] = []
	for raw: String in csv.split(",", false):
		var id := raw.strip_edges().trim_prefix(MOTION_PREFIX)
		if exists(id) and not found.has(id):
			found.append(id)
	return found


## The genome currently in hand. This is the one seam the server-driven
## mutation flow replaces; until then a dev build can name genes explicitly.
static func player_genome() -> Array[String]:
	return genome_from_csv(OS.get_environment("PL_GENE"))


static func tags(genome: Array[String]) -> Array[String]:
	var found: Array[String] = []
	for id: String in genome:
		var entry := mutation(id)
		for raw: Variant in entry.get("gene_tags", []):
			var tag := String(raw)
			if not tag.is_empty() and not found.has(tag):
				found.append(tag)
	return found


## Node types a mutation opens that the base growth table does not offer.
static func unlocked_types(genome: Array[String]) -> Array[String]:
	var found: Array[String] = []
	for id: String in genome:
		var effects: Variant = mutation(id).get("effects", {})
		if not effects is Dictionary:
			continue
		for raw: Variant in effects.get("unlock_node_types", []):
			var node_type := String(raw)
			if not node_type.is_empty() and not found.has(node_type):
				found.append(node_type)
	return found


## Roll a mutation for a completed growth, from `sample` in [0, 1). The browser
## rolls `mutation_chance_per_growth` and weights the eligible catalog by each
## mutation's `growth_chance_weight`; this is that arithmetic without the
## environment triggers (light/moisture/time), which need the plant's tile. The
## authority still owns when to call it — this module never grants itself a
## gene.
static func roll_for_growth(sample: float, genome: Array[String], pressure: float = 1.0) -> String:
	var chance := clampf(Config.number("mutations", "mutation_chance_per_growth", 0.08), 0.0, 0.5)
	# Development seam for a deterministic mutation probe; shipped runs always use
	# the configured chance.
	var chance_override := OS.get_environment("PL_MUTATION_CHANCE")
	if not chance_override.is_empty() and chance_override.is_valid_float():
		chance = clampf(chance_override.to_float(), 0.0, 1.0)
	if not is_finite(sample) or sample < 0.0 or sample >= chance or chance <= 0.0:
		return ""
	var weight_scale := clampf(pressure, 0.05, 3.0)
	var starter_ids := starters()
	var candidates: Array[String] = []
	var weights: Array[float] = []
	var total := 0.0
	for entry: Variant in catalog():
		if not entry is Dictionary:
			continue
		var id := String(entry.get("id", ""))
		if id.is_empty() or genome.has(id):
			continue
		# The browser's first mutation is always one of the starter pool; only a
		# plant that already carries a mutation can roll the wider pool.
		var is_starter := starter_ids.has(id)
		if genome.is_empty() and not is_starter:
			continue
		if not genome.is_empty() and is_starter:
			continue
		var triggers: Variant = entry.get("triggers", {})
		var weight := 1.0
		if triggers is Dictionary:
			weight = maxf(0.0, float(triggers.get("growth_chance_weight", 1.0)))
		weight *= weight_scale
		if weight <= 0.0:
			continue
		candidates.append(id)
		weights.append(weight)
		total += weight
	if total <= 0.0:
		return ""
	var target := (sample / chance) * total
	var walked := 0.0
	for index in candidates.size():
		walked += weights[index]
		if target <= walked:
			return candidates[index]
	return candidates[candidates.size() - 1]


## Deterministic [0, 1) receipt sample for a committed growth. Keeping this
## arithmetic here means the authority does not carry a magic bit-mask, and a
## test can reproduce one plant's rolls.
static func growth_sample(plant_id: String, growth_seq: int, tick: int) -> float:
	return float(hash("%s|%d|%d" % [plant_id, growth_seq, tick]) & 0xFFFFFF) / 16777216.0


## The browser's `movement.translocate`: a crown that can leave its roots.
static func can_locomote(genome: Array[String]) -> bool:
	return not locomotion_gene(genome).is_empty()


static func locomotion_gene(genome: Array[String]) -> String:
	for id: String in genome:
		var movement: Variant = mutation(id).get("movement", {})
		if movement is Dictionary and bool(movement.get(LOCOMOTION_FLAG, false)):
			return id
	return ""


## Reroot crawl multiplier. The browser multiplies the substrate and the
## mutation's own `movement.reroot_speed`; this is the mutation share only.
static func reroot_multiplier(genome: Array[String]) -> float:
	var multiplier := 1.0
	for id: String in genome:
		var movement: Variant = mutation(id).get("movement", {})
		if movement is Dictionary:
			multiplier *= maxf(0.1, float(movement.get("reroot_speed", 1.0)))
	return multiplier


## Summed upkeep of the held mutations, in energy and biomass per second.
static func upkeep(genome: Array[String]) -> Dictionary:
	var energy := 0.0
	var biomass := 0.0
	for id: String in genome:
		var maintenance: Variant = mutation(id).get("maintenance", {})
		if maintenance is Dictionary:
			energy += float(maintenance.get("energy_per_second", 0.0))
			biomass += float(maintenance.get("biomass_per_second", 0.0))
	return {"energy_per_second": energy, "biomass_per_second": biomass}


## A compact HUD line: what the genome is and whether it can move.
static func describe(genome: Array[String]) -> String:
	if genome.is_empty():
		return "Rooted · no mutation genes"
	var names: Array[String] = []
	for id: String in genome:
		names.append(String(mutation(id).get("name", id)))
	var motion := locomotion_gene(genome)
	var tail := "motile" if not motion.is_empty() else "rooted"
	return "%s · %s" % [", ".join(names), tail]
