# World generation in the Summer port

**Status:** accepted direction 2026-12-02 (ADR-098). The generation contract and
the measured 620 m field are done, and the field now lives in production at
`network/grove_field.gd`; the 620 m body is **not wired in**, so the live Summer
grove is still the 80 m arena, anchored to the planet's relief, curvature, normal,
gravity and local soil by `network/planet_surface.gd`. No visual, worker-thread,
hosted or save-with-edits test has been run.

**Owner:** P01. **Related:** [`decisions.md`](./decisions.md) ADR-093/096/097/098,
[`planet-scale.md`](./planet-scale.md) (radius, LOD and the planet split),
[`procedural-systems.md`](./procedural-systems.md) (taken/refused ledger and the
field bundle), [`partitioning-lod.md`](./partitioning-lod.md) (plant tiers),
[`summer-template-review.md`](./summer-template-review.md) (the two GDScript
generators that informed this), [`tasks/P01.md`](./tasks/P01.md).

## 1. The short answer

The port does not need a bigger generator. It needs to generate **less per
observer** and **only once per thing that matters**:

1. **Generate the field, not the world.** One pure function of `(seed, version,
   x, z)` supplies height, climate and biome. Neither side stores or sends a base
   terrain mesh.
2. **Generate the look on the client.** The camera only needs 2 m detail near
   the eye and much coarser detail away from it. 64 m chunks are built on demand
   from the shared field, streamed by distance and thrown away when they leave
   the pool.
3. **Promote only gameplay into server state.** A stone, tussock or flower is
   scenery derived from a cell hash. A harvestable plant, a landmark, a soil
   cell or a terrain edit is a server record with an id. The client cannot turn
   scenery into an item by drawing it.

That is the whole answer. The rest of this document is the contract, the
arithmetic, the failure modes and the staged work.

The 620 m cap is not a smaller version of the browser's 100 km body. It is the
only walkable surface; the rest of the planet is a coarse visual and a placement
[`planet-scale.md`](./planet-scale.md) already prices. At 16 players per grove,
10,000 players is 625 independent caps, not one generated planet.

## 2. Why this is the right shape for Summer

The authority is one GDScript process with one CPU, a 20 Hz tick, a 16 MiB World
save and no GPU. The client is a Godot app or, later, a browser build. The
browser build's generator is tuned for a different machine: a single 620 m disc
with 1.2 M triangles, a GPU raymarch path and a TypeScript server. Copying that
spine into GDScript would put the most expensive work on the least capable
machine.

Summer's per-grove model is an advantage here. Each grove generates one 620 m
cap from its own stored seed; a sleeping grove costs a seed, a signature, a
checksum, its packed soil grid, promoted records and its edits. There is no
global terrain state to keep coherent across Worlds, and no client needs another
grove's ground.

The platform is chosen in ADR-097. This record does not reopen it.

## 3. The three layers and their owners

| Layer | What it is | Owner | Persisted | Sent over the network |
|---|---|---|---|---|
| Field | Height, climate, biome labels from seed + version + config | Shared pure function; authority for any value a rule reads | Seed, version, signature, checksum | No; clients recompute visuals |
| Chunks | 64 m meshes at 2/8/32 m resolution, plus collision near the player | Client | No | No |
| Scenery | Stones, tussocks, flowers, ground cover placed by cell hash | Client | No | No |
| Soil grid | 5 m light/moisture/minerals/groundwater cells, generated then simulated | Authority | Yes, packed binary | No; the client tints from local samples |
| Gameplay records | Spawn sites, harvestables, landmarks, edits | Authority | Yes, in the World save | Records and revisions |
| Player body | The plant the player grew | Authority | Yes, existing graph save | Existing graph/progress streams |

Two rules keep the layers from leaking:

- **Promotion rule.** A generated object is scenery until the authority creates
  its record. Only a record can be harvested, collided with, granted or saved. A
  client displaying a bush proves a bush is drawn, not that it exists.
- **One owner per field.** A reader samples a field; it never writes a private
  copy. This is the field-bundle rule already adopted for the browser build; the
  Summer port inherits it rather than inventing a second weather or wind system.

**Scope.** This document owns the world (terrain, climate, biomes, rivers,
landmarks, scatter, edits), not the player's body or the M2 look. The port's
plant renderer is already procedural in the sense that matters: the authority
sends the node graph and the client builds capsules and leaves from it. World
generation must never generate the player's plant, because the player grows it
(ADR-085 and the locked growth decisions). Wild flora is world content and
follows the promotion rule.

The authority never builds a mesh. It samples the field at 5 m into a flat table
and answers gameplay queries from that table (or from the field at an exact
point when placing a body). The client never decides a gameplay value. It may
draw a different-looking stone from another client and the game is still
correct, because no rule reads the stone.

### 3.1 One grove, start to finish

1. **Create.** The grove picks a 31-bit seed once and stores it with the current
   `worldgen_version`; the seed is never re-derived from a World id that the
   platform might reuse.
2. **Build the authority table.** The authority samples the 5 m grid (about 50 ms),
   derives the signature and checksum, routes the river, selects spawn and
   landmark anchors, and saves those decisions.
3. **Join.** A client receives the manifest (seed, version, signature, checksum,
   river/landmark records; a few hundred bytes), checks that its build produces
   the same signature, then preloads the near ring around the spawn site.
4. **Walk.** The streamer promotes and demotes chunks by distance, switches
   resolution at the ring boundaries and stitches the edge. The authority
   promotes a harvestable only when a player comes near its candidate cell.
5. **Change.** A crater, tunnel or dug bed is a sparse edit with a chunk
   revision. The client re-meshes that chunk; the base field is untouched. A
   season changes temperature and snow, not the geometry.
6. **Save.** The World save keeps the seed, version, signature, checksum, the
   packed soil grid, edits and promoted records. It does not keep a height table,
   a mesh or scenery.

## 4. The field

`height_at(x, z)` is a sum of four seeded `FastNoiseLite` FBM fields: macro
landform, hills, detail and grain. `biome_at(x, z)` samples temperature and
moisture fields. The rim fades relief to the base sphere over the last 28% of the
radius, so the cap meets the coarse planet without a cliff.

The 620 m preset reads `seed`, `patch_radius_m` and `rim_fade_fraction` from
`config/terrain.json`, and the soil grid's dimensions and maxima from
`config/resources.json`. Its four height-layer frequencies and amplitudes are
still the measured field table; G1 maps those to new terrain keys rather than
repeating them in code. Mesh resolution and authority-grid spacing are
rendering/streaming values and need their own keys when G1 lands; they are not
invented in code.

`config/terrain.json` already says the base field is shared by server and client
and that only edits are streamed. That is the contract this port keeps. The live
`network/terrain.gd` now delegates to `GroveField.legacy_arena()`: a three-field,
80 m square preset, not the final generator. The 620 m preset uses four height
fields and is the one G1 wires into the body.

## 5. Chunks, resolution and seams

A chunk is 64 m square. The same chunk size at every ring keeps indexing and
saving simple:

| Ring | Distance from the eye | Cell size | Chunk mesh |
|---|---|---:|---|
| Near | 0–128 m | 2 m | 33 x 33 vertices, 2,048 triangles |
| Mid | 128–320 m | 8 m | 9 x 9 vertices, 128 triangles |
| Far | 320–620 m | 32 m | 3 x 3 vertices, 8 triangles |
| Planet | beyond 620 m | ~1.5 km | The coarse globe, not a chunk |

A 4 x 4 near ring is 16 chunks, 32,768 triangles. The mid and far rings together
are roughly 280 chunks and under 12,000 triangles at their resolutions. The
whole visible cap is therefore tens of thousands of triangles, not the browser's
1.2 M; that is the point of moving detail with the eye.

**Same-resolution seams are exact.** Every chunk samples global coordinates, so
the shared edge of two 2 m chunks is bit-identical. The runner checks both
axes and would fail on a chunk-local origin, a transposed row or a stale field.
No weld pass and no merge tolerance is needed.

**Ring seams are a separate problem.** A 2 m chunk edge has 33 vertices; an 8 m
edge has 9. They cannot share a vertex row. The first implementation builds a
stitching strip along the boundary, owned by the coarse chunk:

- the fine chunk draws its own edge and the coarse chunk omits its boundary row,
  so the edge is drawn once, not twice;
- the strip uses all 33 fine vertices and the 9 coarse vertices. Across each 8 m
  coarse span there are four 2 m fine spans; a fan from the coarse vertex gives
  four triangles per span, 32 for a 64 m edge. A fine vertex is never left
  dangling, so there is no T-junction;
- the strip is rebuilt when either side changes resolution or an edit touches
  the edge. It shares the chunk material, so the seam is not a colour change;
- the 128 m and 320 m ring boundaries are multiples of 64 m, so a boundary always
  falls on a chunk edge and never through a chunk interior.

Skirts are not acceptable; they hide a crack while still drawing it. The strip
is **not built** and is an explicit G1/G2 acceptance item: a ray across the
boundary must hit exactly one surface, every fine edge vertex must appear in the
strip, and no edge may be drawn twice.

## 6. What each system generates

### 6.1 Terrain and collision

The field is the surface. The client builds chunk meshes and, near the player
only, a trimesh collider from the chunk it drew. Colliders beyond the near ring
are deleted with their chunks. A 64 m / 2 m collider is about 1.5 ms in the
field; it is built with the mesh, not on a timer, and is never built for
scenery.

The authority has no collider. It has a 5 m height table and the sparse edit
list. It answers "is this position in bounds", "is this plant on the ground",
"which soil cell is this" from those. If a future rule needs exact contact, it
can sample the field at the point; it still does not need a mesh.

### 6.2 Biomes

Biome labels come from temperature and moisture, not from a hand-painted map.
The table is small and deterministic. A biome changes palette, ground cover and
scatter density. If a biome changes a gameplay value (growth rate, available
wild flora), the authority owns that label and sends the record; a client's
palette read is not a rule. Seasons and weather change the field's inputs
(temperature, snow cover, moisture), not its geometry, so there is no seasonal
terrain regeneration.

There is no rarity tier. Abundance is ecological: wet ground has more tussocks,
dry ground fewer. A plant is not "rare" because a loot table says so (RULE_20).

### 6.3 Rivers and landmarks

A river is generated once per grove, not per frame: sample the 5 m table, sort
cells by height, route each cell to its lowest neighbour, accumulate flow and
pick the trunk. Carve the channel into the field. Persist the **decision** (the
route plus width and depth), not the derivation, so a restore does not re-sort
62,000 cells and a client does not invent a different river.

Landmarks use deterministic candidate cells, spacing and a server-side pick.
The chosen anchors are records. A client may draw a candidate marker as
scenery, but the landmark exists only when the record does.

### 6.4 Scatter and wild flora

Scatter is a per-cell hash: cell `(cx, cz)`, seed and salt produce a kind, yaw
and scale. The same cell is the same stone on every client and every reload.
Scatter has no id, no collision, no save row and no network message.

A wild plant that can be harvested is promoted lazily: when a player comes near
a candidate cell, the authority creates a record with an id derived from the
cell, applies the harvest rules and saves it. A grove therefore stores only the
harvestables players actually met, not 300,000 candidate cells. The promotion
cap and compost policy are part of G3, not a claim in this document. A promoted
plant's drawn body is still generated from its species record and cell hash; the
save keeps the identity, not the mesh.

### 6.5 The planet

The 100 km body is drawn as a coarse globe from the macro field, at roughly
1.5 km triangles (about 84,500 faces in the browser build) and never collided
with. The play cap is the only walkable ground. There is no 2 m planet mesh: at
2 m the body is 31.4 billion cells, and no amount of generation makes the
rasterisation or the collider free. `planet-scale.md` owns that arithmetic; this document only
states that the Summer generator stops at the cap.

### 6.6 Terrain edits

Edits are sparse, per-chunk values with a revision. The authority stores them and
applies them to height and soil queries. A client re-meshes only the dirty
chunk. The base stays a seed. A crater or a collapsed tunnel is an edit record, never a
regeneration. This is the same "seed plus edits" contract as `planet-scale.md`;
the base mesh is never saved.

The 16 MiB save already measured 12.17 MiB for 32 plants at 2,000 nodes. Edits
must fit in the remaining headroom with an explicit cap and compaction policy
(DESIGN Part 16 item 21). Do not ship edits before that number exists.

### 6.7 Soil and resources

A generated world that does not feed the plant loop is scenery. The authority
therefore builds a **5 m soil grid** at grove creation: light from slope,
aspect and (later) canopy; moisture from climate, height and distance to the
river; minerals from biome and erosion; groundwater from height and the water
table. `config/resources.json` already owns the tile size, grid dimensions,
absorption rates and the 0.25 s soil pass.

Unlike terrain, the soil grid is **state**, not a pure function of the seed.
Players drain it, rain recharges it, roots move water and a crater moves the
cells under it. It must be saved as one packed binary section: 248 x 248 cells
(61,504), four uint16 values per cell in the units `config/resources.json`
already uses (light/moisture/minerals 0-500, groundwater 0-400). That is
480.5 KiB raw and 256.6 KiB deflated in the field, not JSON rows and not a
grid rebuilt from the seed after play. The field returns `encoding: soil.v1`
and the four maxima; the saved section header must carry both, and a mismatch
refuses to load. Generation took about 157 ms, the second boot cost after the
height table.

The port's `Growth.absorb_resources` currently falls back to the base soil
values because there is no tile store. G3 replaces that read with the cell under
the plant. Until then the generated soil is a design, not a claim: the present
grove's growth is still fed by constants.

## 7. Versioning, checksums and restores

A seed is not enough on its own. The same seed produces a different field after
a code or config change. Every persisted grove therefore carries:

| Value | Example | Why |
|---|---|---|
| `worldgen_version` | `1` | Identifies the field code path |
| `seed` | `1337` | The grove's own seed, chosen once at creation |
| `signature` | `grove-v1-seed-1337-radius-620-...` | Version + seed + parameters in one comparable string |
| `height_checksum` | `981324730` | Quantised 5 m sample hash; detects a moved field |

The checksum is FNV-1a over heights sampled on a 5 m grid, rounded to 1/256 m.
The field produces `981324730` for seed 1337 at radius 620 and a different
value for seed 1338.

Restore flow:

1. Read the seed, version, signature and checksum, and load the packed soil grid
   and promoted records from the World save.
2. Rebuild the 5 m height table from the stored seed and current code.
3. Compare `signature` and `height_checksum`.
4. Equal: continue and place plants on the same field.
5. Different: **stop**. Log the mismatch and require a migration. Never start
   empty over a live grove and never silently move a plant.

A generator change has three honest options: keep the old version's function
pinned for worlds that need it, regenerate before any player has built there, or
move the affected plants through an explicit migration. "Regenerate and hope" is
not one of them.

The current save is `plant_legacy.grove.v2` and carries the `worldgen` block. A
v1 save cannot pass the signature check because it has no signature: the
authority refuses it with a clear `legacy_grove` reason and does not start empty.
Pre-launch local saves may be deleted; a hosted v1 world, if one ever exists, is
migrated by pinning the old 80 m field or by re-seating every plant to the new
field at its stored `x, z` and recording the move. A plant's stored `y` belongs
to the old field: a migration recomputes it, and a restore without one must never
leave a body floating or buried.

A client checks the manifest signature against its own build before drawing. A
client on an older build must show an update requirement, not a different world.
The signature is a few dozen bytes; the manifest is a few hundred, and no chunk
crosses the network.

Cross-build float differences are handled the same way: the authority's 5 m
table is the gameplay value. A client may draw its own 2 m field; if a rule ever
reads a height, it reads the table. A visible difference is a rendering bug, not
a gameplay disagreement. Today movement is bounds-only and terrain contact is
client-side; if a future rule makes terrain contact authoritative, it must read
the table, not reproduce the client's mesh.

## 8. Measured budgets

Field: `summer/network/grove_field.gd` (620 m preset), runner
`summer/tests/worldgen_runner.gd`, command `pnpm summer:worldgen`. Summer
4.7.2.stable.mono, Windows, headless, one machine, 2026-12-02. These are one
representative run; reruns vary by a few percent, so the architecture uses the
orders of magnitude, not the last digit:

| Measurement | Value |
|---|---:|
| 620 m disc at 2 m | 301,893 samples in about 0.26–0.31 s |
| 620 m disc at 5 m | 48,301 samples in about 40–50 ms |
| 5 m height table | 62,001 samples, 121.1 KiB quantised, 73.0 KiB deflated, 50–61 ms |
| 5 m soil grid | 61,504 cells, 480.5 KiB raw, 256.6 KiB deflated, about 157 ms |
| 64 m / 2 m chunk mesh | 2,048 triangles and 1,089 vertices in 1.5–1.9 ms |
| The same chunk's trimesh collider | 1.4–1.7 ms |
| Height checksum, 5 m | 981,324,730 for seed 1337 |

What the numbers mean:

- **The authority's whole gameplay grid is about 50 ms for heights plus about
  157 ms for the soil grid at boot.** It is generated before admission and never
  inside the 20 Hz tick. A 625-grove fleet only pays this for awake groves, and
  only when they wake.
- **The client's full-disc prewarm would be about 270 ms.** Normal play never needs
  it: the spawn ring is 16 near chunks, about 29 ms of mesh work plus field
  sampling. That is a loading step, not a frame.
- **One near chunk is 1.5–1.9 ms of mesh work, about a tenth of a 60 fps frame.**
  A single chunk now fits on the main thread, but the streamer should still
  build height sampling and mesh arrays off it: two or three chunks plus a
  collider is roughly 5–7 ms, a third to a half of a frame. Only the finished
  `ArrayMesh` and collider attach on the main thread. One chunk attached per
  frame is the starting budget; measure before raising it.
- **The height table is small enough to regenerate, not save.** 73 KiB deflated
  is cheap, but saving it would still be a second source of truth. Save the
  checksum and rebuild the height table; the soil grid is state and is saved.
- **Scatter and biomes are not in this budget.** They are client-side and need
  their own measurement in G2. The scatter test only proves stability and
  density, not render cost.

These are field measurements, not a frame-rate claim. They were taken headless
without a GPU, worker threads, network or a hosted server. They are enough to
choose the architecture; G2 still has to measure the drawn result.

## 9. Streaming and the frame budget

The first implementation should be a ring streamer, not a quadtree:

- 64 m chunks indexed by integer coordinates; resolution chosen by distance.
- Nearest-first build queue. Height sampling and vertex/index arrays off the
  main thread; attach one chunk per frame at most.
- Keep the old mesh live until the new one is attached. Never leave a hole where
  the player is standing.
- Preload the near ring around the spawn site before admission. A player must
  not fall through generated ground while the queue catches up.
- Keep a bounded chunk pool. Drop far chunks and their colliders; never keep the
  whole cap resident.
- Rebuild a chunk only when an edit revision changes its cells.
- No generation in `_physics_process` on either side. The authority's tick does
  not know the generator exists.

A quadtree is a later change if ring boundaries or chunk counts become the
measured bottleneck. It is not the starting point; the ring is simpler and
answers the visual question first. The quality tier may shorten the near radius
or coarsen the near cell on a phone; it changes only the client's chunk plan,
never the authority table or the save.

## 10. Persistence and the fleet

A grove's World save carries a `worldgen` block: version, seed, radius, signature
and 5 m checksum. The schema is `plant_legacy.grove.v2`; a v1 save is refused
with `legacy_grove`. The packed soil grid, promoted records and sparse edits are
G2/G3 payload, not part of this guard yet. Player data stays separate (ADR-094);
a player's purse or archetype never lives in the grove seed.

The handoff is named: the authority publishes the manifest once on a
`plant_legacy.world` state group (a command reply is capped at 256 bytes and the
manifest is a few hundred), and edits travel on a `plant_legacy.terrain` group
with a revision per chunk. Chunk meshes never cross the network; the client
rebuilds a dirty chunk from the revision.

A sleeping grove stores no height table, no mesh and no scenery; it does keep
the packed soil grid and promoted records. On wake it rebuilds the 5 m height
table from the seed (about 50 ms), loads the soil grid and checks the signature.
That is the per-grove cost of persistence, and it is why 625 groves are plausible
as a fleet target while one 10,000-player World is not.

The fleet still has an operational cap. ADR-096 governs it; this document does
not promise free hosting for 625 groves, and no hosted wake/restore timing has
been measured.

## 11. What we refuse

- **A 2 m procedural planet.** 31.4 billion cells; the cap is the playable
  surface, the globe is scenery.
- **Porting the TypeScript generator line for line.** The contract (seed,
  version, hash, field, sparse edits) transfers; the 111k-line client and its
  GPU path do not.
- **Storing the base terrain or a mesh.** Seed plus signature plus edits is the
  storage contract.
- **Client-authoritative gameplay objects.** A drawn bush is not a harvestable
  bush.
- **Per-frame or per-tick generation.** Generation happens at grove creation,
  wake, or a client chunk build; promotion scans run outside the tick.
- **Server-generated meshes per client.** The authority has no mesh and no
  reason to build one; the client's camera is the only thing that needs it.
- **GPU noise as the authority.** The authority has no GPU and a client build is
  not a rules engine.
- **Generated player bodies.** The player's plant is grown by the player
  (ADR-085 and the locked growth decisions).
- **Rarity tiers.** Abundance is ecological, not a loot table (RULE_20).
- **A skirt as a seam fix.** Stitch the edge; do not hide it.
- **A new world-generation config file in this pass.** `config/terrain.json`
  already owns the field; new keys land there when G1 owns them.

## 12. Staged work

| Stage | Work | Gate |
|---|---|---|
| **G0 — done 2026-12-02** | Contract, field, runner, measurements, ADR-098 | `pnpm summer:worldgen` passes |
| **G1 — M1 body** | Field moved to `network/grove_field.gd`; manifest guard, save-v2 block and restore gate wired to `Terrain.live_field()` (done 2026-12-02); read `config/terrain.json`; 620 m cap; ring streamer at 2/8/32 m; near collider; spawn safe site; authority 5 m table | Two clients join the same grove and see the same ground; a walk to the rim has no crack; a restore with a moved field stops cleanly |
| **G2 — M2 look** | Biome palette, scatter MultiMeshes, river carve, coarse globe, LOD stitch, worker build queue, chunk pool | No visible ring seam; one chunk attached per frame; measured frame budget on the reference machine |
| **G3 — M3 systems** | Lazy promotion of harvestables, landmark records, the 5 m soil grid read by `Growth.absorb_resources`, sparse edits and chunk revisions, edit cap | A harvestable, the soil state and an edit survive a restart; two clients see the same record; the save stays under 16 MiB |
| **G4 — fleet** | Per-grove seed/index, wake timing, hosted two-grove run, dashboard cost | A hosted sleep/wake restores the same field; the governor has a number |

The live 80 m arena stays until G1. Nothing in G0 changes gameplay.

## 13. Files and checks

| File | Role |
|---|---|
| `summer/network/grove_field.gd` | Shared 620 m field, signature/checksum, table, soil and chunk mesh; the one field owner |
| `summer/network/terrain.gd` | 80 m arena adapter over `GroveField.legacy_arena()` plus the planet patch; remains the live slice until G1's body |
| `summer/client/terrain_view.gd` | Current single 64 x 64 mesh and trimesh; replaced by the streamer in G1 |
| `summer/tests/worldgen_runner.gd` | G0/G1 field contract and budget check |
| `summer/tests/world_manifest_runner.gd` | Manifest library and authority `_validate_worldgen` gate: matching, moved field, missing block |
| `summer/client/terrain_streamer.gd` | Planned G1 chunk queue and pool |
| `summer/client/terrain_chunk.gd` | Planned G1 mesh, collider and revision |
| `summer/network/terrain_edits.gd` | Planned G3 sparse edits |
| `summer/network/world_manifest.gd` | Manifest guard: schema, version, seed, radius, signature and checksum; wired into the v2 checkpoint and authority restore |

| Check | Status |
|---|---|
| `pnpm summer:worldgen` — determinism, seed variation, same-resolution seams, scatter, signature, checksum, budgets | Passes 2026-12-02 |
| Same-resolution chunk seam, heights and mesh vertices, both axes | Passes |
| Drawn mesh vertex parity with the field | Passes |
| LOD ring stitch | Not built |
| `pnpm summer:manifest` — schema, seed, parameter and checksum refusals | Passes 2026-12-02 |
| Restore refuses a changed live-field signature and a v1 save | Passes; `summer:restore` uses the live 80 m field, and `summer:manifest` proves the moved-field refusal |
| Soil grid generation, determinism, `soil.v1` encoding and value range | Passes; save and read by `Growth.absorb_resources` not built |
| Worker-thread chunk build and one-per-frame attach | Not built |
| Scatter/MultiMesh render cost | Not measured |
| Visual seam, 60 fps, mobile | Not run |
| Hosted wake/restore and two-grove run | Not run |
| Save with terrain edits under 16 MiB | Not measured |

## 14. Evidence and limits

The numbers in §8 come from the runner above on this machine, with engine
4.7.2.stable.mono and no GPU workload. The field is production code but its
620 m preset is not yet the live world; the arena adapter pins the 80 m preset.
The measurements use smooth grid normals and a single-threaded build. The field
samples heights separately for the height table and the soil grid; a wired grove
samples the 5 m grid once and derives both, so the measured boot total is an
upper bound. The field module still owns field, grid and scatter concerns; the
manifest is separate. G1 should split the remaining boundaries as the streamer and
save land. It does not test
the authority's 20 Hz tick, a worker thread, a hosted server, a browser build or
the 16 MiB save with edits.

The 620 m cap, the 5 m authority grid and the 64 m chunk are architecture, not
art direction. The final amplitudes, frequencies, biome table and mesh
resolutions belong in `config/terrain.json` when G1 owns them.
