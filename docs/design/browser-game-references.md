# Browser-game references: sand physics and a real-world pipeline

**Status:** review, 2026-11-30. Nothing here authorises a build or reorders
T55, T56, T57 or T59. It records what two browser-game posts offer this game,
where the useful parts already have an owner, and what should not be copied.

**Sources.** Two posts from r/ClaudeGameDev: a teaser for *Antarctica: Behind
the Wall* (a real-elevation, headless-Blender scene pipeline) and *Slipface* (a
browser rally game with a GPU sand heightfield). Neither is treated as a spec.
The rally game is the more relevant of the two because its material model lands
on systems this repo already owns.

**Related:** [diggable-planet.md](./diggable-planet.md) (T25/T55 terrain
direction), [procedural-systems.md](../procedural-systems.md) (the approved
material and field rules), [planet-scale.md](../planet-scale.md) (the play disc
and crust), [game-vision.md](../game-vision.md) (the experience the systems
serve), and [T56](../tasks/T56.md) (the first real volume).

## 1. The rally sand simulation

The useful model is not a grain simulation. It is a heightfield with a material
model on top:

- The ground is columns of rock, sand and mud at roughly 9 cm spacing over a
  138 m track. A tyre cuts into the sand through a simplified Bekker pressure
  model: pressure is vehicle weight over the contact patch, the patch grows as
  the tyre sinks, and the tyre stops where the sand can hold it.
- About half the cut sand leaves as particles; the rest piles into a berm.
  Steep piles slump back toward the dry-sand angle of repose. Water on the
  surface slowly turns sand into mud.
- The ruts and berms are part of the heightfield, so they remain on the next lap
  and the AI line changes as the field is cut up. The airborne spray is the fine
  detail; the persistent ruts are what later laps read.

The post is also explicit that the first version was too realistic to finish a
track, and that sink depth and truck tuning had to be reduced until racing was
fun. That lesson is more valuable than the exact constants.

## 2. Where it lands here

| Reference idea | Existing home | Status |
|---|---|---|
| Persistent heightfield edits that later readers see | T25 sparse soil edits, `TERRAIN_EDITS`, chunk revisions | **Built.** T25 owns the cells, depth, chunk budget and persistence; see `diggable-planet.md` §1 and §11. |
| Pressure and contact-patch sinkage | `TerrainService.growthResistanceAt`, root-tunnel compaction | **Partial.** Growth reads compaction, depth and moisture, but not root radius or a contact patch. |
| Angle-of-repose slumping and unsupported-cavity collapse | `packages/shared/src/world/soilPhysics.ts` | **Built and tested, not wired.** `TerrainService` uses a separate linear stability heuristic. |
| Displaced soil piling beside a cut | `TerrainService.spreadDisplacement`, `displacementRingCells` | **Partial.** The ring raises the surface, but it does not relax toward repose and has no granular visual. |
| A berm and ejecta around an impact | `applyCrater`, `craterHeightAt` | **Partial by design.** The bowl is carved and compacted; the crater profile deliberately has no raised rim or ejecta. |
| Water turning soil into mud | Moisture, water table, planned T55 materials | **Partial.** Moisture changes growth resistance and collapse stability; there is no explicit mud state or rheology. |
| Ruts as a readable history | `docs/game-vision.md` §3.2, persistent terrain edits | **Partial.** Craters and shallow tunnels alter the surface, but there is no dedicated trace that a neighbour can read. |
| A client-only sand simulation | RULE_4, RULE_27, T25 | **Refused here.** Particles and ripples may be local; settled ground is server-owned. |

The important correction is scale: the rally game's 9 cm cells are for a 138 m
track. Plant Legacy's walkable disc is 2 m cells and its editable crust is 0.5 m
cells. The two-scale arrangement — a broad surface plus a finer editable layer —
is already the design here. Do not replace it with the track's grid.

## 3. What to take

1. **Use `soilPhysics.ts` as the material model instead of a second solver.**
   It already has bulk density, porosity, cohesion, angle of repose, maximum
   unsupported span, cavity collapse and compaction settlement, with tests. The
   first useful change is to make `TerrainService` read it, not to add another
   physics module. Keep the server authoritative.

2. **Let displaced soil relax toward repose.** `spreadDisplacement` currently
   raises a ring by a capped amount. A repose pass would let a steep berm slump
   and make a crater rim or a shallow tunnel read as disturbed ground. This is
   the smallest version of the rally game's berm idea and belongs to T55's
   approved height-layer model, not to a new granular simulation.

3. **Split settled state from spray.** The rally game keeps its persistent ruts
   in a heightfield and treats the airborne spray as detail. T55's approved spec
   records the same split: a server-owned height layer, client-side grains for the
   visible spray, and the settled result written back as a terrain edit
   (ADR-087). Use that split for crater ejecta, uproot debris and tunnel
   backfill.

4. **Give roots a contact area.** Root radius and the local soil's compaction
   should affect uplift and growth resistance, not only depth. A thick root plate
   in damp, compacted soil should hold differently from a thin root in loose
   soil. This connects the existing `compaction` and `moisture` samples to the
   uproot rules without adding a new field.

5. **Make surface traces readable.** The strongest design idea in the rally post
   is that the ruts remain and change the next lap. Plant Legacy already says
   "everything visible is something that happened"; a shallow root heave, a
   crack, a small mound or a crater berm would give a neighbour a readable trace
   without turning Root Sight into a map of another plant's roots.

6. **Tune for playability, not fidelity.** The rally author had to make the sand
   less real before it was fun. Plant Legacy's soil model should be tuned so a
   radicle is not destroyed by the first collapse and a root can still make
   progress through damp soil. The sim-bots record already has a radicle
   destroyed by its own tunnel collapse; the fix exists, and the tuning lesson
   remains.

## 4. What not to take

- **A client-only terrain simulation.** A self-contained race can run its sand
  locally. This world is shared; the ground a player edits must be the ground
  every other client receives.
- **The rally grid or the vehicle content.** The resolution is for a different
  scale, and Plant Legacy has no vehicle, track or racing loop to attach it to.
- **A second fluid or grain solver.** T55 is the approved owner of material
  simulation, and the existing water field already owns surface water. A
  competing solver would duplicate both.
- **Route markers or a minimap.** The post's "I did not know where I was going"
  is a useful playtest warning, but the game's pillar is discovery, not quest
  markers. Improve the legibility of the ground and the first three lines.
- **Mobile parity now.** The rally game's phone problems reinforce the current
  desktop-first choice; they are not a reason to pull touch work forward.

## 5. The Antarctica production pipeline

The teaser's useful parts are production discipline, not its fiction:

- Real elevation data (REMA), real coordinates and photographs establish the
  place before any procedural detail is added. The ground under the legends is
  real; the legends are the game's fiction.
- Headless Blender scripts rebuild the wreck, icebergs, caves and whale from one
  command. Camera, light, weather and the flight are code.
- The film is rendered frame by frame in headless Chrome from the game's own
  renderer, not captured in real time or replaced with generated video.
- Corrections become rules in a Markdown file that every new session reads
  first; the director supplies judgement and approval, not the code.

This is a technical-art pipeline for a teaser, not a gameplay design. The post
shows no player verbs or loop.

## 6. Where it lands here

| Reference idea | Existing home | Verdict |
|---|---|---|
| Real elevation and place references | T57 parametric terrain, T59 succession, `terrainField` | **Reference only.** The planet is fictional and the shared field is procedural. Use landform vocabulary and statistics, not imported tiles. |
| Headless Blender models | C01 asset pipeline (glTF, attribution), future T54/C11 fauna | **Defer.** The plant body is procedural by design. Blender is plausible for a few props or creatures, but it is a second asset path and needs the same one-command rebuild and attribution rules. |
| Headless Chrome frame capture | `docs/what-works-now.md` screenshot checks, C02/C03 visual work | **High value, local first.** The only committed capture path is the dev head-silhouette probe (`docs/verify/head-capture.md`); it is not a scene harness, and a browser matrix in CI is already refused. A deterministic local capture script would still verify craters, title scenes and WebGPU/WebGL parity. |
| One command rebuilds each generated artifact | `pnpm bake:config`, `pnpm palette:write` | **Already the principle.** Extend it only when a Blender or capture pipeline actually exists. |
| Rules written for the next agent session | `docs/decisions.md`, task records | **Already stronger here.** The repo has the rulings, owners and tests; no need to copy the post's process. |
| Real-world detail as the base layer | T57/T59, art bible | **Small.** A real reference can keep a landform from becoming noise, but importing a real place would fight the shared field and the fictional planet. |

## 7. What to take from the production pipeline

1. **A deterministic capture harness before a browser CI matrix.** Fix the
   camera, clock, weather and seed; boot the client; capture a named frame. Start
   locally, where it can verify the crater bowl, the title, a WebGPU/WebGL pair
   and a lighting change. A browser matrix is a separate project and remains
   refused in CI.
2. **The one-command asset rule, if Blender is ever used.** A model should be
   rebuilt from source by one command, with its licence and attribution recorded,
   and no hand-edited binary in the loop. This is the same rule the config bake
   and palette scripts already follow.
3. **Reference discipline, not reference data.** Use real landforms to judge
   slopes, drainage and silhouettes; do not import a DEM into a fictional body
   whose ground is a function with sparse edits.

## 8. What not to take

- **REMA or any real DEM as a terrain source.** It would create a second content
  path, conflict with the shared field and make the 100 km body a different
  place. The terrain is fictional by design.
- **Blender as the plant pipeline.** The plant body is procedural; replacing it
  with imported models would discard the growth, mutation and rendering
  contract.
- **A browser determinism matrix in CI.** The existing review already refuses
  it; the deterministic capture harness is the smaller, local alternative.
- **The teaser's fiction.** Pyramids, Lake Vostok and the ice wall are good
  production for that game, not content for this one.

## 9. The cross-cutting lesson

Both posts ship a browser 3D scene, so they confirm the browser target rather
than challenge it: a visually convincing world can come from code and a small
set of authored references. The difference is authority. A self-contained race
can let its sand simulation run locally; a shared world cannot let a client
decide where the ground is, who can grow through it, or what a calamity removed.

The useful line to keep is the one both posts arrive at from opposite
directions: **simulate enough to make the ground legible and consequential, then
stop before the simulation becomes the game.**
