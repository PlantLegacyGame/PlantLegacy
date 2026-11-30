# CUDA civilisation-sim review: what we already had, what we took, what we refused

**Status:** review, 2026-11-28. Adopted items are recorded in ADR-088 to ADR-092
and in the task record [`tasks/AL-05.md`](./tasks/AL-05.md). Nothing else here
authorises a build.

**Sources.** A repository review document, "Plant Legacy: Applying the CUDA
Civilization-Sim Ideas" (27 November 2026), itself written against a Reddit post
about a from-scratch CUDA/C++ causal simulation and world generator. The review
was checked against the code rather than trusted: every claim below names the file
it was checked in.

**Related:** [`procedural-systems.md`](./procedural-systems.md) (the same exercise
for a larger guide), [`planet-scale.md`](./planet-scale.md) (radius, horizon, the
crust), [`tick-budget.md`](./tick-budget.md) (tier scheduling),
[`decisions.md`](./decisions.md).

## 1. How the two texts were judged

The Reddit post is a list of things a solo developer built for a different game on
a different stack. Its value here is a small number of *process* ideas, not its
systems: deterministic rules with regression checks, a living ground layer, and a
deliberate refusal to let an assistant touch the invariants. The review document
was more useful, but it repeated three claims that the code contradicts, and it
missed the one defect that mattered most.

## 2. Already ours (the review was right)

| Claim | Where |
|---|---|
| 100 km planet, play disc, transition ring, globe | `docs/planet-scale.md` §2, ADR-076/077 |
| Water is mass-conserving | `packages/shared/src/world/surfaceWater.ts` (virtual-pipe flux, one number per edge applied to both cells); `ResourceWorld.flowGroundwater` caps by donor, receiver and head |
| Climate is a function of a seed | `config/climate.json` `seed`, `packages/weather/src/climateField.ts` |
| Active/Near/Dormant tiers exist | `ops/plantWorld.ts`, `ops/plantTierStateMachine.ts` |
| Soil edits are sparse and persistent | T25 `TERRAIN_EDITS`, `ops/persistence/terrainPersistence.ts` |
| Guardrails for AI-made changes | `pnpm verify`, `config:validate`, `config:keys`, `docs:check` |

## 3. Taken, and where it landed

| Idea | Change | Ruling |
|---|---|---|
| Deterministic rules with a regression check | `world.seed`; every roll keyed by `rngFor(seed, source, plantId, tick)`; mutation, damage, lightning, swarm, spawn and dev-stress plants wired; the golden replay digests 600 scripted ticks | ADR-088, `sim/goldenRun.ts` |
| Tiers should not depend on wall-clock time | Tiers step on `tick % everyTicks` and get an exact constant dt | ADR-089 |
| Soil must cover the world it claims to simulate | 5 m over 248² = the whole 620 m disc (the review asked for coarse cells; the real reason was stronger — see §4.5) | ADR-090 |
| A conservation audit | mineral-overflow counter and `getTileTotals` on `/metrics`; groundwater-flow conservation test; append-only spore ledger in the purse transaction | ADR-092 |
| A living ground layer | a 0..1 wear value per soil cell, read by the rainfall partition, not only drawn | ADR-091 |
| Two-layer soil near players | `ops/fineSoilChunks.ts`: 1 m chunks borrow and return their coarse cell's stores | ADR-090 |

## 4. Where the review was wrong

1. **It has no world seed to draw from.** It says the tools exist because "two
   servers with the same seed agree on climate". True, and irrelevant: there was no
   `world.seed`, only per-system generation seeds. Its step 1 had no key.
2. **Its "orphan test" is not one.** `PlantFootprints.test.ts` imports
   `./PlantContactShadows.ts` (line 4). The file is misnamed, not missing.
3. **"DESIGN promises deterministic replay" overstates it.** DESIGN promises a
   replayable *deep-time time-lapse* (Part 16) and deliberately saves a snapshot
   plus an event log rather than a choice history (ADR-039, refused again in
   `procedural-systems.md`). The golden test is a regression guard, not a feature.
4. **"Coarse cells over the planet" repeats arithmetic we have refused.** The
   100 km body is scenery; physics and simulation are the disc. A planet-wide
   coarse layer is the same budget `planet-scale.md` §1 already rejected.
5. **It understated the soil defect.** This was not "256 m on a planet": the grid
   was centred on the world box, so past ±128 m it clamped, and most of the 620 m
   play disc read and deposited into a boundary tile. The first plants grow at the
   origin, which is why it stayed invisible.
6. **Its order was right for the wrong reason.** Determinism first is correct. But
   the conservation audit should follow the coverage fix, not precede it: an audit
   of tiles that do not own their plants measures the edge tile.

## 5. Refused

| Refused | Why | Clause |
|---|---|---|
| CUDA / a C++ core | The server is Node and the client is a browser; there is no GPU on the authority path | RULE_4, `CONTEXT.md` §1 |
| The 21-resource economy | Water, minerals, light and spores already cover the rules; a resource with no consumer is decoration | RULE_3, DESIGN 1.3 |
| Tectonics at world creation | Nothing reads it; the terrain field is a seed plus edits | `procedural-systems.md` §4 |
| A new global grid | Spherical addressing already exists (`ops/tileAddressing.ts`) | ADR-076 |
| A planet-wide soil layer | See §4.4 | `planet-scale.md` §1 |
| Rebuilding the world from a choice log to "replay" it | O(n) load, diverges after any rules change; the snapshot plus event log is the save | ADR-039 |

## 6. What this review did not settle

- Fine chunks are a per-step projection, not a second simulation: they sleep for
  each coarse soil pass and wake after it, so the detail within a chunk is what
  uptake and deposits did between steps (ADR-090). Chunks with their own weather
  would be a new ruling.
- Wear has two sources: a reroot crawl (per metre dragged) and a tumble landing
  (per impact). A collected drop and a sway do not raise it yet, and no client
  shader reads it, so it is a coupling today rather than a visible path.
- The soil is now coarser than the ground. Whether a 5 m tile still supports the
  competition the design wants is a playtest question, not a code question.
