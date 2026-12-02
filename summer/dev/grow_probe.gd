extends Node
## Development-only paid-growth probe.
##
## client/main.gd loads this only when OS.is_debug_build() is true and
## PL_GROW_PROBE=1. It sends the ordinary grow Command; it cannot add a node or
## a resource total itself. The authority must charge each accepted step and
## refuse a third cotyledon once the crown reaches max_cotyledons.

var main: Node
var _started := false


func _process(_delta: float) -> void:
	if _started or main == null:
		return
	_started = true
	_run()


func _run() -> void:
	var paid := 0
	await get_tree().create_timer(1.0).timeout
	var radicle: Dictionary = await main.command({
		"c": "grow", "parent": "seed", "type": "radicle", "dir": [0.0, -1.0, 0.0],
	})
	if radicle.ok:
		paid += 1
	print("PL_GROW_PROBE_STEP type=radicle ok=%s error=%s" % [str(radicle.ok), radicle.error])
	await get_tree().create_timer(1.0).timeout
	var cotyledon1: Dictionary = await main.command({
		"c": "grow", "parent": "seed", "type": "cotyledon", "dir": [0.5, 0.5, 0.0],
	})
	if cotyledon1.ok:
		paid += 1
	print("PL_GROW_PROBE_STEP type=cotyledon1 ok=%s error=%s" % [str(cotyledon1.ok), cotyledon1.error])
	await get_tree().create_timer(1.0).timeout
	var cotyledon2: Dictionary = await main.command({
		"c": "grow", "parent": "seed", "type": "cotyledon", "dir": [0.5, 0.5, 0.0],
	})
	if cotyledon2.ok:
		paid += 1
	print("PL_GROW_PROBE_STEP type=cotyledon2 ok=%s error=%s" % [str(cotyledon2.ok), cotyledon2.error])
	if cotyledon2.ok:
		var state: Dictionary = cotyledon2.get("result", {})
		print("PL_GROW_PROBE_PAID node=%s energy=%.1f water=%.2f minerals=%.2f" % [
			String(state.get("node", "")),
			float(state.get("energy", 0.0)),
			float(state.get("water", 0.0)),
			float(state.get("minerals", 0.0)),
		])
		# The seed crown now has its configured cotyledon complement. A third
		# is refused by the same rule the original growth menu enforces.
		await get_tree().create_timer(1.0).timeout
		var third: Dictionary = await main.command({
			"c": "grow", "parent": "seed", "type": "cotyledon", "dir": [0.5, 0.5, 0.0],
		})
		print("PL_GROW_PROBE_GATE ok=%s error=%s" % [str(third.ok), third.error])
		# Give the last graph revision time to arrive; the state stream is not
		# ordered with the command result on every transport.
		await get_tree().create_timer(2.0).timeout
		# The same menu the HUD shows: this also gives the final graph revision
		# a second transport poll before the run ends.
		var menu: Dictionary = await main.command({"c": "inspect", "parent": "seed"})
		print("PL_GROW_PROBE_MENU ok=%s options=%d" % [str(menu.ok), (menu.get("result", {}).get("o", []) as Array).size()])
		print("PL_GROW_PROBE_OK paid=%d denied=%s" % [paid, str(not third.ok)])
	else:
		print("PL_GROW_PROBE_GATE ok=%s error=%s" % [str(cotyledon2.ok), cotyledon2.error])
		print("PL_GROW_PROBE_OK paid=%d denied=%s" % [paid, str(not cotyledon2.ok)])
