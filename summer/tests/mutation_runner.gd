extends SceneTree
## The authority mutation receipt.
##
## The browser grants at most one mutation per committed growth: the first from
## the starter pool, later ones from the weighted catalog. This runner proves
## the port's authority path, not just its arithmetic:
##   - a committed growth rolls and persists a gene;
##   - the first gene is a starter and a later gene is not;
##   - a forced motile gene flips the body/HUD gate;
##   - the garden document carries the genome;
##   - the save round-trip keeps it.
##
## Run:
##   Summer.exe --headless --path summer --script res://tests/mutation_runner.gd

const Authority = preload("res://authority/main.gd")
const Game = preload("res://network/game.gd")
const Config = preload("res://network/config.gd")
const Genes = preload("res://network/genes.gd")
const Growth = preload("res://network/growth.gd")
const GroveSave = preload("res://network/grove_save.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var previous_chance := OS.get_environment("PL_MUTATION_CHANCE")
	var previous_force := OS.get_environment("PL_MUTATION_FORCE")
	# The normal-chance sweep below must use the configured 8%, not a developer's
	# live override from the same shell.
	OS.set_environment("PL_MUTATION_CHANCE", "")
	OS.set_environment("PL_MUTATION_FORCE", "")
	var base := Vector3(4.0, Game.seed_height(), 0.0)
	var authority := Authority.new()
	var growth := Growth.new_plant("p1", "owner", base)
	growth["total_energy"] = 100.0
	growth["stored_water"] = 200.0
	growth["stored_minerals"] = 200.0
	var record := {
		"id": "p1",
		"owner_id": "owner",
		"position": base,
		"height": Game.seed_height(),
		"stage": 0,
		"last_seen_unix": 0,
		"seat": 0,
		"group": null,
		"genome": [] as Array[String],
		"growth": growth,
	}
	authority.plants = {"p1": record}
	authority.seat_plant = {0: "p1"}

	# Every eligible later roll can reach the motile crown. This is the normal
	# 8% chance sampled across its whole [0, chance) range, not the dev force.
	var normal_chance := Config.number("mutations", "mutation_chance_per_growth", 0.08)
	var saw_motile := false
	for step in 10000:
		var sample := normal_chance * (float(step) + 0.5) / 10000.0
		if Genes.roll_for_growth(sample, ["ashen_cuticle"]) == "motile_crown":
			saw_motile = true
			break
	_expect_bool("normal_roll_reaches_motile", saw_motile, true)

	# A normal run rolls a starter on the first committed growth.
	OS.set_environment("PL_MUTATION_CHANCE", "1")
	OS.set_environment("PL_MUTATION_FORCE", "")
	var radicle := authority._try_grow(0, "seed", "radicle", Vector3(0, -1, 0), 0.0)
	_expect_bool("radicle_ok", bool(radicle.get("ok", false)), true)
	var first := String(radicle.get("gene", ""))
	_expect_bool("first_gene_exists", Genes.exists(first), true)
	_expect_bool("first_is_starter", first in Genes.starters(), true)
	_expect_int("first_genome_size", (record.genome as Array).size(), 1)

	# Once the starter is carried, the next committed growth rolls non-starters;
	# that is where a motile crown can enter a normal plant.
	var cotyledon := authority._try_grow(0, "seed", "cotyledon", Vector3(0.5, 0.5, 0), 1.0)
	_expect_bool("cotyledon_ok", bool(cotyledon.get("ok", false)), true)
	var second := String(cotyledon.get("gene", ""))
	_expect_bool("second_gene_exists", Genes.exists(second), true)
	_expect_bool("second_is_not_starter", second in Genes.starters(), false)
	_expect_int("second_genome_size", (record.genome as Array).size(), 2)

	# The garden carries the same genes the gate reads, so one revision can
	# refresh the HUD and the body.
	var garden := authority._garden_document(record)
	_expect_int("garden_genes", (garden.get("genes", []) as Array).size(), 2)
	_expect_bool("garden_motile_flag", bool(garden.get("motile", true)), Genes.can_locomote(record.genome))

	# A save keeps the genome instead of re-rolling a different plant on restore.
	var document := GroveSave.build_document(authority.plants, 0, 10, 2)
	_expect_bool("save_document", not document.is_empty(), true)
	var restored := Authority.new()
	var applied := restored._apply_save(document, false)
	_expect_bool("save_applied", applied, true)
	if applied:
		var restored_genome: Array = restored.plants["p1"].get("genome", [])
		_expect_int("save_genome_size", restored_genome.size(), 2)
		_expect_text("save_first_gene", String(restored_genome[0]), first)
	restored.free()

	# Deterministic development proof: one forced motile gene makes the same
	# authority grant locomotion, and the garden reports it in that revision.
	var forced := Growth.new_plant("p2", "owner", base)
	forced["total_energy"] = 100.0
	forced["stored_water"] = 200.0
	forced["stored_minerals"] = 200.0
	var forced_record := {
		"id": "p2",
		"owner_id": "owner",
		"position": base,
		"height": Game.seed_height(),
		"stage": 0,
		"last_seen_unix": 0,
		"seat": 1,
		"group": null,
		"genome": [] as Array[String],
		"growth": forced,
	}
	authority.plants["p2"] = forced_record
	authority.seat_plant[1] = "p2"
	OS.set_environment("PL_MUTATION_FORCE", "motile_crown")
	var motile_grow := authority._try_grow(1, "seed", "radicle", Vector3(0, -1, 0), 2.0)
	_expect_bool("forced_grow", bool(motile_grow.get("ok", false)), true)
	_expect_text("forced_gene", String(motile_grow.get("gene", "")), "motile_crown")
	_expect_bool("forced_motile", Genes.can_locomote(forced_record.genome), true)
	var motile_garden := authority._garden_document(forced_record)
	_expect_bool("forced_garden_motile", bool(motile_garden.get("motile", false)), true)
	OS.set_environment("PL_MUTATION_FORCE", previous_force)
	OS.set_environment("PL_MUTATION_CHANCE", previous_chance)

	authority.free()
	if failures.is_empty():
		print("SUMMER_MUTATION_OK first=%s second=%s forced=motile_crown garden=true save=true" % [first, second])
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_MUTATION_FAIL %s" % message)
	quit(1)


func _expect_int(label: String, actual: int, expected: int) -> void:
	if actual != expected:
		failures.append("%s: got %d, expected %d" % [label, actual, expected])


func _expect_bool(label: String, actual: bool, expected: bool) -> void:
	if actual != expected:
		failures.append("%s: got %s, expected %s" % [label, str(actual), str(expected)])


func _expect_text(label: String, actual: String, expected: String) -> void:
	if actual != expected:
		failures.append("%s: got '%s', expected '%s'" % [label, actual, expected])
