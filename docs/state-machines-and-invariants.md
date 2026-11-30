# State machines and invariants

Static analysis of PlantLegacy's implicit state machines and the invariants the
app relies on but does not enforce.

- **Status:** living document. Update the status columns and the progress log as
  items are fixed. **Last reviewed:** 2026-11-30 (navigation/status links only;
  the audit itself remains the 2026-11-08 source reading).
- **Scope:** `apps/server`, `apps/client`, `packages/shared`, `config/`, and the
  persistence/account layers.
- **Method:** source reading only (no runtime probing). Line numbers are from the
  audit on 2026-11-08 and will drift; the function names are the durable
  reference.
- **Related:** `DESIGN.md` (source of truth), `docs/decisions.md` (ADR-018
  through ADR-029), `docs/what-works-now.md` (audit corrections), `CONTEXT.md`
  §6 (locked decisions) and §7 (invariants enforced today).

**Jump to:** [Part 1](#part-1--implicit-state-machines) ·
[Part 2](#part-2--invariant-catalog) ·
[Part 3](#part-3--confirmed-defects-priority-order) ·
[Part 4](#part-4--remediation-plan-retired) ·
[Appendix](#appendix--audit-shortcuts).

## How to use this document

1. Every item has a stable id: `SM-nn` for a state machine, `INV-XX-nn` for an
   invariant, `DEF-nn` for a confirmed defect.
2. Status vocabulary:
   - `ENFORCED` — a single guard/config check makes it true today.
   - `PARTIAL` — true on the happy path, but at least one bypass exists.
   - `UNENFORCED` — nothing checks it; it holds only by convention.
   - `BROKEN` — verified contradiction in the current code.
3. Fixes are tracked in the task records; the retired P0–P3 remediation plan is
   kept in [`history.md`](./history.md) for the record, not maintained.
4. When an item is fixed: change its status and add the fix location here. This
   file is the only current status source.
5. Rules that follow from this audit:
   - Every implicit machine in Part 1 should become either an explicit module or
     a documented set of fields with a single writer.
   - Every `UNENFORCED` invariant needs a boundary validator (load, protocol
     message, config read) or a dev-mode assertion.
   - Never add a new implicit machine to hide an old one.

---

# Part 1 — Implicit state machines

## SM-01 — Player connection, authentication, and plant reclaim

**Location:** `apps/server/src/main.ts` — `addPlayer`, `removePlayer`,
`reclaimPlant`, `reclaimPlantById`, `handleHelloMessage`, `World` class.

**States (implied):**

```
awaiting_hello -> authenticating -> joining -> connected
                                            -> disconnected_pending -> reclaimed | removed
```

**Was encoded as:** `helloReceived` boolean, `players: Map`, `pendingRemovals: Map`,
`setTimeout`, and `ConnectionRegistry` for socket lifecycle. The joining half is
still that; the removal half moved out, below.

**Encoded as, since 2026-11-23:** the reconnect half is **explicit again** —
`apps/server/src/ops/reconnectStateMachine.ts` owns `pendingRemovals`, a
`generation` counter, the window and the persistence flag, and `main.ts` drives it
through `reconnectStateMachineOnDisconnect`, `…CancelPending`,
`…ReclaimByAccount` and `…ReclaimByPlantId`. This paragraph used to say the module
had been deleted because nothing imported it; the reclaim paths now do. What stays
implicit is the *joining* half: `helloReceived`, the `players` map and the auth
branch are still closures in `World`, and a death cancels a pending removal by id
rather than by a transition.

**Missing guards (still open):**
- ~~Reclaim timers hold only `plantId`/`accountId`~~ — closed: each pending entry
  carries a `generation` and its timer fires only when the entry still has that
  generation, so an old timer cannot remove a plant that reconnected into a newer
  entry (`reconnectStateMachine.ts`).
- Reclaim never re-broadcasts `PLANT_CREATED`/`PLANT_SYNC`. Since removal is delayed
  until the reconnect window expires, a reclaim inside the window leaves other
  clients' view intact; only an expired plant is removed.

**Fixed 2026-11-08/09:**
- HELLO timeout is cleared after success; initial message handler removes itself;
  post-HELLO handler installed atomically.
- `removePlayer` keys pending removal by `accountId` (undefined for anonymous),
  `reclaimPlantById` uses `anon_<plantId>` — keys now match consistently.
- Account reclaim removes the old player entry AND closes the old socket
  (via `ConnectionRegistry` old-socket transfer).
- Anonymous reclaim is keyed consistently (`anon_<plantId>`).
- Client HELLO sends `accessToken` (auth) or `plantId` (anonymous) for reclaim.

**Formalize as:** revive a `ReconnectStateMachine` module and make it the only writer
of `pendingRemovals`; keep the socket lifecycle in `ConnectionRegistry`
(`awaiting_hello | active | closing`).

**Related:** INV-ID-01..12, INV-NET-01..05.

## SM-02 — Growth intent pipeline

**Location:** `main.ts` — `handleGrowthIntent`, `processGrowthIntents`;
`World.step`.

**States:** `queued -> sorted -> validated -> grown | rejected | overwritten`.

**Encoded as:** `pendingGrowthIntents: Map<tick, GrowthIntent>` per player.

**Why implicit:** The original `ops/growthIntentStateMachine.ts` implemented dedupe, pending,
processing, processed/rejected, and stale cleanup. It was never imported and has been
deleted. The `World` class implements it with a per-player Map.

**Missing guards:**
- Two intents with the same tick overwrite each other.
- The map is unbounded; there is no per-player rate limit.
- Client ticks start at 0 per page load and are unrelated to server ticks.
- Intents are processed before `PlantWorld.step`, so cooldown/tick comparisons use
  the previous tick.

**Formalize as:** revive a `GrowthIntentStateMachine` module, key by
`(playerId, intentId)` rather than tick, and cap the queue.

**Related:** INV-TM-01, INV-TM-02, INV-NET-06.

## SM-03 — Plant lifecycle and death

**Location:** `apps/server/src/ops/plantWorld.ts` — `tryGrow`,
`handleGermination`, `processPlantUpkeep`, `processDormantPlant`,
`applyDamageToPlant`, `removePlant`.

**States:**

```
seed -> germinating -> germinated | failed_conditions | failed_energy | seed_destroyed
     -> growing -> mature -> dead/removed
```

Germination itself is explicit, in `PlantWorld.handleGermination`; the surrounding
lifecycle and every death transition are implicit.

**Resolved 2026-11-09:**
- All four `totalBiomass <= 0` sites and `removePlant` now call `killPlant`,
  which queues a `PlantDeathRecord` with a `cause`.
- `World.step` drains the queue after `PlantWorld.step()` and runs
  `handlePlantDeath`: mineral deposit, owner detach and one `PLANT_REMOVED`.
- Reconnect expiry uses the same path, so starvation, damage, failed
  germination and disconnect removal are handled identically.
- Photosynthesis skips plants that died earlier in the tick because the death
  drain runs before the resource/photosynthesis step.
- A plant at zero biomass can no longer receive photosynthesis in the same tick.

**Still open:** a pending reclaim timer is not explicitly cancelled by
`killPlant`, and stale `Plant` references can survive in callers that captured
them before the step.

**Formalize as:** a single `killPlant(plantId, cause)` transition that owns
resource deposits, spatial-index removal, pending timers, intents, and broadcast.
No gameplay code calls `removePlant` directly.

**Related:** INV-GR-04..08, INV-GR-11, INV-RS-06.

## SM-04 — Persistence snapshot lifecycle

**Location:** `apps/server/src/ops/persistence/plantPersistence.ts`.

**States:** `live -> serializing -> saved -> loaded -> rehydrated -> simulated`.

**Why implicit:** The schema was a byte layout with no version header. The state
transition was "write bytes" and "trust bytes on read".

**Fixed 2026-11-09:**
- Versioned envelope with magic bytes (`PLNT`), u16 version, u32 payload length,
  u32 CRC32 checksum.
- Growable buffer handles arbitrary node counts (no fixed-size estimate).
- `age` stored as float64 (not BigInt) to support fractional ages.
- `event_log` column now persists `PlantEvent[]` per save (was always `'[]'`).
- Periodic save loop has per-plant try/catch (one bad plant doesn't stop others).
- 13 tests cover round-trip (1/10/100/2000 nodes), UUID ids, corruption detection,
  fractional age.

**Formalize as:** a `validateLoadedPlant` step before insertion into `PlantWorld`
(validatePlantGraph is called on load but more checks needed).

**Related:** INV-PR-01..07.

## SM-05 — Weather and day/night clock

**Location:** `packages/weather/src/weatherStateMachine.ts`,
`apps/server/src/main.ts` (`ResourceWorld.step`).

**States:** `clear ↔ rain → thunderstorm_telegraph → thunderstorm_active →
thunderstorm_aftermath → clear`, crossed with day/night (`timeOfDay`).

**Why implicit:** the weather machine is explicit, but its authority was split:
durations were partly hardcoded, partly read from config under the wrong keys,
and day/night was a separate scalar advanced by the same update.

**Fixed 2026-11-08/09:**
- `clear` and `rain` no longer have zero duration; durations come from
  `WeatherConfig` (snake_case keys in `weather.json`).
- The weather graph owns transitions only. Durations, light multipliers, and
  moisture rates come from `WeatherConfig`; the next state is preselected at
  state entry and stored in `machine.nextState`, so the broadcast forecast is
  the same value the transition uses.
- Day/night cycle is integrated; server broadcasts `WEATHER_UPDATE` every tick
  with `timeOfDay`, `sunElevation`, `lightMultiplier`, `moistureDepositRate`.

**Formalize as:** a single `weather.json` duration table with no code defaults,
one sampling function used by both `advance` and `forecast`, and a
`timeOfDay` that belongs to the same clock object.

**Related:** INV-RS-08..12, INV-TM-08.

## SM-06 — Client session and connection lifecycle

**Location:** `apps/client/src/main.ts` — `connect`, `onopen`, `onclose`,
`onmessage`, `sendHello`.

**States:** `disconnected -> connecting -> hello_sent -> welcome -> plant_ready |
plant_dead | no_plant -> reconnecting`.

**Encoded as:** module-level `ws`, `connecting`, `plantReady`, `plantId`,
`cameraFramed`, `welcome`, `accessToken`, and retry timers.

**Fixed 2026-11-09:**
- HELLO now sends `{ clientVersion: PROTOCOL_VERSION, accessToken?, plantId?, reconnectToken?, displayName? }`
  (the constant, not a literal: the days of a hardcoded `1` here are why this
  sentence was wrong) — accessToken
  for authenticated reclaim, plantId for anonymous reclaim.
- Reconnect data (accessToken, plantId) is persisted locally (dev switch per ADR-029).
- On WELCOME, plantId is stored for anonymous reconnect.

**Still open:**
- `welcome` is not invalidated on close, `cameraFramed` is not reset on a new welcome.
- Retry timer does not check `connecting`.

**Formalize as:** one `ClientSession` object with a discriminant
(`disconnected | connecting | awaiting_welcome | ready | failed`), owning `ws`,
`plantId`, `welcome`, `accessToken`, retry state, and the visual camera-framed flag.

**Related:** INV-NET-01..05, INV-NET-10.

## SM-07 — Client plant mirror and sync

**Location:** `client/src/main.ts` — `WELCOME`, `PLANT_SYNC`, `PLANT_CREATED`,
`GROWTH_EVENT`, `PLANT_REMOVED`.

**States:** `empty -> seeded_from_welcome -> incremental -> resynced | desynced`.

**Why implicit:** the client treats `plantNodes` as a cache but never tracks
whether it is authoritative. `GROWTH_EVENT` now applies all new nodes, the
replaced parent, and energy/biomass totals, but normal growth still does not
update the parent's `children` list on the client.

**Confirmed consequences:**
- ~~Germination emits no `GROWTH_EVENT` (DEF-08), so the client keeps the seed.~~
  Fixed 2026-11-09: germination broadcasts `newNodes` + `updatedParentNode`.
- If `plantId` is `null` after `PLANT_REMOVED`, an incoming `PLANT_SYNC` for the
  own plant is treated as another player's and never rebuilt.

**Formalize as:** a `PlantMirror` with `version`/`lastTick`, applying diffs only
when the parent version matches, and requesting `PLANT_SYNC` on mismatch. A
server-generated `growthSeq` per plant makes gaps detectable.

**Related:** INV-NET-07..11.

## SM-08 — Client environment and weather visuals

**Location:** `client/src/renderers/EnvironmentRenderer.ts`.

**States:** `clear | rain | telegraph | active | aftermath` × `day | dusk |
night`, plus lightning `idle -> flash -> idle`.

**Encoded as:** `currentWeatherState`, `isRaining`, `lightningActive`,
`lightningTimer`, and target/current colour fields.

**Why implicit:** `applyWeatherState` only sets targets; `update` lerps toward
them. But `isRaining` and `currentWeatherState` switch instantly, so rain
particles and lightning react before sky/fog finish blending. There is no
transition state or timer.

**Also:** client `timeOfDay` advances with a hardcoded `dt / 1800`
(`EnvironmentRenderer.ts:497`); the default matches `daynight.cycle_length_s`
today but will drift when that config changes.

**Formalize as:** a `WeatherVisualState` with `transitionElapsedS` and
`transitionDurationS`, and a `timeOfDay` that is set from the server broadcast
and only extrapolated locally between broadcasts.

**Shape (2026-11-30):** three fields, not two — `current`, `target`, `rate` — with
`set(target, rate)` and `snap(target)` as the only writers, and one rule that does
the work: **no consumer may read the target.** Rain particles, lightning, the sky,
the fog, the plant's wind, the light and a calamity's presentation all read
`current`, so an event's sky, ground shake, ash and zone boundary arrive together
instead of one of them leading (`calamities.md` §7 lists them as one ensemble), and
nothing can start before the blend finishes. The smoothing can be an exponential rate
(`x += (t − x)·(1 − exp(−dt·k))`) rather than an elapsed/duration pair; what
matters is that the value a system reacts to and the value the player sees are the
same value. Reference: `nacre-source-analysis.md` Part II, "the environment
contract".

**Related:** INV-RS-09, INV-RS-10, INV-NET-12, INV-RS-17.

## SM-09 — Quality, LOD, and animation state

**Locations:** `client/src/render/QualityController.ts`,
`renderers/webgpu/WebGPURenderer.ts`, `renderers/PlantRenderer.ts`,
`apps/server/src/ops/interestManager.ts`.

- `QualityController`: a **closed loop over measured GPU cost** since AL-03
  (`nextQualityState` is a pure function, `gpuBandMinMs`/`gpuBandMaxMs` with
  `qualityHoldMs` between steps), so the once-a-second no-hysteresis oscillation
  described here originally is gone. Still implicit: the band's state is a
  mutable object the loop mutates in place.
- `WebGPURenderer`: per-plant `tier`/dwell lives in the compute shader; CPU
  `uploadPlantData` rewrites plant data every frame and does not reconcile GPU
  state.
- `PlantRenderer`: per-node emergence uses a configured duration rather than a
  literal, so it is still an implicit `spawning -> grown` state but no longer a
  hardcoded 1200 ms.
- `InterestManager`: **implemented.** `addEntityToCell` is called where a plant or
  a node enters the world (`main.ts`, five call sites) and the STATE/KEYFRAME
  fanout filters per client by interest cell in `tick/stateBroadcast.ts` — which
  is why the payload is small and the filter is tested (INV-TM-10). What has no
  explicit state is still the cell bookkeeping `World.step` maintains.

**Formalize as:** explicit hysteresis thresholds in config, a single owner for
per-plant LOD, and either wire interest filtering or delete the entity-cell API.

**Related:** INV-RS-13, INV-TM-06, INV-NET-13, INV-CFG-01.

## SM-10 — Input context (hybrid)

**Location:** `packages/input/src/InputBus.ts`, `packages/input/src/InputActionStateMachine.ts`.

The per-action machine is explicit, but `activeContext`, `modalOpen`,
`textInputActive`, and `cameraPanState` are separate booleans. A keyup swallowed
while a modal is open can leave an action latched. Context switches do not emit
release events.

**Formalize as:** one `InputContext` state with an `onExit` that releases all held
actions.

## SM-11 — Dev panel

**Location:** `client/src/ui/DevPanel.ts` and dev commands in `main.ts`.

`visible | activeTab | search | minimized | drag` are implicit. **Fixed by D01
(2026-11-14):** the panel loads its switches from `GET /dev/config` and writes
them through `POST /dev/config`, which the server pushes into the live simulation
(`world.applyDevConfig`) instead of leaving the picture out of step with the
config map, and every `DEV_ACTION` is resolved through `resolveDevAccess`
(environment, admin account or allowlist) before the server acts. The bare
`type: 99` commands with no server case are gone with the wired switches. What
remains implicit is the panel's own layout (`activeTab`, `search`, `minimized`,
`drag`), which is cosmetic and does not decide gameplay.

## SM-12 — Growth selection UI (hybrid)

**Location:** `apps/client/src/main.ts` + `apps/client/src/ui/GrowthSelectionStateMachine.ts`.

Explicit states `hidden | loading | options_visible`, but `conditions.light` and
`conditions.moisture` are mutated in place, stale responses are filtered only by
`nodeId`, and a failed send can leave the machine in `loading` forever.

**Formalize as:** include the request id in the result and add a send timeout that
returns the machine to `hidden` or `options_visible` with an error.

---

## SM-13 — Damage, uproot and tumble (T06)

**Location:** `apps/server/src/ops/damage/damagePipeline.ts`, with pure decisions
in `packages/shared/src/damage`.

**States:**

```
rooted -> uprooted -> tumbling -> uprooted (settled) -> rerooting -> rooted
                    |__________________________________________| -> dead (starvation)
```

Uproot causes are saturation, a height-scaled gust, a collapse under the root
plate, or accumulated structural damage; there is no random roll and no
root-vs-root source (ADR-051, ADR-052). Damage removes node biomass, so HP is
structural mass (ADR-055).

**Enforced today:** one uproot at a time per plant; every transform is
recomputed from a captured base pose; the reroot window stops settling but does
not kill directly; a failed reroot starves through the normal death path; drop
expiry is checked every tick; kill credit is the largest total inside
`kill_credit_window_s`; the snapshot is at **PLNT v4** — v2 added the mutation
list, v3 the uproot state (restored as settled), v4 each mutation's level and its
chosen level cards — and v1/v2 snapshots still load.

**Open:** the server's reroot crawl still multiplies by 1.0 — `config/root_sight.json`
`substrate_multiplier` is 0.5 and the client reads it, but the terrain service has
no substrate signal for the server to use, so the gameplay number is pinned
(F34). The client now has a reroot control (C04's countdown and camera-relative
D-pad), so the Dev Panel is no longer the only door. Drops are collectible:
`DROP_COLLECT` pays through `ops/dropPickup.ts` (ADR-056's restriction is lifted
for dung, remains and fragments).

**Related:** INV-DM-01..05, INV-GR-01, INV-PR-01.

---

# Part 2 — Invariant catalog

Status legend: `ENFORCED`, `PARTIAL`, `UNENFORCED`, `BROKEN`.

## SM-14 — Plant tier (Active / Near / Dormant)

**Location:** `apps/server/src/ops/plantTierStateMachine.ts` (the tier table and
its rates), driven by `apps/server/src/ops/plantWorld.ts`.

**States:**

```
active <-> near <-> dormant
```

**Encoded as:** an explicit machine — `createPlantTierConfigs` builds the
Active/Near/Dormant table from the server tick rate (`net_proto.tick_rate_hz`),
`world.near_tick_rate_hz` and the reciprocal of `world.dormant_step_interval_sec`,
and the world steps each plant at its tier's interval. The transition *decisions*
are implicit: whether a plant is near enough to another player to leave Dormant
lives in the step loop rather than in the machine.

**Note:** three different keys describe what looks like one rate. `near_tick_rate_hz`
is a rate (5 Hz); Dormant is an interval (`dormant_step_interval_sec` 30, so
1/30 Hz) because a dormant plant wants a catch-up step, not a stutter of small
ones. `docs/tick-budget.md` is where the two bed together.

**Formalize as:** nothing yet — the table is already explicit and tested. If the
near/far rule grows a second condition, move the decision into the machine so the
tier a plant reports and the tier it is stepped at cannot disagree.

**Related:** INV-TM-03, INV-TM-04, INV-TM-06.

---

## SM-15 — Client entry flow

**Location:** `apps/client/src/ui/EntryFlowStateMachine.ts` (pure), driven by
`apps/client/src/main.ts` and `ui/MainMenu.ts`.

**States:**

```
booting -> title -> sign_in | sign_up | connecting -> world
                                   |_________________| -> plant_lost
```

**Encoded as:** an explicit machine over a `step` discriminant, with `busy`
(a request is in flight, so forms stay disabled), `error` (already
human-readable) and `lostReason`/`lostStats` (why the previous plant died). Kept
pure so the transitions are tested without a DOM: this is the client half of
accounts, which until it existed could never obtain an `accessToken`, so
"signed-in accounts resume their plant" was unreachable.

**Open:** `plant_lost` has no path back to `title` other than a fresh session —
respawning is a separate `RESPAWN` round trip, not an entry-flow transition.

**Related:** INV-AU-01..06, INV-NET-01.

---

## SM-16 — Root Sight camera

**Location:** `apps/client/src/renderers/RootSightStateMachine.ts` (pure state and
progress), applied by the camera and the cutaway uniforms.

**States:**

```
surface <-> transitioning_to_underground <-> underground
       <-> transitioning_to_surface
```

**Encoded as:** an explicit machine with a `progress` (0–1), a `target`, and the
resolved `context` (own plant position, camera position, camera target). The
state it reports is derived from **target and progress together**, not from the
two endpoints: relabelling only at the ends made re-opening during a close report
`transitioning_to_surface` the whole way up, which is a direction the player can
see. `root_sight.transition_ms` sets the duration; `camera_target` chooses
between the plant and the camera.

**Open:** nothing state-machine shaped. The cutaway geometry is the risky half
(see the R-series rows in `bug-inventory.md`), and it is driven from this
machine's `progress`.

**Related:** INV-RS-01..12, INV-RND-03.

---

## A. Identity, ownership, and connection (`INV-ID`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-ID-01 | One active plant per owner/account. | ENFORCED (2026-11-10) | `World.addPlayer` checks `getPlantsByOwner(ownerId)` and reuses existing active plant instead of spawning duplicates (`main.ts:244`). | Keep reclaim/reuse check in `addPlayer`. |
| INV-ID-02 | A player's `plantId` belongs to that player. | ENFORCED (2026-11-10) | Verified in `GROWTH_OPTIONS_REQUEST` (`main.ts:709`) and `handleGrowthIntent` (`main.ts:573`); immediate `plant_mismatch` rejection. | Keep ownership guards on all player plant intent handlers. |
| INV-ID-03 | `accountId` means an authenticated account. | FIXED (2026-11-10) | `addPlayer` now passes `accountId` through unchanged (undefined for anonymous); plant `ownerId` is separate (`main.ts:229`). | Keep `accountId` undefined for anonymous; use `ownerId` for plant ownership. |
| INV-ID-04 | One live connection per account/plant. | ENFORCED (2026-11-23) | Two paths, two mechanisms. **By account** the newer HELLO wins: the old socket is sent `ERROR SESSION_REPLACED`, closed with 4002, its player entry, interest registration and growth-intent state are removed, its pouch is carried to the new session, and `connectionRegistryTransferPlant` moves the HELLO deadline (`main.ts` account-reclaim path). **By plant id** the second connection is refused instead — `reclaimPlantById` returns null when `findPlayerByPlantId(plantId)` is already attached — and it also requires the plant's reconnect token, because a plant id is public (it is in every broadcast). | Keep the asymmetry deliberate: an account may displace its own session, a plant id may not. |
| INV-ID-05 | Reclaim is cancelled atomically by reconnect. | FIXED (2026-11-16) | `ops/reconnectStateMachine.ts` stamps every pending removal with a `generation` from the machine, and the timeout re-reads the entry and removes the plant only when `pending.generation === generation`. A reclaim bumps the generation (`reconnectStateMachineReclaimBy*`), so a stale timer for the previous connection finds a mismatched entry and does nothing. | Never schedule a removal that decides from a captured id alone; carry the generation into the callback. |
| INV-ID-06 | Reconnect restores visibility to other clients. | FIXED (2026-11-10) | When persistence enabled, plant stays for reconnect window; `PLANT_REMOVED` broadcasts only on window expiry or actual death. When disabled, immediate removal is correct per ADR-029. | Keep this behavior; ensure docs match. |
| INV-ID-07 | Anonymous reclaim is keyed consistently. | FIXED (2026-11-10) | `removePlayer` and `reclaimPlantById` both use `anon_<plantId>`; `accountId` stays undefined for anonymous (`main.ts:388`, `533`). | Keep one key builder. |
| INV-ID-08 | Plants spawn at distinct, valid positions. | FIXED (2026-11-10) | `findSpawnPosition` uses golden-angle spiral with 5-unit clearance and fallback scan (`main.ts:145-196`). | Test spawn collision under concurrent joins. |
| INV-ID-09 | `plantWorld.createPlant` receives non-empty `ownerId`/`worldId`. | FIXED (2026-11-16) | `createPlant` throws on an empty owner or world. Every caller already has one (`accountId ?? playerId`, a gallery id), and an empty owner is a row nobody can reclaim. | Keep the guard; a new caller must name an owner, not invent one. |
| INV-ID-10 | Pending inputs and intents are bounded. | FIXED (2026-11-16) | `pendingInputs` is cleared then set, so it holds the one input being applied; growth intents are capped by `maxIntentsPerPlayer` and refuse with `intent_queue_full`. | New queues need an explicit cap and a refusal reason. \|imit. |
| INV-ID-11 | A HELLO arrives once, before any other message. | FIXED (2026-11-08) | Second HELLO ignored; pre-HELLO non-HELLO messages silently dropped. | Close with a protocol error; reject duplicates. |
| INV-ID-12 | One message handler per socket. | FIXED (2026-11-08) | Two handlers remain attached after HELLO (`main.ts:1330`, `1456`). | Register once; dispatch on connection state. |

## B. Plant graph integrity (`INV-GR`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-GR-01 | `rootNodeId` points to a real node. | ENFORCED (2026-11-16) | `validatePlantGraph` checks that exactly one node has `parentId === null` and that `rootNodeId` names it, and `PlantWorld.loadPlant` throws on any error-severity issue, so a plant whose root pointer is wrong never enters the world. `repairPlantGraph` runs first and settles structure from `parentId`, which is why the pointer cannot be repaired from the children list instead. | The load boundary and the grow paths both read `rootNodeId`; a missing one is a refused plant, not a fallback. |
| INV-GR-02 | Every node's `parentId`/`children` are reciprocal. | ENFORCED (2026-11-16) | `validatePlantGraph` checks reciprocity and reachability at load; `repairPlantGraph` rebuilds `children` from `parentId` first, so a drifted list is corrected rather than costing the plant. `growNode`/`removePlant` maintain both sides at runtime. | `parentId` stays the structural authority; never trust a child list. |nkNode` pair. \|
| INV-GR-03 | A node sits at parent + direction × speed. | FIXED (2026-11-16) | The direction is the player's aim, validated by `validateIntentDirection` (finite, non-zero) and then fitted to the node type's sector - it is never taken from the parent. `normalizeDirection` no longer silently converts a zero vector into "grow down"; growth returns `invalid_direction` instead. | Reject degenerate vectors; never substitute a direction the player did not choose. \|. |
| INV-GR-04 | `node.plantId === plant.id`. | FIXED (2026-11-16) | Checked at load by `validatePlantGraph`; `repairPlantGraph` rewrites a node carrying another plant's id before validation runs. | Keep repair-before-validate on every load path. |
| INV-GR-05 | Node ids are globally unique. | FIXED (2026-11-16) | `nodeName` now takes 16 characters of the plant id instead of 8: with 8, two plants sharing a prefix produced identical node ids and `findPlantByNodeId` grew the wrong plant. 16 makes that collision unobservable. | Keep the tag long enough that a collision is not reachable; do not shorten it for payload size. |
| INV-GR-06 | `totalUpkeep` equals the sum of node upkeeps. | ENFORCED | Fixed 2026-11-08: `processPlantUpkeep`/`processDormantPlant` recompute the sum and subtract it once. | Test: `spends upkeep once per tick, equal to the node sum`. |
| INV-GR-07 | `totalBiomass > 0` iff the plant is alive. | FIXED (2026-11-23) | Both death transitions now set a flag: `killPlant` (which `removePlant` calls) marks `plant.dead = true` before it drops the plant from `PlantWorld.plants`, its ownership entry and its spatial index, so "alive" is no longer only map membership. `tryGrow` refuses a flagged body with `plant_dead`, and the multi-step tick paths keep their `if (!this.plants.has(plant.id)) return;` re-checks. The flag is deliberately never persisted: a restored plant adopts its saved body and is alive by definition. | Keep the flag on any new mutator that can hold a reference across an await; never save it. |
| INV-GR-08 | `0 <= totalEnergy <= computePlantCapacity(plant).energy`, and the same for stored water/minerals against their plant-derived capacities. | ENFORCED | Fixed 2026-11-12: `ops/plantCapacity.ts` derives capacity from the plant's own biomass and `clampPlantStorage` is applied after every mutation (growth spend, absorption, photosynthesis, item use, dev fill, save load). | Test: `plantCapacity` bounds + PlantWorld suites. |
| INV-GR-09 | Growth is legal for the parent/child type pair. | PARTIAL (2026-11-23) | The rule is two-layered. `canCrossLayer(parentType, targetType)` decides root↔canopy (`packages/shared/src/growth/nodeTypes.ts`), and `getLayerForNodeType` classifies by exclusion — every type not in the root list is *canopy* — so an unrecognised type is treated as a canopy node rather than refused. Within a layer the answer is unconditional: `if (parentLayer === targetLayer) return true`, then `getAvailableGrowthTypes(parentType)` narrows the menu, and the server accepts any target in that list plus any mutation-unlocked type. | A same-layer parent therefore accepts a legal-menu target but there is no parent/child transition *table*: `stem → flower` and `stem → stem` are both simply "canopy from canopy". A typo in the menu is the only thing that stops a bad pair. \| An explicit transition table (or a hard refusal for an unknown type at the `getLayerForNodeType` boundary) validated server-side. |
| INV-GR-10 | Germination is the only way out of `seed`. | FIXED (2026-11-08) | Seed is offered `lateral_root`/`stem` (`plantWorld.ts:223-250`); `canCrossLayer` allows `seed -> stem` (`:992-999`). | Require `isSeed === false` for non-radicle growth; gate options. |
| INV-GR-11 | Germinating a seed happens at most once. | OPEN (2026-11-23) — E27 | Nothing counts germinations. After the radicle, `handleGermination` leaves the crown as `type: 'seed'` with `isSeed: true` and its own comment claims the flag is cleared when cotyledons are placed; no code does that. So `getAvailableGrowthTypes('seed')` keeps offering `radicle`, the prologue's `radicle_only_from_seed` check passes for the crown, and the dispatch re-enters `handleGermination` — a second radicle, a second energy charge and a second mutation roll. | Clear `isSeed` on the crown when the first cotyledon lands, and offer `radicle` only while the seed has none. |
| INV-GR-12 | `maxNodesPerPlant` is never exceeded. | FIXED (2026-11-08) | Checked before germination, which adds ~3 nodes (`:780`). | Check after the planned node batch. |
| INV-GR-13 | A quoted growth cost equals the charged cost. | ENFORCED (2026-11-16) | `computeGrowthCostQuote` is the base for all three sites, and `growthChargeScale(plant, node, layer)` is the only place the extras are combined: soil resistance × mutation growth cost for energy, resistance ÷ growth speed for time. `buildGrowthOptions` quotes through `scaleGrowthQuote` (energy rounded **up**, so a card can only be pessimistic) and `tryGrow` charges through the same scale. Before this the menu quoted the bare cost while the charge multiplied it, so a root card said 6 and the server wanted 11. Test: "quotes the soil and mutation charge, so a card never offers growth that is refused". | Keep the scale in `PlantWorld`; the menu must never recompute a multiplier. |
| INV-GR-14 | Death deposits minerals exactly once. | FIXED (2026-11-10) | `killPlant` calls `eventBus.publishSync(PLANT_DEATH)` and queues death; `processPlantDeaths` drains queue and calls `resourceWorld.onPlantDeath` exactly once per death (`main.ts:125-147`, `plantWorld.ts:1262-1299`). | Keep single deposit path in `processPlantDeaths`. |
| INV-GR-15 | The spatial index matches the plant's node set. | PARTIAL (2026-11-23) | Every add has a paired remove: `nodeSpatialIndex` is written at seed creation, growth, germination and load, and cleared at node removal and plant removal (`plantWorld.ts`, eight call sites). Nothing compares the index to the graph, so a missed pair would show up as a phantom or a missing neighbour in the overlap checks rather than as an error. | A dev-mode count comparison per plant (index size vs `nodes.size`) on load and after a shed. |
| INV-GR-16 | Broadcast node metadata equals server node metadata. | FIXED (2026-11-10) | Germination broadcasts inserted nodes verbatim with full stats (`plantWorld.ts:1239-1244`). | — |
| INV-GR-17 | `totalBiomass` tracks the biomass actually owned by the plant. | PARTIAL (2026-11-23) | Growth, germination, photosynthesis, damage and shedding all move the accumulator directly, and that is deliberate: it is an independently maintained total, so equality with the node sum is not an invariant (see the note on `validatePlantGraph`, which refuses to compare them). What exists is a repair, not a proof: `reconcileStructuralMass` runs on the dormant path, recomputes `totalUpkeep` from the nodes every time, and recovers `totalBiomass` from the node sum **only when it has been zeroed or made negative** — a saved plant used to resume with 0 while its parts were alive. A drift between two positive numbers is not detected. | A dev-mode assert comparing the two where nodes are authoritative. |
| INV-GR-18 | A node's `y` is a height above the soil line under that node. | ENFORCED (2026-11-16) | `createPlant` puts a seed at `y = 0` wherever it is planted, growth places every node relative to its parent, and the client adds each node's own terrain relief (`planetTerrainY`) when it draws. Nothing may re-base a body onto `terrain.heightAt()`: `completeReroot` did, and rerooting onto a 16 m rise lifted the crown to `y = 16`. Test: `keeps the body on the ground when it reroots onto a rise`. | A move changes x and z only; a body keeps its shape relative to the ground. |
| INV-GR-19 | An organ in the growth menu can actually continue the body it belongs to. | ENFORCED (2026-11-16) | A `stem` offers `stem`, so a shoot stacks internodes; before this a plant with no `trunk`/`culm` unlock could not grow above one 35 cm segment and every body was a fan off a stump. Mutation-only tissues stay out of the base menu (`trunk`, `culm`, `rhizome`, `floating_leaf`). Test: `packages/shared/src/growth/nodeTypes.test.ts`. | Any new continuing organ needs a parent that offers it (E8, E11). |

## C. Time and simulation (`INV-TM`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-TM-01 | One authoritative tick clock. | FIXED (2026-11-15) | One `TickClock` calls `World.onTick(tick, dt)` and every subsystem is stepped from that call. Near/dormant ticks are deliberate config sub-cadences banked inside `PlantWorld`, not independent clocks. Tests: `PlantWorld tier rates`. | Keep all new subsystems on the injected `dt`/`tick`; no wall-clock timers in simulation. |
| INV-TM-02 | Cooldowns and intent ticks use that clock. | FIXED (2026-11-23) | `TickClock.advance` increments `clock.tick` and *then* calls `onTick(tick, dt)`, so the intents drained at the head of that call already carry the new tick. `PlantWorld.tryGrow(intent, currentTick)` has no clock of its own: it refuses with `growth_on_cooldown` when `currentTick < plant.growthCooldownUntil` and stamps a successful growth with `currentTick + ceil(growthCooldown × tickRate)`, and `lastGrowthTick` takes the same argument. The old `PlantWorld.tick` field this row described is gone. | Any new cooldown takes `currentTick` as an argument; a second clock inside `PlantWorld` would put two tick counters in one world. |
| INV-TM-03 | `dt` matches the configured tick rate. | FIXED (2026-11-15) | `net_proto.tick_rate_hz` is the one rate: the clock, the wire and `PlantWorld`'s active tier all use it, and `World.setTickRate` updates the tier machine in the same call. `world.tick_rate_hz` and `world.active_tick_rate_hz` were deleted. | Keep one rate; a dev tick change must go through `setTickRate`. |
| INV-TM-04 | Tier rates come from config, and a tier's schedule does not depend on how long a tick took. | FIXED (2026-11-28, ADR-089) | Rates are stored and near/dormant tiers step when `tick % everyTicks === 0` (`everyTicks = round(activeHz / tierHz)`), each step receiving exactly `everyTicks / activeHz` seconds. Banking elapsed milliseconds kept every rate correct but made the number of steps depend on wall-clock timing and on the ticks `tickClock` drops past `max_frame_time_ms`. Tests: `steps the near tier on a tick multiple, not on banked milliseconds` (5 steps in 20 ticks at 20/5 Hz), `two worlds with the same seed and the same intents end identical`. | A tier whose rate does not divide the simulation rate is rounded to the nearest whole number of ticks; do not add a tier that needs a fractional schedule without revisiting this. |
| INV-TM-05 | Dormant catch-up uses elapsed wall time. | FIXED (2026-11-13) | The active/near path now writes `plant.lastTick` every step and a never-simulated plant records the mark instead of settling a phantom backlog. Catch-up also charges upkeep, advances growth already in flight, and credits photosynthesis for the skipped span, so an offline plant behaves like a live one except that it starts no new growth. The credit is bounded twice: `photosynthesisOverSpan` caps fixation at what the plant's stored water and minerals can pay for (so a multi-day span cannot multiply a per-second rate into an absurd number), and energy lands through `addPhotosynthesisEnergy`, which clamps to `computePlantCapacity`. Active plants are excluded from the tier hook because the online loop already credits them (no double-count), and a `lastTick` restored ahead of a fresh tick counter is re-anchored instead of exempting the plant. Tests: `finishes in-flight growth while dormant, and starts nothing new`, `feeds dormant plants with photosynthesis over the span they skipped`, `never photosynthesises an active plant through the hook`, `re-anchors a stale future lastTick instead of exempting the plant`, `bounds a very long catch-up by what the plant actually holds`, `fixes nothing for a zero, negative or non-finite span`. | Catch-up itself is still uncapped across a long server downtime. |
| INV-TM-06 | Roots never damage each other by contact. | REMOVED BY DESIGN (2026-11-13), clarified by ADR-051 | Root-overlap pressure damage, `offline_damage_multiplier` and the dormant damage multiplier were deleted: players may be symbiotic or grafted, so touching roots must not harm. Competition is resource theft from the shared tile, not HP. | Any future plant-vs-plant damage needs its own task and ADR. |
| INV-TM-07 | Photosynthesis fills energy. | FIXED (2026-11-09) | Only biomass is added (`main.ts:555`); `addPhotosynthesisEnergy` is never called. | Call it with the configured energy rate. |
| INV-TM-08 | Simulation time tracks wall time. | FIXED (2026-11-12) | The clock capped each callback's elapsed time at `max_frame_time_ms` and discarded the rest; with a ~114 ms tick against a fixed 50 ms step the server ran ~8.7 ticks/s and the day cycle stretched to 7 877–8 264 s against 3 600 configured. | Accumulator now adds real elapsed time (only a backlog beyond `max_frame_time_ms` is dropped), whole-grid soil passes run at 4 Hz, and the dirty-tile array is only built when a broadcast is actually due. Measured after: 20.0 ticks/s, day cycle 3 597 s. |
| INV-MU-01 | A held mutation is charged and visible. | ENFORCED (2026-11-16) | `PlantWorld.chargeMutationMaintenance` bills every held mutation in the active and dormant paths; `MUTATION_STATE` carries the same set to the owner. Upkeep never removes a mutation and never kills: the bill is paid out of energy, then biomass, and biomass stops at `upkeep_biomass_floor`, so an unpaid bill stalls the plant until it earns again. `mutation_upkeep` survives only as a legacy death cause in old saves. | Test: `holds an unpaid mutation bill at the floor instead of shedding or killing`. |
| INV-MU-03 | A size mutation is real tissue, and losing it is gradual. | ENFORCED (2026-11-16) | `syncMutationMass` fills parts to `quota × scale³` when the set grows; `absorbOversizeMass` drains the excess at `oversize_wilt_per_s` in both the active and dormant paths, and hard-clamps stored water, minerals and energy to the smaller capacity in the same tick. Radii are derived from biomass only. | Tests: `keeps a shed size mutation's tissue and wilts it back gradually`, `levels a size mutation on the card the player picks, and grows the body`. |
| INV-MU-04 | Levels are server-dealt and player-chosen. | ENFORCED (2026-11-16) | `MUTATION_LEVEL` may only take a card from the deal the server laid out; cost, level cap and resources are checked in `checkLevelUp`. | `T04 mutation levels` tests. |
| INV-MU-05 | Every mutation has exactly one style record in `config/mutation_visuals.json`, keyed by its id, with a unique ordinal; a style that names no mutation is a startup error. | ENFORCED (2026-11-19) | `loadVisuals` in `ops/mutations/config.ts`; tests "gives every mutation exactly one style", "ships a distinct style per mutation" | Keep one record per mutation id in `mutation_visuals.json`. |
| INV-MU-06 | A composed look never leaves its caps: tint inside `min_tint..max_tint`, variegation, glow, bark thickness, darkening and thorns at or below their ceilings, whatever the stack or the levels. | ENFORCED (2026-11-19) | `composeFamily` in `apps/client/src/renderers/plant/mutations.ts`; tests "stacked tints are clamped", "bark thickness ... stop at their ceilings", "a levelled mutation is visibly stronger, up to the caps" | Keep every new style inside `caps`. |
| INV-MU-07 | Appearance never changes simulation. A style paints; behaviour comes from `effects` (`vertical_bias`/`drooping_bias` are effects, not styles), so two mutations can never differ only by a shader. | ENFORCED (2026-11-19) | `mutationEffects` in `ops/mutations/service.ts`; `applyMutationShapeBias` | Keep behaviour in `effects`, never in a style. |
| INV-MU-02 | Mutation acquisition is server-only. | ENFORCED (2026-11-14) | `rollMutation` runs inside `tryGrow`; `MUTATION_SHED` can only remove, never add. | Keep the client free of acquisition paths. |
| INV-TM-09 | Broadcast rates honour config. | ENFORCED | `broadcastCadence.ts` banks elapsed ms against `net_proto.client_send_rate_hz` for STATE/KEYFRAME and the root readout; `net_proto.weather_send_rate_hz` (2 Hz) gates weather/day-night; keyframes ignore the state gate. `dev_log_network` reports sent/skipped counters. | `broadcastCadence.test.ts`; live check pending. |
| INV-TM-10 | `InterestManager` filters what each client receives. | ENFORCED (2026-11-27) for per-plant payloads; world data is broadcast by design | `tick/stateBroadcast.ts` buckets the states by `InterestManager` cell once per broadcast and each player reads only its precomputed subscribed cells (`getSubscribedCellKeys`; the player's own plant is always included), while growth events and range announcements use the reverse `playersBySubscribedCell` index through `getSubscribedPlayersAt`. `per_client_entity_cap` now caps those plant lists, `PLANT_SYNC_REQUEST` and range announcements, always keeping the owner's own plant first. What still goes to every socket is data that has no position — `WEATHER_UPDATE`, `SEASON_UPDATE`, `WEATHER_STRIKE`, the whole-grid `RESOURCE_UPDATE` and the drop/fauna events — so this is a property of the payload, not a hole. | Keep the split explicit: a new per-plant message must be filtered, a new world message must not pretend to be. |
| INV-TM-11 | A season is a span of simulation ticks, not a span of wall clock. | HOLDS (2026-11-23) | `ops/seasonClock.ts`: `lengthTicks = season_length_days × 86400 × tick_rate_hz` (`config/world.json` 90 days), so a save advanced by the same number of ticks is in the same season whether it ran online or in the dormant loop, and the calendar cannot drift with the server's uptime. `seasonClockAdvance` returns `seasonsPassed` ≥ 1 for the boundaries a long dormant step crossed, so a world nobody watched does not lose seasons. | Never derive a season from `Date.now()`; only from the tick. |
| INV-TM-12 | The season survives a restart as remaining ticks. | HOLDS (2026-11-23) | `seasonSnapshot` stores `season`, `remainingTicks` and `lastCalamityAt`, never an absolute tick start, because the tick counter restarts at zero on every boot — an absolute start would let a restart skip a season or stretch one. | Keep the snapshot relative; an absolute field would need the boot tick to match, and it does not. |
| INV-TER-01 | Client and server derive the same base surface. | HOLDS (2026-11-13) | Both call `terrainHeightAt` from `packages/shared/src/world/terrainField.ts` with the same seed/amplitude/octaves; only edits are streamed. | Keep the field free of THREE and platform randomness. |
| INV-TER-02 | Only edited chunks are stored. | HOLDS (2026-11-13) | `TerrainService` creates a chunk on the first edit; `terrain_chunks` has one row per active chunk and the base field is never serialised. | — |
| INV-TER-03 | A root tunnel removes its own volume, capped. | HOLDS (2026-11-13) | `recordRootTunnel` caps at `max_edit_volume_m3`, lowers the surface only within `surface_break_depth_m` + radius, and appends an edit. | — |
| INV-TER-04 | Unstable voids collapse and backfill. | HOLDS (2026-11-13) | `tick` runs at `collapse_cadence_hz`; stability rises with moisture and compaction, and a collapsed void lowers and loosens the soil. | — |
| INV-TER-05 | Soil strength changes root cost. | HOLDS (2026-11-13) | `PlantWorld` multiplies root energy and growth time by `growthResistanceAt`, clamped by `growth_resistance_min/max`. | Canopy growth is unaffected (it is in air). |
| INV-PHY-01 | Plant colliders match the drawn skeleton. | HOLDS (2026-11-13) | `planPlantColliders` derives capsules from parent→child segments and node radius; no biomass scaling is used. | — |
| INV-PHY-02 | Plant collider cost is bounded. | HOLDS (2026-11-13) | ≤192 colliders per plant, nearest 24 plants, chains merged beyond `collider_lod_distance_m`, rebuilds at 10 Hz only on a changed signature. | — |
| INV-PHY-03 | The server tick never runs Rapier. | HOLDS (2026-11-13) | Gameplay collision uses the shared analytic distance math; Rapier stays a client-side cosmetic layer. | — |

## D. Resources and weather (`INV-RS`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-RS-01 | Tile values stay within `[0, max*]`. | ENFORCED | Fixed 2026-11-08: constructors and `setTileResources` clamp to per-resource maxima. | Keep maxima in the clamp helper. |
| INV-RS-02 | Tile indices are always valid. | ENFORCED (2026-11-23) | `worldToTileX/Z` are private and only ever called through `clampTileX/Z`, which `getTileCoordinates` is the single public door to (`RESOURCE_QUERY` and the resource ports both go through it). The soil passes no longer convert node positions to tile indices at all: they iterate cells and take the distance from each node to the cell centre, so a node outside the lattice contributes to the nearest cells instead of indexing past the array. | Never expose `worldToTile*`; a new consumer takes `getTileCoordinates`. |
| INV-RS-03 | Diffusion averages neighbours and conserves mass. | ENFORCED | Fixed 2026-11-08: `diffuseResources` accumulates all neighbours and lerps toward their mean. | Test: `diffuses toward the mean of all neighbours`. |
| INV-RS-04 | Weather durations come from config. | ENFORCED | Fixed 2026-11-08: graph owns transitions, `WeatherConfig` owns durations. | Keep it this way; no duration literals. |
| INV-RS-05 | Forecast equals the sampled next state. | ENFORCED | Fixed 2026-11-08: `machine.nextState` is preselected and reused by `advance`. | Preserve the single-sample rule. |
| INV-RS-06 | Every weather state maps to a client condition. | PARTIAL (2026-11-23) | The five states map in `config/daynight.json` `condition_mapping` (`clear`/`rain`/`thunderstorm_telegraph`/`thunderstorm_active`/`thunderstorm_aftermath`), and `weatherStateMachine` resolves it as `conditionMapping[state] ?? 'sun'`. Nothing asserts at load that the map covers every state, so a state added without a mapping renders as clear sky rather than failing. | Validate coverage in `loadDayNightConfig` against the state list. |
| INV-RS-07 | Client and server agree on day/night. | FIXED (2026-11-16) | One clock policy (`apps/client/src/renderers/environment/worldClock.ts`): the server's `timeOfDay` is adopted on every broadcast, the client only interpolates between them with the same configured cycle length, and the freeze and speed are server state carried in the payload. Both sides derive"is it day" from the same sun arc. | Never reintroduce a client-only clock, freeze or speed; send the dev change to the server. \|only between broadcasts. |
| INV-RS-08 | Rain is authoritative from weather. | FIXED (2026-11-23) | The soil pass reads one input, the weather moisture rate `step()` is given (`weatherMoistureRate > 0`, `resourceWorld.ts`), and `ResourceWorld.setRaining`/`isRaining` are deleted, so no second switch can disagree with the sky. Its test used to enable the flag and pass a rate of 0; it now drives the rate itself, which is the path production takes. | Keep rain a parameter of `step`; do not add a setter back. |
| INV-RS-09 | Reads do not mutate. | FIXED (2026-11-16) | `getState` reads through `peekDirtyTiles`; `getDirtyTiles` is only reached where something is already dirty, so a read no longer flips `hasBroadcast`. | Keep state reads non-consuming; add a `consume` verb for the mutating one. |
| INV-RS-10 | Dirty thresholds come from config. | FIXED (2026-11-16) | `light_dirty_threshold` (0.05) and `resource_dirty_threshold` (0.1) are `config/resources.json` values read into the world config; the module constants are gone. | New thresholds are config values, not constants. |
| INV-RS-11 | Death deposit happens exactly once per death. | FIXED (2026-11-10) | Same as INV-GR-14; `killPlant` queues death, `processPlantDeaths` calls `onPlantDeath` once (`main.ts:125-147`). | Keep single deposit path. |
| INV-RS-12 | Consumption triggers reflect consumed items. | CLOSED (2026-11-16) | The only implementation, `checkConsumptionTriggers`, had no call sites and returned two config booleans as world state plus a mineral-threshold test. Rather than fix a query nothing asked, the function and its three orphaned config values (`consumption_trigger_*`) were deleted; there is no consumption system to trigger yet. | When consumption lands, track consumed items and expose that; do not reintroduce a flag read as state. |
| INV-RS-13 | Canopy shading has a single source of truth. | ENFORCED (2026-11-14) | `getCanopyShadingAt` was removed with root attack; `ResourceWorld.updateLight` is the only shade path and reads `resources.canopy_shade_reduction`. | Keep the radius and strength in config. |
| INV-RS-14 | A root is visible exactly where the ground is open. | ENFORCED (2026-11-16) | The plant passes hide a fragment when the planet stands between the eye and it (`soilOccludes`). Above ground that test is a cylinder the size of the aperture, because the soil is cut in plan view — a sphere around the crown both hid deep roots that sat in the hole and exposed shallow ones outside it. Tests: `shaderSmoke`, `groundCutaway`. | Keep the aperture radius as the one source: `uRootSightApertureRadius` feeds the soil cut, the bowl mouth and the plant pass. |
| INV-RS-15 | A buried eye sees the cavity it opened. | ENFORCED (2026-11-16) | Two rules. The eye is told to the plant pass (`setCameraUnderSoil`) and the surface test is skipped, because dirt between a buried eye and a root is the medium the eye stands in. And a bubble of air (`root_sight.eye_window_radius_m`) is fused into the same envelope as the roots, so the soil skin is cut around the eye. Without both, a camera flown down into the pit saw a brown wall and no roots. | The window is added only when the cavity is already open, so a buried camera cannot excavate a hole the plant never dug. |
| INV-CAM-01 | With Root Sight closed the eye may touch the ground and never cross it. | ENFORCED (2026-11-17) | The polar limit uses the ground under the eye (not the target's) plus `camera_ground_touch_m`; `clampEyeToGround` lifts the eye after the controls move, vertically only, so the orbit is not rotated back. Root Sight is exempt while its cutaway is open. | A stand-off is not a floor: anything above a few centimetres re-creates the "stuck above the ground" report. |
| INV-CAM-02 | The orbit floor changes at a bounded rate. | ENFORCED (2026-11-17) | `controls.minDistance` follows `currentCameraMinDistance()` through an ease of `CAMERA_MIN_DISTANCE_EASE_S`, with the change capped at `CAMERA_MIN_DISTANCE_MAX_RISE_M` per frame in both directions. | A step change reads as the toggle moving the camera. |
| INV-CAM-03 | A camera near the ground can look up, and only its aim moves. | ENFORCED (2026-11-22) | `player/cameraAim.ts` lifts the camera's look point above the orbit target by `min(head - eye, head - target, horizontal x tan(cameraAim.LOOK_UP_MAX_DEG))`; the eye and the target stay exactly where the clamps and the player put them, so the lift cannot feed back into the orbit. An orbit already looking up gets `12 deg - pitch` at most. Root Sight and planet view are exempt. | Keep the lift a function of the eye's height and the fixed geometry only; reading the resulting pitch back in turns the orbit into the sky. |
| INV-CAM-05 | The look-up pitch is a held view: it holds with no input, and returns when the framing moves on or the player drags down. | ENFORCED (2026-11-22) | `stepLookUpPitch` (`player/cameraOrbit.ts`) unwinds the extra pitch at `LOOK_UP_PITCH_RETURN_RAD_PER_S` when the orbit target has travelled `LOOK_UP_PITCH_RELEASE_TRAVEL_M` (1 m) horizontally from where the pitch was last given back, and on a downward drag once the orbit is free. `main.ts` pins the anchor while no pitch is held and measures travel from it every frame. A timer released the pose with no input, so the camera re-aimed itself whenever the player stood still near the plant looking up (2026-11-22). | Gating the release on "the orbit is free" left the view tilted at the sky after walking away, because the eye stays near the soil and the orbit can stay on its ceiling; decaying with no grace period unwound a held pitch during a yaw, which is the re-aim-at-the-plant bug. |
| INV-CAM-04 | The orbit's ground ceiling is one horizon per direction. | ENFORCED (2026-11-22) | `solveGroundCeiling` (`player/cameraOrbit.ts`) walks up from `minPolarAngle` and stops at the first angle whose whole ray fails to clear the ground by 2.5 x `camera_ground_touch_m`, then bisects inside that step. The clear side is returned, so `clampEyeToGround` is a no-op in the solved pose and the arm is never shortened below what the player zoomed to. | A closed form per probe has two answers past horizontal (the ray's horizontal is `r sin(polar)`, which shrinks after 90 degrees), so on a slope it hopped between them and could answer past a crest. That permissive answer is what shortened the arm into the plant in U05. |
| INV-RS-16 | Root Sight opens something on every plant. | ENFORCED (2026-11-17) | A seed with no roots contributes one crown bubble; the mouth is capped at `ROOT_CAVITY_SEED_PIT_RADII` seed radii, so a seedling gets a seed-sized hollow rather than a crater. | The eye may only leave the ground while `rootSightHoldsACavity()` is true. |
| INV-RS-17 | A camera cut, teleport or respawn invalidates every history buffer, and the frames after it are not presented until the buffers are warm. | UNENFORCED (2026-11-30) — no temporal pass exists in the client yet | There is nothing to reset today: no TAA, no screen-space GI, no eye adaptation. The rule is written before the first pass lands so it inherits it rather than learning it from a smear after a teleport. Four flags cover the families: history (TAA/GI/reflections), exposure (jump instead of adapt), luminance (reset the average) and probe (recapture the environment cube), plus one key that changes on every cut so a caller cannot forget to set them. | When a temporal pass lands, it must take its validity from one reset flag owned by the camera, not from `dt` or a frame counter; the frames used to warm it must be drawn but not presented. Reference: `nacre-source-analysis.md` Part II. |

## E. Protocol and client mirror (`INV-NET`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-NET-01 | HELLO carries the identity needed for reclaim. | FIXED (2026-11-09) | Client sends only `clientVersion` (`client main.ts:1627-1630`). | Send `accessToken` and/or stored `plantId`; persist anonymous id locally (dev switch per ADR-029). |
| INV-NET-02 | `RESOURCE_QUERY` coordinates are consistent. | FIXED (2026-11-09) | Server accepts `worldX`/`worldZ` and converts with `getTileCoordinates`; tile coords still work. | Add a schema. |
| INV-NET-03 | `RESOURCE_UPDATE.tiles[0]` is the queried tile. | FIXED (2026-11-09) | Per-tick update reads the player's local tile directly from the grid and includes `tileX`/`tileZ` (ADR-024). | Keep the client coordinate lookup. |
| INV-NET-04 | `WELCOME` contains the full plant. | FIXED (2026-11-09) | `addPlayer` and both reclaim paths populate `nodes`. | Keep nodes in every welcome path. |
| INV-NET-05 | `GROWTH_EVENT` fully describes growth. | FIXED (2026-11-09) | Emits `newNode` or `newNodes` + `updatedParentNode`, `totalBiomass` and `totalEnergy`; germination is included. | — |
| INV-NET-06 | Every accepted intent is processed. | FIXED (2026-11-10) | `growthIntentStateMachine` queues intents in FIFO order per player; same-tick intents no longer overwrite (`ops/growthIntentStateMachine.ts`). | Queue by intent id. |
| INV-NET-07 | `PLANT_SYNC` covers every plant the client should see. | FIXED (2026-11-23) | The reply is built from `selectVisiblePlants` (`ops/plantVisibility.ts`) over `getAllPlants()`, so it is filtered by **interest range**, not by who is connected: a saved or offline plant standing next to the joining player is included, and the player's own plant is always included. Filtering by connected players was the earlier behaviour and it left every offline plant out of the world for anyone who joined after its owner left. | Keep the selector the only place that decides visibility; a second filter at a call site is how the connected-only version came back. |
| INV-NET-08 | Client validates payloads. | HOLDS (2026-11-16) | `validateMessage` is imported from `@plant-legacy/shared/protocol/messageSchemas` and runs before the dispatch switch (`main.ts`), so a handler never sees an unvalidated payload; `net/dispatch.ts` takes `unknown` and documents that ordering. | `messageSchemas` tests; keep the guard before the switch, never inside handlers. Three client-to-server types have no field schema in `MESSAGE_SCHEMAS` — `MUTATION_SHED`, `REROOT_INTENT` and `MUTATION_LEVEL` — so for them `validateMessage` only proves the payload is an object and the handler's own `typeof` checks do the rest. The invariant holds in that weaker form; adding the three schemas is what would make it uniform. |
| INV-NET-09 | Client updates the full graph, not just the new node. | FIXED (2026-11-10) | `GROWTH_EVENT` links new nodes into parent's `children` array for own and other plants (`apps/client/src/main.ts:2861-2949`). | Apply links or request sync. |
| INV-NET-10 | `plantReady`/`plantId`/`welcome` are consistent. | PARTIAL (2026-11-23) | `ws.onclose` clears `plantId`, `plantReady`, the growth selection, the rooted sight set, the other-player sets and the growth-options timeout. It deliberately keeps `cameraFramed` (a dropped socket should not throw away the player's framing; the close handler says so). It does **not** clear `welcome`, which is only ever assigned by a `WELCOME`, so between a close and the next welcome the object still describes the previous session's plant and the `welcome?.rootNode` fallback in the resource-query path can read it. | Clear `welcome` in the close handler, or prove no read can run while `plantReady` is false and say so there. |
| INV-NET-11 | Own-plant sync works when `plantId` is null. | FIXED (2026-11-10) | `PLANT_SYNC` matches by `ownerId === playerId` or `welcome.plantId` and sets `plantId` / `plantReady` (`apps/client/src/main.ts:3128-3135`). | Rebuild by owner/player id, not `plantId` alone. |
| INV-NET-12 | Client `timeOfDay` matches the server. | ENFORCED (2026-11-16) | The clock is the server's: `WEATHER_UPDATE` carries `timeOfDay`/`dayNumber` at `weather_send_rate_hz` and the client stores them (`main.ts` weather handler), the title screen asks `GET /world/time` before it has a socket (`net/worldTime.ts`), and the local advance between packets uses `config/daynight.json` `cycle_length_s` (3600) rather than a literal. The 1800 s literal this row described was a client cycle half the server's and is gone. | No client may derive the day from its own start time; between broadcasts it may only interpolate toward the last one. |
| INV-NET-13 | Message type constants are shared. | FIXED (2026-11-16) | The client imports `MESSAGE_TYPE` from `@plant-legacy/shared/protocol` (no local copy), and `DEV_RESPONSE` is both sent by the server (dev path, `main.ts`) and dispatched by the client. | Keep one enum; add message types to shared, never to a client switch. |
| INV-NET-14 | Server broadcasts respect interest cells. | ENFORCED (2026-11-27) | See INV-TM-10: per-plant STATE/KEYFRAME are bucketed by interest cell and growth events use the reverse subscriber index; world-wide payloads are deliberately unfiltered. | A broadcast helper that takes a position must filter; one that does not must say so in its comment. |
| INV-NET-15 | Client renders server text safely. | FIXED (2026-11-16) | The two paths that put server strings in `innerHTML` — the growth-option label from `GROWTH_OPTIONS_RESULT` and the resource row label from `/config/resources` — now go through `escapeHtml` (as chat and reports already did). Other interpolations are numeric or client-owned strings. | Escape every server string at the DOM sink; prefer `textContent`. |
| INV-NET-16 | `PROTOCOL_VERSION` has one source. | FIXED (2026-11-16) | The constant lives in `packages/shared/src/protocol/index.ts` and both sides import it (the client sends `clientVersion: PROTOCOL_VERSION` in HELLO); the server also asserts at boot that `config/net_proto.json` `protocol_version` equals it, so the file cannot disagree with the code. | A version bump changes the constant and the config together, and boot fails if only one moved. |

## F. Persistence (`INV-PR`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-PR-01 | Snapshot format is versioned and validated. | FIXED (2026-11-09) | No magic/version/checksum; `nodeCount`, lengths and enum bytes trusted. | Versioned envelope + validator. |
| INV-PR-02 | Serialized buffer is large enough. | FIXED (2026-11-09) | Fixed-size estimate ignores variable strings/children (`:81`). | Measure first, then write. |
| INV-PR-03 | Persisted tier reflects state. | ENFORCED | Fixed 2026-11-08: `savePlant` writes `plant.tier ?? 'dormant'`. | Keep the fallback for legacy rows. |
| INV-PR-04 | `last_tick` reflects simulation time. | ENFORCED | Fixed 2026-11-08: `savePlant` writes `plant.lastTick ?? plant.lastGrowthTick`. | Validate on load. |
| INV-PR-05 | Saves are atomic under concurrency. | FIXED (2026-11-17) | `savePlant` chains per plant id, so a flush, a disconnect and the shutdown save cannot interleave on one row; a failed save does not cancel the next. | Keep new callers going through `savePlant`. |
| INV-PR-06 | Load accepts only valid plants. | FIXED (2026-11-15) | `loadPlant` reconciles structural mass/upkeep, repairs segment drift, then runs `validatePlantGraph`; a corrupt snapshot throws and is skipped with a log (`plantWorld.test.ts`). | — |
| INV-PR-07 | Event log is append-only and complete. | FIXED (2026-11-15) | `PlantEventLog` records growth, damage, uproot, reroot and tier changes; written with every save, bounded by `event_log_compaction_threshold`, and seeded from `event_log` on boot. Deaths are appended to `world_events` before the plant row is deleted. The same append path folds each event into `season_rings` (one summary per season, bounded by `season_rings_max`), which is what lets a ring outlive both the log's compaction and the plant's death: the rings ride the death event. | `plantEventLog.test.ts`, `plantSeasonRings.test.ts`, persistence tests. |
| INV-PR-08 | Migrations are ordered and unique. | FIXED (2026-11-17) | Numeric version sort, sha256 checksum per file, the checksum compared on every boot, rows from before checksums backfilled. An edited migration throws instead of being skipped. | `migrate.test.ts`. |

## G. Accounts and security (`INV-AU`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-AU-01 | Refresh tokens can be looked up by hash. | FIXED (2026-11-08) | Salted bcrypt on insert (`:228`, `:438`), re-hashed on lookup (`:379`, `:413`) → never matches. | Deterministic SHA-256 lookup hash, or opaque token id + bcrypt verify. |
| INV-AU-02 | Session limit is `max`. | ENFORCED | Fixed 2026-11-08: revoke only `length - max` when `length > max`. | Add an integration test when the accounts test suite exists. |
| INV-AU-03 | Access tokens belong to live, unlocked accounts. | FIXED (2026-11-16) | `verifyAccessToken` now loads the account after verifying the signature and refuses when it is gone, currently locked out, or carrying a different role than the token claims. Both the HTTP middleware and the WebSocket `HELLO` path get this for free. Tests in `service.jwt.test.ts`. | Keep the account read on the verify path; a signature alone is not identity here. |
| INV-AU-04 | Rate limits are atomic. | FIXED (2026-11-09) | `DELETE → SELECT → INSERT/UPDATE` with no lock/unique constraint (`:129-168`). | `INSERT … ON CONFLICT DO UPDATE` + row lock. |
| INV-AU-05 | Lockout resets after expiry. | FIXED (2026-11-23) | `nextFailedAttempt` in `ops/accounts/lockout.ts` starts the count from 1 whenever the previous lock has run out, and the service takes its "still locked" branch only while `locked_until` is in the future, so one wrong password after a fifteen-minute lock no longer re-locks the account at once. A successful login clears both the count and the lock, and the rule lives in the one pure function its test imports rather than in a copy the test certified. | Keep the reset in `lockout.ts`; never re-add an inline count. |
| INV-AU-06 | Display-name constraints hold at signup. | ENFORCED (2026-11-10) | `createAccount` and `changeDisplayName` both call shared `validateDisplayName` method (length and control characters). Tested in `service.test.ts`. | Maintain shared display name validator. |
| INV-AU-07 | JWT secret is always configured. | FIXED (2026-11-09) | Falls back to `'dev-secret-change-in-production'` (`:566-568`). | Fail startup outside `local`. |
| INV-AU-08 | Client IP is trustworthy. | FIXED (2026-11-16) | `getClientIp` reads `x-forwarded-for` only when `ops.trust_proxy` is true, and otherwise uses the socket address, so rate limits and lockout cannot be spoofed by a header. | Keep the proxy opt-in; never read the header unconditionally. |
| INV-AU-09 | Accounts are actually used by the game loop. | FIXED (2026-11-09) | Client never sends a token, so every player is anonymous. | Send the access token in HELLO. |
| INV-AU-10 | Usernames are uniquely identified consistently. | PARTIAL | Case-sensitive duplicate check only. | Normalize + DB unique index on `lower(username)`. |
| INV-AU-11 | Logout revokes the presented session. | FIXED (2026-11-08) | Same cause as INV-AU-01; invalid token still returns success. | Verify the token belongs to a session; return an error otherwise. |
| INV-AU-12 | CORS and WS origin checks agree. | FIXED (2026-11-16) | Both boundaries call `isAllowedOrigin` from `ops/originPolicy.ts`; an HTTP request from a disallowed origin is refused with 403 and a log line instead of being executed without a CORS header. A missing `Origin` stays allowed (non-browser client). Covered by `originPolicy.test.ts`. | Keep one policy function; never inline an origin list in a route. |
| INV-AU-13 | Dev tools are not reachable by a random player. | ENFORCED (2026-11-16) | `ops/devAccess.ts` gates on the runtime environment (`ops.dev_allowed_environments`, default `["local"]`) and, outside `local`, on an `admin` role or a listed account. No `process.env` read, so an unset `NODE_ENV` no longer means "local". `DEV_ACTION` answers `dev_access_denied:<reason>`; `/dev/config` answers 404; the client probes before drawing the panel. | Add a dev capability to the policy, not to a route or a message handler. |

## H. Config discipline (`INV-CFG`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-CFG-01 | Every tunable comes from `config/*.json` (RULE_3). | PARTIAL (2026-11-23) | Closed since this row was written: the client day cycle (now `daynight.cycle_length_s` 3600), weather durations, and the cotyledon count/threshold (`growth.max_cotyledons`, `cotyledon_shed_leaf_count`). Still in code: the per-node-type growth *animation* stagger (`EMERGENCE_DELAY_MS`, eight entries in `main.ts`), the soil pass cadence (`SOIL_STEP_INTERVAL_S` 0.25 in `resourceWorld.ts`), the water-table builder defaults (48 cells, 2 m, 576 per call, 0.5 m tolerance in `tick/waterTableGrid.ts`), the socket heartbeat interval (`SOCKET_HEARTBEAT_MS` 25 s in `main.ts`, E25), the growth-menu `expectedSeconds` labels, client LOD radii and the dirty-rebroadcast thresholds. | Each of these is a number a player would notice; move the ones that change behaviour, and leave the rest with a comment saying why it is a constant. |
| INV-CFG-02 | Config fallbacks cannot drift from files. | FIXED (2026-11-23) | `/config/onboarding` no longer answers 200 with a third inline copy of its own text: an unreadable file returns `500 {error:'config_unreadable', config:'onboarding'}` (`http/configRoutes.ts`), so the client's single default set is the only fallback left and it is used when the fetch fails at all. Pinned in `configRoutes.test.ts`. The other shape named here, `World`'s `maxFrameTimeMs` constructor default of 100 against `config/world.json`'s 200, is unchanged and still reachable only by a caller that omits the argument. | Apply the same rule to any route that keeps a copy: return an error instead. |
| INV-CFG-03 | `PROTOCOL_VERSION` is shared. | FIXED (2026-11-16) | See INV-NET-16: one constant in the shared package, imported by client and server, with a boot assert tying it to `config/net_proto.json`. | — |

---

## I. Light, weather feedback and damage cues (`INV-LT`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-LT-01 | The scene lights have exactly one writer. | ENFORCED (2026-11-17) | `applyCelestialLighting` sets the sun, ambient and sky uniforms; `handleWeatherUpdate` no longer has a formula of its own. | Keep it that way: a second writer is a brightness step at the handover. |
| INV-LT-02 | Weather grades every light, not only the ambient. | ENFORCED (2026-11-17) | `WEATHER_UPDATE.lightMultiplier` grades the beam, the sky disk, the moonlight and the hemisphere fill (`celestial.test.ts`). | Any new light must take the same multiplier. |
| INV-LT-03 | Ambient follows the day curve continuously. | ENFORCED (2026-11-17) | `stepAmbientLighting` blends by `dayFactor`; dawn never dips below the night value. | No threshold switching. |
| INV-LT-04 | A damage cue is at most one pulse per second. | ENFORCED (2026-11-17) | `damageCueDue` refuses while a pulse runs and until the gap elapses; upkeep loss is coalesced to 2 Hz. | Data still updates on every message; only the animation is rate-limited. |
| INV-LT-05 | The client never invents a lightning strike. | ENFORCED (2026-11-17) | `ClientWeatherStateMachine` only fades a strike set by `triggerLightning`; the flow is `idle -> (WEATHER_STRIKE) -> flash -> idle`. | A bolt the server did not roll cannot be drawn. |
| INV-LT-06 | The sky grade is defined before any tile data. | ENFORCED (2026-11-17) | `localSkyBrightness` uses `dayFactor` until the first root readout, then the covered tiles. | No implicit full-daylight default. |
| INV-LT-07 | The weather machine is fed milliseconds. | ENFORCED (2026-11-17) | `update(dtMs)`; the render loop passes `dt * 1000`. Handing it seconds made every fade 1000x slow. | Keep the unit in the name. |
| INV-LT-08 | A strike is drawn where the server landed it. | ENFORCED (2026-11-17) | `WEATHER_STRIKE.x/z/radiusM` place the bolt and its ground ring at the terrain height; seen in-game (three strikes at the plant, 18 s apart). | Do not reintroduce a client-side strike timer. |

---

# Part 3 — Confirmed defects (priority order)

`DEF-nn` are verified contradictions, not hypotheses. Fix these before adding
features.

| DEF-01 | `clear`/`rain` had zero duration, so weather advanced every tick. | FIXED (2026-11-08) | `weatherStateMachine.ts` | INV-RS-04, INV-RS-05 |
| DEF-02 | Refresh-token lookup never matches (salted hash re-hash). Logout is a no-op; refresh always fails. | FIXED (2026-11-08) | `accounts/service.ts` | INV-AU-01, INV-AU-11 |
| DEF-03 | Plant upkeep subtracts the aggregate **and** every node, roughly doubling drain. | FIXED (2026-11-08) | `plantWorld.ts` upkeep paths | INV-GR-06 |
| DEF-04 | Client never sends identity in HELLO; every reload creates a new plant at the origin. | FIXED (2026-11-08) | `client/src/main.ts` | INV-NET-01, INV-ID-01 |
| DEF-05 | Photosynthesis adds biomass but never energy; `addPhotosynthesisEnergy` is dead. | FIXED (2026-11-09) | `main.ts`; `plantWorld.ts` | INV-TM-07 |
| DEF-06 | Every `RESOURCE_QUERY` is ignored: client sends world coords, server expects tile coords. | FIXED (2026-11-09) | `main.ts` (client + server) | INV-NET-02 |
| DEF-07 | Anonymous reclaim key mismatch makes `reclaimPlantById` unreachable. | FIXED (2026-11-08) | `main.ts` | INV-ID-07 |
| DEF-08 | Germination succeeds with no `GROWTH_EVENT`; the client stays on the seed. | FIXED (2026-11-09) | `plantWorld.ts`; `main.ts` | INV-NET-05 |
| DEF-09 | `savePlant` writes tier `'dormant'` and `last_tick = lastGrowthTick`. | FIXED (2026-11-08) | `plantPersistence.ts` | INV-PR-03/04 |
| DEF-10 | Diffusion only lerps toward the last neighbour. | FIXED (2026-11-08) | `resourceWorld.ts` | INV-RS-03 |
| DEF-11 | `InterestManager` entity filtering is never wired. | PARTIAL (2026-11-27) | Positional filtering **is** wired: state bucketing and the reverse subscriber/plant-root indexes drive the STATE/KEYFRAME fanout and per-plant broadcasts, and it is tested (INV-TM-10). The live plant-list paths now apply `per_client_entity_cap` (`selectVisiblePlants` limit and `broadcastPlantStates` entity cap). What still has no production caller is the separate entity-list/detail-level path — `getEntitiesForClient` / `getEntityIdsInRange` — which still returns placeholder positions (`{0,0,0}`) because no caller ever fetches entity data. | INV-TM-10 |
| DEF-12 | `enforceSessionLimit` revokes one session too many. | FIXED (2026-11-08) | `accounts/service.ts` | INV-AU-02 |
| DEF-13 | HELLO timeout is never cleared; second message handler persists. | FIXED (2026-11-08) | `main.ts` | INV-ID-11/12 |
| DEF-14 | `maxNodesPerPlant` is checked before germination adds nodes. | FIXED (2026-11-08) | `plantWorld.ts` | INV-GR-12 |
| DEF-15 | Seed can grow `stem`/`lateral_root` without germinating. | FIXED (2026-11-08) | `plantWorld.ts` | INV-GR-10 |
| DEF-16 | `setTileResources` ignores per-resource maxima. | FIXED (2026-11-08) | `resourceWorld.ts` | INV-RS-01 |

---

## J. Damage and uproot (`INV-DM`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-DM-01 | A plant is in at most one uproot phase at a time. | ENFORCED | `uprootPlant` refuses when `plant.uproot` is already set; phase transitions happen in `updateUprootedPlant`. | Keep the guard on every new uproot trigger. |
| INV-DM-02 | Uproot always has a recorded cause. | ENFORCED | `UprootCause` is written into `PlantUprootState` and persisted from PLNT v3 (current snapshot: v4). | Keep the cause required in new triggers. |
| INV-DM-03 | Root contact never deals damage. | ENFORCED | `DamageSource` has weather/tool/herbivore/terrain only; no root-attack call site (ADR-051). | Reject any future plant-vs-plant source that is not a new task + ADR. |
| INV-DM-04 | A reroot places the plant on valid soil inside the window. | ENFORCED | `updateUprootedPlant` requires `windowRemainingS > 0`, a settled phase and `rerootSoilIsValid` before accumulating `settledSeconds`. | Keep the window and moisture check together. |
| INV-DM-05 | Every drop expires. | ENFORCED | `expireDrops` runs each tick against `expiresAtMs`; `DROP_EXPIRED` is broadcast. | Expiry must remain tick-driven, not client-driven. |

## K. Rendering (`INV-RND`)

| ID | Invariant | Status | Evidence / failure | Fix |
|---|---|---|---|---|
| INV-RND-01 | A close plant is drawn with depth testing, so terrain and the Root Sight cavity occlude it. | HOLDS (2026-11-16) | The close path is `MeshPlantRenderer` (`useMeshL0L1 = true`). The SDF raymarch is a fullscreen quad with `depthTest: false` and `depthWrite: false`, because a missed ray must output alpha 0 and blend over the sky. | Never route the close plant back to the raymarch quad; it composites over relief. See `docs/partitioning-lod.md`. |
| INV-RND-02 | Every material that sees distance reads the same air. | HOLDS (2026-11-16) | The ground and plant shaders include `GLSL_ATMOSPHERE` from `renderers/environment/atmosphere.ts`; plain `MeshStandardMaterial`s go through `standardAtmosphere.ts`, which sets `material.fog = false` and applies the same model in a world-space varying. `scene.fog` survives only on materials that have not opted in. | Do not reintroduce `THREE.Fog` on ground or plant materials; add a new material to the shared model instead. |
| INV-RND-03 | Image quality settings that the renderer relies on are config, not constants. | HOLDS (2026-11-16) | The impostor switch and refresh interval, the three VRAM budgets and the texture-array size/layers are `config/render.json` values threaded through `clientConfig.ts` into `WebGPURenderer`; the former `TEXTURE_ARRAY_SIZE`/`TEXTURE_ARRAY_LAYERS` module constants are gone. | Add a renderer tuning knob to `render.json` and `docs/tasks/C02b.md`, never to the config object's defaults. |

# Part 4 — Remediation plan (retired)

The phased plan and its progress log live in [`history.md`](./history.md) for the
record. Current status lives in the tables above: change an item there when its
enforcement changes.

# Appendix — Audit shortcuts

```sh
pnpm verify                 # lint + typecheck + config:validate + test
pnpm test                  # server + shared
rg "pendingRemovals|reclaimPlant|accountId" apps/server/src/main.ts
rg "totalUpkeep|addPhotosynthesisEnergy" apps/server/src/ops/plantWorld.ts
rg "as [A-Z]" apps/server/src/main.ts apps/client/src/main.ts   # trust boundaries
rg "durationMinS|durationFixedS" apps/server/src/ops/weatherStateMachine.ts
rg "setTileResources|maxLight|maxMoisture" apps/server/src/ops/resourceWorld.ts
```

**INV-RS-03 — Root Sight opens for a buried part, once, and yields to the key.**
A part that starts growing underground opens the view (`decideAutoOpenRootSight`)
when it is not already open or opening. The rule fires on the growth event, not
on a per-frame condition, so closing the view by hand stands until the next new
buried part. The cavity treats a part at 0% growth as soil-opening with a
25%-radius floor: growth and the opening start together.
