# Summer template review: procedural road world and voxel sandbox

**Status:** review, 2026-12-01. This is an analysis and an adoption record, not a
new task spec. The two source repositories are MIT-licensed Summer templates;
only the parts that fit PlantLegacy's authority model, platform plan and
procedural direction were taken.

**Sources inspected**

| Template | Repository | Commit | License |
|---|---|---|---|
| 3D Procedural Road World | [SummerEngine/template-3d-procedural-road-world](https://github.com/SummerEngine/template-3d-procedural-road-world) | `7979a09` (2026-10-12) | MIT, Summer Engine |
| 3D Voxel Sandbox | [SummerEngine/template-3d-voxel-sandbox](https://github.com/SummerEngine/template-3d-voxel-sandbox) | `e1c4f55` (2026-10-12) | MIT, shaheryarabdullah74 |

**Related:** [`procedural-systems.md`](./procedural-systems.md) is the prior
review of procedural ideas and its taken/refused ledger; this document adds the
two concrete Godot implementations and their platform/testing patterns.
[`planet-scale.md`](./planet-scale.md) owns the terrain direction;
[`partitioning-lod.md`](./partitioning-lod.md) owns plant LOD;
[`tasks/P01.md`](./tasks/P01.md) owns the Summer port.

## 1. Why these two are relevant, and why they are not a porting source

Both are single-player Summer/Godot projects that generate a world from a seed
and use Godot primitives or local assets. They are useful because they are
working GDScript in the same engine family as the P01 port, not because their
game rules resemble PlantLegacy.

They do **not** provide:

- a server authority, a Session or a shared World;
- anti-cheat, ownership or server-side growth validation;
- a multiplayer save/checkpoint contract;
- PlantLegacy's botany, economy, mutation or player-authored body;
- the project's config-owned tunables and RULE_3/4/27 boundaries.

Copying either game's spine would therefore replace a smaller, multiplayer
system with a larger single-player one. The correct use is selective: take
generation and verification patterns, keep PlantLegacy's authority and design
rules.

## 2. Procedural Road World: deep read

### 2.1 Architecture

`scripts/world_generator.gd` (1,307 lines) is the whole generator:

- five `FastNoiseLite` fields (`_macro_noise`, `_mountain_mask_noise`,
  `_mountain_noise`, `_hill_noise`, `_detail_noise`) with independent seeds and
  FBM/ridged configurations;
- a broad landform plus a mountain mask and landmark peak, so a large readable
  silhouette is planned before decoration;
- a road planner that samples a lane graph down the world, costs grade, height
  and lateral movement, then backtracks the best lane path; 12 smoothing passes
  move the road toward a gentle line, and 28 profile passes plus
  `_limit_profile_grade` keep its vertical grade bounded;
- terrain shaping around roads and reserved level plots (`_apply_flattening_plots`,
  `_nearest_road_sample`, `get_height_at`);
- independent 192 m chunks at 32 x 32 cells, each with a mesh and its own
  trimesh collision; roads use ribbon meshes and their own collision;
- deterministic decorations, settlements, houses, parkour plots and a landmark,
  all placed from the seed;
- `regenerate()` yields between stages so the editor can report progress.

The useful contract is **one sampled height function for generation, collision,
placement and the tests**. `get_height_at`, `get_terrain_normal` and
`get_rendered_terrain_height` are separate read views of that same field; the
test suite compares the drawn chunk edges and road clearance against it.

### 2.2 What is strong

1. **Seed determinism is an acceptance criterion, not a hope.** Using the same
   seed reproduces the road and terrain; changing the seed changes the terrain.
2. **Chunk edges are checked in the actual mesh.** The test reads the last
   column of one chunk and the first of its neighbour and compares positions and
   normals, rather than trusting that the same function was called.
3. **Generated objects are checked against the surface.** Decorations may not
   float or sink beyond a shallow embed; the road must stay above the rendered
   terrain across its width.
4. **The road planner is a reusable graph technique.** Dynamic-programming lane
   traversal plus grade limiting is appropriate for any route that must follow a
   noisy field while remaining usable.
5. **The mobile layer has a multi-touch ownership model.** `mobile_controls.gd`
   assigns one touch index to the stick and one to each held action, releases
   exactly the action that ended, and cannot leave a stuck movement action after
   a lost touch. The test sends simultaneous touches and validates each action.
6. **The mobile distribution profile is concrete.** `mobile.json` sets a package
   id, version and sensor-landscape orientation; `export_presets.cfg` uses the
   Compatibility renderer and an Android preset; the UI is built in code.

### 2.3 Limits and risks

- Generation is synchronous on the main thread (with frame yields); there is no
  worker build, chunk streaming or unload path. It is a finite 1.15 km square by
  default.
- The game has no persistence, multiplayer, server authority, interest
  management or collision-cheap LOD. Its README says so explicitly.
- The road, car, districts, houses and parkour are content for a different game.
  Their constants are code literals (`@export` or `const`), not the project's
  config-owned tunable format.
- The mobile test is evidence of action ownership, not a device/visual review.
  The template itself only builds its test in a desktop engine.
- The minimal terrain colour is vertex-coloured with a simple slope rule; it is
  not PlantLegacy's art direction.

## 3. 3D Voxel Sandbox: deep read

### 3.1 Architecture

`scripts/world/chunk_manager.gd` (653 lines) owns the streamed world:

- a pure `surface_height` and `generate_block` over layered `FastNoiseLite`
  fields and integer hashes; biome labels come from temperature and moisture
  fields, height wins for water/mountain/snow, and trees are hash-placed with
  biome-dependent rarity;
- 16 x 16 x 256 chunks stream around the player; spawn chunks build
  synchronously, the rest asynchronously; a preload ring, nearest-first queue,
  a per-frame load and apply budget, and a chunk-ready query prevent pop-in and
  falling through unfinished ground;
- player edits are a `Vector3i -> int` override dictionary layered over the
  generated base; chests, plaques and world-memory records are separate
  dictionaries.

`scripts/world/chunk.gd` (658 lines) is the performance spine:

- `_prepare()` is scene-free: fill a per-chunk cache, compute pure terrain once,
  copy-on-write the cache for the first edit, greedy-mesh visible faces, and
  build the trimesh collision resource off the main thread;
- `_apply()` is the only main-thread scene mutation; it reuses mesh/body/shape
  nodes, shares materials, and drops stale geometry when a chunk becomes empty;
- chunks are budgeted for application and deferred for unload while a task is in
  flight; a dirty flag coalesces edits during a build;
- tree models use per-chunk MultiMeshes and only a short minable stump is voxel
  data; foliage rebuilds are skipped when a signature is unchanged.

`world_save.gd` (178 lines) stores only the things generation cannot reproduce:
block edits, player transform/vitals/inventory, time, weather, chests, torches,
crops, graves, hollow pressure, monolith engravings and already-stamped
structures. The base terrain is regenerated from seeds. That is the right
storage principle for a generated world.

`structures.gd` places structures from a deterministic cell hash, stamps their
blocks through the same `set_block` path, stores stamped cells so a demolished
ruin stays demolished, and gates guardian spawns by proximity. `crop.gd` and
`farm.gd` share one mesh and material per growth stage and tick stage changes
per crop.

### 3.2 What is strong

1. **Pure generation plus sparse edits is a strong save contract.** The world
   does not need to store its base terrain; the seed is enough, and the edit
   layer is the authoritative delta.
2. **The thread boundary is explicit.** Heavy compute and collider construction
   happen off the main thread; only resource attachment and scene mutation happen
   on the main thread. The chunk keeps the old mesh live during a rebuild.
3. **Streaming has correctness gates, not just visual budgets.** `is_chunk_ready`
   protects the player from falling through; unload waits for an in-flight task;
   sync spawn builds ground before a respawn.
4. **The registry is data-driven.** One `VoxelTypes` entry plus an atlas tile
   adds a block/item; faces are looked up from one table. This is the same
   principle as PlantLegacy's config mirror, although the implementation is
   code-local rather than a mirrored config file.
5. **Greedy meshing and shared resources are measurable answers to a real
   budget.** The template's performance claims are backed by the implementation:
   merged faces, shared materials, cached ground, copy-on-write edits, pooled
   particles/voices.
6. **Deterministic structures and world memory** create discoverable content
   without a content database. The stamp set is persisted, so a player's changes
   to a generated structure survive a reload.

### 3.3 Limits and risks

- This is a single-player local game. The save is `user://world_save.json`,
  with no schema migration, size cap, CRC or server authority. It is not a
  replacement for P01's checkpoint/save-schema work.
- The project has no committed verification suite; its own `docs/PLAN.md` says
  the recent performance/SFX/VFX passes were not runtime-checked. Its performance
  comments are useful but are not measurements we inherit.
- `player.gd` is 2,235 lines and the game has 13,331 lines of GDScript; the
  systems are tightly coupled to mining, survival, crafting and first-person
  combat. Importing them would import a different game's scope.
- The base world is a fixed 256-block-high voxel volume, not a planet or a
  streamed heightfield. Greedy meshing is appropriate for that volume; it is not
  automatically appropriate for T56's sparse crust or for PlantLegacy's
  heightfield.
- The assets are AI-generated/Studio assets with their own licence note. They
  are not needed for PlantLegacy's art direction, and the repository's
  `assets/README.md` licensing table records that they are Studio-generated rather
  than a third-party asset set, so none were copied.

## 4. Cross-template conclusions

| Pattern | Road | Voxel | PlantLegacy decision |
|---|---|---|---|
| Seeded pure world function | Yes, layered noise plus road shaping | Yes, layered noise plus hashes | **Take**: a shared seeded field, no stored base mesh |
| Sparse edits over generated base | No persistence | Yes, overrides | **Adopt as the model** for T25/Summer persistence; do not import the JSON save |
| Chunked terrain | Fixed chunks, no streaming | Streaming, workers, budgets | **Defer** the worker/streaming system until the Spring/planet terrain needs it and a profile shows a problem |
| Greedy meshing | No | Yes, voxel-specific | **Defer** to T56/C10 if a volumetric crust is meshed; not for the heightfield |
| Deterministic structure placement | Road/district plots | Hash cells plus persisted stamp set | **Take the pattern later** for T57/T59/T26, not a new content system now |
| Multi-touch input | Full ownership + tests | None | **Take** the ownership pattern; only the actions PlantLegacy has |
| Mobile packaging profile | Android preset, orientation | None | **Take the orientation/renderer setting**; do not duplicate Summer's export pipeline |
| Test generated output in bulk | Yes, seven suites | No | **Take the test style**: check determinism, seams, surface clearance and budgets |
| Client-side authority | Single-player | Single-player | **Reject** as a model; RULE_4/27 keep the authority server-side |

## 5. What was taken in this pass

### 5.1 Seeded shared terrain (`summer/network/terrain.gd`)

The former `sin`/`cos` stand-in was deterministic but visibly periodic. It is
now three independent seeded `FastNoiseLite` fields: broad landform, hills and
fine grain. The field is still a pure function called by both the authority and
the client, so no terrain mesh crosses the network. The seed is the canonical
`config/terrain.json` `seed` value, read through the Summer config mirror; there
is no second project-setting seed. The client's generated mesh now carries a
two-sided trimesh collider and the old static floor was removed, so the drawn
field is the walked field rather than a visual layer over a flat box.

Why this is beneficial: it removes visible repetition, gives a world seed a
meaning, and matches the one procedural contract both templates agree on. It is
also the smallest change that advances P01's shared-height-field goal without
bringing in a chunk/streaming system whose need has not been measured.

`pnpm summer:terrain` checks finite values, repeated-call determinism, variation,
seed variation and unit normals. `pnpm summer:collision` ray-tests the generated
collider against the same field. These are field/physics tests, not a visual
review.

### 5.2 Multi-touch movement (`summer/client/touch_controls.gd`)

The overlay owns one touch per control, maps a left stick to the existing
`ui_*` actions and a right button to `ui_accept`, and releases only the action
whose touch ended. It is shown on `OS.has_feature("mobile")` or with
`PL_TOUCH_CONTROLS=1`; desktop players see nothing. `set_gameplay_active(false)`
releases held actions for a pause/modal and blocks new touches; the safe-area
insets move the controls off a notch on mobile. It deliberately does not copy
the car/look/menu controls: PlantLegacy has no car or free camera yet, and a fake
look control would be worse than no look control.

Why this is beneficial: `summer.build.json` already targets iOS and Android, but
the client had no touch surface. This is a small, testable platform step. It is
not a claim that the layout has been reviewed on a phone: no Android/iOS export
template is installed here.

The mobile renderer is `gl_compatibility` and the handheld orientation is
sensor landscape, taken from the road template's profile. Desktop rendering is
unchanged.

### 5.3 The 2,000-node save measurement (`summer/tests/save_budget_runner.gd`)

The open P01 question was whether 32 plants x 2,000 nodes fit the platform's
16 MiB save. The runner builds 32 legal plant records in the authority's stored
shape and calls the shared `GroveSave.build_document` the checkpoint uses, then
measures the bytes. It does not mock the encoder or project from a single node.

Observed 2026-12-01:

```text
SUMMER_SAVE_BUDGET plants=32 nodes=64000 bytes=12764606 mib=12.17 per_node=199.4 limit=16777216
SUMMER_SAVE_BUDGET_OK under_limit=true
```

Why this is beneficial: the budget is now a measured fact instead of a guess,
and the runner is a reusable regression check. The hosted commit and a save
that also contains future terrain edits remain separate checks.

## 6. What was deliberately not taken

| Not taken | Why |
|---|---|
| Road world's car, roads, districts, houses or parkour | Content for another game; no PlantLegacy rule or player verb owns it |
| Road world's finite square world | PlantLegacy's direction is a planet/play disc with a shared field; a square generator would be a second terrain model |
| Synchronous generation + frame yields | P01's current field is small; a synchronous generator is not an improvement over the existing mesh, and the road template's approach would grow the main-thread hitch with world size |
| Voxel worker threads / chunk streaming now | The project already records this as deferred until profiling shows the single thread cannot hold the tick budget (`procedural-systems.md`, Part 16 item 7). The Summer M1 field is 64 x 64 over 80 m; the template's whole game is 13,331 GDScript lines and its two core streaming scripts are 1,311 lines, so importing that spine before a measurement would add risk, not capacity |
| Greedy meshing for the heightfield | It solves hidden voxel faces; the heightfield has none. T56's sparse crust is the place to evaluate it, with its own measurement |
| Voxel survival, mining, crafting, mobs, farming UI | Different game loop; no PlantLegacy consumer and a large asset/UI surface |
| Voxel GLB/audio assets | Art direction and licensing do not belong to this project; no asset file was copied |
| Voxel JSON save as the authority | Local-only, unbounded, no schema/CRC/server ownership; P01's checkpoint contract is stronger |
| Client-side generation as truth | RULE_4/RULE_27: gameplay values and placement stay authoritative; clients may draw a field but may not decide it |
| Duplicating Android/iOS export presets | Summer owns the Build/export pipeline; the project only needs the platform settings and input surface |

## 7. Later, if a measured need appears

1. **T56/C10:** compare a surface-nets mesh and greedy meshing on the sparse
   crust; count draw calls, triangles and apply time before choosing. The voxel
   template proves the pattern, not the budget for our crust.
2. **T57/T59:** use deterministic cell hashes plus a persisted stamp set for
   wild flora, ruins and remembered places. Keep all gameplay values in
   `config/`; do not copy the template's code-local thresholds.
3. **T25/T56 persistence:** store base seed plus sparse edits, never the base
   mesh. This is already the direction in `planet-scale.md`; the voxel template
   confirms the shape, not a new storage format.
4. **Rivers/trails:** the road template's grade-aware path planner is a candidate
   generator for rivers or root trails, but no task currently owns those
   surfaces. Do not add them speculatively.
5. **Mobile:** after export templates are installed, run the touch overlay on a
   real device, check safe areas, simultaneous move/jump and a network reconnect.
   The headless test is not a layout review.

## 8. Attribution and licence

Both repositories are MIT-licensed. The touched PlantLegacy code is an original,
reduced implementation of the patterns described above; no template asset or
complete script was copied. The mobile ownership pattern is adapted from
`template-3d-procedural-road-world/scripts/mobile_controls.gd`, and the seeded
field follows the multi-field generation shape used by both templates. The
source-code note and the full MIT notices are recorded in
[`ATTRIBUTION.md`](../ATTRIBUTION.md). The templates' MIT notices remain with
their repositories; this review does not relicense any template file.

## 9. Evidence

- `pnpm summer:terrain` → `SUMMER_TERRAIN_FIELD_OK seed=1337 deterministic=true varied=true seed_varies=true range=-0.191..0.444`
- `pnpm summer:collision` → `SUMMER_TERRAIN_COLLISION_OK surface=true samples=4 player=true`
- `pnpm summer:mobile` → `SUMMER_MOBILE_CONTROLS_OK multi_touch=true actions=ui`
- `pnpm summer:save-budget` → `SUMMER_SAVE_BUDGET ... bytes=12764606 mib=12.17 ... under_limit=true`
- `pnpm summer:growth` → `SUMMER_GROWTH_AUTHORITY_OK charged=true free_height=false gate=true`
- `pnpm summer:restore` → `SUMMER_RESTORE_HARNESS_OK saved=true restore=real groups=2 respawn=one plant=one free_height=false`
- The road template's own checks are `scripts/verify.sh` and `tests/verify_*.gd`;
  the voxel template's `docs/PLAN.md` explicitly records that its runtime passes
  are not yet verified.
