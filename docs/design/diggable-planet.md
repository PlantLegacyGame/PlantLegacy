# Diggable planet: what the 10,000-player design survives here

**Status:** analysis and direction, 2026-11-29. Every figure in §1 was audited
against config and code; four of this file's own earlier claims did not hold and
are corrected in §3.1. D1 (§7) is built and wired: `craterShape` in
`packages/shared/src/damage/crater.ts` is the only crater arithmetic, and the
calamity classes in `config/calamities.json` are its only inputs. This file is our
answer to an
outside design document ("Diggable Planet: Technology Design for a 10,000-Player
Browser Game", drafted 2026-11-29) that proposes a destructible planet in the
browser. It keeps the parts that hold, corrects the numbers against **this**
game's config and code, and says what we would actually build, in what order, and
what we would not build at all.

**Related:** [planet-scale.md](../planet-scale.md) (the built terrain: disc, ring,
globe, sparse crust), [partitioning-lod.md](../partitioning-lod.md) (plant tiers,
not terrain), [protocol.md](../protocol.md), [tick-budget.md](../tick-budget.md),
[T56](../tasks/T56.md) (the first real volumes), ADR-076/ADR-077 (the 100 km body
and the orbit camera), and [browser-game-references.md](./browser-game-references.md)
(a browser sand simulation that maps onto T25/T55 and what not to copy from it).

The outside document is not stored verbatim: several of its load-bearing numbers
are wrong for any planet, and the rest describe a different game's server. What
follows is the version that is true for Plant Legacy.

## 1. What this game actually is

All figures below are read from config or code, not assumed.

| Fact | Value | Source |
|---|---|---|
| Planet radius | **100,000 m** (100 km) | `config/render.json` `planet_radius_m` |
| Surface area | 1.2566 × 10¹¹ m² = **125,664 km²** | 4πR² |
| Volume | 4.189 × 10¹⁵ m³ | 4/3πR³ |
| Mass at 3,000 kg/m³ | 1.257 × 10¹⁹ kg | density × volume |
| Surface gravity | **0.0839 m/s²** (0.86 % of Earth) | G·M/R², G = 6.674 × 10⁻¹¹ |
| Escape speed | **129.5 m/s** | √(2gR) |
| Player gravity | **9.81 m/s²** — the controller's own constant, *not* the body's | `config/render.json` `player_gravity_mps2`; `config/tumbling.json` `gravity_mps2` |
| Walkable ground | one 620 m disc, 2 m cells, 1.21 M triangles | `docs/planet-scale.md` |
| Transition | 620 m → 20 km ring, 48 radial rows, 1,948 segments at the inner edge → **~187 k triangles** | same; rows from `createSurfaceRing`, segments `ceil(2π·620 / 2 m)` |
| Far body | icosphere detail **128**, 20 × 129² = **332,820 faces**, ~0.8 km triangles | `farReliefMesh.ts` `FAR_RELIEF_DETAIL` |
| Editable soil | **0.5 m cells, 16 m chunks** (32 cells), **64 active chunks, 12 m deep, 4 m³ per edit**, 16 edits per tick, collapse at 2 Hz, persisted | `config/terrain.json`: `cell_size_m`, `chunk_cells`, `max_active_chunks`, `max_depth_m`, `max_edit_volume_m3`, `max_edits_per_tick`, `collapse_cadence_hz` |
| Server | **one process, one world, one Postgres** (RULE_31), raw `ws` | `apps/server/package.json` |
| Rates | 20 Hz tick, 5 Hz near tier, weather 2 Hz, protocol v5 | `config/net_proto.json`, `config/world.json` |
| Interest | 50 m / 150 m / 500 m detail bands | `config/world.json` `interest_detail_distances` |
| Client | close plants are real geometry: `PlantRenderer` constructs a `MeshPlantRenderer` at start-up; the WebGPU path is **off** | `PlantRenderer.ts:250`, `render.json` `webgpu_enabled: false` |

Two consequences are already decided by this table and the outside document
assumes the opposite of both:

1. **The body is four times the area and eight times the volume** it models,
   because it reads "100 km" as a diameter. Every count that scales with area
   (sectors, tiles, players per sector) is 4× its figures; every bound that
   scales with rock (dense storage, excavation mass) is 8×.
2. **The editable world is a 12 m deep crust, not a voxel planet.** The ground is
   a heightfield disc with a shader cut for the Root Sight cavity; the cavity
   itself is a discard, not a volume. Free-form digging through the body is a
   different game.

### 1.1 What the game is, so terrain work can be judged against it

A player is a plant on this body's soil. It grows roots through the crust, moves
water and minerals, takes mutations that change its form and upkeep
(`config/mutations.json`), and is hit by one season-end calamity per rollover
(`calamity.ts`). Root Sight opens the ground around the root system so the player
can see what grew below, and it does that with a shader discard and a bowl shell
rather than a real hole (`docs/bug-inventory.md` A1).

Terrain touches that loop in exactly three places: where roots may go, what a
calamity removes, and what the body looks like from orbit. A digging feature has
to earn its way into one of those; §2.4 is the test.

## 2. The three decisions worth taking

### 2.1 The planet is a function, and only differences are stored

Already true here: the disc, the ring and the globe are evaluated from one
procedural field, and the crust stores only cells a player touched
(`planet-scale.md` §2). This is what makes a 100 km body possible at all — the
outside document's own arithmetic gives 4.19 PB for a dense 1 m grid on our
radius — and it is why the design cost lives in *edges* (LOD seams, edits at
borders), not in bulk.

### 2.2 Catastrophes are records, not edits

The sound part of the source: a crater is a small parametric record evaluated by
whatever touches it, never a million stored cells. We already had the class table
(`config/calamities.json`: minor/moderate/severe/catastrophic at 140/95/65/45 m
damage footprint) and the damage path. As of D1 the same table also carries each
class's impactor, and `craterShape` turns it into a bowl on the rolled event (§6)
— one table, one law, no second copy of a crater size.

### 2.3 Hotspots, not totals, are the load risk

Also right, and it applies to us without any sharding: 10,000 players spread over
125,664 km² are 12.6 km² each and ~3.5 km apart, and a 500 m interest band holds
0.785 km², so an evenly spread player expects **0.06 neighbours**. The load that
matters is everyone standing where the game already sends them: a paid spawn
(`config/paid_spawn.json`), a mature plant worth visiting, or the site of this
season's calamity. The outside document's answer — 20 processes, 770 sector rooms
— is a topology for a game we do not run; our answer has to be caps and queues
until a measured ceiling says otherwise. Interest is applied today in
`apps/server/src/ops/interestManager.ts`, against the 50/150/500 m bands.

### 2.4 Why digging stops at the crust

Free-form digging fails the §1.1 test on three counts.

1. **Roots already carve the ground.** The tunnels the game has are the crust:
   0.5 m cells, 12 m deep, 64 active chunks, authored by growth rather than by a
   pickaxe. A pickaxe would sit beside that system, not inside it.
2. **A crater is the only terrain change the calamity needs,** and a crater is a
   record (§6). It does not need a volume terrain to be felt.
3. **Below 12 m there is nothing the plant touches.** Water is a surface field
   (`surfaceWaterField.ts`), resources are a 5 m grid over the play disc
   (`config/resources.json`), and the ground collider is a client-side heightfield.
   A deeper hole is scenery until a system reads it.

So the scope is: keep the crust, deepen it in one authored region (D2), and let
impacts stay records. A shaft through the body is a different game, and this file
does not argue for one.

## 3. Where the source document is wrong

Each item is stated with its own numbers, then corrected.

| # | Claim in the source | Why it is wrong | Correct value for us |
|---|---|---|---|
| 1 | "100 km" is the diameter, R = 50 km; 31,400 km² | Ours is a 100 km **radius** | 125,664 km², 4.19 × 10¹⁵ m³ |
| 2 | Escape speed ≈ 990 m/s | Internally inconsistent: 990 = √(2 × 9.8 × 50 km), using Earth gravity. Its own §8 sets g = 0.042 m/s², which gives 64.8 m/s | **129.5 m/s** here (g = 0.0839) |
| 3 | Footprint: "realistic impacts barely change mass, so ejecta rarely escapes" | At 65–130 m/s escape, ordinary impact ejecta leave routinely; the source's own 990 m/s is the only reason its conclusion holds | Ejecta loss is a **design knob**, not a rounding error |
| 4 | π-group crater scaling used up to a 10 km impactor | The law is calibrated for impactors far smaller than the target and D ≪ R. At its own g it yields 134 km on a 50 km body | Minor (1.05 km), moderate (6.3 km) and severe (14.9 km, 15 % of the radius) are inside the regime for us; catastrophic (38 km) is not (§6) |
| 5 | Crater depth D/5, rim 0.07 R_t | Simple-crater relations; complex craters have flat floors and central peaks | Fine for S, usable with a tuned multiplier for M, meaningless above |
| 6 | "600 to 800 surface sectors" | Asserted, never derived. 4πR²/64 km² = 491 at R = 50 km | ≈ **1,964** 8 km sectors at R = 100 km |
| 7 | §15.4 uses "~770 sector rooms" while §11.1 says 600–800 | Internally inconsistent with its own §11.1 and with item 6 | Do not shard; see §2.3 |
| 8 | The ring table's "tiles per ring" column | Mixes "~600 mixed chunks" (rings 0–3) with 64 tiles (4–8) in one column; nine rings × 64 = 576 tiles, yet the active set is "~320"; the clipmap's inner hole is never defined | A ring table is only useful with inner and outer extents per ring, one unit per column |
| 9 | Colyseus + Redis (Presence, Driver, Streams), matchmaker, 20 Node processes | Not this project: one process, one world, Postgres, plain `ws` | Keep the single process until a load test says otherwise |
| 10 | Client-authoritative movement and locally applied digs | Our growth, terrain and resources are server-owned; the client draws what the server says | Do not invert the authority model for digging |
| 11 | 1 m cells in 32³ chunks as the representation | 4.19 PB dense, and our crust is deliberately 0.5 m cells, 16 m chunks, 64 active, 12 m deep | Extend the existing crust; do not introduce a second terrain model |
| 12 | Gravity from a mass ledger, broadcast at 1 Hz | Our player physics is client-side Rapier at the config's **9.81 m/s²** (`player_gravity_mps2`), and the body's 0.084 is used only by the crater arithmetic; there is no gravity integrator over the body's mass | A ledger is a **new physics path**, not a feature of the terrain |
| 13 | Prices in "credits", 10k/500k per event | Our currency is spores; prices live in `config/shop.json` | Author prices in config with the same table |
| 14 | "50 Mbps per process supports ~320 players", "sectors cap at 250" | Arithmetic is fine (60N² B/s), the budget is unmeasured, and the op fan-out model omits the state sync we already run (plants, weather, damage) | Measure first; see §7 |
| 15 | Determinism CI across Chrome, Firefox, Safari and Node | We cannot run browsers in CI here; our pins are Node tests | Node + config agreement now; a browser matrix is a separate project |

### 3.1 Corrections this file needed (audited 2026-11-29)

| Claim as first written | Reality |
|---|---|
| "Far body: icosphere detail 64, 84,500 faces, ~1.5 km triangles" | The shipped detail is **128** (`FAR_RELIEF_DETAIL`), 332,820 faces, ~0.8 km triangles. The docblock that argued for stopping at 96 has been corrected to say 128 is what ships and what it costs |
| "three.js mesh plant path by default" (taken from `partitioning-lod.md`) | There is no `useMeshL0L1` switch in the client. `PlantRenderer` builds a `MeshPlantRenderer` on construction, so the mesh path is simply present, not a flag |
| "Our saves are PLNT snapshots with epochs (`config/epoch_map.json`)" | `epoch_map.json` is an **empty stub** (`status: stub`, no values, owner T37). Save format and PLNT versioning exist; an epoch map does not |
| "Today's traffic is dominated by plant state, weather and damage fanout" | An assertion, not a measurement. The rates exist (`client_send_rate_hz` 20, `weather_send_rate_hz` 2, damage coalescing) but no profile is recorded here |

## 4. Where the source document is incomplete

- **The play disc.** It has no story for the seam between an editable volume and
  the 620 m heightfield disc that is the only walkable ground, nor for the
  Rapier collider that backs it.
- **Deep, narrow edits.** Tile summaries average horizontally; a 60 m shaft is
  invisible to them. A far-field answer for shafts is the one genuinely missing
  piece of the LOD design.
- **Roots are the only thing tied to the crust here.** Digging under another
  player's plant collides with Root Sight, whose cavity is a discard and a bowl
  shell, not a volume (`docs/bug-inventory.md` A1). No design in the source
  addresses two representations of one hole.
- **Migration.** Saves are PLNT snapshots, but there is no epoch map yet
  (`config/epoch_map.json` is an empty stub owned by T37), so the source's "new
  world epoch" has no counterpart here — a procedure to write, not one to cite.
- **What the core is for.** Astroneer is a reference, not a design; our core
  would need authored content, and the game currently has no vertical gameplay
  below the crust.
- **The traffic we already have.** Its bandwidth model counts digs and chunks;
  today's traffic is dominated by plant state, weather and damage fanout.

### 4.1 What D2 collides with

A 64 m region is not a bigger crust; these systems all assume the current one.

| System | What a deeper crust breaks | Where |
|---|---|---|
| Collision | Player physics is client-side: Rapier heightfields for the disc and the rim band, built from the same field the mesh uses. A 64 m volume needs a trimesh or a second body, not a taller heightfield. The server runs no physics at all | `apps/client/src/main.ts` 5642–5697, `apps/client/src/physics/RapierPhysicsManager.ts` |
| Water | `surfaceWaterField.ts` solves a 160 × 160 shallow-water grid (default `cells: 160`) at 20 Hz around the player, with a separate cave body under the roof; a hole below it has no water model | S16, `surfaceWaterField.ts` |
| Resources | Light, moisture, minerals and groundwater are a 5 m grid over 248 × 248 cells of the disc, with 1 m chunks near plants | `planet-scale.md` §2, `config/resources.json` |
| Root Sight | Its cavity is a discard plus a bowl shell; a real volume inside a real volume needs one representation, or there are two holes for one root | A1, D02 |
| Spawn | Paid spawn areas and `planetRadiusM`-based placement assume the surface field | `spawnConfig.ts`, `config/paid_spawn.json` |
| Saves | PLNT snapshots with no epoch map yet (`config/epoch_map.json` is a stub), so a format change has no migration procedure | §3.1 |

## 5. The design we would build

**Scope.** Keep the body a function and the crust sparse. Deepen the crust where
the game needs it, add parametric craters, and refuse planet-wide voxels. Sharding
is out of scope until a measured single-process ceiling exists.

**Representation (unchanged from today).** 0.5 m cells in 16 m chunks, 64 active
chunks, 12 m deep, 4 m³ per edit, fixed-point centres in millimetres, a monotonic
per-chunk version. A crater is a record with kind, centre, axis, radius, depth
profile, material and an order index; a chunk applies the records that overlap it,
in order, after its own stored cells, so a crater carves earlier player edits.

**Gravity (decided: no ledger, and two numbers).** The player controller runs at
**9.81 m/s²** (`render.json` `player_gravity_mps2`, and `tumbling.json`
`gravity_mps2` for a falling plant), which is Earth's, not this body's. The
body's own **0.0839 m/s²** is derived from `planet_radius_m` and used only by
the crater law (`planetSurfaceGravity`). Neither is derived from the other, and
that is deliberate: making the controller use the body's g would change how
walking and tumbling feel, and it would put the crater law's physics into the
movement code. If a future design needs gravity to change, the ledger comes back
as integer kilogram deltas per radial shell, aggregated by the world at 1 Hz,
with G calibrated so that surface g starts at today's value; it is not a
prerequisite for digging.

**Events.** Reuse `config/calamities.json`'s classes. The crater is already
computed from them (`craterShape`, `craterForThreat`); what is not built is
applying a crater record to stored cells. When it is, a chunk takes the records
that overlap it in order, after its own cells, and anything past the scaling
law's regime (§6) is a scripted event with authored parameters instead of a
formula result.

**Far field.** Today's globe and ring regenerate from the procedural field, which
is correct until edits are deep. If D2 ships, add one tile summary per ring for
edited regions only, with a freshness epoch; do not build nine clipmap rings for
a crust that is 12 m deep.

## 6. Worked numbers for this planet

Crater scaling, using the source's π-group relation with **our** gravity
(g = 0.0839 m/s²), equal densities, v = 20 km/s and θ = 45°:

```
D_final = 1.25 × 1.161 × (g^-0.22) × L^0.78 × v^0.44 × (sin θ)^(1/3)
        = 173.8 × L^0.78          (metres, L in metres)
```

The class → impactor mapping is `season_end_threats` in
`config/calamities.json`; `craterForThreat` in `apps/server/src/ops/calamity.ts`
turns a rolled class into the bowl below, so a class has one size and the rolled
`SeasonCalamity` carries its crater.

| Calamity class | Impactor L | Rim diameter | Depth (D/5) | Excavated volume (paraboloid) | Excavated rock | In regime? |
|---|---:|---:|---:|---:|---:|---|
| minor | 10 m | 1.05 km | 210 m | 9.0 × 10⁷ m³ | 2.7 × 10¹¹ kg (2.2 × 10⁻⁸ M) | yes |
| moderate | 100 m | 6.31 km | 1.26 km | 1.98 × 10¹⁰ m³ | 5.9 × 10¹³ kg (4.7 × 10⁻⁶ M) | marginal |
| severe | 300 m | 14.9 km | 2.97 km | 2.6 × 10¹¹ m³ | 7.7 × 10¹⁴ kg (6.2 × 10⁻⁵ M) | yes, at 15 % of the radius |
| catastrophic | 1 km | 38 km | 7.6 km | — | — | **no**: 38 % of the radius |

For comparison, the same relation fed the source's g = 9.8 m/s² gives 2.2 km for
the 100 m case; that is a **2.85× smaller** crater than the physics of our own
body allows, which is why a "gameplay multiplier" has to be an explicit config
value rather than a hidden choice of g.

These rows are not prose any more: `craterShape()` in
`packages/shared/src/damage/crater.ts` produces them, and `crater.test.ts`
asserts each one within 1–2 % — so a change to the law, the gravity or the body
radius fails a test instead of drifting through this table.

Impactor masses: 100 m at 3,000 kg/m³ = 1.57 × 10⁹ kg = 1.25 × 10⁻¹⁰ of the
planet. Nothing a player can request moves the body's mass measurably; the only
honest mass lever is a scripted event with an authored exaggeration factor.

## 7. What to build, in order

| Step | Work | Where | Exit criterion |
|---|---|---|---|
| D1 | `craterShape()` as a pure function over the class table, wired to the calamity classes | **Built 2026-11-29:** `packages/shared/src/damage/crater.ts` (exported from `@plant-legacy/shared/damage`), and `craterForThreat` in `apps/server/src/ops/calamity.ts` reads `season_end_threats` and hangs the crater on the rolled `SeasonCalamity` | **Met:** `crater.test.ts` (8) reproduces §6's rows and exponents; `calamity.test.ts` (15) asserts each class's rim from the shipped config file and that a file without impactor fields still rolls |
| D2 | Deepen the crust in one authored region to 64 m | **Started 2026-11-29:** `deep_region_*` in `config/terrain.json` (64 m on the arch's ground at (21, −11)), `TerrainService.maxDepthAt`/`rootFitsAt`, the edit refusal past the floor and the growth refusal (`below_crust`), `TerrainService.applyCrater` (a rolled class carves the bowl into the stored cells), tests in `terrain.test.ts`, `plantWorld.test.ts` and `terrainPersistence.test.ts` (a 40 m edit survives save and load) | **Partly met:** depth, growth, persistence, the floor-clamped season-end carving and the settle that follows it are pinned by Node tests; a collider and a reason to go down are still owed |
| D3 | Per-ring summaries for edited regions, if D2 exists | terrain LOD path | A 60 m shaft shows from 2 km without a full rebake |
| D4 | Measure the single process before any sharding | `apps/server` + a bot like `tools/sim-bots` | A documented p95 tick at N clients, and a cap derived from it |

D1 is done. D2 is the first step that changes what a player can do; D3 and D4
only make sense after it.

### 6.1 Acceptance criteria for the steps that are not done

| Step | What "done" is measured as | Why it can be checked without a browser |
|---|---|---|
| D2 | A 64 m volume in the arch region: an edit at 40 m depth survives a reload, collapse still fires at `collapse_cadence_hz`, and a root that grows into the volume is drawn in it | **Half met:** `terrainPersistence.test.ts` round-trips a 40 m edit and its cavity through the three terrain tables. Collapse at that depth and a root growing in are still open |
| D2 | The collider exists and matches the volume's surface: a ray straight down finds the volume floor, not the old heightfield | A Node test over `@dimforge/rapier3d-compat` (already declared in `apps/server/package.json`, not yet imported by server code); the client keeps its own Rapier build |
| D3 | A 60 m shaft is summarised: the ring tile covering it reports a modified fraction above zero from 2 km | The summary is data, not pixels; a test can read the tile field |
| D4 | A recorded p95 tick at N clients and a `maxClients` derived from it | A bot run writes a number into this file; no rendering involved |

Nothing in this table claims a frame time. The render cost of a deeper hole is a
browser measurement and stays unknown here.

## 8. Confidence

| Claim | Basis |
|---|---|
| Radius, area, volume, g, escape, crust and rate figures | **Verified** in this repo's config and code (paths in §1) |
| Crater sizes in §6 | **Computed** from the source's formula with our g; the formula itself is the source's, unverified against its cited paper |
| Sector count (~1,964) | **Computed** from area ÷ 64 km²; a shell count of cubes is slightly larger |
| 0.06 expected neighbours at 10k | **Computed** from interest band and area |
| Class → crater wiring | **Verified by test:** `calamity.test.ts` reads `config/calamities.json` and asserts each class's rim; a level without impactor fields still rolls |
| Space Engineers, No Man's Sky, Dual Universe, Colyseus, Astroneer references | **Unverified** here; taken from the source's own list and not relied on |
| Any claim about how our client would render a 60 m shaft | **Untested**; no browser pass exists for it |
| The deep crust's depth limit and its persistence | **Verified by test:** `terrain.test.ts` refuses 40 m outside the region and accepts it inside; `plantWorld.test.ts` refuses a root at the floor with `below_crust` and lets the same intent through once the gate is removed; `terrainPersistence.test.ts` round-trips a 40 m edit and its cavity; `terrain.test.ts` carves a rolled minor crater into cells (full depth at the centre, nothing outside the rim, intact through a snapshot), proves a season-end event lowers its centre to the crust floor (12 m, or 64 m in the authored region), returns the edit `getEditsSince` hands a refetching client, and settles only the plants under the bowl; `plantWorld.test.ts` proves a `settleOntoGround` moves every part rigidly and bumps the sync sequence; `craterField.test.ts`, `deformedSurface.test.ts` and `groundCollider.test.ts` pin the client's drop profile, the one deformed surface and the collider heights built from it; `crater.test.ts` checks the sampled bowl integrates back to the record's volume |

## 9. Decisions this file asks for

Each of these is a choice the design cannot make for itself, with the answer this
file recommends.

1. **How many regions get a deep crust.** Recommend one: the authored arch region
   at (21, −11) that T56 already meshes. A second region is a second migration.
2. **Whether a crater is applied to cells or only carried on the event.**
   Recommend applied, in D2 — an event nobody can stand in is scenery.
3. **Whether to keep the severe class at 15 % of the radius.** Recommend keep; it
   is inside the law's own gate, and the gate is what reports the catastrophic
   class as unanswerable rather than inventing a number.
4. **Whether gravity ever becomes physical.** Recommend no: the controller runs
   at 9.81 m/s² and the crater law at the body's 0.0839, so a ledger would have
   to reconcile two constants as well as model the mass (§5).
5. **What share of ejecta leaves the body.** Recommend 0 until a system reads
   mass. At 129.5 m/s escape it is easy to make large; nothing needs it yet.

## 10. What this file removes from the outside document

Dropped outright: the Colyseus/Redis topology, the 20-process sizing, the 32³
1 m voxel grid, client-authoritative movement, the mass-ledger-as-physics, the
credit economy, the browser determinism matrix, and every sector and bandwidth
count derived from R = 50 km. Kept in corrected form: function-not-dataset,
parametric catastrophes, hotspot caps, camera-relative precision, fixed-point op
per-chunk versions, and load-test gates. Fixed-point payloads were *not* kept:
`docs/protocol.md` has no fixed-point path and nothing here has needed one.

## 11. Feature fit: the whole list, and what belongs here

§5 says what we would build. This says, feature by feature, whether the thing
the source proposes fits **this** game. "Fits" means it lands on a system that
exists, or on one of D1–D4, without a second model of the world; "refused" means
it would need one.

| Feature | Verdict | What it lands on, or why not |
|---|---|---|
| Sparse storage of cells a player touched | **In the build** | `ops/terrain.ts` (server) and `renderers/terrain/terrainState.ts` (client), `config/terrain.json`: 0.5 m cells, 16 m chunks, 64 active, 12 m deep outside the region below |
| Parametric crater records | **In the build (D1), applied to cells (D2)** | `craterShape`, `craterForThreat`, `SeasonCalamity.crater`; `TerrainService.applyCrater` carves the bowl into the stored chunks, **stopped at `maxDepthAt`** (210 m of record against 12 m of crust would otherwise delete the disc), and leaves a `crater` edit; `endSeason` calls it through `carveSeasonCalamity`, broadcasts the edit, then settles every plant whose ground fell (`settleOntoGround`, a rigid move, not an uproot), pinned by `terrain.test.ts` and `plantWorld.test.ts`. The client lowers its own ground: the play disc is rebuilt from `terrain/deformedSurface.ts`, the collider is rebuilt from the same heights, and craters are no longer fed to Root Sight's bubble field or drawn as a separate mesh |
| Authored volume regions meshed by surface nets | **In the build** | T56's arch at (21, −11) and the crust block under the player |
| Root tunnels through soil | **In the build** | T25 terrain edits, via growth rather than a tool |
| Per-chunk versions and a revision on the wire | **In the build** | `TerrainChunk.revision`, `TERRAIN_EDITS`; the client refetches the region when it changes |
| Fixed-point millimetre payloads | **Refused as unnecessary** | The wire carries JSON numbers, and `docs/protocol.md` says outright there is no fixed-point path: the source's precision budget solves a problem a 620 m disc does not have |
| Interest bands and entity caps as the load answer | **In the build** | `interestManager.ts` at 50/150/500 m; D4 measures the ceiling |
| A deeper crust in one authored region (64 m) | **Started (D2, browser-free half)** | `config/terrain.json` `deep_region_*` puts 64 m of crust on the arch's ground at (21, −11); `maxDepthAt` refuses a tunnel deeper than 12 m outside it, and growth refuses a root at that floor (`below_crust`) instead of placing a node in empty space; an edit at 40 m round-trips through `TerrainPersistence`. Still missing: a collider and a reason to go down |
| Per-ring summaries for edited regions | **Fits after D2 (D3)** | One summary per ring for edited regions only, with a freshness epoch |
| A body that visibly changes from orbit | **Fits after D3** | The globe regenerates from the field today; a changed body needs the summaries first |
| A deep, narrow shaft visible from 2 km | **Not designed** | Genuinely missing: summaries average horizontally, so a 60 m shaft is invisible to them (§4) |
| Impacts larger than the scaling law can answer | **Fits as a scripted event** | Authored parameters, not a formula result; the catastrophic class already reports itself out of regime |
| Ejecta loss and a mass ledger | **Later, and not for digging** | Nothing reads the body's mass; ejecta share is 0 until something does (§9) |
| Planet-wide 1 m voxels | **Refused** | 4.19 PB dense; the crust is the design, not a stopgap |
| Sector rooms and a 20-process topology | **Refused for now** | One process is a rule (RULE_31) until D4 records a ceiling |
| Nine-ring clipmap | **Refused** | A 12 m crust does not need a ring table with nine levels and no defined inner hole |
| Mass-ledger gravity broadcast at 1 Hz | **Refused** | The controller runs at 9.81 m/s² and the crater law at the body's 0.0839; a ledger would have to reconcile both and is a new physics path, not terrain |
| Client-applied digs | **Refused** | Terrain, growth and resources are server-owned; inverting that is a different game |
| Browser determinism matrix in CI | **Refused** | No browsers in CI here; the pins are Node tests plus config agreement |
| Dense 1 m cells in 32³ chunks | **Refused** | The crust's 0.5 m cells are already finer where it counts, and storage is bounded |
| A "gameplay multiplier" on crater size | **Unnecessary** | Our own gravity already gives a bigger crater than the source's Earth-g model (§6); a multiplier would hide a choice of physics |

### 11.1 The four ideas in the 100 list that touch terrain

Of the thirty *build next* ideas in
`docs/Plant Legacy 100 Feature Ideas Ranked by Fun.md`, four change the ground.
The other twenty-six land on mutations, weather, the event log, UI or audio —
which is the fit test working: the terrain direction is small because the game's
fun is in the plants.

| Idea | Verdict | The actual gap |
|---|---|---|
| 1.8 Disasters, meteor as point + ring | **Fits** | D1 already sizes the bowl; the missing half is applying the record to cells (D2) |
| 1.14 Fire as a tool | **Fits as is** | Firebreaks are T25 edits that exist; spread is a per-cell pass on the coarse grid |
| 1.34 Fossil seeds | **Fits after D2** | No per-cell propagule field, and no path to dig down to one |
| 1.71 Erosion and soil | **Partly built** | Per-edit collapse exists; slope stability after mass death is one pass over the height field |

2.72 (terracing) is the same shape from Part 2: a root terrace is a T25 edit
capped per plant, not a dam or a pond.

## 12. Terms

| Term | Meaning here |
|---|---|
| crust | The editable soil: 0.5 m cells in 16 m chunks, 12 m deep, 64 active chunks (`config/terrain.json`) |
| play disc | The 620 m walkable surface at 2 m cells, with a Rapier heightfield under it |
| ring | The 620 m → 20 km transition mesh between the disc and the globe |
| cavity | Root Sight's opening: a shader discard plus a bowl shell, not a volume |
| volume region | A real signed-distance region meshed by surface nets (T56); one exists, the arch |
| class | One of the four calamity severities, which is also one impactor size (D1) |
| regime | The sizes where the crater scaling law is trusted: rim ≤ 20 % of the body's radius |
