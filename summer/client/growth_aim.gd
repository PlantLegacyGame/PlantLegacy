extends RefCounted
## Screen aim for the growth gesture.
##
## The browser asks the player to click the ground to aim, but a horizontal
## ground plane can only produce directions with zero Y. A root needs a
## downward direction and a shoot needs an upward one, so the plane here is
## vertical and faces the camera: click above the selected part for canopy
## growth, below it for roots. The plane contains the selected node, so the
## direction always starts at the tissue the player selected.


## `camera_forward` is the camera's actual forward vector, used only when the
## eye is directly over the node and the horizontal facing is degenerate.
## Returns `{ok, direction, point, reason}`; direction is unit length.
static func direction(
	origin: Vector3,
	ray_origin: Vector3,
	ray_normal: Vector3,
	camera_forward: Vector3,
) -> Dictionary:
	if not origin.is_finite() or not ray_origin.is_finite() or not ray_normal.is_finite():
		return {"ok": false, "reason": "invalid_ray"}
	if ray_normal.length_squared() < 0.000001:
		return {"ok": false, "reason": "invalid_ray"}
	var facing := Vector3(ray_origin.x - origin.x, 0.0, ray_origin.z - origin.z)
	if facing.length_squared() < 0.0001:
		facing = Vector3(camera_forward.x, 0.0, camera_forward.z)
	if facing.length_squared() < 0.0001:
		facing = Vector3(0.0, 0.0, 1.0)
	facing = facing.normalized()
	var plane := Plane(facing, facing.dot(origin))
	var hit: Variant = plane.intersects_ray(ray_origin, ray_normal)
	if hit == null:
		return {"ok": false, "reason": "parallel"}
	var point: Vector3 = hit
	var offset := point - origin
	if offset.length_squared() < 0.0025:
		return {"ok": false, "reason": "too_close"}
	return {"ok": true, "direction": offset.normalized(), "point": point, "reason": ""}
