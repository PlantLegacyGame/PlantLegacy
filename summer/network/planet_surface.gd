extends RefCounted
## The playable patch of the 100 km planet.
##
## The client and authority still speak one local metre frame, but that frame is
## now a tangent frame at a real site on the globe: the ground's height comes
## from `Planet.height_m`, its slope from the planet normal, gravity points at
## the planet centre, and soil comes from the planet's local field. The site
## frame is `Planet.surface_frame(site_unit)`, so +X is east, +Y is up and +Z is
## north at the spawn site.
##
## This is the bridge the old flat arena lacked, without moving the network
## protocol and every plant position into 100 km planet-centred coordinates.

const Planet = preload("res://network/planet.gd")

const SITE_LATITUDE := Planet.SITE_LATITUDE
const SITE_LONGITUDE := Planet.SITE_LONGITUDE

static var _site_ready := false
static var _site_unit := Vector3.ZERO
static var _site_frame := Basis.IDENTITY
static var _site_height := 0.0
static var _site_position := Vector3.ZERO


static func site_unit() -> Vector3:
	_ensure_site()
	return _site_unit


static func site_frame() -> Basis:
	_ensure_site()
	return _site_frame


## Planet-centred position of the site at sea-level radius plus its elevation.
static func site_position() -> Vector3:
	_ensure_site()
	return _site_position


static func _ensure_site() -> void:
	if _site_ready:
		return
	_site_unit = Planet.unit_from_lat_lon(SITE_LATITUDE, SITE_LONGITUDE)
	_site_height = Planet.height_m(_site_unit)
	_site_frame = Planet.surface_frame(_site_unit)
	_site_position = Planet.surface_position(_site_unit, _site_height)
	_site_ready = true


## The unit direction of the planet under a local arena point.
static func unit_at(x: float, z: float) -> Vector3:
	return Planet.unit_from_local(Vector2(x, z), SITE_LATITUDE, SITE_LONGITUDE)


## Ground height in the local arena frame: planet relief plus the sphere's own
## curvature away from the tangent plane at the site. At the site it is zero.
static func ground_height(x: float, z: float) -> float:
	var unit := unit_at(x, z)
	var point := Planet.surface_position(unit, Planet.height_m(unit))
	var delta := point - site_position()
	return (site_frame().inverse() * delta).y


## The planet's up vector at a local point, expressed in the site frame. At the
## site this is +Y; a step east tilts it east by the curvature angle.
static func normal_at(x: float, z: float) -> Vector3:
	var local := site_frame().inverse() * unit_at(x, z)
	if local.length_squared() < 0.000001:
		return Vector3.UP
	return local.normalized()


## Gravity in the local frame: toward the planet centre, not a fixed -Y. Over
## the 80 m arena the tilt is small but real, and it is the same vector the
## player body uses as `up_direction`.
static func gravity_at(x: float, z: float) -> Vector3:
	return -normal_at(x, z)


## How far the sphere drops below the tangent plane at radius r: the horizon
## curvature term the old flat field never had.
static func horizon_drop(r: float) -> float:
	var radius := Planet.radius()
	var clamped := clampf(r, 0.0, radius * 0.999)
	return radius - sqrt(maxf(0.0, radius * radius - clamped * clamped))


## Binds the patch to a save without hashing every vertex: the site and every
## planet shape input are what a restore must agree on.
static func signature() -> String:
	return "planet-v2:site-%.4f-%.4f:%s" % [
		SITE_LATITUDE, SITE_LONGITUDE, Planet.shape_signature(),
	]
