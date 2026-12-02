# Task records

One file per task, written when the task is completed. A task record is the
evidence that the acceptance criteria in `DESIGN.md` were met — not a second
design document.

## Rules

1. **One task per session.** Do not start the next task in the same session
   (DESIGN.md, Session Protocol). T00 + O01 were the one sanctioned pair because
   O01 depends on T00 and both are Phase 0 foundation.
2. Mark the task `[x]` here and in its record only when the acceptance criteria
   are met. External criteria that need a remote (CI run, live staging URL) stay
   `[ ]` with a note until they are actually observed.
3. Every record contains: implementation summary, config files touched, a
   tunables table (type/range/default/effect), the manual test checklist result,
   and `CONTEXT.md` / `ATTRIBUTION.md` updates. The tunables table lists the keys
   **that task introduced or changed**; a file that grew later is not a gap in the
   record. The complete key list is the config file itself, indexed by
   [`../tunables.md`](../tunables.md)'s counts — do not copy the whole file into
   the record (ADR-049). The `CONTEXT.md` half of this rule is satisfied by
   `CONTEXT.md` itself: sixteen records written before 2026-11-16 never name the
   file in their own body, and every one of their tasks has an entry there, which
   is the evidence that matters. What must not happen is a shipped task with a
   surface in neither document.
4. A tunables table is **current, not a snapshot of the day the task shipped**.
   Its Default and Range cells are compared with `config/` by `pnpm docs:check`
   wherever the table names the config key, so a later rebalance updates the
   record in the same change. A value that was true only at acceptance belongs in
   prose with a date, not in the Default column.
5. A number in brackets after a test file name (`items.test.ts` (3)) is **how
   many tests that task added there**, not how many the file holds today. The file
   keeps growing, so the two are allowed to differ; `pnpm test` is the count that
   matters. A claim about the *whole* file says "the file's N tests". The same goes
   for a gate snapshot ("`pnpm verify` green: shared 221, server 504"): it is the run
   that accepted the task, it is never updated afterwards, and no document outside
   the record should quote it as today's number.
6. No hardcoded values (RULE_3). No `rarity` field (RULE_20). Account-bound flag
   invariant enforced (RULE_23).
7. Update `docs/what-works-now.md` at every gate.
8. A partial task stays `[ ]` and its record states exactly which acceptance
   criteria are met. Do not mark a slice as the whole task.

## Current priority (set 2026-11-23; reviewed 2026-11-30)

`pnpm verify` is green. The 2026-11-30 crust and crater slices advanced T56 but
did not reorder the list. Work order is fixed by ADR-023, amended by ADR-026
through ADR-029, ADR-041/ADR-048 and the 2026-11-21 scope choices (ADR-080):

1. **T56, volumetric terrain** — in progress. The authored arch is the only
   rendered volume; the aperture body was retired on 2026-11-27 when its collar
   moved into the cavity bowl. Chunking, collision, persistence and streaming
   remain. ADR-041 gates shared depth between the two plant passes on this task,
   so it is the entry that unblocks other work.
2. **T08A** — finish the inventory contract. The `player_state` restart copy
   and row-locked write landed 2026-11-22 (buy → restart → reconnect verified);
   every pouch mutation is a locked read-modify-write and the duplication audit
   passed. Trade, mail and listing remain. Config ownership is resolved
   (ADR-082). Record: [T08A.md](./T08A.md).
3. **ADR-044 burial** — dead biomass becomes organic matter.
4. **W6 water slices 1–2** — the accepted ADR-065 rebuild.
5. **AL-04** — atmosphere, sky and post finish: the shared atmosphere model is in
   and the ground and plant materials use it; the sky, water and post passes are
   not. Record: [AL-04.md](./AL-04.md).
6. Remaining C02b work.
7. **P01, Summer Engine rebuild** — in progress 2026-12-01: port the whole game to a
Godot/Summer multiplayer project so Summer hosts the authority and the game owns no
server. M0 passed; P0.6's local half (persistent grove, 16 seats, checkpoint commit),
the P1 data core (config mirror, growth quote/gate port, golden runner) and P2's paid
growth command/tick, graph save and seeded-save restore harness landed, and the
player-facing M1 slice now has seed choice, full node-graph rendering, an authority-backed
growth menu and a two-client aim proof. The G0/G1 620 m field contract was measured on
2026-12-02 and the field now lives in `network/grove_field.gd`; the live 80 m arena is a
planet-anchored patch over its legacy local preset, and the 620 m preset is not wired in. The hosted two-World topology
run, the 620 m planet body, M2 rendering, M3 systems and M4 HUD
parity remain; the 2,000-node save budget was measured at 12.17 MiB locally on 2026-12-01.
It runs beside items 1–6, not ahead of them; the TypeScript browser build stays the demo
while Summer browser play is unverified. Record: [P01.md](./P01.md).

Client measurement is **not** in this order because it landed: AL-01 (benchmark,
six fixed poses, GPU timing) and AL-03 (GPU-band quality controller) were
implemented 2026-11-15 and both are in the table above.

The 90-day, zoned calamity director is designed in
[`docs/calamities.md`](../calamities.md) and ADR-078, but it is **not** in this
work order until persistence, C04 and the burial fix land. The pre-alpha
single-player itch.io demo is designed in ADR-079 and packaged as a
downloadable build that bundles the existing server. The calendar baseline is
**40 / 84 / 130 weeks** (DESIGN Part 16 item 4).

Specs for every task in this list are in [`DESIGN.md` Part 11](../../DESIGN.md).

This table is **not** the whole programme. `DESIGN.md` Part 11 carries 59 task
headings; 28 have a row here. A task with no row has no record, so check here
before quoting it as done. The 30 without a row on 2026-11-23 are C05, C06, C07,
C09, H01, O02, T06A, T08, T08B, T10, T12, T13, T13A, T14, T15, T16, T17, T20,
T23, T24, T26, T40, T41, T42, T43, T44, T45, T46, T50 and T51. T60, added
2026-11-30, also has no row yet.

## Status

Records marked `[x]` and closed are **shelved** in
[`../archive/tasks/`](../archive/tasks/): still the evidence, still under the tunables
check, but out of the reading path. A record stays here while its task is open,
partial, or carries open items of its own.

| Task | Name | Status | Record |
|---|---|---|---|
| T00 | Foundation | `[x]` | [T00.md](../archive/tasks/T00.md) |
| O01 | Repo and deploy pipeline | `[x]` | [O01.md](../archive/tasks/O01.md) |
| T03P | Networking gate (Gate 0) | `[x]` transport and 20 Hz loop work; movement is camera-only (see the correction in T03P.md) | [T03P.md](../archive/tasks/T03P.md) |
| C01 | Client foundation | `[x]` input abstraction, UI shell, quality tiers, debug overlay, pause-on-hidden, config routes | [C01.md](../archive/tasks/C01.md) |
| T00A | Resource model + onboarding | `[x]` server and client resource model complete | [T00A.md](../archive/tasks/T00A.md) |
| T01 | Growth (renderer prototype committed under this label) | `[x]` server-authoritative typed-node growth implemented; client sends GROWTH_INTENT, receives GROWTH_EVENT, renders growing plant via C02 renderer | [T01.md](../archive/tasks/T01.md) |
| T03 | The Multiplayer World | `[x]` persistence, offline tiers (Active/Near/Dormant), interest management, event bus, tick-budget metrics, binary snapshot + event log | [T03.md](../archive/tasks/T03.md) |
| T08C | Accounts and Sessions | `[x]` Argon2id, JWT access/refresh, rate limits, lockout, WebSocket auth | [T08C.md](../archive/tasks/T08C.md) |
| C02 | Procedural Plant Renderer v1 | `[x]` Raymarched Signed Distance Fields (SDF) with polynomial smooth minimum (smin) organic fusion inside local bounding volumes; primitives fuse into a single continuous anatomical membrane | [C02.md](../archive/tasks/C02.md) |
| T02 | Root Sight | `[x]` Two-mode camera and volumetric ground cutaway integrated with continuous SDF organism renderer; subterranean roots highlight in green/orange through cutaway | [T02.md](../archive/tasks/T02.md) |
| T07 | Weather and Day/Night | `[x]` Server-authoritative day/night cycle, clear/rain/storm state machine with 3-phase thunderstorm cycle, forecast and soil moisture integration | [T07.md](../archive/tasks/T07.md) |
| T25 | Terrain, colliders, physical dirt | `[ ]` Shared terrain/cavity fields, two-patch LOD ground with exact colliders, bounded plant colliders, root tunnels with collapse and persistence, protocol 32–34. Client height-texture application, debris/rain wiring and dev overlay pending | [T25.md](./T25.md) |
| C03b | Ground LOD and relief | `[x]` inner detail + 620 m outer patch from one shared field, exact trimesh colliders | [C03b.md](../archive/tasks/C03b.md) |
| C03 | Environment Rendering | `[x]` Sky dome, sun/moon arcs, atmospheric fog, rain particles, storm lightning flashes, soil moisture/mineral tinting, and Root Sight cutaway refinement | [C03.md](../archive/tasks/C03.md) |
| C04 | HUD and Controls v1 | `[x]` **Done 2026-11-22.** Health-word HUD (biomass/rate, health, mutations, `Day N` clock and forecast), damage vignette/toast, reroot countdown and camera-relative D-pad + movement-key steering, Inspect/Inventory side panels with per-node health, Settings/Controls tabs, per-device key rebinding, recent-activity notification log, death-screen stats, server `structure` and `dayNumber` fields. In-browser UI checklist passed (damage/uproot mechanics are T06's). | [C04.md](../archive/tasks/C04.md) |
| C02b | WebGPU Compute-Driven Plant Renderer | `[ ]` v1 slice + impostor baking (readRenderData-driven, 16-view texture array + atlas copy) + VRAM pool budgeting (256MB default, allocateOrThrow) + GPU skinning for 0.9s emergence + texture arrays (Bark/Leaf/Flower/SporeSac/Seed) + cross-fade between tiers 1↔2 (blendFactor in PlantRenderData, mesh fades out, billboard fades in); mutation signatures (per-node mask, three documented signatures); planet-body occlusion in the cull pass; missing: shared depth between the WebGPU plant pass and the WebGL environment pass (separate canvases; no browser exposes WebGL depth to WebGPU without a readback) | [C02b.md](./C02b.md) |
| C02c | Client physics and collider budgets | `[ ]` no task record yet; `config/physics.json` owns the values (`owner_task: C02c`) | — |
| D01 | Dev settings engine | `[x]` `?dev=1` gate, server `/dev/config` endpoints, `config/dev.json`, DevPanel wired to server, persistence switch wired to disconnect logic, key binding added | [D01.md](../archive/tasks/D01.md) |
| T05 | Communication | `[x]` Proximity/world chat, data-driven emotes, block and report. Record written retrospectively 2026-11-14; report entry points on non-chat surfaces await T14/T43/T08A/T29 | [T05.md](../archive/tasks/T05.md) |
| T04 | Mutation | `[~]` **Partial.** Data-driven table (45 mutations, one visual style each), adaptive pressure over 8 categories with decay, scaled maintenance that can kill, shedding with cooldown and penalty, `mutation_acquired`/`mutation_shed`, PLNT v2, protocol v2 messages, a style per mutation, unlocked node types, size/growth-speed/diet effects. **Open:** translocation (post-MVP locomotion); `movement.reroot_speed` is consumed by T06 since 2026-11-15 | [T04.md](./T04.md) |
| T06 | Uproot, damage, tumbling | `[~]` Implemented server-side: four-source damage pipeline, saturation/gust/collapse/structural uproot, reroot crawl and starvation, deterministic tumbling, kill credit, world drops, protocol 37–43, PLNT v3, client redraw and dev buttons. **Open:** in-browser checklist not run; T02 substrate multiplier is still 1.0. Drop collection is live (`DROP_COLLECT`, `ops/dropPickup.ts`); persistence of the pouch/purse is T08A | [T06.md](./T06.md) |
| T08A | Inventory | `[~]` **Partial; restart copy and every pouch mutation row-locked.** `player_state` persists pouch and purse per account, loaded before HELLO and written inside each locked mutation, with saves on disconnect/shutdown; verified by buy → server restart → reconnect, a two-concurrent-purchase audit, and the item-use, award, clamped-write and dev-grant checks in `playerStateAudit.ts`. The duplication audit passed (no bypass; one dead award helper removed). Still open: the trade/mail/list systems. `items.json` owns the flags (ADR-082) | [T08A.md](./T08A.md) |
| — | Bugfix: camera, environment, growth | `[x]` Unindexed run of fixes; record kept as evidence | [bugfix-camera-environment-growth.md](../archive/tasks/bugfix-camera-environment-growth.md) |
| C21-C | The twenty-one defects, Wave C | `[x]` Items 4, 7, 13: item 4 came out **withdrawn** — the rim's chord sag at 96 columns is 0.5–1.1 mm, not the 6.5 cm first claimed (that was the arc length), and the conform and per-fragment cut were already there; the planet body goes to 384 facets with a 1 240 m perimeter skirt hung off the coarse ground ring's own edge, so the last patch cannot float over the faceted body; and a camera-centred near-side cut drops a 0.45 m bubble of soil around a buried eye in the soil shader (the old aperture body was removed on 2026-11-27), exempt in the opening's column so it cannot hole the wall beside a player standing in the pit. Measured in the dev browser (skirt 7.27 m, pit wall whole from inside, a wall-of-soil pose now showing the shaft and sky); new tests in three suites. Wave D (14, 17) and Wave E (21) are planned, not started | [bugfix-c21c.md](../archive/tasks/bugfix-c21c.md) |
| C21-B | The twenty-one defects, Wave B | `[x]` Items 5, 6, 8, 18, 20: world-anchored precipitation with six-arm snow, terrain-hugging splash crowns with spray (hidden from below), a planetary climate field with orographic lift and rare storms replacing the global Markov chain, and protocol v5 `LEDGER_ENTRY` for every purse change. 30-day climate simulation with snow-in-winter asserted, a full live spring day (which found and fixed the seasonal curve, orographic distance and humidity centre), a driven winter night with live snow in the server log, and measured browser pass. Wave C is started as the first T56 volume slice; Waves D–E are planned, not started | [bugfix-c21b.md](../archive/tasks/bugfix-c21b.md) |
| — | Bugfix: death, respawn and what is left behind | `[x]` Protocol `RESPAWN` (49) starts a new seed on the same socket; the death card's primary action grows again in place, the husk that replaces the bone lies still on the soil, drop shadows lie in the ground plane, the framing target can no longer sit under the terrain, and the card reports the death record's own biomass and node count instead of the live panel's zeroes. A second pass seats every contact shadow on the *drawn* terrain mesh instead of the height field (they differed by tens of centimetres on a bank), takes a plant's patch from parts at or above the soil, and leaves one hand-long body plus smaller offcuts rather than four stacked corpses. Driven in the dev browser: card, husk, drop and plant patches on a bank, the respawn framing, gallery patches 0.22-0.35 m against a seed's 0.20, and the body's plate 1.0 cm above the drawn ground; the narrow-pane card, a rival's view and the final husk size after it was enlarged were not checked | [bugfix-death-respawn.md](../archive/tasks/bugfix-death-respawn.md) |
| C21-A | The twenty-one defects, Wave A | `[x]` Items 1, 2, 3, 9, 10, 11, 12, 15, 16, 19: title orb ordering and backstep hold, persistent drag, config home zoom, no public regenerate key, target-derived pan heading, free camera rig (`camera_mode`), named rival owners, distance-scaled tags, day-part clock. 25 tests and a measured browser pass. Waves B–E (weather, volume terrain, items/palette, the planet) are planned, not started | [bugfix-c21.md](../archive/tasks/bugfix-c21.md) |
| AL-01 | Benchmark and six fixed poses | `[x]` implemented 2026-11-15 (P0): six poses with nearest-rank p50/p95/p99, warm-up frames discarded | [AL-01.md](../archive/tasks/AL-01.md) |
| AL-03 | GPU-band quality controller | `[x]` implemented 2026-11-15 (P0): real GPU frame time from `EXT_disjoint_timer_query_webgl2`, closed loop over measured cost | [AL-03.md](../archive/tasks/AL-03.md) |
| AL-05 | Determinism, soil coverage, conservation, wear | `[x]` built and tested 2026-11-28: `world.seed` and keyed random streams, tick-count tier scheduling, a 600-tick golden replay with a stored digest, soil covering the whole 620 m disc at 5 m with 1 m chunks near plants, mineral-overflow and groundwater conservation, an append-only spore ledger, and a wear value the rainfall partition reads. The fine chunks are driven by the soil step (sleep for the coarse pass, wake on the plants just stepped) and their stores are added back to every published number. Wear is raised by a reroot crawl and a tumble landing, read by the rainfall partition and decayed by regrowth. **Open:** drops and sway are not wired as wear sources, and `RESOURCE_UPDATE` does not carry wear, so no shader draws it | [AL-05.md](./AL-05.md) |
| AL-04 | Atmosphere, sky and post | `[~]` partial, started 2026-11-15 (P1): the shared atmosphere model landed and the ground and plant materials use it; sky, water and post remain | [AL-04.md](./AL-04.md) |
| DOC-01 | Documentation truth | `[x]` 24 quoted defaults cleared and enforced; D-01–D-09 closed (D-04 kept as historical v1 plus a superseded note) | [DOC-01.md](./DOC-01.md) |
| W6 | Water, rebuilt on fewer surfaces | `[ ]` proposal, not built — a design to cut the stacked water surfaces, not a task in the work order | [W6-water.md](./W6-water.md) |
| P01 | Summer Engine (GDScript) rebuild | `[~]` in progress 2026-12-01; M0 and the M1 playable-grove slice done 2026-12-02 — P0.6 local topology/save half, P1 config/growth core, P2 paid growth/graph save/seeded restore, seeded terrain with collision, mobile touch input, player sowing, the full binary node-graph renderer, the authority-backed growth menu, a two-client aim proof and a 12.17 MiB two-thousand-node save measurement landed. The 620 m planet body, M2 rendering parity, M3 systems, M4 HUD parity, the hosted two-World run and M5 shipping remain. A measured 620 m generation prototype landed 2026-12-02 (numbers in [`summer-world-generation.md`](../summer-world-generation.md)), not yet wired into the live 80 m arena. The public game moves to Summer multiplayer under the 2026-12-01 owner decision and the accepted ADR-097; the M5 gate is the app Build, with hosted browser play separate and unverified. The TypeScript browser demo stays | [P01.md](./P01.md) |

## Approved V5.4 tasks (T56 started; the rest not started)

These are post-alpha extensions, approved 2026-11-09. The full specs are in
`DESIGN.md` Part 11 and the rule amendments in Part 16; create a task record
when each task starts.

| Task | Name | Status | Spec |
|---|---|---|---|
| T54 | Reactive Fauna | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |
| T55 | Material Simulation | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |
| T56 | Volumetric Terrain | `[~]` **Partial, 2026-11-23; aperture slice retired 2026-11-27; crust slice 2026-11-30:** one authored region is real 3D volume — a signed-distance field meshed by surface nets (2 386 vertices, welded, gradient normals), with an underside, an arch, deterministic strata and a config-owned field. Shot from four angles in the live world on 2026-11-23; placed at (21, −11) for 1.28 m of footprint relief. The second region, the ground under the Root Sight aperture, was retired when its collar moved into the cavity bowl. The crust under the player is now streamed in halo-welded chunks with client Rapier trimesh colliders; per-voxel materials, persistence, LOD and deeper streaming are not built | [T56.md](./T56.md) |
| C10 | Volumetric Terrain and Material Rendering | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |
| T57 | Parametric Terrain Features | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |
| T58 | World Object Streaming and Behaviour | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |
| T59 | Ecological Succession and Failsafes | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |
| C11 | Reactive Fauna Rendering | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |

## Programme documents

- [`../abyssal-garden-source-analysis.md`](../abyssal-garden-source-analysis.md)
  — what Abyssal Garden's source actually does, what is worth taking from it, and
  the order the renderer work should happen in (Part II §15).
- [`../decisions.md`](../decisions.md) — ADR-041 to ADR-049 record the 2026-11-14
  review: deferred renderer unification, L2 ellipsoid (the L3 atlas was later
  deleted), scoped terrain
  slice, burial calamity, two water slices, full trait model, fauna before
  terrain, measurement-first order, and reference-only documentation.
| O04 | Cloud-Native World Orchestration | `[ ]` approved (not started) | [DESIGN.md Part 11](../../DESIGN.md) |

## Naming

`docs/tasks/<TASK_ID>.md` — for example `T03P.md`, `C01.md`, `O02.md`. A closed
record lives at `docs/archive/tasks/<TASK_ID>.md`, and the index above is the one
place that knows which is which.
Manual checklists live in `docs/checklists/<TASK_ID>-manual.md`.