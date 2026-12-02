# Plant Lab

**Status:** dev-only page. It is not the game, not in `pnpm build`, and not in the deployed client.
**Source of truth:** `apps/client/plant-lab.html` and `apps/client/src/plantLab.ts`; the numbers it prints come from the renderer, not from a copy of it.

Plant Lab draws **the game's own plant** — `MeshPlantRenderer`, with the server's palette, growth geometry and mutation style table — at a scale you can orbit. It exists so a colour ramp, a joint, a seed coat or a mutation look can be judged on the real geometry instead of in a screenshot of the field.

Two bodies stand side by side: the **left** is neutral, the **right** carries the selected mutation. The comparison is the same plant with and without the style, which is why the left one never changes.

## Renderers

The mesh path is the default. `?renderer=webgpu` draws the same two plants through the game's WebGPU pass instead, on a transparent canvas over the lab's three.js scene:

```
http://127.0.0.1:4173/plant-lab.html?plant=<id>&renderer=webgpu
```

It is the shipping `WebGPURenderer` with `PlantMeshBuilder` geometry, not a stand-in: its `maxPlants` is 4, rain is switched off (its default 1,500 particles drew white streaks in clear weather), and the lab's flat ground is handed to it as `setGroundHeightAt(() => 0)`. The rest of its configuration is the game's: the lab loads `/config/plant_renderer` and passes `main.ts`'s keys (12-sided tubes from `mesh_tube_radial_segments`, the served wind, health-tint and mutation parameters), where it used to construct the pass from compiled defaults alone and drew 8-sided stems. A leaf or cotyledon blade is sized by `bladeSizeFor`, the rule the mesh path builds blades from, so both renderers draw one plant at one size; a mutation picked with `[`/`]` reaches the pass through `setPlantLook` and `setPlantAppearance`, as it reaches the mesh path. The overlay clears to `alpha: 0` and draws no ground of its own — hiding the three.js canvas leaves the plants on the page background — so the ground and grid stay the three.js scene's, and `G` still hides them. What the pass does not share is the mesh path's look: its organ colours come from five procedural texture arrays rather than `/config/palette`, and its ink and the three.js ground shadow are absent. A shoot keeps the bark array's grain as value and takes a green shoot colour: stems and branches are family 9, and a vine, culm or stolon stays family 2 (the wind pass gives 2 its softer sway) with the same green a shade darker. Before that, the whole shoot was sampled straight from the bark array and came out tan. When the browser or adapter cannot give a device, the lab falls back to the mesh renderer and its first HUD line says `WebGPU unavailable — mesh renderer`.

## Running it

```sh
pnpm dev      # server on 8080, Vite on 4173
```

then open `http://127.0.0.1:4173/plant-lab.html` (4173 is `apps/client/vite.config.ts`). `pnpm dev` prints that URL as `dev: Plant Lab: …` when it starts a stack and when it reuses one that is already running.

The page fetches everything that decides appearance from the server, on every load: `/config/growth`, `/config/palette`, `/config/mutation_visuals`, `/config/mutations`. With no server on 8080 it loads the scene but draws nothing useful, so check the server before blaming the renderer.

It is a Vite entry only. `apps/client/index.html` is the game; Plant Lab is a second page nothing imports, and `build.rollupOptions.input` does not list it.

## Real plants

Add `?plant=<id>` and the lab draws that plant's live node array instead of its skeleton:

```
http://127.0.0.1:4173/plant-lab.html?plant=p_60ba9419-613a-4d3a-8122-6a4ad4ee2bfe
```

The id comes from the server's dev route, which also lists what exists:

```sh
curl -s http://127.0.0.1:8080/dev/plant
curl -s "http://127.0.0.1:8080/dev/plant?id=<id>"
```

Without `?plant`, the lab draws the biggest grown plant the server currently holds — a bot's, the gallery's or a player's — because a real body is the only thing worth checking a joint against. It falls back to two bodies in an empty world: a **grown plant** (root plate, two flat cotyledons, a stack of stem internodes with alternating leaves, one branch and a bloom) and, on the near side of the pair, a **sample row** of the organs a grown body does not carry — a rhizome grown across the soil in three segments, with a tuber, a stolon and a pneumatophore along it, a trunk stub carrying a thorn, a vine and a spore sac, and a culm standing at the head of the row with the floating pad. One organ stands at a time, spaced along the runner: a single short runner put them all on top of each other. The row is deliberately a display of parts, not a second plant.

Both stand in soil and are framed above it, like a live plant; `G` hides the ground and shows the roots. The WebGPU pass discards every fragment under a plant's ground height, as the game does, so it hides the roots with the soil; when `G` hides the ground the pass is told the ground sits far below instead, and re-uploads its plant records so the whole body draws.

Both are behind the same gate as `/dev/config` and are absent outside the allowed environments. The second returns the node fields `PLANT_SYNC` carries, built by `nodeWireFields`, so the lab draws what the game would draw rather than a second description of a plant. The HUD names the plant it loaded; with no id, or an id the server does not know, it draws the skeleton and says which of the two it is doing.

The plant stands on the soil at the seed's base, which is where the server's root node sits, so its root system is underground where the game keeps it and `G` (which hides the ground) is the way to look at it; the floor used to be the lowest drawn point, which lifted the whole root system — hairs and fissures included — above the ground plane. The camera, fog, ground and shadow box are fitted to the plant's own above-ground bounds, so a real plant is framed at its size rather than the skeleton's. The bounds include the foliage: every node contributes its drawn radius, a seed its body, and a leaf or cotyledon the blade `bladeSizeFor` says it is drawn with, which is the same rule `MeshPlantRenderer` builds blades from. Fitting node positions alone is what used to crop a real canopy at the top of the frame.

A part the server is still growing finishes its growth here at the server's own pace: the lab derives each part's spawn time from the wire's progress and duration, then keeps advancing its growth progress while the page is open, and the HUD's `growing …` line names the part furthest behind. The renderers themselves do not read spawn time — the SDF shader packs it and reads only the progress beside it, and the WebGPU mesh shader never reads its attribute — so feeding progress forward is what makes the timing visible.

There is no persistence locally: a plant is removed when its last connection drops, so keep a client - or the simulation bot, `pnpm bot` - connected while you inspect one.

## Keys

| Key | Effect |
|---|---|
| `[` | previous style, wrapping through neutral |
| `]` | next style, wrapping through neutral |
| `0` | clear the mutation (the right plant goes neutral too) |
| `1` `2` `3` | mutation level; the same style, amplified the way the game amplifies it |
| `G` | toggle the ground and its grid |
| left-drag | orbit |
| wheel / pinch | zoom (`OrbitControls`) |

There are 45 styles: neutral plus one state per style, so stepping wraps over 46 positions and a plain modulo over the styles would skip the one next to neutral.

## HUD

The panel is the page's only readout; there is no graph and no second window.

| Line | Meaning |
|---|---|
| `PLANT LAB — shipping mesh renderer · mutation 12/45 [3] spined_epidermis` | the active renderer, current style by index and id, and the level in brackets. `· no mutation` when cleared |
| `target=woody pattern=none petals=… leaf×=… seed×=…` | the style's target family and pattern, then any shape effect the server ships for that mutation id (`/config/mutations`). Shape fields are absent for most styles, so the line can end after `pattern=` |
| `foliage / woody / seed / bloom` rows | the composed look actually handed to the renderer, one row per organ family: `tint`, `glow`, `varieg`, `bark`, `spines`. A mutation that targets `woody` leaves the other three at zero |
| `buds 6 · budGap 0.0000 m · fraction 0.60` | the anchor guard, below |
| `growing stem 13%` | a part the server is still growing, at its current progress; becomes `growth complete · server spawn timing` once every part has arrived. Absent for the synthetic skeleton, which carries no server timing |
| `[ / ] step · 1-3 level · 0 clear · G ground · drag to orbit` | the keys, repeated where they are needed |

## The anchor guard

`buds` is how many lateral joints were measured: laterals and branches, meaning nodes with an attach fraction below 1 whose parent is not the seed. `budGap` is the largest distance between one of those joints' shipped `parentAttach*` point and the point its parent's own segment defines, so a lateral placed at fraction 0.6 must read `0.0000 m`. `fraction` is the configured `branch_attach_fraction` the lab builds with, and the guard also fails if a stored fraction disagrees with it.

The line appends `⚠ lateral off the parent segment` above 0.5 mm or on a fraction mismatch. That threshold is deliberately tight: a whole-plant gap carries the seed-coat children and the socket inset, which would let a few millimetres of lateral drift hide.

Two measurements exist for a reason. The drawn start of a lateral is recomputed from its parent's segment, so the drawn gap is a constant socket inset whatever the data says; `maxShippedAttachGap` in `measureDrawnPlant` is the one that can see stale attach data. `apps/client/src/renderers/webgpu/PlantMeshBuilder.test.ts` pins both.

## Console handle

`window.plantLab` is exposed for scripted checks:

| Member | Use |
|---|---|
| `scene`, `camera`, `renderer` | the live three.js objects |
| `styles` | the 45 parsed styles, in HUD order |
| `select(i)` | show style `i`; `-1` clears |
| `budReport()` | `{ buds, gap, fractionError }`, recomputed on demand |
| `plants.plain`, `plants.mutant` | the two node arrays |
| `growth.seconds`, `growth.advance(now)` | the growing parts' durations, and one manual step of the growth replay |

Typical check: nudge a joint and confirm the guard trips.

```js
const lat = plantLab.plants.plain.find((n) => n.nodeType === 'lateral_root');
lat.parentAttachY += 0.005;
plantLab.budReport().gap; // 0.005
```

## Not what it is

It does not connect to the world, has no socket and does not persist. It grows only where the server said a part was still growing: that replay runs from the timing the wire carried, then stops. It takes data the server already serves and draws it; anything it cannot get from `/config/*` it does not invent.
