extends SceneTree
## Persistent plant identity without a live Spawner.
##
## Local Play cannot make the same owner reconnect: its clients are separate
## synthetic sessions. This runner exercises the decision that matters, on the
## real authority code: one owner keeps one plant across seats, a stale seat is
## released instead of handing the body to the next player, and an absent body
## is still eligible for compost.

const Authority = preload("res://authority/main.gd")

var failures: Array[String] = []


func _initialize() -> void:
	var authority := Authority.new()
	var now := int(Time.get_unix_time_from_system())
	authority.plants = {
		"p1": _plant("p1", "owner-a", 1, now),
		"p2": _plant("p2", "owner-b", 2, now),
		"p3": _plant("p3", "owner-c", -1, now - 15 * 24 * 60 * 60),
	}
	authority.seat_plant = {1: "p1", 2: "p2"}

	# Same owner, same seat: reclaim, do not mint.
	_expect_text("same_seat", authority._claim_plant(1, "owner-a"), "p1")
	_expect_int("same_seat_plants", authority.plants.size(), 3)

	# Same owner, new seat: move the binding, still one body.
	_expect_text("new_seat", authority._claim_plant(3, "owner-a"), "p1")
	_expect_bool("old_binding_moved", authority.seat_plant.has(1), false)
	_expect_int("new_seat_plants", authority.plants.size(), 3)

	# A stale seat holds owner-b's plant; a new owner must not receive it.
	_expect_text("stale_owner", authority._claim_plant(2, "owner-d"), "")
	_expect_bool("stale_binding_cleared", authority.seat_plant.has(2), false)
	_expect_int("stale_record_released", int(authority.plants.p2.seat), -1)

	# The rightful owner can still reclaim the released record.
	_expect_text("rightful_owner", authority._claim_plant(2, "owner-b"), "p2")
	_expect_int("rightful_plants", authority.plants.size(), 3)

	# Owner-c's body is absent and old; the released record is compostable.
	_expect_bool("compost_absent", authority._compost_one(), true)
	_expect_bool("compost_keeps_owned", authority.plants.has("p2"), true)
	_expect_bool("compost_removes_old", authority.plants.has("p3"), false)
	authority.free()

	if failures.is_empty():
		print("SUMMER_LIFECYCLE_OK reconcile=one_plant stale=released compost=oldest")
		quit(0)
		return
	for message: String in failures:
		printerr("SUMMER_LIFECYCLE_FAIL %s" % message)
	quit(1)


func _plant(id: String, owner_id: String, seat: int, seen: int) -> Dictionary:
	return {
		"id": id,
		"owner_id": owner_id,
		"position": Vector3.ZERO,
		"height": 1.0,
		"stage": 0,
		"last_seen_unix": seen,
		"seat": seat,
		"group": null,
	}


func _expect_text(label: String, actual: String, expected: String) -> void:
	if actual != expected:
		failures.append("%s: got '%s', expected '%s'" % [label, actual, expected])


func _expect_int(label: String, actual: int, expected: int) -> void:
	if actual != expected:
		failures.append("%s: got %d, expected %d" % [label, actual, expected])


func _expect_bool(label: String, actual: bool, expected: bool) -> void:
	if actual != expected:
		failures.append("%s: got %s, expected %s" % [label, str(actual), str(expected)])
