# Improvement plan (opened 2026-11-15; reviewed 2026-11-30)

A director-requested pass over everything already implemented: correctness,
robustness, performance and playable feel. This is **not** a list of new
features. Each task is scoped small enough to finish and verify in one sitting,
and each ends with its own record or a section here.

**Status legend:** `[ ]` planned, `[~]` in progress, `[x]` done and verified.
**Ground rules:** RULE_3 (no hardcoded gameplay values), RULE_4 (server owns
state), RULE_20 (no rarity), RULE_23 (account-bound flags), one task at a time,
`pnpm verify` + `pnpm docs:check` green before a task is marked done.

**Jump to:** [Audit](#audit-snapshot--verified-2026-11-15) ·
[Wave 1](#wave-1--foundations-correctness-no-director-input-needed) ·
[Wave 2](#wave-2--playable-feel-needs-director-eyes-for-visual-sign-off) ·
[Wave 3](#wave-3--world-and-renderer-polish) ·
[Wave 4](#wave-4--security-and-social) · [Tracking](#tracking).

## Director decisions (all resolved)

1. **Order.** Resolved: C04 HUD landed on 2026-11-22; no reorder is needed.
2. **Postgres.** Resolved 2026-11-22: a local compose stack and test database
   were available. The T08A restart copy was verified by buy → restart →
   reconnect, and every pouch and purse mutation is a row-locked
   read-modify-write; the duplication audit passed on 2026-11-22.
3. **Wire compatibility.** Resolved 2026-11-21: breaking changes are allowed
   until the first public alpha. The wire is v5 today (v4 at the time of this note). Wave 1-B turned out
   additive (new config key, fewer messages, no payload change), so it needed no
   bump; the calamity director will need one.

## Audit snapshot — verified 2026-11-15

These are current-code findings, not copied from the older audit. Several entries
in `state-machines-and-invariants.md` are stale and get corrected as their task
lands.

| Finding | Where | Impact |
|---|---|---|
| Three tick-rate declarations; `world.tick_rate_hz` is dead and `PlantWorld` uses `world.active_tick_rate_hz` while the clock uses `net_proto.tick_rate_hz` | `config/world.json`, `config/net_proto.json`, `main.ts` | A dev tick-rate change desyncs simulation from the clock; `INV-TM-01/03` — **fixed in 1-A** |
| `client_send_rate_hz` is loaded but was never used; `STATE`/`KEYFRAME` go to every player every tick and `WEATHER_UPDATE` is broadcast every tick | `net.ts`, `main.ts` | Bandwidth scales with players × 20/s; `INV-TM-09` — **fixed in 1-B** |
| Plant saves never pass an event log, and `world_events` is never written | `main.ts:saveAllPlants`, shutdown path | `event_log`/`world_events` are dead features; `INV-PR-07` — **fixed in 1-C** |
| **Not a gap:** plant loads are validated (`validatePlantGraph` in `PlantWorld.loadPlant`, with a tested shared validator) and periodic saves already skip while one is in flight | `plantWorld.ts`, `main.ts` | The older audit entries for these are stale |
| `config/network.json` duplicated the whole protocol block (`tick_rate_hz`, keyframe, bounds, quantization, rate limits) while the client read only two keys | `config/network.json` | A third, editable copy of the tick rate; **fixed in 1-A/1-D** (file reduced to the two client health thresholds) |
| Consumption triggers return config booleans as world state | `resourceWorld.checkConsumptionTriggers` | `tileMineralTrigger` is a threshold test, dung/fertilizer are constants; `INV-RS-12` — **deleted in 2026-11-16**: the function had no call sites |
| HTTP requests from disallowed origins are still processed; only CORS headers differ from WS close | `main.ts` request path | Cross-origin requests reach handlers; `INV-AU-12` |
| Access tokens are checked for signature/expiry only, not against a live account/session | `accounts/service.verifyAccessToken` | A deleted/locked account keeps a valid token until expiry; `INV-AU-03` |
| Client has no payload validation; every message is `as`-cast, and `MESSAGE_TYPE` is duplicated | `apps/client/src/main.ts` | Malformed/older server can crash or corrupt client state; `INV-NET-08/13` — **fixed**: one shared `MESSAGE_TYPE`, and `validateMessage` runs before the dispatch switch |
| Renderer has no interpolation between 20 Hz ticks; dormant plants look identical to online plants | C02/C02b client paths | Visible stepping and no offline cue — **positions fixed in 2-B**; dormant cue still open |
| T25 height deltas were not applied to the client ground | `terrainHeightField.ts`, `terrainState.ts`, ground shader | **Fixed 2026-11-30:** sparse deltas feed the crater-deformed surface; a seedling tunnel sink is sub-millimetre, so only thicker roots visibly lower the lit ground |
| T06 tumble integrates against a flat y=0 plane; crawl substrate multiplier is 1.0 | `damagePipeline.ts` | Falls ignore slopes; T02 substrate hook unbuilt |
| CI does not run `pnpm docs:check` or the production build in the verify gate | `.github/workflows/ci.yml` | Docs drift can merge; build is only checked locally — **fixed in 1-D** |

## Wave 1 — Foundations (correctness, no director input needed)

### 1-A One authoritative tick rate `[x]`
**Goal:** one rate for the clock, the wire and the active tier.
**Changes:** keep `net_proto.tick_rate_hz`; delete the dead
`world.tick_rate_hz` and `world.active_tick_rate_hz`; construct `PlantWorld` from
the net rate; `World.setTickRate` updates the tier machine too; replace the dev
"Active Hz" knob with the existing simulation tick-rate action.
**Acceptance:** changing the dev tick rate changes `PlantWorld.getTickRateHz()`
in the same call; no other config key declares a second tick rate.
**Verification:** unit test on `setTierRates`; `config:validate`; manual dev check.

### 1-B Broadcast budget `[~]`
**Goal:** honour `client_send_rate_hz` and remove per-tick broadcasts that do not
need them.
**Changes:** a banked-ms cadence (`broadcastCadence.ts`) gates STATE/KEYFRAME and
the root readout; `weather_send_rate_hz` (2) gates weather/day-night; keyframes
still send on their own interval; server counters are reported by
`dev_log_network`.
**Acceptance:** a live client receives STATE at the configured rate, weather at
2 Hz, and the debug overlay still updates; no gameplay regression.
**Verification:** `broadcastCadence.test.ts` (5); `pnpm verify` and `docs:check` green. **Live check blocked** — the game runs in the director's Chrome, which this agent cannot inspect.

### 1-C Event log and persistence truth `[x]`
**Goal:** either the saved event log means something or it stops claiming to.
**Changes:** `PlantEventLog` collects growth, damage, uproot, reroot and tier
changes; every save writes it; it is bounded by
`world.event_log_compaction_threshold`; boot reads `event_log` back and seeds
the in-memory log. Plant deaths append to `world_events` before the row is
deleted. `PlantWorld.loadPlant` already validated graphs, so no load changes.
**Acceptance:** a save carries the events produced since the previous save; the
compaction threshold bounds a long session; docs and schema agree.
**Verification:** `plantEventLog.test.ts` (7), persistence event-log tests (4),
load-rejection test (1); `pnpm verify` and `docs:check` green.

### 1-D Guardrails `[x]`
**Goal:** the plan cannot silently drift.
**Changes:** `pnpm docs:check` and `pnpm build` run in CI; the
`state-machines-and-invariants.md` entries touched by 1-A/1-B are reconciled;
this plan is linked from the README.
**Acceptance:** CI runs the same chain as `pnpm verify` plus docs and build.
**Verification:** read the workflow; run both locally.

**Dead tunables (2026-11-17).** `pnpm config:keys` now runs inside
`pnpm verify`, between `config:validate` and `docs:check`.
`tools/config-keys/check.mjs` requires every key in `config/*.json` to be named
somewhere in `apps/*/src` or `packages/*/src`, with comments blanked first and
tests excluded: a key explained in prose but read nowhere is exactly how eleven
of them survived, and a test that restates the fixture would hide the same rot.
Exceptions must be listed in `tools/config-keys/allowlist.json` with a reason, and
an exemption that matches no key is itself an error, so the list cannot go stale
quietly. Today: 639 keys declared, 49 allowlisted, 590 read — 388 as quoted literals and
202 only as identifiers (`data.<key>`, `values.<key>`, a declared field), which
the report counts so the literal-only gap stays visible and `--identifiers` lists.
Its rules are pinned by `tools/config-keys/check.test.mjs`, which `pnpm test` runs:
two fixture trees (`fixtures/clean`, `fixtures/broken`) grade the same code the
repository uses, covering a literal read, line- and block-comment mentions, a
regex body, a regex of comment openers, a substring of a longer identifier, an
identifier-only read and a stale exemption; three further tests spawn the CLI and
assert its exit status (0 clean, 1 broken), so the gate cannot pass by printing
errors while returning success. Its first run found two
tunables that had been superseded without being removed:
`plant_renderer.root_sight_cutaway_radius` and `.root_sight_soil_opacity` were
copies of `config/root_sight.json`'s `cutaway_radius` / `soil_opacity`, left
behind when FIX-07 moved the uniforms onto the Root Sight file. Tuning the
renderer copies had no effect at all; both are deleted, and the checker's own
stale-exemption rule is what caught the allowlist entries they briefly had. The pruning it enabled removed eleven keys (an emote range nothing
enforced, a dev panel switch that was really `import.meta.env.DEV`, a move speed
for a server with no movement, five renderer toggles with no reader) and renamed
three mutation uniforms to the names `/config/plant_renderer` actually reads,
which it had been falling back past.

### 1-E Review follow-ups (2026-11-16) `[~]`

The second review pass separated confirmed defects from hypotheses. Two were
fixed immediately because they were small and testable; the rest are scoped here.

**Fixed and verified**

- **Lightning polluted the ambient baseline.** A strike was added to the same
  `ambientLight.intensity` the day/night smoother lerps, so it was amplified and
  lingered; the flash scale was the literal `0.5` while
  `render.json:lightning_intensity_boost` was never read. `stepAmbientLighting`
  now owns the baseline and composes `baseline + flash`, and the dead
  `EnvironmentRenderer.lightningTimer` is gone.
  Test: `renderers/environment/celestial.test.ts`.
- **A reversed Root Sight transition reported the wrong direction.** The state
  was only stamped at progress 0/1, so re-opening during a close stayed
  `transitioning_to_surface` and `rootSightStateMachineIsEnabled` (underground
  view, root picking, camera floor) treated the opening cavity as closed.
  Direction is now derived from target + progress, and a closing cavity stays
  enabled until it is fully closed. Test: `RootSightStateMachine.test.ts`.

**The 2026-11-16 list, with its outcome.** A separate pass that day re-checked
every entry below and added the gate and documentation defects this list does not
carry; [`bugfix-plan.md`](./bugfix-plan.md) is the record of how each was fixed.
Every item in this block has since landed. The wording below is the original
brief, kept as written; the `[x]` and the italic line after it are the outcome,
so do not read an imperative here as work still waiting.

- **A2 — underground detection uses absolute world Y. `[x]`** Replace the five
  `camera.position.y < 0` / `target.y < 0` tests with one helper that compares
  against `planetTerrainY(...)`, the pattern `EnvironmentRenderer.update` already
  uses. Acceptance: on a 16 m rise, a camera 1 m under the soil is classified
  underground for the camera floor, spring-arm skip, root picking and
  `setUndergroundView`; on the flat spawn the same camera still is. Add a pure
  helper test with a stubbed terrain function; `main.ts` itself is not unit
  tested. *Done:* `player/underground.ts` (`groundWorldY`, `isBelowSoil`) at all
  five sites, with `player/underground.test.ts`.
- **A8 — Root Sight presentation defaults are literals. `[x]`** `main.ts` used to pass
  `{ radius: 50, soilOpacity: 0.3 }` while the file says 7 and 0.45. Build the
  uniforms from `config/root_sight.json` in the same place the machine is built,
  and remove the `50` / `radius * 0.7` fallbacks from
  `createRootSightUniforms`. Acceptance: changing `cutaway_radius` or
  `soil_opacity` in the file changes the first drawn frame, not only the values
  written by `updateRootSight`. *Done in two halves:* the uniforms on 2026-11-16
  (`rootSightUniforms.test.ts`), the sizing literals on 2026-11-22
  (`rootSightCutaway.test.ts`).
- **F9 — ambient smoothing is frame-rate dependent. `[x]`** `stepAmbientLighting` takes
  `alpha`; pass `1 - exp(-dt / tau)` instead of a fixed 0.3 so the day/night fade
  takes the same wall-clock time at any frame rate. Test: stepping 1 s at 30 Hz
  and at 144 Hz lands within a small tolerance of the same baseline. *Done:*
  `EnvironmentRenderer` applies `1 - exp(-dt / ambient_fade_tau_s)` (0.35 s) and
  `celestial.test.ts` steps it at different rates.
- **Docs drift (F5). `[x]`** `docs/archive/tasks/T02.md` quoted `cutaway_radius` 50/0.3;
  corrected to 7/0.45. The older entries for `controls.md` and `tunables.md`
  counts were stale and were removed from the inventory.
- **`docs:check` cannot catch a wrong statement. `[x]`** It verifies links, config
  counts, the protocol table and duplicated prose; it does not compare a task
  document's quoted default with the config file. Add a source-backed check for
  `## Config: config/<file>.json` tables (key exists, quoted default equals
  `values[key].value`), then fix the drift it finds. This is the cheapest way to
  stop the T02 class of error returning. *Done:* `docs:check` rules 2b and 3b
  compare a quoted Default or Range with `config/`, scoped by the nearest heading,
  and rules 2b (status), 3c–3h grew out of the same idea.
- **F7 — dead protocol surface. `[x]`** `validateMovement` is deleted and
  `INPUT` is documented as an ack-only heartbeat in `docs/protocol.md` and
  `docs/controls.md`; nothing describes movement as server-enforced.

## Wave 2 — Playable feel (needs director eyes for visual sign-off)

### 2-A C04 HUD v1 + T06 controls `[~]`
**Goal:** the player can see and act on the systems already simulated.
**Changes:** a compact plant-status HUD (biomass and rate, rooted/uprooted/
tumbling/rerooting, structure against the uproot threshold, mutation bill,
day/weather/forecast); damage vignette and factual toast; reroot window and
camera-relative D-pad; WASD/arrow steering while uprooted; server sends
`structure` with STATE/KEYFRAME and structural damage with PLANT_DAMAGE.
**Acceptance:** a guest can grow, take weather damage, be uprooted, steer to soil
and reroot without opening the Dev Panel.
**Verification:** `PlantStatusHud.test.ts` (6); `pnpm verify`, `docs:check` and
`build` green. **C04's UI checklist passed 2026-11-22.** **Still open:** T06's
damage/uproot checklist and the context dock (recorded in `docs/archive/tasks/C04.md`).

### 2-B Render interpolation and offline cue `[~]`
**Goal:** 20 Hz server state looks smooth; dormant plants read as dormant.
**Changes:** node positions the server streams between ticks (uproot, tumble)
now interpolate over one tick in `apps/client/src/render/PlantInterpolation.ts`,
starting from the currently drawn point so a late packet bends the path
instead of teleporting the body. Still **open:** the dormant/near visual cue,
and rotation interpolation once anything rotates.
**Acceptance:** panning shows no visible tick stepping; an offline plant is
distinguishable without a label.
**Verification:** `PlantInterpolation.test.ts` (6); director browser pass still
required; no change to server authority.

### 2-C Session UX and accessibility `[ ]`
**Goal:** no dead ends around connect, refresh, reconnect and failure.
**Changes:** loading/error states on the entry screen, reconnect countdown,
readable server error mapping, focus-visible and keyboard navigation for the
entry/chat/growth panels, `prefers-reduced-motion` for shakes/toasts. Reduced
motion also defaults flash softening on, any caption or hint takes its size from
`text_scale` instead of a second knob, and a choice is answerable with number keys
and with a gamepad's d-pad plus A — four items a reference pass found we already
ship in components and never listed as acceptance
(`nacre-source-analysis.md` Part III).
**Acceptance:** every network failure produces a readable next action; keyboard
only path reaches sign-in/guest play; reduced motion and text scale are reachable
from Settings and honoured by every surface that already implements them.
**Verification:** director browser pass; component tests where the logic is pure.

## Wave 3 — World and renderer polish

### 3-A T25 client height application `[x]`
Sparse terrain height deltas feed the one crater-deformed surface and rebuild the
disc, colliders and water guard when a cell moves; tunnel/collapse edits also
fetch a region after the server's 2 s throttle. A visible sink still needs a
thicker root; a seedling tunnel is sub-millimetre.

### 3-B T06 physical polish `[ ]`
Terrain-conformed tumbling, T02 substrate multiplier for the crawl, landing
effects tied to existing impact damage. No new UI.

### 3-C Water/environment continuity `[~]`
The 2026-11-25 rebuild replaced the old sheet/table/river-ribbon stack with one
virtual-pipe surface and a confined cave aquifer; the old renderer is deleted.
The medium is in (W1/W3, ADR-062): immersion state, tinted shortened fog, dimmed
sun, Snell's window from below.

Remaining, in order of value:
1. **A surface the eye can get under (W2).** The play-area surface is shallow in
   most places, so only burrowing, the underground water or a dev flood triggers
   immersion. Either deepen water bodies (basin/dam model) or add a wade/swim
   camera that lowers the eye below the surface.
2. **Caustics and god rays** along the sun through the surface onto the soil, and
   particle motes in the beam — the two remaining items from Abyssal Garden's
   underwater look (`abyssal-garden-source-analysis.md` §6.2 and §6.6: both reuse
   the water texture and the existing shadow map instead of adding a pass).
3. **Shoreline foam** at the waterline where the sheet meets a bank; the damp-soil
   stain is currently the only shore cue.
4. Re-check seams and puddle/river overlap at the new quality tiers.

### 3-D Renderer cost and image quality `[ ]`

Three findings from reading the shipped client on 2026-11-16. The reasoning, the
options and the ranking are in
[`abyssal-garden-source-analysis.md`](./abyssal-garden-source-analysis.md) Part II;
this entry is the work item, not a second copy of the analysis.

1. **Draw calls scale with organs, not plants.** `MeshPlantRenderer` adds one
   `THREE.Mesh` per stem node and one per leaf, and only tube geometry is cached,
   so every growth rebuild reconstructs a `BufferGeometry` per leaf. First step is
   the cache; the structural step is per-organ-family merging or instancing.
   The cache is small enough to pull forward out of this wave: it changes no
   pixels and removes a per-growth allocation storm.
2. **No HDR target, bloom or post chain.** `LinearToneMapping` is set so
   `toneMappingExposure` is not a no-op, but there is no composer or HDR target,
   and the vignette/grain is a DOM overlay. Emissive mutation channels
   (`config/mutation_visuals.json`) are computed and then clipped.
3. **Shadows are one map on a timer.** `shadowMap.autoUpdate = false` with a
   125/250 ms refresh, no cascade, no caster budget and no contact shadow under a
   near plant. Day/night makes AG's bake-once map inapplicable; the transferable
   half is a revision key so only dirty regions rebuild.

## Wave 4 — Security and social

### 4-A Auth/session/CORS hardening `[ ]`
Reject disallowed HTTP origins at the boundary, check access tokens against a
live account/session, reset lockout state correctly, normalize usernames,
configure trusted proxies.

### 4-B Client trust boundary `[ ]`
Import `MESSAGE_TYPE`/`PROTOCOL_VERSION` from shared code, validate inbound
payloads before use, replace user-controlled `innerHTML` with text nodes, and
make `DEV_RESPONSE` dispatch meaningful or remove it.

## Wave 5 — Conditional (blocked on director decisions / DB)

- **5-A T08A Postgres inventory** — the `player_state` restart copy landed on
  2026-11-22 (ADR-081): one row per account holds the pouch and purse, loaded
  before HELLO, and written inside the transaction of every pouch mutation
  (purchase, item use, slot swap, spore award, dev grant), with saves on
  disconnect, session replacement and shutdown. Buy → restart → reconnect, a
  two-concurrent-purchase audit, and the item-use, award, clamped-write and
  dev-grant checks in `playerStateAudit.ts` were verified against a local
  Postgres. Still open: the trade/mail/list systems.
  Config ownership is resolved (ADR-082); see `docs/tasks/T08A.md`.
- **5-B Season-end burial (ADR-044)** — dead biomass becomes an organic-matter
  field and edits/voids persist.
- **5-C Measurement baseline (AL-01)** — landed 2026-11-15: six poses, GPU
  timing, zero-alloc audit, so renderer changes are judged against numbers rather
  than eye checks. Record: [`archive/tasks/AL-01.md`](./archive/tasks/AL-01.md).

## Explicitly deferred

Art, audio and animation assets; marketplace/mail/trade; fauna, material
simulation, volumetric terrain, world-object streaming and cloud orchestration;
guild/prestige/leaderboards; shared WebGL/WebGPU depth; mobile/touch layout;
asset licensing and external deployments. These need assets, external accounts
or a dedicated task, not a polish pass.

## Modularity audit — 2026-11-16

Measured over `apps/client/src`, `apps/server/src`, `packages/*/src` (code lines,
excluding tests). The problem is not the average file; it is that a handful of
files carry whole subsystems as module-scope state.

| File | Lines | Why it is a problem |
|---|---|---|
| `apps/client/src/main.ts` | 14684 | 53 imports and **256 module-scope `let`/`const` bindings**. Every subsystem (socket, UI, camera, growth, root sight, physics, benchmark) reaches into the same mutable namespace, so nothing can be imported without the whole app and no function's dependencies are visible in its signature |
| `apps/server/src/main.ts` | 5207 | Same shape: HTTP + WS + tick loop + persistence + weather + accounts in one module |
| `apps/client/src/renderers/webgpu/WebGPURenderer.ts` | 2369 | Renderer plus tier policy, culling, impostors and Root Sight highlighting |
| `apps/client/src/config/clientConfig.ts` | 1723 | Every system's client config type and loader in one file |
| `apps/client/src/ui/DevPanel.ts` | 1499 | ~40 dev actions in one file, each an ad-hoc fetch |
| `apps/server/src/ops/plantWorld.ts` | 2800 | World, tiers, interest management and save/load |

What was wrong with the cavity specifically, and what this pass did about it:
`environment/cavityBowl.ts` was 732 lines holding five unrelated concerns -
constants, per-frame placement maths, clip maths, geometry+GLSL, and the cut
wall - and the only way to test the slope maths was to build three.js geometry
first. It is now `environment/cavity/`: `profile.ts` (shape numbers and depth
budget, no THREE), `placement.ts` (`cavityBowlPlacement`, `fitRimToGround`),
`clip.ts` (`isEyeInsideCavity`, `cavityClipPolicy`), `bowlMesh.ts` (geometry +
shader), `wallMesh.ts`, `update.ts` (the only module that mutates a mesh).
Dependencies point one way: everything may import `profile.ts`, nothing imports
`update.ts`. `placement.test.ts` exercises the depth cap, the rim stretch, the
floor clamp and the clip policy as plain numbers (13 tests, no renderer).

Same pass, smaller seam: the origin/`ws`/dev-mode probing that `main.ts` derived
inline now lives in `config/endpoints.ts`, so the socket, the config fetches and
the reconnect payload read one copy.

Later pass, same kind of seam: the three `visualRadius*` helpers (SDF, mesh and
WebGPU) were one-line shims over `resolveDrawnRadius`, so they are gone and every
call site uses the shared rule; `PlantNodeData` imports point at
`renderers/plant/plantNodeData.ts` instead of going through `PlantRenderer.ts`,
which only re-exported it. Neither changed a drawn pixel.

GPU binding tables, same kind of seam: the five plant texture arrays were spelled
out in five places (the mesh and billboard layouts, and the mesh, impostor and
billboard bind groups), each with its own binding numbers and its own 1x1
stand-in texture, and the plant vertex layout was written twice. They are now
`webgpu/plantTextureBindings.ts` (`PLANT_TEXTURE_ARRAY_ORDER`, one generator for
layout and bind group entries) and `webgpu/plantVertexLayout.ts`, and a check in
`shaderSmoke.test.ts` reads the WGSL sources to confirm the arrays still sit at
the bindings the JS declares, in the organ order the shader samples. The
renderer lost about 280 lines and no binding number moved.

Impostor atlas, next seam and two bugs: the baker keyed its atlas tiles by a
plant's *index* in the frame's plant array, so when a plant died or left
interest every plant after it shifted down and inherited its neighbour's tile
(drawing another plant's silhouette until re-baked), while the dead plant's tile
was never released and the atlas slowly filled with ghosts. Tiles are now
`webgpu/impostorAtlasSlots.ts`, keyed by plant id, with an LRU and a `retain`
pass per bake; the index-to-tile table is re-uploaded whole, so a removal is
self-healing. The same pass stopped rebuilding the 16 view matrices (they depend
on the plant's radius alone) for every plant, and stopped allocating and
destroying a 16-layer texture per plant: one scratch texture now serves every
bake. Second bug, in the shader: "no impostor" was tested as tile (0, 0), which
is also a real tile, so plant index 0 never showed its impostor and any other
plant that drew tile 0 lost it too; the sentinel is now an explicit
`0xffffffff`. The atlas and its baker were later deleted on 2026-11-24; tiers 2
and 3 are one analytic ellipsoid pass. See
[`partitioning-lod.md`](./partitioning-lod.md).

**Staged plan for the god-modules (next sessions, one at a time):**

1. ~~`main.ts` step 1: an explicit app context.~~ **Done** —
`src/app/appContext.ts` holds `camera`, `scene`, `canvas`, `controls()`,
`plantNodes`, `socket()`, built once after the camera exists and passed to
extracted modules instead of them reading `main.ts`'s bindings. Getters, not
captured values, for anything replaced mid-session (controls are rebuilt on a
surface-normal change; the socket reconnects).
2. ~~`main.ts` step 2: the growth-aim block.~~ **Started** — the rendering half
is `src/render/growthAimGizmo.ts` (`createGrowthAimGizmo(ctx, hooks)`): it owns
the ring, tapered tube, head, tip, mouth disc, landing ring, drop marker, the
overlay canvas and the per-frame occlusion test, and takes `getDrawingData`,
`isAnchorOnNodeSurface`, `ringAnchor`, `isDropVisible`, `renderConfig`,
`visualRadiusOf` and `drawCentreOf` as hooks. `main.ts` lost 172 lines and the
nine module-scope mesh bindings. What is still in `main.ts`: the aim state
(yaw/pitch, drag mapping, commit), because it talks to the growth-selection
state machine and the socket - it moves when the context carries those.
3. ~~`main.ts` step 3: extract the message dispatch switch.~~ **Done** — the
   27-case switch inside `connect()` is now 24 named handlers plus one table;
   `connect()` went from ~1,990 lines to 198. The table lives in `net/dispatch.ts`
   (`createDispatchTable` throws on a duplicate type, `missingServerMessageTypes`
   reports at startup any server message with no handler — INV-NET-13), and
   `net/dispatch.test.ts` covers it, including that `CLIENT_TO_SERVER_TYPES` and
   `SERVER_TO_CLIENT_TYPES` together cover `MESSAGE_TYPE` exactly once.
   **Still open:** the handler bodies read `main.ts`'s module scope directly, so
   moving them into `net/handlers/*.ts` needs that state objectified first — the
   same blocker as the rest of the growth-aim block in step 2.
4. `main.ts` step 4: extract camera/framing (`focusCameraOnNode` ...
   `applyCameraPan`) as `render/cameraController.ts`.
5. Server: split `main.ts` into `http/`, `net/` and `tick/` modules; then split
   `plantWorld.ts` tiers from persistence. **Started** — the three attach paths
   (join, account reclaim, anonymous reclaim) each repeated the same four
   `connectionRegistry*` calls in the same order, so they now call one
   `World.attachConnection(ws, playerId, plantId, accountId, timeoutMessage)`;
   a fourth site, the dev `Regenerate` action, only changes the plant id and
   keeps its bare `connectionRegistrySetPlant`. The WELCOME body is
   `ops/welcomePayload.ts` (`buildWelcomePayload`), a pure plant-to-wire
   mapping: three attach paths had their own copy of that object, and a copy
   that missed the node set looked to the client like a plant with no nodes.
   Chat shaping and its per-minute budget are `ops/chatService.ts`
   (`resolveChatIntent`, `consumeChatBudget`); the socket fanout stays in
   `main.ts`, where the players and the interest manager live. The inventory
   commands are `ops/inventoryHandlers.ts` (sync, slot use, slot swap) behind an
   `InventoryPorts` view of the world, and they use `ops/inventory.ts`'s
   `setSlot`/`swapSlots` rather than the hand-rolled slot bookkeeping `main.ts`
   had grown. `ops/devCommands.ts` owns the parsing for the dev commands that
   take free-form actions (`resolveDevWeatherCommand`, `resolveDevTileCommand`).
   The `/config/*` routes each carried their own `await import('node:fs/promises')`
   and flatten loop; they now share one reader in `ops/configRoutes.ts`
   (`readConfigValues`, plus `readFlatConfig` on top of it). Those routes have
   since left the request handler entirely: `http/configRoutes.ts`
   (`handleConfigRequest(url, configDir)`) is the first `http/` module, 599 lines
   that needed nothing but a config directory — no world, no socket, no accounts
   — and answers `{ status, body }` or `null` so the caller can 404. The request
   handler calls it for any `/config/` path. Every body is unchanged byte for
   byte, which is how the move was checked: thirteen routes, same sizes as before
   the split, unknown names still 404, `/dev/config` (which edits the config map
   and pushes switches into the live world) still in `main.ts`, where it belongs.
   The dev switch moves by family rather than as one block: each family is the
   verbs it actually uses, so no case has to be handed a world. Three are out.
   `tick/simulationCommands.ts` (`handleSimulationCommand`) owns tick rate, pause,
   resume, single step, the interest and tier knobs, force-save, clear
   persistence, the three dumps, the client-only renderer acks, the stress test
   and `dev_set_config` — fifteen of the thirty-six commands — behind a
   `SimulationCommandPorts` view built per action from the calling socket; it
   removed the switch's only users of `stepSimulationOnce`, the send counters and
   the persistence calls. `dev/worldCommands.ts` (`handleWorldCommand`) owns the
   resource rates, their reset, a tile write and the world clock, which is also
   where a non-numeric rate stops being cast onto the simulation and a
   `time_of_day` it cannot read stops moving the sun to NaN.
   `dev/damageCommands.ts` (`handleDamageCommand`) owns kill, tool damage, the two
   forced uproots, reroot steering, the swarm and the collapse, each keeping its
   exact settle sequence (events, deaths, events) behind one resolved
   `PlantTarget`. Six of the plant cases now share one `no_plant` answer instead
   of practising their own.

   The fourth family, `dev/plantCommands.ts` (`handlePlantCommand`), owns growth,
   the mutation gallery and grants, energy, biomass, stored water and minerals,
   the root chain, items, season end and regeneration. It took the longest
   because these commands write the plant handle itself
   (`plant.growthCooldownUntil`, `plant.totalEnergy`); the port names the fields a
   dev command may touch instead of handing the module a world, and the world
   keeps the arithmetic that turns config into a capacity. Two lockouts went with
   it: a `growth_cooldown` that is not a number used to produce `NaN` and block
   growth permanently, and a regenerate whose plant had already been retired by
   season end now answers `no_plant` instead of creating a phantom one.

   `handleDevAction` is now dispatch: weather, then four family calls, then the
   unknown-action answer — 540 lines at the start of this pass, 111 now, with no
   `switch` over dev actions left in `main.ts` and all thirty-six commands in a
   tested module. Each module has its own tests — the first coverage any of these
   paths has had.

   The tick loop's two fanouts have owners as well: `tick/stateBroadcast.ts`
   (`broadcastPlantStates`) holds the per-player STATE/KEYFRAME payload, the
   interest-cell filter, the wire cadence and the "a keyframe always sends on its
   own interval" rule; `tick/resourceBroadcast.ts` (`broadcastResourceDeltas`)
   holds the dirty-tile delta and the whole-grid throttle, counting before it
   builds so a re-tint does not allocate tens of thousands of objects at 20 Hz.
   The same pass finished the section: `tick/rootReadout.ts`
   (`broadcastRootReadouts`) owns the per-player root payload — stores,
   capacities, tile coverage, the groundwater fraction, and the water-table grid
   that is rebuilt only when its slow revision changes — including the rule that
   a payload is remembered only after a write succeeded, so a backpressure skip
   is retried rather than lost. `tick/weatherBroadcast.ts` owns the weather /
   day-night cadence. All four are functions of ports, and the live check counted
   real frames rather than trusting the wiring: 54 STATE + 6 KEYFRAME + 62 root
   readouts in three seconds at a 20 Hz wire with a keyframe every ten ticks,
   weather at 2 Hz, and 13 tile deltas after a full-grid query plus one dev tile
   edit. The port wiring for those four calls is in three accessors
   (`stateBroadcastPorts`, `resourceBroadcastPorts`, `rootReadoutPorts`), so
   `onTick` is 173 lines of pass order — uptake, step, growth events, deaths,
   damage, resources, photosynthesis — plus four calls and the season check;
   `main.ts` is 3,956 lines.

   Verifying that move found a dead feature, not a regression: the tile grid had
   never published a single delta. `markCellDirty` stays silent until the first
   full grid has gone out, and the flag that lifts that guard was set only by
   `getDirtyTiles` — which is only reached once something is already dirty. So
   nothing was ever dirty: daylight re-tints, weather and dev tile edits changed
   the simulation and stopped there, and the client kept drawing the grid it
   fetched at join. The RESOURCE_QUERY full-grid answer now calls
   `markFullGridSent()`; a live probe sends that query, edits a tile and receives
   the delta it never used to get (15 in three seconds).

## Tracking

Update this file at each task boundary. Deeper evidence (tests, manual checks,
deviations) goes in the task record or the relevant `docs/tasks/` file, not here.
