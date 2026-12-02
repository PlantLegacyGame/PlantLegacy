extends RefCounted
## A plant's full node graph, packed for the renderer.
##
## The save document stays JSON because it is committed and inspected. The
## network snapshot is binary because a 2,000-node body would not fit a state
## byte budget as JSON. Node ids are the authority's `seed`/`n_<number>` form;
## the wire stores the number, the parent's array index, the type, the position
## and the paid progress. Nothing here decides growth.

const MAGIC := 0x504C4731   # PLG1
const VERSION := 1
const HEADER_BYTES := 7
const NODE_BYTES := 18
const ROOT_PARENT := 0xFFFF
# 2,000 nodes at 18 bytes plus the 7-byte header is 36,007. Keep the decoder's
# ceiling equal to the graph stream's configured state budget so a peer can
# never hand the renderer a snapshot the transport would not have sent.
const MAX_BYTES := 49152
const MAX_NODES := 2000

## Wire order is a contract. Appending a type is safe; reordering is not.
const NODE_TYPES := [
	"seed", "radicle", "root", "lateral_root", "stem", "branch", "trunk",
	"rhizome", "culm", "pneumatophore", "stolon", "tuber", "thorn",
	"floating_leaf", "vine", "leaf", "cotyledon", "flower", "spore_sac",
]


static func type_index(node_type: String) -> int:
	return NODE_TYPES.find(node_type)


static func type_name(index: int) -> String:
	return String(NODE_TYPES[index]) if index >= 0 and index < NODE_TYPES.size() else ""


## Returns an empty array when the graph cannot be represented, rather than a
## truncated body a client might draw as a different plant.
static func encode(plant: Dictionary) -> PackedByteArray:
	var raw_nodes: Variant = plant.get("nodes", [])
	if not raw_nodes is Array or raw_nodes.is_empty() or raw_nodes.size() > MAX_NODES:
		return PackedByteArray()
	var nodes: Array = raw_nodes
	var index_of := {}
	var id_numbers: Array[int] = []
	for index in range(nodes.size()):
		var raw: Variant = nodes[index]
		if not raw is Dictionary:
			return PackedByteArray()
		var node_id := String(raw.get("id", ""))
		if node_id.is_empty() or index_of.has(node_id):
			return PackedByteArray()
		var number := _id_number(node_id)
		if number < 0:
			return PackedByteArray()
		index_of[node_id] = index
		id_numbers.append(number)
	var bytes := PackedByteArray()
	bytes.resize(HEADER_BYTES + nodes.size() * NODE_BYTES)
	bytes.encode_u32(0, MAGIC)
	bytes.encode_u8(4, VERSION)
	bytes.encode_u16(5, nodes.size())
	for index in range(nodes.size()):
		var node: Dictionary = nodes[index]
		var type := type_index(String(node.get("type", "")))
		var position: Variant = node.get("position")
		if type < 0 or not position is Vector3:
			return PackedByteArray()
		var parent := String(node.get("parent", ""))
		var parent_index := ROOT_PARENT
		if parent != "":
			if not index_of.has(parent):
				return PackedByteArray()
			parent_index = int(index_of[parent])
		var progress := clampf(float(node.get("growth_progress", 1.0)), 0.0, 1.0)
		var offset := HEADER_BYTES + index * NODE_BYTES
		bytes.encode_u16(offset, id_numbers[index])
		bytes.encode_u16(offset + 2, parent_index)
		bytes.encode_u8(offset + 4, type)
		bytes.encode_float(offset + 5, position.x)
		bytes.encode_float(offset + 9, position.y)
		bytes.encode_float(offset + 13, position.z)
		bytes.encode_u8(offset + 17, int(round(progress * 255.0)))
	return bytes


## Return `{ nodes: [{id,type,parent,position,progress}] }`, or an empty
## dictionary for anything malformed. A client never trusts a snapshot enough
## to write authority state, but a bad one still must not be drawn.
static func decode(bytes: PackedByteArray) -> Dictionary:
	if bytes.size() < HEADER_BYTES or bytes.size() > MAX_BYTES:
		return {}
	if bytes.decode_u32(0) != MAGIC or bytes.decode_u8(4) != VERSION:
		return {}
	var count := int(bytes.decode_u16(5))
	if count <= 0 or count > MAX_NODES or bytes.size() != HEADER_BYTES + count * NODE_BYTES:
		return {}
	var ids: Array[String] = []
	var parents: Array[int] = []
	var types: Array[int] = []
	var positions: Array[Vector3] = []
	var progress: Array[float] = []
	for index in range(count):
		var offset := HEADER_BYTES + index * NODE_BYTES
		var id_number := int(bytes.decode_u16(offset))
		var parent_index := int(bytes.decode_u16(offset + 2))
		var type := int(bytes.decode_u8(offset + 4))
		var at := Vector3(
			bytes.decode_float(offset + 5),
			bytes.decode_float(offset + 9),
			bytes.decode_float(offset + 13),
		)
		if type_name(type).is_empty() or not at.is_finite():
			return {}
		if parent_index != ROOT_PARENT and parent_index >= count:
			return {}
		var node_id := "seed" if id_number == 0 else "n_%d" % id_number
		if ids.has(node_id):
			return {}
		ids.append(node_id)
		parents.append(parent_index)
		types.append(type)
		positions.append(at)
		progress.append(float(bytes.decode_u8(offset + 17)) / 255.0)
	var nodes: Array = []
	for index in range(count):
		var parent_id := "" if parents[index] == ROOT_PARENT else ids[parents[index]]
		nodes.append({
			"id": ids[index],
			"type": type_name(types[index]),
			"parent": parent_id,
			"position": positions[index],
			"progress": progress[index],
		})
	return {"nodes": nodes}


## Progress-only snapshots ride a smaller stream. The graph owns ids, parents,
## types and positions; this array is in the same order as the graph's nodes, so
## one byte per node is enough to animate a filling body between purchases.
static func encode_progress(plant: Dictionary) -> PackedByteArray:
	var raw_nodes: Variant = plant.get("nodes", [])
	if not raw_nodes is Array or raw_nodes.is_empty() or raw_nodes.size() > MAX_NODES:
		return PackedByteArray()
	var nodes: Array = raw_nodes
	var bytes := PackedByteArray()
	bytes.resize(nodes.size())
	for index in range(nodes.size()):
		var node: Variant = nodes[index]
		if not node is Dictionary:
			return PackedByteArray()
		bytes.encode_u8(index, int(round(clampf(float(node.get("growth_progress", 1.0)), 0.0, 1.0) * 255.0)))
	return bytes


## Returns [] unless the byte count matches the graph the client is drawing.
static func decode_progress(bytes: PackedByteArray, node_count: int) -> Array[float]:
	var progress: Array[float] = []
	if node_count <= 0 or node_count > MAX_NODES or bytes.size() != node_count:
		return progress
	for index in range(node_count):
		progress.append(float(bytes.decode_u8(index)) / 255.0)
	return progress


static func _id_number(node_id: String) -> int:
	if node_id == "seed":
		return 0
	if not node_id.begins_with("n_") or not node_id.substr(2).is_valid_int():
		return -1
	var number := int(node_id.substr(2))
	return number if number > 0 and number <= 65534 else -1
