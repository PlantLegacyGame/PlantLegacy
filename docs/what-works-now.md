# What works now

Honest list. No feature promises (T42, RULE_13). Updated at every gate.

**Current one-page summary:** [`current-state.md`](./current-state.md). This page
is the detailed chronological record: newest entries first; older entries are
evidence, not current architecture.

**Jump to:** [Working](#working) · [Not built yet](#not-built-yet) ·
[Next](#next) · [Shelved passes](./archive/what-works-now-2026-11.md).

## Working

Entries are chronological: a later entry supersedes an earlier one. The
2026-11-27 ground rebuild is the current architecture, so older "detail patch",
"outer patch" and "180 m/560 m ring" descriptions are historical.

- **The Summer build has a playable local grove (2026-12-02, P01 M1 slice):** the
  Godot project under `summer/` now takes a seed choice, plants one persistent
  record per account, publishes a binary 7 + 18 x node graph (2,000 nodes =
  36,007 bytes) on its own state stream, and renders every paid node as an
  instanced capsule. The private garden document feeds the quiet HUD its
  biomass, energy/water/minerals, health, height and node count. `G` enters
  Grow Mode; clicking a part asks the authority for its priced options; choosing
  one and dragging below or above the part sends the grow on release, and the
  authority charges and republishes the graph. The aim runs through a
  camera-facing vertical plane, so a drag below a node grows a root and a drag
  above grows a shoot. A two-player
  headless Local Play run reached the four-node seedling on both clients with no
  script errors; a 16-seat run joined all 16 but logged one
  `AUTHORITY_TICKS_DROPPED` warning, so it is not a 20 Hz performance pass. The
  `summer:aim`, `summer:graph`, `summer:growth-ui`, `summer:restore` and the
  existing growth/terrain/mobile/save checks pass. This is the Summer client,
  **not browser play**: the browser demo remains the public browser surface (Pages
  plus a local compose/Tailscale API, not a guaranteed hosted service) while Summer
  browser play is unverified, and the Summer grove is an 80 m planet-anchored
  patch rather than the browser's 620 m disc.

- **The Summer port has a measured generation contract (2026-12-02, P01 G0/G1):**
  the 620 m field now lives in `network/grove_field.gd` and proves the field is
  deterministic, same-resolution chunk edges are exact, scatter is cell-stable
  and the signature/checksum move with the seed and generator version, and every
  drawn chunk vertex matches the field. A representative run measured the field,
  the 5 m height and soil grids and a 64 m / 2 m indexed chunk; the full table is
  in the design record. The live grove is still the 80 m arena on the field's
  legacy local preset, composed with a planet-anchored relief/curvature patch; the
  620 m preset is not wired in, and no LOD ring stitch, worker
  build, visual seam or hosted wake has run. `pnpm summer:worldgen` checks the field
  and `pnpm summer:manifest` checks the save guard; the architecture is
  [`summer-world-generation.md`](./summer-world-generation.md).

- **The crust is streamed in halo-welded chunks with real colliders (2026-11-30):** the body under the player is no longer one 30 m square that is rebuilt whole when the eye leaves it. `packages/shared/src/world/crustChunks.ts` cuts the analytic field into chunks a quarter of `crust_extent_m` across (7.8 m at the shipped 30 m / 0.6 m settings), samples one cell of halo past every side, and lets exactly one chunk emit each quad: the chunk that owns the cell on the quad's edge axis. Border cells are therefore meshed twice from the same field values and arithmetic, so their vertices land on identical world positions - the seam is welded by construction, with no duplicate faces and no merge tolerance. The floor follows the local column (a flat floor at each chunk's lowest sample stepped at every seam on a slope); beds use absolute height so neighbouring chunks share the same colour phase. `EnvironmentRenderer.followCrust` replans when the eye has moved a quarter of a chunk, keeps every chunk whose square comes within 15 m, drops the rest, and builds two nearest-first per frame. Each add/remove is mirrored into physics: `main.ts` creates a fixed Rapier trimesh body from the chunk's own vertices and indices and removes it with the chunk, so the earth a buried eye stands in is solid. The one authored arch, which is a single region rather than tiled ground, gets one fixed trimesh at boot (3,264 triangles). Verified in the running client: an 80 m teleport left 18 chunks and 18 trimesh bodies around the new position; a camera 3 m under the surface saw all 18 chunks and a ray up hit the crust top at 2.65 m (0.35 m under the drawn ground) while a ray down hit its floor at 3.35 m (the 6 m layer); a downward ray over the arch hit its trimesh top at 19.19 m, matching the drawn mesh's 19.22 m top. Node tests cover chunk tiling, determinism, strata length and shared border vertices between adjacent chunks, including a sloped border. That slope test found two real seam defects: each chunk anchored its Y grid to its own lowest floor, and `edgeRange.y` dropped top quads above the chunk's cell count even though Y has no halo; the Y grid now snaps to the world lattice and quads are owned on X/Z only. Measured in the client after the fix (`__pl.crustStats()`): 1.20 ms meshing, 0.19 ms drawable and 1.06 ms collider per chunk over 81 builds from 15 m teleports, and 2.08 / 0.10 / 0.65 ms over a 6 s walk; a two-chunk replan frame costs about 6 ms (CPU p95 6.9 ms). At a live seam, 60/60 border vertices and 26/26 seam edges matched, colours were identical and the largest normal delta was 0.00143. The single-block builder and renderer were deleted with it; the chunk mesher and its tests are the only path now.
- **Craters are cut into the soil, the ground settles, and the client's own ground lowers (2026-11-30):** a season-end impact is no longer a number applied to plants. The damage class table also sizes a real crater (`packages/shared/src/damage/crater.ts`: rim, depth, volume from impactor diameter, speed, angle and body gravity), `TerrainService.applyCrater` carves it into the stored chunk cells, stopped per cell at `maxDepthAt`, and leaves a `crater` edit carrying rim and depth. The plants standing under the new ground are settled rigidly by `settleOntoGround` (a move that keeps their depth below the surface, not an uproot), and damage is billed afterwards so the event charges once. One authored 64 m deep crust region (21, -11) is the only place a root may go below 12 m; `recordRootTunnel` and `PlantWorld.tryGrow`/`handleGermination` refuse `below_crust` elsewhere. The client applies the crater to the ground itself: `terrain/deformedSurface.ts` is the one surface function, the play disc is lowered in place from it, every ground query (`clientTerrainY`, `bindGroundY`, camera floors, seed footing, drop seating) reads it, and both Rapier heightfields are rebuilt from the same heights (`terrain/groundCollider.ts`): the fine play disc and the coarse band that spans four times its radius. The band's interior is sunk below the disc, because a 38.75 m grid left on the surface sat metres above the fine collider on slopes and, un-rebuilt, was a lid over every crater. Verified in the running client (2026-11-30): a season-end crater inside the disc dropped the drawn disc, the ground query and the play heightfield by the same 12 m; raycasts against the rebuilt collider at its cell corners matched the query to 1.4e-5 m, and the band sat 494 m below them inside the disc. The first rebuild froze the frame for 1.5-1.7 s. It is incremental and time-sliced now: the disc's cached base heights and normals mean a vertex only subtracts the drop (normals and baked AO are resampled only where the ground moved), and the play heightfield subtracts the drop from corners sampled once at boot instead of resampling the relief. The disc and the transition ring advance as frame-budgeted jobs (10 ms a frame, 1,024-vertex chunks that upload only the range they wrote), and the two colliders sample their heights in 6 ms slices, swapping in when complete; the previous colliders stay in place meanwhile, and a new crater that carves nothing new is a no-op. Measured in the running client on a season-end crater that carved fresh ground (node 17.75 m -> 5.74 m): 20 surface slices of 6-10 ms, collider fills of at most 4 ms, no long task over 28 ms and no frame gap over 35 ms (it was 202 ms before slicing). The transition ring and the coarse band follow the same offset, so a crater wider than the play disc no longer leaves a 12 m cliff at the 620 m rim: the ring moves in place from cached heights instead of being rebuilt (150 ms), and its inner row matches the disc's rim within 3 cm. Ground meshes carry a 64 m margin on their bounding sphere so an update never rescans 600k vertices to recompute it. Terrain edits are also replayed on reconnect: after WELCOME the client requests the play disc's edits once (message 32, `editsRadiusM`), because WELCOME carries the plant, not the ground it was settled into; a reload now comes back with the crater in place, pinned by replaying the same records twice in `planetSurface.test.ts`. Server node heights keep their settled frame (`nodeWorldY`), so a plant the server already lowered is not sunk twice. The separate crater bowl mesh, its material and the soil shader's rim discard are gone: there is one ground again. `craterField.ts` keeps the newest eight records so a long session cannot grow the drop loop. Tests: `crater.test.ts` (9), `terrain.test.ts` (16, incl. rolled crater and floor clamp), `plantWorld.test.ts` (settle and root gate), `craterField.test.ts` (3), `deformedSurface.test.ts` (4), `groundCollider.test.ts` (3), `planetSurface.test.ts` (the lowered disc and ring sit on the same heights their queries return, a replay is idempotent, and small chunks land on the same surface as one pass), `terrainPersistence.test.ts`. Also verified in the running client: after a full reload the replayed crater put the disc, ring, queries and both colliders back on the carved surface (ring inner row within 3 cm, play corners within 1.6e-5 m, band 491 m below inside the disc).
- **Seed archetypes, a spawn scene and paid ground (2026-11-27):** Play no longer
  connects straight into the old plant. It opens a full-screen `SpawnScene` with
  four archetypes, their multipliers, a free wild spawn, four named areas, an
  exact-coordinate form and the current spore balance. `GET /spawn/options`
  serves the cards, prices, bounds and starting balance; `HELLO` and `RESPAWN`
  carry the selection, and the server rechecks the archetype, bounds, plant
  spacing, terrain and price before it creates anything. It creates the plant
  first and charges through the existing spore path, so a failed creation never
  costs the player, and a reconnect or reclaim charges nothing. Old clients that
  send no selection still get the free random spawn. Archetypes are config
  multipliers applied through `Plant` traits (`growthSpeed`, water and mineral
  capacity, photosynthesis, upkeep and mutation bias), persisted in a
  backward-compatible plant snapshot and shown in Inspect. Tests:
  `apps/server/src/ops/spawnConfig.test.ts`, the spawn block in
  `apps/server/src/main.socket.test.ts`, shared geodetic and spawn-resolver
  suites, and the client spawn-scene model tests. Live: the four cards, map and
  free confirm at 120 spores; a free spawn entered the world at
  `89.6678° N, 179.0349° W · 2 m`.
- **Earth-style coordinates on the 100 km planet (2026-11-27):** the shared
  `packages/shared/src/world/geodetic.ts` converts spherical latitude, longitude
  and altitude to and from the pole-local metres the simulation already uses.
  Latitude is [-90, 90], longitude [-180, 180], the planet's own radius and
  curvature are the only scale, and a formatter writes
  `12.3456° N, 45.6789° E · 14 m`. The parser accepts decimal degrees and DMS;
  the play area is validated in the same local frame the server and client both
  use, and the HUD shows the live readout (the free spawn above read
  `89.6678° N, 179.0349° W · 2 m`). Named areas carry the same labels, and an
  exact spawn outside the 620 m survey is refused with a readable message
  instead of clamping. Tests: the shared geodetic suite (north pole,
  antimeridian, sub-millimetre round trip inside the play area, malformed input)
  and the spawn resolver's altitude/bounds cases.
- **One detailed ground, a 20 km horizon ring and a static globe (2026-11-27):**
  the camera-selected `ReliefChunkSet`, the 64/128/256 altitude levels and the
  old inner/outer/horizon pair are out of the render and physics paths. The
  play area is a single 620 m-radius disc at a fixed 2 m cell size, built once
  from the shared height field with analytic gradient normals, one
  `BufferGeometry` and one material; there is no chunk swap, skirt, per-camera
  rebuild or LOD boundary inside it. A 20 km transition ring joins the disc rim
  to the global field, and the far body is one static globe mesh built once for
  the horizon and orbit. Physics uses a single Rapier heightfield over the disc
  cells instead of a 1.2M-triangle trimesh. Older terrain/LOD tests were deleted
  with the code.
  At the 1152-wide dev panel it measured **60 fps, p50 16.7 ms, p95 16.8 ms** in
  rain over 180 frames, the same as dry. At a true 1919 x 1080 drawing buffer
  with the camera active it measured **39.6 fps, p50 25.1 ms, p95 43.4 ms**
  (CPU 4.6 ms, GPU 22.1 ms); the 1080p 60 fps target is **not met** on this
  Intel Iris Xe machine, and hiding every non-light scene object still capped
  at 55.2 fps, so the terrain is not the only cause. The rain frame and the top-down ground were checked in the running client. The disc uses the fixed 2 m
  fallback cell size; no LOD was introduced. The coarse globe's shader cuts out
  the polar cap under the ring, so the ground stays one continuous surface at
  ground level, at 1,200 m and at 43 km. The globe is visible in planet view too, so
  the whole planet appears without hiding the horizon first; the oblique and orbit views were checked in the running client. The visible 620 m
  detail boundary is a known limitation: the plan for a continuous
  view-dependent chain, sparse editable crust and planet-scale water/weather is
  [`docs/planet-scale.md`](./planet-scale.md), not built yet.
- **Root Sight is attached to the ground (2026-11-27):** the collar is appended
  into the cavity bowl's own lathe geometry and conformed to the terrain at the
  cut ring, so the wall and the surrounding soil are one assembly. The separate
  aperture-soil body and the skirt mesh are gone; the soil cut stays strictly
  inside the collar. A top-down check of the seed pit shows one rim and no sky ring; closing Root
  Sight returns the same surface. The aperture still updates at
  10 Hz, and no per-frame geometry is allocated.

- **Aim from behind (2026-11-25):** the gizmo carries the ground half of the
  aim, not only the shoot: a trail of footprints on the soil under the path, a
  marker ring on the surface over the bud, and a post between them that works
  both up (a bud in the air) and down (a bud under the soil). The trail never
  paints over the part it leaves, and the post is the depth the numeric line
  already states. `devAimGhost` reports all three.
- **Water in layers (2026-11-25):** water is two bodies, one above the other, and
  both are solved. The **surface** is a virtual-pipe shallow-water grid: every
  edge carries a flux with momentum, so the level does not freeze the moment it
  looks flat, and each edge is applied once to both cells, so a storm neither
  gains nor loses a drop. Hollows fill to 24 cm (a pool with a dark middle), the
  shoreline is the depth ramp, and the whole thing is one depth-tested mesh.
  Below it a second grid is a **confined cave aquifer** with its own bed and
  roof: rain percolates down into it, it runs its own hollows, and springs push
  water back up where the rock lets it, so a storm feeds a river under the ground
  and a pool on top of it at the same time. `environmentRenderer.waterLayers()`
  reports both volumes; a 42 s storm held 1 027 m³ on top and 297 m³ below.
- **Rain makes water (2026-11-25):** the surface field soaks slower than the rain
  falls (0.35 mm/s against 1.8 mm/s), so a shower actually builds standing water:
  it flows downhill, gathers in hollows and drains over the next minute or two.
  Pools can be 24 cm deep, the shoreline is the depth ramp itself (no hard
  discard), and rain streaks are half as long, thinner and dimmer. The sheet's
  **rim fade is asserted every frame** from the mesh's own placement
  (`uSheetCenter`, `uSheetFade` in `surfaceWaterMesh.ts`): it used to be written
  only at the end of a field `sync`, so a sync that returned early left both at
  zero and the sheet drew as a flat disc ending on a ruler-straight line. From
  the spawn camera - an eye about a metre off the ground - that disc covered the
  whole lower screen and the dry terrain past its rim read as a **brown band
  across the view**; measured live, `uSheetFade` was `(0, 0)` where it should have
  been `(0.8, 0.99) x extent`, and setting it removed the band without moving the
  camera.
- **A season ring is a record, so an empty season draws nothing.** The live
  server keeps a ring for the season in progress from the moment a plant is
  planted, so every fresh seed wore a pale 35 mm hoop around it - on screen a
  halo on the soil, not history. `ringLayout` drops a season with no growths, no
  damage events, no biomass lost and no nodes lost; a season that only took
  damage still draws, and the first drawn ring still starts at the plant's base
  radius. Measured live: a brand-new plant had two season-ring meshes before the
  change and none after.

- Monorepo, CI, config validator with the rarity ban, Docker image and compose
  stack, `/health` and `/ready`.
- **Title tree and frame time (2026-11-20):** the mature mascot is a tree now,
  not a stem with big leaves on it. Eight limbs leave the trunk at their own
  heights, each one an upward-bending arc carrying a cluster of three or four
  leaves at its end; half the limbs are drawn behind the trunk and half in front
  of it, which is what gives a flat drawing a near side and a far side. The
  leaves ride inside the limb's own group, so the bend moves them - the painters
  no longer place twenty-five crown leaves one at a time. The strain marks are
  bark, not stem green: the compression shadow and the creases down the inside of
  a bent trunk were drawn in `--pl-stem-dark`, and on wood that is exactly the
  green skeleton that used to show through when the tree was pulled over.

  Frame time, measured on the real page in a windowed browser at 1440x900 rather
  than guessed: 12-15 fps at rest before, 59.9 fps now (median frame 16.7 ms, p95
  16.9 ms), 58.5 fps while a drag is bending the tree, 59.9 fps with the camera
  pulled back to 0.55. Three things did it, and one of them was the whole cost:
  the day cycle rewrote ~30 custom properties on the menu root ten times a second
  for values that had not changed, and a custom property there invalidates the
  style of everything below it - measured at 12 ms of style recalculation per
  tick, half the CPU. They now go through `title/styleVars.ts`, which writes only
  a value that changed, and the sky clock is quantised to 1/512 of a day, so the
  palette moves when the sky visibly does. The parallax loop sleeps once the
  camera and the pointer have settled instead of running for as long as the title
  is mounted, and the star field stops twinkling while the stars are transparent.
  `renderFrame` also returns early while the entry screen is up: the 3D scene was
  being drawn every frame behind an opaque 2D world.
- **Spores, shop, collectible drops and a live pouch (2026-11-20):** the shop is
  a server-checked purchase again, not a disabled panel; the purse and pouch are
  on screen during play (spore chip and hotbar); and a death or swarm leaves a
  drop that can be seen, hovered and picked up for spores. Since 2026-11-23 the purse explains itself: every mutation that moves spores (purchase, use, award, drop) sends `LEDGER_ENTRY` (protocol v5) with the label, item, count, signed amount and committed balance, worded by one shared rule, and the inventory panel lists the last 14 newest first; a live use read `Used Starter Dung · +5 spores · 125 left` beside a chip at 125. The pointer pass from
  the day before gives the same world a hover tip that names the exact part, a
  deeper-node pick rule and optional leaf cursors. The detailed records are the
  "Drops, picking and the way out of the earth" and "Shop, spores and the pouch"
  sections below. The `player_state` restart copy landed on 2026-11-22 and every
  pouch and purse mutation is now a row-locked read-modify-write; the remaining
  T08A gap is trade, mail and listing; `items.json` owns the flags (ADR-082).
- One-command local start (`pnpm dev`) and a strict verify chain (`pnpm verify`).
- **T03P networking gate:** two tabs, one server, server-authoritative
  plant state over WebSocket + JSON at 20 Hz. WASD/arrows pan the camera.
  Server validates growth intents (energy, biomass, gene gates, bounds) and
  broadcasts `GROWTH_EVENT` on success.
- **C01 client foundation:** Vite 8 + Three.js r187 scene, orbit/zoom/pan
  camera (`OrbitControls`), WebSocket connection, responsive canvas, lighting
  and shadows. **Input abstraction** with named actions and producers
  (keyboard/mouse), bindings loaded from `/config/controls` (rebindable).
  **UI shell** with layered DOM overlay (hud/panel/menu/modal/toast/tooltip/debug),
  theme tokens as CSS variables, global text-scale (80–150%), toast notifications.
  **Quality controller** with hardware-tier detection and dynamic pixel-ratio
  scaling to hold target FPS. **Debug overlay** (`\`` key) shows fps, frame ms,
  triangles, draw calls, memory, network KB/s. **Pause on hidden tab**.
  Config served via `/config/render`, `/config/controls`, `/config/ui`.
- **The camera follows the ground instead of being pinned to it (2026-11-21):**
  `settlePlayerOnGround` used to write the pivot (head height, 1.6 m) onto
  `controls.target` on every frame. Two things came out of that: a pan downwards
  was undone on the next frame, and the framed subject sat a pivot height below
  the middle of the screen - a fresh seed sat near the bottom edge with no way to
  bring it up. The follow is a delta now: when the terrain under the player moves,
  the eye and the target move with it by the same amount and the view is
  unchanged, but a pan stays where the player put it. The target is floored at the
  ground under it, because a free pan can otherwise bury it and the eye with it
  (`clampEyeToGround` gives up when the target is under the soil - a black
  frame), with the Root Sight cutaway's floor as the one exception. Measured in
  game: a right-drag pan moved the target 20.877 -> 21.950 and it held at 21.964
  a second and a half later; the seed's framing puts it at 0.51 of the pane.
- **The pan reaches up and down (2026-11-25):** `OrbitControls` was built with
  `screenSpacePanning = false`, so a right-drag slid the rig along the ground
  plane and only ever moved it sideways or backwards; the eye's height never
  changed. That was right for the old ground-rigged camera, where a screen-plane
  pan tilted with the view, drove the eye into the terrain and the clamp stopped
  the drag. The free camera has no clamp, so the pan is screen-plane in free mode
  and ground-plane in the ground rig, re-asserted wherever `config/render.json` is
  applied. Measured by driving the controls' own pan 60 px vertically: the eye
  rises 0.310 m, against 0.000 m with ground-plane panning.
- **The camera stops on a slope instead of collapsing into the plant
  (2026-11-22):** a hard upward drag on a downslope used to shorten the spring
  arm under the orbit floor and then use the shorter arm to justify a lower
  horizon, one drag after another. Measured in the game with one gesture on a
  0.89 slope: the arm went from 3.10 m to 0.25 m with the eye 59.2° below the
  target. Two causes. The ceiling was a closed form per probe, and past
  horizontal that has two answers (the ray's horizontal is `r sin(polar)` and
  shrinks again after 90°), so on a slope it hopped between them and returned
  162.7° while the ray was already under the hill, and permissive angles are what
  shortened the arm into the plant. `player/cameraOrbit.ts` now walks up from the
  top of the orbit and stops at the first angle the ground blocks - one horizon
  per direction - so the arm is never asked to shorten. The same gesture on the
  0.89 slope holds 3.2 m with the eye at 35.1°, and 1.5 m with 37.0°, across
  three drags each. Eight azimuths around the plant at 3 m and at the 1.0 m floor:
  all 16 gestures settle on one pose, the arm never moves, the eye comes within
  5-6 cm of the soil on the low side (13-28° below the target), the seed stays in
  frame in every pose, and the ceiling matches a brute-force horizon to 0.3°.
- **A low camera can look up, and Space never recentres from above
  (2026-11-22):** two camera reports, both measured in the running game. Space
  kept the azimuth but `frameCameraOnPlant` answered a young plant with the
  automatic framing's `camera_young_elevation` (0.55), so a seedling was
  recentred 33° above itself over a screen of unbroken soil; the recenter
  elevation (0.27, ~15°) now applies to every recentre the player asks for - on
  a fresh seed 65.9° above at azimuth 63.4° became 15.7° with the azimuth
  unchanged and the target 0.00 m off the crown. Looking up near the ground had
  no room at all: the orbit target is the plant, 0.15 m over the soil, and the
  camera always looks *at* the target, so an eye below it was under the ground -
  the seed's framing sat 13.5° down with the orbit ceiling already reached, and
  dragging up only turned the view further into the soil. `player/cameraAim.ts`
  leans the view up without moving the eye or the target, by the smallest of the
  eye's gap below the head, the target-to-head room and `horizontal × tan(12°)`,
  and leaves an orbit that already looks up alone. The seed's view is level now
  (it was 19.3° down) and a camera taken down to the soil looks 12° up with the
  plant still in frame; the plant sits lower in the picture for it (0.51 -> 0.70
  of the pane height). Dragged again with real input at two zooms after the slope
  fix: at 3.2 m the seed sits at 0.72 of the pane with the horizon just above the
  middle, and at the 1.0 m floor at 0.80 with the seed filling the lower half - the cap stayed
  at 12°. Root Sight is exempt: the eye is under the soil on purpose there and
  the cavity is read from the aim the player set.
- **The Root Sight shell's clip uses its own mouth plane (2026-11-22):** the
  bowl is anchored on the lowest ground under its rim, but its clip uniforms
  still asked for the ground at the cavity's *centre* as the mouth plane. On a
  slope those are up to a metre apart, so the uphill lip and the wall under it
  counted as above the mouth outside the mouth and were discarded. The clip now
  reads the fitted mouth plane the geometry is drawn on (`fit.lowestGround`). At
  a slope cavity the clip radius is 0.229 m against a 0.225 m aperture with the
  shell at 0.22 m, so no part of the wall stands beside the hole; the bright
  lining still seen through the opening is the single-surface world showing its
  inside, which is D02's.
- **The palette is written per layer (2026-11-21):** the day cycle's custom
  properties used to go on `.pl-menu`, and a custom property reaches every
  descendant: a step invalidated ~1.8k elements and the browser repainted the
  whole title. The paint was the cost, not the recalculation - hiding the world
  layer took a step from 200-250 ms to 50 ms, and a style write measures 0.1 ms of
  script and about 12 ms of recalculation. The properties are now written on the
  layers that paint them: a new `.pl-menu__backdrop` element (the menu's old
  background, moved out so the menu itself carries no palette), each child of
  `.pl-menu__world` (scene, soil stage, plant, root plate), and the weather,
  screen and interface layers - resolved per write (`MainMenu.paletteHosts`), so
  layers created later are covered. The static recipes (`--pl-soil-face`,
  `--pl-soil-detail`) stay on `.pl-menu` and inherit, since they never change.
- **The cut face has its own, coarser clock (2026-11-21):** the soil's seventeen
  gradient layers are the expensive thing to repaint, and the eye cannot read a
  dark cut face moving by a few per cent. The palette is quantised twice - 128
  steps for the sky, 16 for the ground (`GROUND_STEPS`) - and `setPalette` takes
  the ground palette separately, so ninety per cent of sky steps never touch the
  soil.
- **The plant's rim light no longer restyles the tree every two seconds
  (2026-11-21):** `--pl-plant-rim-x` was written on the plant element every sky
  tick, rounded to quarter pixels - and the sun moves a quarter pixel between most
  ticks. That element is 921 SVG nodes with filters: one write measured 70-170 ms.
  It is whole pixels now, one step every twelve minutes of game time. Some other
  per-tick plant write remains (20 in an 8 s window), and a title tick still shows
  occasional 180-230 ms frames.
- **The title's palette steps are half as frequent (2026-11-21):** each step is a
  restyle of ~1.8k elements and measured a 150-250 ms frame; at 256 steps on a
  3600 s day that was a hitch every fourteen seconds, which is the stutter the
  title had. `SKY_STEPS` is 128, one every ~28 s, for a step far finer than the
  eye reads at dusk. Spreading the writes over frames was tried and reverted: the
  cost is per recalculation pass over the subtree, so twelve smaller passes cost
  twelve times as much (four steps took five seconds of 380-460 ms frames). That
  frequency change is the stopgap; the real fix was writing the palette on the
  layers instead of the menu - see "The palette is written per layer" above.
- **Camera (2026-11-19):** the orbit no longer stops at the player's own
  elevation. The polar limit used to be the horizon of the ground plane under the
  *player*, and on flat ground that is exactly horizontal — the eye could come
  level with the seed and not a centimetre lower.   It is now read from the ground
  the eye is orbiting *over*, at four points along the orbit ray (30%, 55%, 80%
  and 100% of it), so a hill under the middle of the ray counts as well as one
  under its end. The angle is solved by the scan in `solveGroundCeiling` now (see
  the slope entry above): the closed form this entry describes asked each probe
  for its own steepest angle and relied on the passes settling, but past
  horizontal that has two answers and on a slope it hopped between them - U05. It stops two and a half contact margins
  short of the dirt, which keeps the spring arm (`clampEyeToGround`) a no-op: it
  used to park exactly on the margin, so terrain noise set the arm going, and
  because the arm shortens the orbit radius the camera crept in towards the plant
  a little on every drag. The arm also gets its clearance right at the target
  end now — the player stands *on* the ground, so demanding 2 cm of air there made
  it give up before it started, and that is how the eye ended up inside a hill at
  the bottom of a drag — and bisects to the crossing instead of stepping in 30%
  jumps. Dragged with real mouse input at eight azimuths: at five of them the eye
  settles below the seed (up to 1.6 m below it) with the view tilted upwards, the
  other three stop at or above the seed on the uphill side; clearance to the
  ground under the eye never went below 0.14 m, and the eye held still to within
  0.002 m with no direction reversals while the drag was held.
- **The eye keeps its own place (2026-11-25):** the ground clamp has a reach
  again. Its spring arm shortens the orbit to the first ground crossing, which is
  right among the plants but at a wide framing the crossing is the world's curve
  hundreds of metres away, and the whole orbit collapsed onto the soil in one
  frame - the "looking up teleports me to ground level" report. An eye below
  its own ground is left exactly where it is, however wide the orbit: looking up
  from a burrow stays a burrow instead of being corrected to the surface. Past
  `GROUND_CLAMP_MAX_REACH_M` (800 m) the clamp does not run at all, and planet
  view and a Root Sight eye under the soil are exempt. The underground target
  floor is a burrow depth (12 m) below the target's own ground, and
  `cavity_escape_lift_mps` is 0, so looking up under the soil no longer floats
  the eye out.
- **Night and hidden tabs (2026-11-19):** the world no longer reads as a black
  screen in two situations. Night was the first: at `ambient_intensity_night`
  0.15, `sun_intensity_night` 0.15 and `exposure_night` 0.92 the young-plant
  framing - three metres out and 30° down, per `camera_young_elevation` - was a
  frame of unlit soil with a plant-shaped hole in it (light 0.5 at 19:15). The
  night floor became 0.28 ambient, 0.30 moonlight and exposure 1.0: dark, but the
  ground keeps its texture and the plant reads as a silhouette. The moon was
  raised to 0.6 afterwards, because 0.30 against 0.28 ambient made the two
  indistinguishable (`bug-inventory.md`, "Night moonlight, 0.6"). The second is a
  page that is *hidden*: `requestAnimationFrame` stops entirely for it, and the
  low-rate timer loop that draws instead was only ever started by a
  `visibilitychange` event - a page that loaded hidden (a preview pane, an
  occluded window) never got one, so nothing ever drew and the canvas stayed
  cleared. The loop now starts from the visibility state at boot, a resize paints
  once while hidden instead of leaving the cleared buffer, and a one-second
  watchdog draws a frame if the animation loop has stalled for half a second.
- **Title screen (2026-11-20, screen-space pass):** light, weather, pollen,
  fireflies and the vignette were still living inside the world, where each of the
  eight of them was a full-world surface - a 200vw by 230vh layer per effect, ten
  full-frame composites every frame. They now hang in a `pl-menu__screen` layer the
  size of the pane, set on the menu root so they still inherit the palette, and the
  world's painting is enclosed with `contain: paint`. The world itself came down
  from 260vw by 300vh to 200vw by 230vh (the smallest that still covers the pane at
  the wheel's 0.55 limit on a wide, a tall and a laptop window - checked
  arithmetically for 689x657, 1000x625, 1600x900 and 420x860), and the gaussian blur
  over the cloud shades is gone: a full-screen filter was the single most expensive
  thing being asked of the renderer each frame, and it was polishing an edge that is
  a 70% gradient falloff.
- **Title screen (2026-11-20, world and camera pass):** the title scene is no
  longer a picture the size of the window. The world is 260vw by 300vh with its
  horizon 160vh down, and the camera pans and zooms over it, so pulling back shows
  more sky, more ground and more of the tree instead of shrinking a framed
  composition into a box in the void. Every layer inside the world inherits the
  horizon from the world, which is why the ranges, the cut, the finds and the plant
  all still sit on one line. The sky is painted for the whole world above the line
  (deepening towards the top) with a 58vh weather band at the horizon for the sun,
  moon, stars and clouds; the ranges are drawn without `slice` so their ridges
  survive a wide box; the farthest range takes the colour of the air in front of it
  so three planes of night-green read as distance instead of one flat band. World
  layers that used to be placed against the bottom of the pane (foreground blades,
  bedrock, hearth, verge, finds) are anchored to the soil line instead. The world
  clips its own painting, so the foreground blur no longer leaks past the scene as
  dark smudges. Verified at zoom 1 and at 0.450 (the wheel's pulled-back limit) the
  world still covers the pane completely.
- **Title screen (2026-11-20, scene and growth pass):** the title is a place now,
  not a backdrop: a band of air where the ranges meet the sky, a hedge of blades
  closing the bottom of the frame, and fireflies that only come out when the scene
  is dark (they ride the same measured darkness as the cloud shadows and the
  hearth). Growth is the drawing filling out rather than one drawing scaled: leaves
  arrive one at a time in the order a shoot makes them (oldest front leaves, then
  the back pair, then the crown from the bottom up), the trunk's stroke widens from
  13 to 21 units with age, and the wood reaches 81% of the stem, so a grown plant is
  a trunk with a crown on it instead of a green stalk holding a canopy. The seed and
  sprout states are still the bottom of that range. The lag had two structural
  causes and both are gone: a four-function CSS filter on the whole plant (it
  re-rasterised fourteen gradient leaves and the root plate every frame the leaves
  moved) and full-screen `mix-blend-mode` passes on the cloud shadows and the
  hearth. Measured at 689x658 the scene ran at a 16.7ms median; larger panes could
  not be measured in this environment because frames do not run in a hidden tab.
- **Title screen (2026-11-20, one-plant pass):** the plant and its roots are one
  drawing again. The plate under the stem was laid at 51.25% of the art box while
  the shoot was 41.67%, so the same drawing units measured 23% bigger underground
  than above it: the taproot came out wider than the trunk it hangs from and the
  two halves read as two drawings stacked. Same width, same units, and the crown of
  the plate is the trunk's own bark, so the joint is invisible. The second root
  system is gone: the reaches that ran from the stem to each buried find were a
  fan crossing the plate, which read as a second plant buried beside the first - the
  rule that decides which find a stage reached is kept, nothing is drawn for it.
  The green stripe up the middle of the trunk and the bright rim on every leaf are
  gone (a highlight on a cut-out drawing reads as a sticker), and the trunk thickens
  once the plant is mature. Growth is no longer a sapling drawn larger: the ceiling
  is 1.35 instead of 0.6, the pane fit reserves the sky for the *grown* tree, and
  the last part of the range is wood - a wider trunk, not more height. The sway was
  the whole plant leaning 1.7x the motion function; it is 0.5 now, and the leaves
  flutter on their own `translate` animation so the foliage moves instead of the
  tree tilting. Watering or feeding plays a happy dance (shake plus fluttering
  leaves); four actions inside six seconds and the plant goes groggy - half-speed
  sway, a slow wander off upright, and a slack colour - until it sobers up. The
  chest's dark mouth is part of its open state now (it showed as a strip of soil
  between lid and body when shut) and the lid closes again after its beat. Clouds
  enter from the upwind edge instead of appearing mid-sky. The camera pulls back to
  0.55 and the world has a backdrop, so pulling back shows more of the place rather
  than a black border. Night is a deep blue room with a warm hearth on the soil, and
  the title scene's per-frame cost is down: the parallax writes nothing at rest, the
  mascot paints at 30 fps, and the moving layers are composited planes.
- **Title screen (2026-11-20, sky and camera pass):** the tree is twice the height
  it was and the plate below it grows with it. The taproot was 11 units wide with a
  taper exponent of 1.9 while the laterals were 4.2 at 0.85, so the centre of the
  plate was the thinnest root in it and the roots spreading out to the sides were
  the widest; it is 17 at 1.0 now, and root depth runs 0.74 to 1.04 across the care
  range, so the roots stop staying a seedling under a tree. The stem ends at y=-30
  (254 units of drawing against 190) and the art box carries 140 units of gutter
  each side, so a hard bend curls inside its own frame instead of being cut into a
  small rectangle; the pane fit reserves the sky for the *grown* tree
  (`PLANT_MAX_SCALE`) and caps the sky at two thirds of the pane, because a plant
  whose height does not enter the fit is a plant that grows through the top of it.
  The sky is a table now (`title/skyLayout.ts`): fourteen clouds in six families,
  each crossing in its own time, with the soil's shadows built from the same rows so
  the weather above and below is one event, and one size for both the sun and the
  moon. Two more ranges (mid, near) join the far hills for the parallax, and the
  wheel, `+`, `-` and `0` move a camera the world eases towards, scaled from the
  soil line up.
- **Title screen (2026-11-20, tree and underground pass):** the roots to the
  buried finds were a second root system. They were stroked paths in the ground
  layer while the roots under the plant are filled tapered shapes, so eight thin
  pale wires crossed the plate's fan and the soil read as two drawings stacked.
  `buildRoots` and `spineOutline` in `title/roots.ts` draw each reach as the plate's own shape - a
  closed ribbon that leaves heavy and arrives fine, with an ink copy one edge wider
  under it, feeders included - and it now starts where the plate is thickest
  instead of at the stem's foot in the middle of the fan, so it continues that fan
  rather than crossing it. The ribbon divides its sideways offset by the cut's own
  3.3:1 proportions (`RUN_ASPECT`), or every vertical root comes out as a fat
  horizontal slab; `roots.test.ts` checks the closed shape, the ink under the body
  and that the run arrives on the piece it reached. The base of the plate was
  painted with the *stem's* green for its first sixteen units and the shoot's own
  foot was a green rectangle on the soil line: both are bark now - `pl-root-bark`
  ramps dark bark into pale root - which is the colour a tree of this age has.
  The plant also became a tree by using the drawing it already had. The art's box
  is 224 units tall and the stem stopped at 84, so the top third of every plant was
  empty gutter that scaling could never reach. `STEM_TIP_Y` is 34, the crown moved
  up with it (seven canopy leaves instead of six, and larger), the trunk is wider
  with four limbs instead of two, and the stem's foot is bark. Same box, same soil
  line, a plant 38% taller - and the crown does not sit against the top of the pane,
  because the care ceiling stayed where it was. A tree's leaves are deeper than a
  sprout's too: `.is-tree` moves the two tender stops and nothing else.
  Pressing H hid the menu's opacity but not its controls. They set
  `pointer-events: auto` to stay clickable through the scene layer, and a child
  that opts back in ignores the parent's `none`, so the invisible Play button still
  started the game. `is-ui-hidden` turns the controls off and then takes them out
  of the tab order after the fade. The ground the parallax uncovers is now the same
  ground as the cut: pebbles, clumps and bedding planes live in `--pl-soil-detail`
  and both elements paint it, the grass lip is shared, the drag clamp went 90 ->
  140 px with the bleed and foreground overscan to match, and the sun and moon are
  one 11.6vmin disc. Clouds: the low bank in the bottom-right corner (the sausage)
  is gone, two shapes were added with a fourth high wisp, and the drift is 18% of a
  cloud's own width on each cloud's own duration instead of 2.2% over two minutes,
  which was a still sky with an animation in the file. The fern fossil is a fern
  now rather than an ammonite coil - eight pairs of swept pinnae with a dark print
  under the pale leaf - and the chest is wider, shut, and full of more than gold:
  coins, three cut stones, pearls, a crown and a ring that are not drawn at all
  until the lid lifts, because a shut lid that shows its gold is a picture of a
  chest. The lid lifts off the rim and tips back (620ms, ending at -27px / -13deg)
  instead of snapping 38 degrees and back like a clapperboard, and the open state
  does not depend on the animation: reduced motion gets the same chest, still.
- **Title screen (2026-11-20, generated roots):** the root plate under the
  seedling is generated now, and the hand-authored table it replaced is gone. The
  table was fourteen spines typed as literals; `buildRoots(seed)` in
  `title/roots.ts` grows the plate from a taproot and three laterals a side, each
  forking off its parent's own centre line, with hairs placed from each spine's
  geometry rather than typed as free paths, and every spine pushed through
  `fitToGrid` so an outline can never leave the 200 x 58 grid it is drawn in - the
  table had no such guarantee, and a widened root could poke out of the art's cut.
  The first generator pass was worse than the table and was replaced in turn: it
  mirrored the two sides, drew every fork from the parent's *base* width (which put
  a knob on the end of every lateral) and grew the plate by truncating each spine
  along its own curve. Truncation is the one that showed: a part-grown plate was a
  fringe of short stubs and a grown one was a ball of strings, because extension
  makes a root longer without making it thicker. Growth is a scale again - the same
  drawing, scaled about the soil line - and `rootDepth(points)` is the roots' share
  of the plant's own care scale, 0.85 to 1, so it can never outgrow the drawing that
  carries it. That property had looked inert all along: the plant's `> svg` rule
  already scales every child by the care scale and wins on specificity, and a second
  transform on the same element replaces it rather than adding to it. The plate is
  composed the way the deleted table was: the two sides are not mirror images (a
  plate of matched pairs is a bouquet, and that symmetry is what read as a tangle),
  the shallow laterals leave and arrive within a few degrees of level and get their
  droop from a bow on the chord's normal rather than from a steep arrival heading
  (which drew fronds), the taper exponent is below 1 so a long root keeps a body
  instead of thinning to a hair for its last third, and the buttresses are gone:
  they doubled the shallow laterals into a winged wedge under the trunk. It is drawn
  at 88% of the shoot's width instead of 71%, because a root plate reaches wider than
  the trunk. The strands that led nowhere are gone entirely (see below); the ground
  now holds the plate's own fan and the reaches to a find, nothing else.
  `roots.test.ts` was rewritten against the generator: every root starts inside
  another one, the taproot joins the stem at exactly the stem's width on the soil
  line, every spine tapers monotonically to a point, every spine sags off its own
  chord, nothing leaves the grid including the skew of an angled cap, the plate
  covers most of its grid and is not mirrored, and the roots' share of growth is
  monotonic and capped at the plant's own scale.
  A second review fixed two things that only showed at full care. Forks left their
  lateral at 0.8 of its length, where the lateral is thinner than the feeder coming
  off it, so the feeder's flat start showed either side of the root it came from:
  roots that looked sliced off. They leave at 0.36 and 0.62 now and are always
  narrower than the parent there, which `roots.test.ts` checks for every spine. And
  a reach to a buried find was one cable of constant width from the stem to the
  piece; each is three lengths of the same curve with falling weight plus three
  offshoots, so it thins as it travels and branches instead of being a long thick
  root. The strands under the plant that led nowhere were removed rather than tuned:
  stroked they read as wire beside the plate's filled roots, given weight they read
  as pale straps at low care (the plate is small then and they do not scale with
  it), and filled shapes in the plate's own outline still read as bands hanging off
  the foot. The plate already fills the near ground, so the ground now holds the
  plate's fan and the reaches to a find, nothing in between.
- **Title screen (2026-11-20, roots pass):** a review of the tree pass turned up
  one real duplicate and several leftovers. Root depth was written twice, in two
  modules, with two different formulas (1.7 against 2.6, one counting stages and
  one counting care points); it is one function in `title/roots.ts` now, and the
  plant reads it. The root-run path generator moved out of `title/treasures.ts` into
  `title/roots.ts` beside the rest of the root geometry, and a run's body is drawn
  in the plate's own pale instead of a separate colour, so the roots under the plant
  and the roots reaching a find are visibly the same system. The roots are a tree's
  roots now: two buttress spines leave the base at the soil line and spread before
  they dive, with hairs on them, since every other root left the stem below the
  surface and the base read as a cutting. The plate grows on both axes instead of
  being stretched vertically - `scaleY` made each root longer and thinner rather
  than bigger - with `overflow: visible` so a widened plate is not cut off at the
  sides, and the ceiling came down to 1.35 for the same reason. `roots.test.ts`
  grew the checks for the two (a buttress has to start below the line, or half its
  width is in the air). Three leftovers went with it: the leaf painter kept three
  parallel arrays keyed by index (one list of leaf parts now), the bud carried an
  extra element and a second ref just to hold its flick (folded into the anchor's
  own rotation), and the chest drew a rim strip the curved band already covered plus
  the lid's glow twice. The ground bleed and the stage now take their soil ramp from
  one `--pl-soil-face` custom property rather than two copies of the same gradient.
- **Title screen (2026-11-20, tree pass):** the leaves were coming off the tree
  when it bent, and the cause was one property. A leaf was rotated with a CSS
  `transform` and a `transform-origin` written in the art's own units - but the
  element also had `transform-box: view-box`, which measures the origin from the
  viewBox corner, and the viewBox starts at x = -40. Every leaf in the plant was
  therefore pivoting forty units to the left of its own stem attachment. Placement
  is an SVG transform attribute now (in user units, about the attachment) and the
  only thing moving a leaf is the CSS `translate` property, which no origin can
  skew, so a leaf's base lands on the bent spine and stays there. The hover tilt
  went with it: a CSS rotation there pivots on the drawing's corner too, so the
  hover highlight is a light change, not a movement. The mascot is a tree now, not
  a stalk: from the young-plant stage the bottom of the same spine is drawn again
  in bark, one width wider, with a flare at the soil and two branches off the
  upper stem (`bendArcSegment` in `title/plantBend.ts` returns any part of the
  bent arc, so the trunk and the stem are one curve and cannot drift apart), and
  at five care points a five-leaf crown appears at the top. Growth no longer stops
  at the last stage: the care count is unbounded, the stage table is only the art
  state, and the drawing keeps scaling - smoothly, with a soft ceiling so it stays
  in the scene - while the roots keep deepening to 2.6x. The cut also has ground
  either side of it now: the parallax slides the soil band, which used to take its
  own edge off the pane and show sky through the cut, so a wider copy of the same
  soil sits behind the stage and moves at 0.9 with it (`.pl-menu__ground-bleed`).
  Three finds were redrawn because detail had turned into noise at 80 px: the
  skeleton is a skull over two crossed bones with knuckled ends instead of a skull
  with a rib, the fossil is a coiled ammonite pressed into the slab instead of a
  fern whose fronds read as scratches, and the leg bone is one femur silhouette
  with two lobes at each end and a lit edge instead of a bar with corners.
- **Title screen (2026-11-20, polish pass):** the light rectangles in the sky
  behind every cloud were the cloud's own `clip-path`. Three passes removed
  shapes that had corners - a shade band, then a gradient path - and the box
  survived all of them, because the clip region is a shape the compositor blends
  as one: a rectangle the size of the SVG, visible wherever the cloud was thin.
  There is no clip now. The base is trimmed by geometry: a puff that would hang
  below the base line keeps its centre and has its radius shortened until its
  bottom sits on the line, and the numbers are rounded down so rounding cannot put
  it back under. `cloudArt.test.ts` pins it - no `clipPath`, no `mask`, no ellipse
  under its own viewBox, and at least three puffs of different widths forming the
  base. The sun and moon are the brightest things in the scene again: the sun is
  wider, with a tight white bloom on the rim under a wider corona, and the moon
  carries a cool two-stage drop shadow, so neither reads as the same value as the
  sky around it. The buried finds are drawn in more detail at the same size: the
  chest has planks, iron bands and rivets, a keyhole and a gem in the gold; the
  skull has a lit brow, cheek shadow, teeth and a crack; the fossil gains broken
  faces and chips; the crystal a third facet and sparkles; the ore a fourth nugget
  and rock planes; the bone a marrow groove; the worm segment shading; the
  mushroom gills. Water and feed no longer do the same thing: water falls as
  droplets and rings off the soil and pulses the leaves, feed scatters as specks
  of meal and swells the whole plant, and the two react different plant parts.
  Carrying a prop bobs and tilts it, lights the plant up while it is held over it
  (`.is-carry-target`), and the drop leaves particles in a dedicated layer; the
  carried clone also clears `box-shadow`, `outline` and `border-radius`, so a
  focus ring cannot ride along as a box. The plant grows at every action rather
  than per stage: the menu passes the running care count and `setGrowthStage`
  interpolates between the stage scales (and the root depth) with `Math.floor`
  choosing the art state. The grab cursor is no longer the default - the scene
  inherits the plain leaf arrow and only switches to the closed-leaf grab while
  it is being dragged or the plant is bending - and the plant's parts take the
  pointing leaf, because they can be dragged. The cut is one picture with the
  hills: the stage, the plant and the care props translate with
  `--pl-scene-drag-x` (0.9 / 1.1 / 1.1) horizontally, and the root-run layer moved
  into the world above the soil, below the menu, at 0.9 with a quieter stroke.
- **Title screen (2026-11-19, care pass):** the plant on the title screen now
  starts as a seed and grows. Three states share one drawing box, so they all stand
  on the same soil line: a seed half out of the soil (stage 0), a two-leaf sprout
  (stage 1), and the bending plant, which arrives small and fills out stage by
  stage. Care is not rationed any more - the once-a-day rule made a save depend on
  the calendar and turned the loop into a timer - so every watering or feeding is
  one step, stored as a single number in `localStorage['pl-title-care']`. A sprout
  reaches nothing; from the young-plant stage on, each step sends one root run out
  to the next buried find (`rootRunFor` in `title/rootGrowth.ts`), drawn as a pale
  root from the stem's foot and animated with its own dash offset, and the find is
  marked and announced. There are eight finds now, in two columns of four: an
  overlap bug came from placing pieces by width alone, because the ground is about
  three times wider than it is tall, so a 7.5% wide chest is 22% of the band's
  height and landed on the piece below. Positions are rows spaced further apart
  than a piece is tall, the art's size is capped in `vh` (10.8vh, about 20% of the
  band on any pane), and `treasures.test.ts` checks the boxes at three pane shapes.
  A prop can be dragged: carried to the plant it is given, put down anywhere else
  above ground it is wasted (with a caption saying so), and brought back to where
  it stood it is put back with nothing spent. A press that never travels is still a
  tap. The carried copy is a clone with its own class, so it no longer sat in a
  white button box, and a lost pointer capture removes it. The sun's wash is gated
  on the disc (`sunWashGate`): the palette's glow faded slower than the sun set, so
  for a few minutes every evening a screen-blended yellow wash covered the title
  with no sun in the sky. The wash is a 44vmax halo now, not a full-pane gradient.
  The default cursor is a pointer again - a green arrow with a midrib and a dark
  rim - because three attempts at a leaf-shaped arrow read as a seed or a pod; the
  leaf shapes stay for hover and grab. Bedrock lost four of its seven pebbles, its
  fine fourteen-point torn edge and its drop-shadow; the buried art lost the facets
  and cracks that turned into noise at 60-90 px.
- **Title screen (2026-11-19, evening pass):** the camera keeps its own line of
  sight. `frameCameraOnPlant` used to pick a fixed azimuth and elevation, so
  pressing space swung the view round to a scripted angle and the click read as a
  spin rather than a zoom; it now reuses the current eye-to-target direction (with
  a fallback for a brand-new camera) and only clamps the rise, and
  `focusCameraOnNode` keeps the player's current `riseRatio` inside its own limits
  instead of forcing ±0.3, so a double-click lifts the node into the middle of the
  screen without turning round to face the other way. The mascot bends to
  `MAX_BEND_DEG = 168`, and the canopy no longer comes apart while it does: each
  leaf turns only `0.55` of its stem's tangent (`LEAF_TURN_FOLLOW`), droops with the
  bend and is clamped to ±132°, and the whole-canopy sway is scaled by
  `1 - 0.72 * bendFraction`, which is what stopped the top leaves whipping out of
  the drawing at deep bends. The scene's near foreground and cloud shadows now read
  `--pl-scene-drag-x/y`, published only while a drag is held, so the whole picture
  moves under a held pointer and nothing moves when the pointer merely crosses it;
  a press inside `.pl-title-plant` never starts a scene drag, so bending the plant
  and dragging the hills cannot both happen. The sun gained limb darkening and a
  corona, the moon maria, the clouds a shaded base, and the soil a grass lip,
  bedding planes and six buried finds (`title/treasures.ts`: a chest, a worm, a
  skull, a fern fossil, gold ore and amber crystals, each tilted and clickable with
  its own reaction). The care loop stands beside the plant: a watering can and a bag
  of feed, once each per day, one stage per action for seven stages, persisted in
  `localStorage['pl-title-care']` and reset by date. A stage scales the drawing
  (`--pl-care-scale`), deepens the roots (`--pl-root-depth`) and grows two more
  leaves; each stage's roots reach one buried find, which is announced and marked
  `is-reached`. The growth gizmo's pick is 3D now: `pickGrowthAimNodePoint` rejects
  a hit when the drawn plant is nearer than the node's own sphere, and
  `branchAttachAnchor` clamps to the node's own drawn radius instead of 1.6 m, so
  the ring can no longer be parked on the parent a child root grew from. Node picks
  use each part's drawn position and its own size rather than a flat 0.35 m sphere
  on the server position. `ui/cursors.ts` adds leaf-shaped cursors (arrow, pointer,
  grab) applied through `html[data-pl-cursor='plant']`, with a **Leaf cursor**
  switch in Settings that remembers `localStorage['pl-cursor-theme']`. A follow-up
  pass removed the grey rectangle that sat behind every cloud: the shaded underside
  was a full-width path with a CSS mask, and the mask was not clipping it, so each
  cloud was drawn inside a visible box. The shade is a gradient fill now, spanning
  only the puffs that cross its own top edge (`cloudArt.test.ts` pins both). The cut
  in the soil gained the stone layer it was missing - a bedrock band from 46% of the
  ground with a torn top edge, bedding planes and pebbles - and the ore, crystal and
  fossil were moved into it, redrawn as a chunk with a gold seam, an amber pocket in
  rock and a frond in a broken slab, so they read as finds in stone rather than
  shapes on soil. The skull got a jaw, cheekbones and teeth; the watering can became
  a can with a raised spout and a rose; the feed sack got a tied paper top and a leaf
  label; the leaf cursors got a stem into the hot spot and a bright inner edge, and
  fall back to the system pointer under forced colours. On 2026-11-22 they also
  reached the scene: OrbitControls' inline `cursor: auto` on the canvas was
  clearing the themed rule, so only DOM panels showed a leaf; each leaf now ships
  as a PNG in front of its SVG because Chromium drops a refused cursor image
  without an error and silently shows the Windows arrow.
- **Title screen (2026-11-19):** the scene drags as one picture. The near
  foreground and the cloud shadows read the far layer's own offset (published as
  `--pl-scene-x/y`), so grass pans further than hills instead of standing still
  under a moving backdrop, and each hill layer carries a skirt of its own colour
  below the horizon so a vertical drag can no longer open a strip of sky between
  the hills and the soil. The sun and moon are sized in `vmin`, not `vw` behind a
  pixel ceiling: a px cap is what made the moon shrink when the browser was
  zoomed out, because the hills kept growing with the frame while the disc had
  stopped. The mascot bends to 120° (`MAX_BEND_DEG`) and says so: the stem is an arc
  (`title/plantBend.ts`), not two hinges, and its curvature is weighted towards the
  tip (`bend * t^1.2`) because a rooted stem is stiff where it enters the soil and
  gives above its middle — an even arc leaned from the base and read as a bent
  wire. Arc length is preserved by integrating along unit tangents; every leaf and
  node nub rides the arc at its own attachment, and the leaves droop a further 15°
  towards the ground. The strain is drawn: the stem thins 11 → 8.4 units, three
  creases cross it and a compression shadow runs down the inside of the curve, both
  fading in only near the limit, while the sunlit side brightens. The drawing's
  viewBox carries 40 units of empty gutter on each side of the 200 the art uses,
  because a canopy swung either way reaches past the art's own width and was being
  cut off square at the edge of the drawing; the plant's box is 1.4× the art to
  match, its footprint and height are unchanged, and the padded gutter takes no
  pointers so a press beside the plant still drags the scene.
  `title/plantSound.ts`
  synthesises a creak from the physical model rather than from taste. Each slip is
  a short excitation into a wooden body (four band-passed modes at 140-480 Hz, two
  short panel delays, the dry impulse mixed in, a quiet 3 kHz squeak edge), fired
  by the stick-slip generator of Farnell's *Designing Sound* door: a static
  threshold below which nothing slips at all, and a slip rate rising from ~1 Hz to 240 Hz with the pull. Since the slip
  rate is the creak's pitch, a faster pull creaks higher; a stem held still is
  jammed and silent; letting go answers with a falling amplitude-modulated groan,
  a tail of spreading slips and a wooden knock. A review cut the graph back: the
  continuous strain oscillator with its LFO and tremolo, the third panel tap, the
  690 Hz mode, the groan's noise tail, and the mutable force accumulator that was
  nudged on every pointer move all went — one `forceNow()` decay is read when a slip
  is scheduled. Scheduling is a single self-timing pump (35 ms, 120 ms lookahead on
  the audio clock) instead of an interval plus a guard. A **Sound** switch in
  Settings silences it for good: the preference is module-level
  (`localStorage['pl-plant-sound']`) with a registry of live instances, so it mutes
  every plant rather than the one it was switched from. `plantSound.test.ts` and
  `plantBend.test.ts` pin the arithmetic. The scene is warmer: a soft pool of sun-coloured light lies on the soil
  around the stem, ten pollen motes lift off the meadow, and the vignette is warm
  brown instead of black. The account popover's small print is a caption in its
  own flow now, so it can no longer sit behind the Create account button.
- **Title screen (2026-11-18):** a 2D cutout scene with four parallax layers
  that drag and follow the pointer, an interactive mascot plant above the
  logotype, a nickname box with generated defaults, Play / Settings / Shop, and
  an avatar in the top right for signing in. `H` hides the menu and leaves the
  scene. Sign-in and the "Plant a new seed" card open over the scene.
  `GET /world/time` serves the world clock to it, so the menu and the game share
  one hour. `apps/client/src/ui/MainMenu.ts` owns the DOM; `title/TitleScene.ts`,
  `title/TitlePlant.ts`, `title/parallax.ts`, `title/plantMotion.ts` and
  `title/plantName.ts` hold the behaviour. The old entry card is gone. The client now calls `/auth/signup`, `/auth/login` and
  `/auth/refresh`; until this it had no auth UI and never obtained an
  `accessToken`, so accounts were unreachable from the game even though the
  server supported them. An expired access token is refreshed before `HELLO`
  (the server answers a bad token with `AUTH_FAILED` rather than falling back to
  guest), and a refused refresh drops the dead session. Sign-in needs the
  Postgres-backed account service; without a database the form reports
  "Accounts are unavailable right now." Covered by
  `apps/client/src/ui/EntryFlowStateMachine.test.ts` and
  `apps/client/src/auth/authClient.test.ts`.
- **T00A onboarding:** dismissible three-line hint card and tooltips on the
  light / water / minerals readout, loaded from `/config/onboarding`.
- **Growth economy (2026-11-12):** roots capture water and minerals from the tile they occupy (`absorbResourcesFromTiles` + `ResourceWorld.takeFromTile`, so ambient supply is finite and actually debited); photosynthesis converts *light level* plus the plant's own stored water and minerals into energy, and is now the only income channel — it no longer creates structural biomass, so sprouting a radicle can never inflate the seed. Cotyledons count as photosynthetic organs. Respiration burns energy day and night (a lone ungerminated seed is the only exemption), water loss drops to `night_transpiration_multiplier` at night, and a plant only loses structural mass when it has no energy left. Growth after establishment additionally requires stored water/minerals. Storage capacity is derived from the plant's own biomass, never a global cap. Covered by `apps/server/src/ops/growthEconomy.test.ts` (establishment → capture → stem, no biomass from light, night drawdown).
- **T04 mutation (2026-11-14, partial):** data-driven mutations in `config/mutations.json` (45 definitions across colour, diet/metabolism, size, growth rate, unlocked node types and movement; three kinds of trigger), acquired on a completed growth event with configurable chance, weighted by adaptive pressure over eight growth categories, gated by tile light/moisture/minerals, weather and day/night. Maintenance drains energy, then biomass, and biomass stops at `upkeep_biomass_floor`: an unpaid bill stalls the plant but never sheds a mutation and never kills it, so the only way one leaves is the owner shedding it (biomass penalty, cooldown); pressure decays with a configured half-life A size mutation is **real tissue**, not a shader scale: it holds `m³` the mass and is drawn `m×` as wide from that mass, so shedding one leaves the plant over-built and it wilts back to its regular size over minutes (`oversize_decay` wilt rate), never in a single frame, while stored water, minerals and energy are hard-clamped to the smaller capacity. Mutations also have levels: the player spends stored energy and biomass and picks one card per level from that mutation's own effect pool (`MUTATION_LEVEL`), upkeep climbing with each level, with levels and chosen cards persisted in PLNT v4. `mutation_acquired`/`mutation_shed` fire on the event bus; PLNT snapshots are v2 (v1 still loads); protocol v2 adds `MUTATION_STATE`/`MUTATION_SHED`. The client shows the set, its upkeep and the pressure readout with a shed control. Appearance is data: `config/mutation_visuals.json` carries one style per mutation (organ family, pattern, tint and strength, variegation, glow, bark thickness and darkening, thorns) and the client paints from it. Every held mutation is composed into one look per organ family — foliage, woody, seed, bloom — plus a whole-plant look for the billboard tiers, so a plant shows a bark mutation on its trunk and a lamina mutation on its leaves at the same time instead of a single strongest signature. Tints multiply and clamp, variegation and darkening stack as `1 - product(1 - v)`, glow adds, and bark thickness and thorns have ceilings; levels amplify a style so a levelled mutation looks stronger. Geometry follows the name: `thickened_bark`-family styles thicken tubes, `mutation_spined_epidermis` draws real thorns, `mutation_columnar_habit` and `mutation_drooping_fronds` bend growth direction before the gene clamp. The WebGL SDF fallback still paints one organism and maps the composed foliage look onto its three mutation uniforms. Record: `docs/tasks/T04.md`. A dev-only **mutation gallery** (`dev_mutation_gallery`, Plant → Mutation Gallery in the Dev Panel) builds one plant per mutation on an eight-column grid in front of the asking player, ten metres apart. Each showcase plant is granted its mutation *first* and then grown to a mature 20–34 node body — roots, a five-internode column, leaves, branches, and the organs that mutation talks about (a `trunk` or `culm` column for those unlocks, thorns for `mutation_spined_epidermis`, a rhizome with tuber and stolon, pneumatophores, blooms) — and its tissue is filled to the mutated quota, so a size mutation stands in the row at full size instead of being outgrown. Any organ the growth rules refuse is reported back in `rejected` rather than silently thinning the plant. Rival plants carry a name tag above the canopy with the mutation they express.
- **Water as a medium (2026-11-16):** water is no longer only a surface you look *at*. `renderers/environment/underwater.ts` answers "how much water is over the eye?" from the water field's own surfaces (`waterSurfacesAt`), and the renderer applies the consequences: a fog that pulls in to metres and takes the water's colour, a dimmed sun (Beer–Lambert `exp(-depth · k)` on the beam), and a water shader that shades its **underside** as Snell's window — a bright, rippling opening straight overhead, dim self-reflection beyond ~48.6°. A damp ankle is still air: immersion starts at 6 cm over the eye. The sheets themselves end radially (`sheet_edge_fade`), because a square grid seen from a high camera drew the water as a square.
- **A planet-wide sea (2026-11-17):** the world has an ocean, not just local water. `renderers/environment/ocean.ts` builds one dome over the whole play area whose height is the planet's own curvature (`y = sea_level_m − r² / (2·planet_radius_m)`), so a single mesh covers every direction: no sheet edge, no LOD seam, and no reachable place without water. Its coastline is not authored — the terrain is drawn at the same radius, so a shore is wherever the ground rises through it — and it draws with the same water material in **ocean mode** (`uOceanMode`), where the shader measures the column down to the ground grid (pale shelves, dark basins) instead of a per-cell depth, skips the "water above the ground" discard that would delete it, and softens its last 25 cm at the shore instead of cutting a polygon edge. `sea_level_m` (6 m above the play area's tangent plane, so the 5.6–20.8 m plateau stays dry and the basins flood) and `ocean_enabled` live in `config/water.json`; the sea is appended to `waterSurfacesAt`, so a step into it is water over the eye rather than clear air. The first attempt was a sphere of `planet_radius + sea_level` with 80 rings — its polar cap is a chord, so 900 m out the water lay ~17 m *below* the terrain that should have been under it and the ground covered the sea everywhere; the analytic dome has no such sag. The dome reaches 150 km, past the geometric horizon at every altitude the eye reaches; the only fade left is its last 4 km (146–149.7 km), below the skyline, so the sea meets the sky instead of ending in cut geometry.

  The sea also carries its **own bed height field** (`buildHeightTexture`, 1 024² samples over ±6 km, so it holds the whole basin, the coast beyond the 600 m rim and the far field's islands). The water field's grids stop at 180 m and 560 m, which left the shore players actually look at with no depth sample at all, so every fragment there fell back to one constant column and the whole ocean shaded as a single flat grey band. With the bed, the shader has a shallow-to-deep gradient all the way out — and above 25 km the **orbital shell** paints the sea from **one 384² relief field** over the whole face (0.1–100 km, inverse-square texel warp so the play area gets ~64 m texels), not from the fine bed: a second, finer mask meeting the coarse one in the middle drew its square edge as a straight coast at 25–60 km, so the near mask was deleted and the shell compares the single field to the sea level with one `smoothstep`. The far field is the only relief in that field, so the archipelago's outer shore fades radially at 4.2–5.6 km and stays round; orbit is an ocean world with one island cluster. Its **sun glint** is a tight lobe (220th power), because a 28th-power lobe on a smooth orbital disc lit the whole sea and read as a pale wash rather than a sun path. Its **wave field** is three octaves in ocean mode (`seaNormal`: a long swell, a wind chop, a fine ripple) whose slope is carried into the sky reflection, so the surface bands like moving water and the sun writes a path, not a disc (`sea_wave_strength` 1.5, `sea_wave_scale_m` 5.5, a 96-power highlight); a **foam line** sits wherever the water is shallower than `sea_foam_width_m` (0.9 m), which is what ties the sea's edge to the ground rather than to the dome's outline. The sea's material is transparent and **`depthWrite` is false** (`TRANSPARENT` single layer, side chosen from where the eye is), so the ocean can never occlude the rain, the plant or the bed under it; rain streaks draw over it. The open sea's alpha is 1.0, not the puddle sheet's 0.34: at any partial alpha the bare brown body showed through the water as a 6.4 km square of mud whose coast was the bed grid's edge, and the sea's own deep colour never reached the screen. Its body colour is the `water_deep` role darkened 0.62 (the ramp is tuned for a film over soil; open water absorbs its light) and the same darkened role feeds the shell, so the dome and the shell meet as one body. The bed carries a **mip chain** (`LinearMipmapLinear`, 4× anisotropy): at a kilometre one 11.7 m texel is under a pixel, and without mips the far waterline drew the bed's texels as brush-like streaks instead of the coast. The one-metre `streaks` and `riffle` bands are faded by their own `fwidth` footprint, because unfiltered they aliased into the evenly spaced dashes that read as a broken surface out to the horizon, and the shoreline band grows from one pixel to six metres between 1.2 and 4 km, which softens the stair-step without eating the shallows. The orbital face reads the same mask through a **sqrt warp** (the texels are spent on the island cluster at the pole) whose slope is finite: the infinite slope at x = 0 made the derivative pick the coarsest mip on the meridian through the pole, and that drew a hairline down the planet. Inside 250 m of the pole a linear ramp continues the same slope, and the ramp is a fraction of a pixel from orbit. The face also carries a **slow basin noise** on the sea's depth before the shallow/deep mix, because at 300 km one flat deep colour read as a painted sphere rather than as water. Every frame the ocean's `uTime`, `uSunDir`, `uSunColor` and `uSkyColor` are copied from the live sky, so the sea moves and its distance haze takes the horizon's colour instead of a static noon (it used to turn olive at 1–4 km while the sky was pale); the wave field's normal fades out over 2–10 km, because its metre-scale grid aliased into concentric rings at altitude.
- **Water as environment (2026-11-15):** water is no longer a Root Sight ornament and it is not fitted to anything. Two fields, both from the simulation:
  - **Rain puddles.** Rain adds depth to a shallow-water sheet; the mass-conserving solver in `packages/shared/src/world/surfaceWater.ts` runs it downhill into hollows, where it soaks in and evaporates. Puddles therefore appear on the ground whether or not Root Sight is open.
  - **The water table.** `ResourceWorld.getWaterTableHeightAt` reads the per-tile groundwater the server already simulates (saturation puts the table at the *regional* ground level — the undug terrain averaged over `groundwater_table_smoothing_m` — and an empty cell sits `groundwater_table_depth_m` below it), so the level rises with rain, falls as roots drink, refills from wet neighbours, and low ground pools instead of every tile tracking its own bumps. Measuring against the regional level is what keeps a dug tunnel from acting as a drain: the table stays put and the hole fills. Its height field is streamed in `RESOURCE_UPDATE.waterTable` (48 × 2 m cells, twice a second) and drawn as one continuous mesh: nearby water connects, and terrain—not a fitted disc—hides it where it is underground. The Root Sight pit is the hole through which that same surface is seen from below. That hole is cut in both faces of the double-sided soil skin: a front-face-only cut left the earth a closed ceiling from underneath, so the cavity could be seen from outside and from above but not from inside the ground. The earthen lip stays a surface effect and fades out with the eye under the soil, which is what the old front-face gate was really there for.
  - **Depth and wet ground.** Both surfaces carry their water column in an `aWater` attribute and shade it with Beer–Lambert absorption (`water_absorption_per_m`), so a deep body is dark and a shallow film is clear, while Fresnel reflection still makes a pool a sheet of sky at a glancing angle — deep water brightens where it reflects. The soil under and around standing water is stained darker by a damp layer that follows the puddle field, spreads `wet_ground_halo_cells` past the edge and fades at `wet_ground_dry_per_s` after the water soaks away, using the soil shader's own wet colour; that layer skips its spread and per-vertex writes entirely while the ground is dry. Underground, the soil shader samples the same table as a small height ramp and darkens everything below the waterline (plus a metre-scale capillary band above it), so the walls and floor of a pit or tunnel that holds water look soaked — the surface stain layer never reaches down there.
  - **The river.** *(History: the ribbon below was deleted with the sheet pipeline
    on 2026-11-25; the surveyed channel and its carved banks are still the
    server's soil, and standing water now fills that bed from the solve.)* The
    route is surveyed from the terrain, not authored: `packages/shared/src/world/terrainField.ts` rasterises the relief over the river corridor, fills closed hollows with priority-flood, points every cell at its downstream neighbour and accumulates the flow each one receives (D8). The longest-fed chain through the play area becomes the channel, so the river runs down the valleys and the fall line the hills define. The channel itself is carved into the shared ground field — a bed bowl under a monotone water line plus sloping shoulders (`river_bank_slope`, `river_bank_apron_m`), clamped by the natural ground so the river only ever cuts — and both client and server call that same function, so the drawn bank is the server's soil. The stream is one ribbon strung along the surveyed line, level across the channel, narrower than the bed so the banks cut its shoreline, with channel-local coordinates (`aFlowUV`) driving downstream ripples and streaks (`river_flow_speed_mps`). Puddles and the water table are clipped out of the channel per fragment by a baked route mask (`river_clip_margin_m`), because three translucent surfaces in one place stack their opacity. The water table mesh is clamped under the ground it stands in: it is a subsurface surface, and where it rises above the soil the rain sheet is what draws standing water. The client also clamps the streamed table to just under the drawn terrain (`EnvironmentRenderer.clampTableToTerrain`): the server's heights can stand metres above the local ground, which painted whole valleys as water and buried a sheet under the soil that flickered through from a bird's-eye view.
  - The surface tint is lifted towards a pale sky so overcast puddles do not read as dark stains, and the two surfaces never overlap: the rain sheet only draws where the table is still below the ground. The sheet also floats `surface_lift_m` above the ground it sampled (its grid is coarser than the drawn terrain, which is what caused shoreline z-fighting), water within `water_near_discard_m` of the camera is skipped so the near plane cannot smear it across the view, and the damp band above the table is `wet_band_above_table_m`. Every water surface also carries a clip-space depth bias (`water_depth_bias`): a film five centimetres above the soil is finer than the depth buffer can resolve a few hundred metres away, and a relative bias holds at any distance, which is what stopped the z-fighting from above. The puddle sheet stays a level film instead of pushing wet vertices up and dry ones down - that made every triangle between them a slope that poked through the soil as blue shards - and fragments with no water in them are discarded, while visibility uses hysteresis on the deepest cell rather than a volume hovering at a threshold. Tunables are in `config/water.json`; the retired sheet's renderer is gone, and what drew it is now `renderers/environment/surfaceWaterMesh.ts` and `waterMaterial.ts`, with the solver in `surfaceWaterField.ts` and `surfaceWater.test.ts`. Rival plant name tags are drawn at 1024 px with mipmaps and anisotropic filtering so they stay sharp; long names are truncated instead of shrinking. The three water colours (`water_deep_color`, `water_shallow_color`, `water_sky_color`) are `palette_role` entries naming `water_deep`, `water_body` and `water_shallow`, applied to every water material in one pass, so the rain sheet, the river, the water table and the underwater tint cannot drift apart from each other (W3).
- **P0 measurement and budget (2026-11-15):** `docs/archive/tasks/AL-01.md` and
  `docs/archive/tasks/AL-03.md`. A six-pose benchmark (`config/dev.json`
  `benchmark_poses`, Dev Panel → Debug, `window.__plantLegacy.benchmark`)
  reports p50/p95/p99/max frame time plus real GPU time when
  `EXT_disjoint_timer_query_webgl2` exists. The quality controller now runs a
  measured-cost band — resolution, then draw distance, then tier — instead of
  comparing vsync-clamped fps with a target. Node positions streamed between
  ticks (uproot/tumble) interpolate over one tick and are pruned when a plant
  dies mid-tumble. The detail budget is raised
  and size-class aware: `camera_max_distance` 2000 m with ×2/×4 classes (a giant
  sees further), which every client reads, and `webgpu_max_plants` 20000, which
  only the WebGPU pass reads and that pass ships disabled. `per_client_entity_cap`
  1000 now caps `PLANT_SYNC_REQUEST`, range announcements and the STATE/KEYFRAME
  plant list, keeping the owner's own plant first; the separate entity-list path
  (`InterestManager.getEntitiesForClient`) still has no caller (DEF-11).
  `detailed_plant_budget` 256 remains **declared, not applied**: it is read into
  `WorldConfig` and used nowhere. Live browser verification is still pending.
- **T01 growth & C02 plant renderer:** server-authoritative typed-node growth with canopy shading and resource competition through shared tiles (root-overlap damage and root attack were deleted by INV-TM-06; roots must be able to touch for symbiosis and grafting, see ADR-051). **C02 procedural plant renderer** renders plants as unified organic living bodies via Raymarched Signed Distance Fields (SDF) with polynomial smooth minimum (`smin`) primitive fusion, continuous 3D triplanar noise, vertex wind sway, Inigo Quilez ambient occlusion (AO), and local bounding volumes. Features botanical Murray's law allometric tapering (sturdy base trunk tapering into delicate twigs aloft), paper-thin elliptic lancet foliage (eliminating hockey-puck disc thickness), smooth branch collar fillets without joint lumpiness, and real-time 0.9s growth emergence animations for seed split, shoot elongation, and leaf unfurling. Full geometric bounding box frustum culling guarantees branches extending from bases behind the camera remain fully visible.




- **T00A:** tile resource model (light/moisture/minerals), onboarding hint card
  and tooltips.
- **T03 multiplayer world:** plants persist across disconnect (binary snapshot +
  event log in Postgres). Offline simulation tiers (Active/Near/Dormant) with
  catch-up integration. Interest management with spatial cells and entity caps.
  Event bus for decoupled game events. Tick-time window (`TickMetrics`:
  Active/Near/Dormant/total ms, over-budget ticks, peak Active share) served at
  `GET /metrics`, with `TICK_BUDGET_WARNING` consumed rather than dropped.
  **Reconnect window (5 min), PLANT_SYNC on join, PLANT_CREATED/PLANT_REMOVED
  broadcasts and PLANT_SYNC_REQUEST on tab visibility are implemented.
  Authenticated and anonymous reclaim restore the full node set, and
  `PLANT_REMOVED` fires only when the reconnect window expires or the plant
  actually dies.**
- **Versioned plant persistence (2026-11-09):** `serializePlant` uses a growable buffer with envelope (`PLNT` magic, u16 version, u32 length, u32 CRC32). `age` stored as float64. `event_log` column now persists `PlantEvent[]` per save. Periodic save loop has per-plant try/catch. 13 new tests cover round-trip (1/10/100/2000 nodes), UUID ids, corruption detection, fractional age.
- **T08C accounts and sessions:** sign-up, login, logout, token refresh;
  Argon2id password hashing (legacy bcrypt hashes still verify and are rehashed on
  next login); JWT access (15 min) + refresh (30 days) tokens with
  rotation; IP rate limits and account lockout after failed attempts; WebSocket
  auth via HELLO accessToken; plant ownerId = accountId for persistence.
  **Auth hardening (2026-11-09):** refresh token rotation inserts new session before revoking old; rate limiting uses atomic upsert with unique constraint (migration `004`); JWT secret required in production; lockout extends on failed attempts during lockout; pool errors logged not swallowed.
- **Abuse limits (2026-11-27):** connection admission now has a per-address socket cap (32; the excess socket gets `SERVER_FULL`, then close `1013`) and a hard `world.max_players_per_world` concurrent-player cap; a full world answers `SERVER_FULL`. Expensive replies have per-player cooldowns (full grid 5 s, plant sync 2 s, terrain region 2 s), state-changing messages share a 4/s burst-8 action bucket, and a connection's block list is capped at 512. `JWT_SECRET` must now be 32+ characters in `staging` and `production` (the fixed fallback is local/test only), and display-name changes are limited to 5 per account per minute. Tests cover the pure rules; `main.socket.test.ts` now drives real sockets for the 32/33 address boundary, all three reply cooldowns, the ninth action refusal and a temporary 10-player world cap. No browser pass was made.
- **Seeded deterministic RNG (2026-11-09):** `hash32`, `hash01`, `mulberry32` in `@plant-legacy/shared/math`. PlantMeshBuilder uses `hash01(nodeId, salt)` for leaf normals and branch curvature — deterministic appearance per node, no `Math.random()`.
- **T07 Weather & Day/Night (2026-11-23):** 5-state weather state machine (`clear`, `rain`, `thunderstorm_telegraph`, `thunderstorm_active`, `thunderstorm_aftermath`) now driven by a climate field rather than rolled probabilistically: `config/climate.json` feeds `packages/weather/src/climateField.ts`, which derives humidity and cloud from advected noise, adds orographic lift from the real height field, temperature from season, hour and altitude (2.6 °C per 400 m), and rare storms from a coarser noise; the state machine keeps the durations and the storm's three phases, with hysteresis (start 0.28, stop 0.14) and a 900 s storm cooldown. Over 30 simulated days with the corrected field: 23.8% wet, 2 storms, 7.1 min per state, snow 1.92% of the time — asserted to fall in the winter quarter and nowhere else, so the figure cannot silently vanish; a full live day reproduced its replay transition for transition (see the bugfix record §4b and §4c). Snow is live too: the world was driven to winter on 2026-11-23 and the server logged a 90 s snow spell at 0.1 °C, humidity 0.822, precipitation 0.400 (§4d). Day/night diurnal orbital cycle (1800s day, 0.66 day fraction, dynamic solar elevation and intensity), server tick integration modifying `ResourceWorld` moisture deposition and canopy light reception in real time, client `WEATHER_UPDATE` broadcast handling adjusting directional sun and ambient lighting dynamically. Fully driven by `config/weather.json` and `config/daynight.json`.
- **C03 precipitation in the world (2026-11-23):** the rain field is anchored to the world, not the camera. Each drop owns a position in a torus of `rain_box_width` and draws the copy nearest the eye (`renderers/environment/precipitationAnchor.ts`), so walking moves nothing and a drop that leaves the volume re-enters exactly one box away; measured on 4000 drops, a 3 m walk changed 310 of 8000 anchors, every change exactly one 60 m box. Snow is a six-armed crystal cut in the fragment shader. A landing throws an open-cone crown standing on the ground's own tangents and normal, double-sided, with twelve tongues of spray and a per-instance facing cull, and the whole splash pass hides while the eye is under the soil.
- **C03 Environment Rendering:** dynamic sky dome with zenith/horizon exponential gradient responding to diurnal time and weather condition; sun and moon celestial arcs in orbital opposition; atmospheric distance fog dynamically density-graded with horizon weather colors; lightweight instanced particle rain (1500 points, phone budget friendly, zero-cost when dry); thunderstorm lightning flashes with randomized multi-frame strobe and light spike; pre-storm sulfur telegraph cast and clearing aftermath; terrain ground mesh with dynamic soil moisture darkening and mineral tinting, refining and preserving the T02 Root Sight cutaway. Driven by `config/render.json`.
- **C03b environment realism (2026-11-19):** the sun and the moon are bodies, not
  glows. Each is a disc with an anti-aliased limb: the sun darkens towards a warm
  chromosphere at its edge and keeps its glare in the air around it, and the moon
  carries maria and craters sampled in a frame fixed to the disc, with a dusty limb
  and a highland rim. Both are drawn two degrees across, because at their true half
  a degree they still read as smudges at a 60° view. Cloud bands drift with a clock
  and layer at two scales, and the overcast thickens with the weather's own light
  multiplier, so a storm fills the ceiling instead of only tinting the sky. Rain
  drops are alpha-blended grey water tinted by the light they fall through - they
  were additive cyan, which is why they read as glowing strips - each a comet with
  a crisp head and a trail, gusting as it falls and thinning out with distance. The
  bolt is a jagged, branching channel of camera-facing ribbons (a thin core inside a
  narrow glow) that flickers over its short life and leaves a soft pool of light
  where it lands; it replaces four additive cylinders that read as a white
  rectangle. Strikes land somewhere in the storm cell around the target plant (five
  damage radii, squared towards it) instead of always on its root, so about two in
  five hurt the plant and the rest are weather in the field, and a strike's light
  dims with distance from the eye. `renderers/environment/skyDome.ts`,
  `rainSystem.ts`, `lightningBolt.ts`, `EnvironmentRenderer.ts`,
  `ops/damage/damagePipeline.ts`.
- **Patch geometry is patch-local (2026-11-21; one disc since 2026-11-27).** The
  play disc and soil slab store heights above the pole's tangent plane (curvature
  drop plus relief, under 30 m over the 620 m radius) and carry the body radius
  in their placement. Physics now uses one Rapier heightfield over the same
  shared field for the disc; the slab is not collided, because colliding the
  earth's own walls and underside would turn the underground into a closed box.
  Before the patch-local change every vertex stored the planet radius, so float32
  spent its whole 7.8 mm spacing on heights that vary by 26 m. The three terrain
  LOD keys that no renderer read are deleted. Tests: `planetSurface` and
  `planetSoilSlab`, 17/17.
- **Root Sight opens the hole its roots need (2026-11-21).** The mouth is sized from
  the roots' lateral spread (depth deepens the cavity but no longer widens the
  opening), and it is guaranteed to contain the padded bubbles it cuts, so the soil
  can no longer shut mid-growth when a thin new root's bubble fell just outside a
  mouth sized at an 18% margin. The cut's top is sampled on the ring at the mouth the
  hole will have, so a slope no longer keeps an uphill lid over the opening until the
  mouth catches up. Measured: aperture 1.99 m -> 0.82 m for the same 7-node plant;
  status stayed `open` through a seven-node growth burst (before: `bubbles: 0` and
  `progress: 0` on the growth frame).
- **Own-plant hover tip (2026-11-19):** resting the pointer on one of your parts
  names it and numbers it by growth order (`Root #1`, `Leaf #2`), then lists the
  plant's part total, how many growth options the server reports as available from
  that part, the part it is attached to and every part grown directly from it. The
  count is fetched on hover (`GROWTH_OPTIONS_REQUEST`, one ask per node per four
  seconds) and cached from every `GROWTH_OPTIONS_RESULT`, so the tip no longer
  promises "click to see what it can grow" on a part whose panel would answer that
  nothing can grow - it says so before the click. Names and counts come from
  `ui/PlantNodeInfo.ts` (pure, tested); the wording from `ui/PlantHoverTip.ts`.
- **C02b WebGPU renderer v1:** optional WebGPU path enabled from
  `config/render.json` when `navigator.gpu` is available, with automatic WebGL2
  fallback and device-loss recovery. Plants upload into GPU storage buffers;
  a compute pass performs per-plant frustum culling and distance-based 4-tier LOD
  with hysteresis and tier dwell time. Tiers 0/1 draw a merged tapered-tube mesh
  with leaf cards; in that build tiers 2–4 drew camera-facing billboards. The
  current path is one analytic ellipsoid for tiers 2 and 3, with no atlas (the
  L3 atlas and its baker were deleted 2026-11-24; see the reconciliation note
  below).
  Separate frame/plant/
  render buffers, WGSL shaders loaded through Vite `?raw`, sun direction, growth
  (the WebGPU ground pass still carves its Root Sight window with a hard discard;
  the WebGL ground below it now fades to a translucent bubble plus a soil dome),
  easing, and Root Sight highlight. Renders on a transparent overlay canvas
  while WebGL keeps drawing the C03 environment. Debug readback is exposed via
  `window.__plantLegacy.webgpuRenderer.readRenderData()`.
  **Root rendering:** simple mesh tubes with Murray's law tapering and
  gravitropic curvature — no SDF raymarching issues, no seed visual conflict.
  Roots are 8 radial segments (`mesh_root_radial_segments`); this line used to say
  4, configurable via `root_sides`, which no config file declared, so the client
  always fell back to its compiled default and the key did nothing. The builder
  clamps to at least 8 anyway, because fewer reads as a square prism once Root
  Sight reveals it.   **Mutation appearance (ADR-059):** every render tier paints from
  `config/mutation_visuals.json` composed per organ family. The WebGPU mesh pass
  reads one composed record per plant from a storage buffer, the Three.js mesh
  pass composes per organ in JS, the impostor bake paints with the same records,
  and the billboard tier paints the whole-plant record. The WebGL SDF fallback
  still draws one organism and maps the composed foliage look onto its three
  mutation uniforms. The packed per-node index survives only for the billboard
  tiers' legacy mask. **Planet
  occlusion:** the cull pass tests each plant against the planet body, so a
  plant behind the horizon or on the far side of the globe is not drawn. Plant
  depth is still separate from the WebGL environment depth (separate canvases),
  so local relief would not occlude a plant; nothing tall exists yet.
- **T02 Root Sight & Subterranean Visualization:** two-mode camera with subterranean elevation tilting (`maxPolarAngle = 177°`), organic root-envelope ground cutaways evaluated across all subterranean elements via multi-node `smin` with smooth edges and soil rim darkening, preserving natural botanical bark and root colors without neon tints. **It opens itself when a buried part starts growing** (`player/rootSightAutoOpen.ts`): choosing a root option or receiving a root growth event opens the view, and the cavity treats a part that has just started as soil-opening with a 25%-radius floor, so the ground gives way on the first frame of the root instead of after it has emerged. `R` still owns the mode — a hand-close stands until the next buried part starts — and `root_sight.auto_open_on_root_growth` turns the rule off. **Visibility follows the opening, in volume.** Above ground a root is drawn when it is inside the aperture *cylinder* — the soil is cut in plan view, so a root under the hole is exposed at any depth — and when the eye itself goes below the soil the surface test is replaced by an air window around the eye (`root_sight.eye_window_radius_m`), so a camera flown down into the pit still sees the roots instead of the inside of a dirt skin.
- **T01 Directed Growth & Gene Clamping:** silky-smooth growth direction drawing with exponential damping (`0.35` factor) and camera-facing plane projection. Legible HUD displays gene geotropism cone (`minY`/`maxY`), maximum reach boundary ring, glowing trajectory vector, directional arrowhead, concentric ghost bud preview, and floating real-time constraint badge. Immediate preview upon option click, with server-side `clampGrowthDirectionByGene` guaranteeing full botanical rule compliance.
  **The card quotes what the charge takes.** `growthChargeScale` (soil resistance × mutation growth-cost/speed) is read by both the menu and `tryGrow`, and the menu rounds energy up, so a card can no longer offer growth the server then refuses for energy. **Every child starts on its parent:** the mesh pass begins each tube at the server's `parentAttach*` point, so branches sit on the stem's drawn surface instead of hanging under it (`renderers/webgpu/nodeAttachment.test.ts`).
- **Camera Framing & Smooth Zoom:** clicking any player node smoothly recenters and frames the node at an appropriate zoom level; `-` and `+` keys smoothly zoom in and out with acceleration/damping; browser page zoom gestures (`Ctrl` + `+`/`-`/`0`/Wheel/pinch) are intercepted to protect UI layout.
- **T05 communication:** chat panel (`T`) with proximity and world tabs,
  data-driven emote wheel (`E`), and block/report on every chat message with a
  server-side context snapshot and rate limits. Record: `docs/archive/tasks/T05.md`.
- **T25 terrain:** one seeded field shared by client and server. The play area is
  one fixed 620 m-radius disc at 2 m cells, built once and collided by a single
  Rapier heightfield; the 20 km transition ring and the global globe are
  backdrop, with no camera-selected LOD. Per-plant capsule colliders and sparse 32×32 soil
  chunks (height delta, moisture, compaction, voids) persist in Postgres with
  protocol 32–34.
  Per-cell height deltas now feed the crater-deformed surface, so a tunnel or
  collapse moves the lit disc, its colliders and the water guard; a seedling
  tunnel's sink is sub-millimetre. Debris bodies and the dev collider overlay
  are pending.
  Full detail in `history.md`.
- **T06 damage, uproot and tumbling (2026-11-15):** one damage pipeline for
  weather, tools (accepted, no verb yet), scripted herbivore swarms and terrain
  collapse/landing impacts. Roots are not a source (ADR-051). Uproot has causes —
  sustained saturation, a storm gust scaled by exposed height, a collapse under
  the root plate, or accumulated structural damage — never a dice roll (ADR-052);
  damage is biomass loss (ADR-055). The body lifts, leans and tumbles on a
  deterministic rigid-body step, the server streams node positions, and an
  uprooted player can steer a slow crawl (`REROOT_INTENT`) onto moist soil inside
  the window to reroot. Failure means the uprooted drain starves the plant. Kill
  credit goes to the player with the most damage inside the window; destroyed
  parts drop fragments and deaths/swarms leave remains and dung as expiring world
  objects (ADR-056). Protocol 37–43, PLNT snapshots v3, T04's
  `movement.rerootSpeed` is consumed, and the Dev Panel has T06 buttons. The
  in-browser checklist is still outstanding, T02's substrate multiplier is 1.0,
  and drop pickup is now live (see "Drops, picking and the way out of the earth"
  below). Record: `docs/tasks/T06.md`.
- **Title art pass (2026-11-17):** every cloud had a straight line hanging under
  it. The "flat underside" was a rounded bar drawn under the puffs, so its bottom
  edge sat five pixels below the lowest puff and three pixels past it at each end,
  and the hard offset shadow underneath doubled it. The generator
  (`title/cloudArt.ts`, with `cloudArt.test.ts` pinning it) now cuts the
  silhouette with a clip path instead of drawing a band, shades the whole cloud
  with one crown-to-base ramp rather than one ramp per puff, lights only the
  crown, and keeps the viewBox tight to the underside so two clouds hang at the
  same distance below their own boxes. The cumulus was rebuilt with a base tier
  that shares a bottom line, because one wide puff thirty pixels below the rest
  read as a sausage bolted to the side of the tower. The hills became curved
  ridges with a sun-lit crest stroke instead of an even sawtooth, and the mascot
  is now seven generated leaves in three depths with midribs, side veins, a
  tender top leaf and a bud, rimmed on whichever edge faces the sky (it rimmed the
  underside of every left-leaning leaf before).
- **Title art pass, second cut (2026-11-17):** the clouds' undersides were
  level. Cutting the silhouette was right, but a level cut made every cloud end on
  the same ruler line, so the cut is now a shallow wave - contacts on the base line
  with soft lifts between them, amplitude scaled to the cloud - and it still cannot
  put anything below its own trough (`cloudArt.test.ts` pins both). The sun got a
  hot core and a three-ring halo instead of one flat disc, and the moon became a
  body: lit limb, dark far side, soft maria, all coloured from the palette. The
  ground is read as a cut slice now, not a brown box: a lit lip, a four-stop depth
  ramp, and soil closing over the stem. And the plant is one object across the soil
  line - the stem continues into the ground in bark, forks into a taproot and two
  uneven laterals, and those fork into tips with hairs, every strand drawn twice so
  a pale root sits in a contact shadow instead of on the dirt. Nothing is cast onto
  the ground: the stage is a cut slice and has no plane, so the contact shadow and
  the soil darkening under the plant were removed rather than softened. The roots
  were then rebuilt from numbers - tapered filled shapes rather than stroked lines,
  branches starting on their parent's centre line and painted under it, hairs
  computed on the strands so none of them float free - and `roots.test.ts` pins
  those properties instead of leaving them to the eye. `--pl-root-band`
  reserves the band the roots hang in, so the menu stack starts below them on every
  viewport measured (357, 530 px wide; 15-19 px clearance).
- **Input and layout pass (2026-11-17):** nothing binds F1–F12 and no bare
  modifier is a toggle, so the browser keeps its own keys: the metrics overlay,
  growth readout and tick readout are three switches in the dev panel's Debug tab
  and `debug_toggle` is unbound (`config/controls.json`, pinned by
  `keyPolicy.test.ts`). Under 560 px the inspect and inventory panels become one
  full-width sheet with a tab switch instead of two cramped columns, chat becomes
  a bottom sheet above the action bar and no longer opens itself for five
  seconds on a new message (the Chat button carries an unread badge instead), and
  the standalone top-left Settings corner button is gone — Settings lives in the
  pause menu. A first spawn now fits the camera to the plant once its first node
  arrives: the welcome pass can only use `camera_start_distance` (6 m, a
  seedling four pixels wide in front of a hillside) and a young plant is framed
  from `camera_young_elevation` so the eye is not left 0.24 m off the soil.
- **Death reporting (2026-11-15):** a loss names what did it. `PlantDeathRecord.killedBy` carries the damage source (`tool`, `weather`, `herbivore`, `terrain`), the store that ran dry (`thirst`, `minerals`, `no_energy`), or `uprooted` for a plant that bled out after being torn free; `PLANT_REMOVED` and the reconnect report forward it as `source`, and the loss screen reads "It was damaged past saving by another player's tool" instead of stopping at "damage". An ungerminated seed is also sheltered from weather damage: the storm's rate is absolute rather than scaled by size, so a one-biomass seed died in its first storm tick (covered by `damagePipeline.test.ts`), and a failed germination no longer destroys the seed (`germination_failure_kills_seed` is false), so a bad spot costs a sprout attempt, not the plant.
- **A death keeps you in the world (2026-11-23):** the death card's primary
  action is "Grow a new seed", and it is a request on the socket the player
  already has (`RESPAWN`, 49): the server creates the plant under the same owner,
  refuses while a live plant is still owned, broadcasts it to nearby players and
  answers with a normal `WELCOME`, so no reconnect, world rebuild or identity
  change happens. The card itself is a 520 px sheet with the death sentence, an
  ember rule and its own rows - cause, what did it, age, day, biomass and nodes at
  death, peaks, and mutations only if there were any - fed by the death record's
  own biomass and node count; it no longer prints the live panel's `Water 0 / 0`
  or a growth rate from the last second of life. The remains a death leaves in the
  world are a collapsed husk (root plate, arched dry stalk, curled leaves) resting
  on the soil and still, not the bone and turntable it used to be, and a drop's
  contact shadow lies in the ground's own plane instead of a flat disc at one
  angle. A plant carries the same kind of patch: one soft ellipse per plant, laid
  in the ground plane under its foot and sized to its spread, because the shadow
  map is too coarse to say where a stem meets the soil. The framing target is
  floored at the drawn surface, the framing now writes the pivot's height itself
  (the travel tween only carries it in plan, and the free rig has no other
  writer), and the eye is lifted until its arm to the plant clears the ground it
  crosses. Driven in the dev browser on 2026-11-23: a plant was killed with the
  dev action, the card read, "Grow a new seed" clicked on the same socket, and
  the new seed landed in frame (pivot 17.41 m on ground 17.34 m, eye 1.56 m
  clear); the husk, a seed's patch and three drops' shadows on a bank were looked
  at close up. Every shadow is seated on the drawn terrain mesh rather than the
  height field - the two differ by tens of centimetres on a bank, which is why a
  patch could look like it hovered - and a plant's patch counts only parts at or
  above the soil (a root tip used to drag it down the hill) and sizes itself from
  the plant's spread. A death leaves one body, not four: its remains lie on a
  golden-angle spiral around the spot, the first is the hand-long husk and the
  rest are smaller offcuts. See
  [`archive/tasks/bugfix-death-respawn.md`](./archive/tasks/bugfix-death-respawn.md).
- **HUD pass (ADR-067):** one vitals card (top right) holds biomass, energy,
  light, water and minerals with bars where a capacity exists, the single clock
  ("Season 1 · Day 3 · 11:44", season countdown in the sub-line) and a weather
  chip that turns amber for an approaching storm and pulses under a minute. The
  status card keeps the body only and says nothing when the plant is healthy; the
  old tick card is an operator readout switched from the dev panel, off by
  default and refused without server-granted dev tools. Grow mode gets an edge tint, a badge and a
  held-down Grow button instead of a line of text. A bottom action bar names
  Grow / Inventory / Chat / Emotes / Hints / Menu with key badges, Escape opens a
  pause menu (Resume, Settings, Controls, Leave to title), hints are contextual
  and once-per-session, and HUD type has a config floor (`ui.hud_font_small_px`,
  `ui.hud_font_secondary_px`) instead of bottoming out at 9.3px.
- **C04 HUD and panels (2026-11-15):** top-centre body-state panel shows health words when rooted (Healthy/Stressed/Withering/Dying) and the phase otherwise, with biomass and its derived rate, health against the uproot ceiling, mutation count and upkeep, and `Day N · clock` with the weather forecast. Damage pulses an edge vignette and writes one factual toast. While uprooted, a D-pad and WASD/arrow keys steer the camera-relative crawl. `I` opens Inspect on the left (body stats, mutations, per-node health) and Inventory on the right, with the world visible between. Settings has Settings/Controls tabs (text size, reduced motion, a key list that rebinds a key in place and resets to the config). The HUD also shows energy, water and minerals against capacity and node count, keeps mutation energy and biomass bills separate, and Inspect adds mutation kind, share bars, totals and growth-pressure bars. The death screen repeats the detailed stats and the toast stack is cleared. Growth parts start at their minimum radius and thicken with biomass; damage and drought recompute radius so tissue visibly thins, canopy is shed before roots, and unhealed stem damage decays after a delay. Text updates cap at 10 Hz. Server sends `structure` in STATE/KEYFRAME, structural damage with PLANT_DAMAGE and `dayNumber` with WEATHER_UPDATE. Pause → Recent activity lists the last 80 toasts with their times. The in-browser UI pass ran on 2026-11-22 (pause, Settings/Controls incl. rebinding, Inspect/Inventory, Hints, death stats, Recent activity); it fixed an id-derived inventory name, stale Settings chips, an unclickable death card and a retired empty hint box. Record: `docs/archive/tasks/C04.md`.
- Staging client on GitHub Pages, with the API served from the local compose
  stack through a tunnel.

### 2026-11-20 — the interface scales with the pane

- **The HUD shrinks instead of taking the pane (ADR-074).** Under 640px the vitals
  card went full width and under 560px the player panels became one full-width
  sheet — rules written for a phone, firing on every narrow pane. Measured in a
  531x653 pane the vitals card took 21% of it and the inventory 87%, so the world was
  visible only in the gaps. The whole overlay is now scaled by `--pl-ui-scale`
  (0.72..1, from `ui/uiScale.ts`) with CSS `zoom`, and the two rearrangements are
  gated on the finger layout instead. At 531x653: vitals 127x144 in the corner,
  status 158x37, action bar 333x33, two 216px panels, nothing outside the pane.
  At 1280x800 the scale is 1 and the layout is unchanged. The title screen carries
  the inverse zoom, because it already fits itself to the pane.
- **The scale is written on the first frame (ADR-075).** It was only written on
  resize, and the resize observer's first callback is a no-op, so a freshly loaded
  small pane stayed at full size until the window was nudged.

### 2026-11-20 — the title plant is a set of things to touch

- **The plant answers per part (ADR-072).** A leaf flicks about its own attachment
  and alternates direction leaf to leaf, the stem rocks the whole canopy, the bud
  nods and the roots flex; a double tap rattles everything; a drag from the top
  bends the stem along its arc and releasing springs it back through straight. A
  press is a tap until it moves, so the bud at the top of the drawing is tappable
  *and* is where a bend starts.
- **The plant notices, without becoming a control.** It leans up to 3.2 degrees
  toward a pointer over it, and a breeze passes every 9-21 seconds at most 2.4
  degrees. No colour change, no outline, no glow: it is a drawing, and the only
  thing a touch changes is the drawing's own motion.
- **The background drags (ADR-073).** It never had: `.pl-scene` inherited
  `pointer-events: none` from the world layer, so the handler could not fire, and
  `touch-action: pan-y` turned a horizontal touch drag into a page scroll.
- **The ground line answers to the plant (ADR-071 amendment).** A fixed share of the
  pane height put the mascot above the top of a short pane (measured: 21px above at
  1200x300). `horizonForPane` keeps the configured share while the plant fits,
  pushes the line down when it does not, and stops at the ground band; the media
  queries that held a second opinion are gone.
- **A small pane keeps the essentials.** Under 560px tall (or when the column cannot
  be placed without lifting it) the guest line and the H hint step aside, and the
  title, the name and the three buttons stay reachable. Measured at 1280x800,
  531x653, 1200x300 and 320x240: nothing outside the pane, plant included.

### 2026-11-19 — mutations keep their proportions, and the sky loses its halos

- **Mutation proportion (E13, ADR-070).** Growth length was the type's segment
  length times the product of every size mutation and level card, uncapped: two
  size mutations produced a side branch several times its own trunk. Both
  `max_size_multiplier` (2, in `mutations.json`) and `max_child_length_ratio`
  (1.6, in `growth.json`) are now config keys applied through
  `clampChildSegmentLength` in the shared geometry module, so a mutation makes a
  bigger plant instead of a dismembered one.
- **Sun and moon (bug report: "halo around it and looking blurry").** The disc
  faded over its own outer 40%, a `box-shadow` added a ring the size of its blur,
  and a 400%-wide `::before` painted a second ring on top of the sky — the moon
  the same at 320%. Both bodies are now a filled disc with one edge and no
  shadow, mask or blur pass, and the light they cast lives where light belongs:
  the horizon lobe now grades on `--pl-sun-glow` as well as the hour's bloom.
- **The menu fits the pane it is drawn in (E17, ADR-071).** The title column was
  laid out for a window: in a 900x420 pane Shop and Settings fell 18px below the
  bottom, and at 1200x300 the whole menu was outside it. `title/menuFit.ts` scales
  the column to clear the guest line and lifts what the scale floor cannot, so a
  short pane overlaps the menu with its own plant rather than losing the buttons.
  Verified across six pane sizes; 531x653 - this machine's in-app preview - fits
  at scale 1.
- **A growth is not re-priced while it runs (E16).** Target mass was re-quoted every
  tick from the live mutation scale, and a mutation rolls per growth, so a size
  mutation gained mid-flight finished the part heavier than quoted. The quote is
  stamped on the node's first growth tick and frozen.
- **The plant stopped disappearing mid-growth (E15).** A node id is the
  plant's tag plus the part name; the client deleted any node that did not carry
  its own tag, and its copy of the tag length was eight characters while the
  server minted sixteen (INV-GR-05). Every node failed that test, so the first
  growth event of a session pruned the whole mirror: the plant vanished, and Root
  Sight's cavity - whose mouth is sized from the roots in that mirror - emptied
  with it. Both came back when the next sync arrived, which is why it read as a
  stutter rather than a crash. One owner now, `packages/shared/src/growth/nodeId.ts`, imported
  by the server's `nodeName` and by both client readers.
- **Health reaches the scene (E14).** The inspect panel read health from
  `nodeHealthStatus`, but nothing painted the 3D plant from it: a part could be
  labelled Wilted and be drawn in the same green as a healthy one. `nodeHealthLook`
  now hangs off the *same* bands, `MeshPlantRenderer.materialFor` takes the band
  into its cache key, and a band change asks for one rebuild. Verified by
  `plantHealth.test.ts` (*dries a part in the same bands the panel reads*).
- **HUD measured, not eyeballed.** A harness (deleted afterwards) loaded the real
  app at 1280×800 and walked title → world → inventory → pause → settings,
  reporting geometry and every element whose content outgrew its box: no
  overflow at any of the five surfaces, vitals 192×201 with the weather line
  wrapping inside 167px, settings 670×198. Pause rows were the one real finding
  and went from 39px to 44px.

Covered by `pnpm verify` (1,178 tests on the day; the suite is larger now, and the
count that matters is the one `pnpm test` prints). The sun/moon change is CSS and
was not recorded in a picture: the preview tab cannot draw a page that runs a
render loop, so the removal is verified by reading the computed styles, not by a
picture.

### 2026-11-16 — Root Sight, gizmo, inventory, ledger

All of the below is covered by `pnpm verify` (lint, typecheck, config validator,
docs check, 287 server tests and 307 client tests on the day, not today). The
**visual** half is not: no browser pass was run in this change, so the rows in
`bug-inventory.md` that need eyes stay `[~]`.

- **Root Sight.** One `apertureVolume` (mouth, radius, top Y, floor Y) replaces
the unbounded XZ cylinder, the soil cut, the water clip and the plant occlusion
rule all read it, the rim edge is resolved by coverage, every ground patch
reports a cut, the buried-eye soil exemption is limited to the eye bubble, and
the two dead SDF cutaway uniforms are gone. The four sizing literals are config
keys and the absolute-Y ground test is `isBelowSoil`.
- **Growth gizmo.** `ringFrameFor` orients the ring on the part it leaves rather
  than the aim; "at surface" uses ground height and `planetUp()`; the ring hides
  on host occlusion while the marker does not; the overlay follows the
  renderer's size/DPR.
- **Inventory.** Item names, descriptions and the exact Use are sent with
  `INVENTORY_SYNC` and rendered; items with no implementation are disabled with
  a reason and a click returns `REJECT item_not_usable` instead of nothing.
- **Ledger.** Protocol version has one source (boot check against
  `PROTOCOL_VERSION`); `pnpm verify` includes `docs:check` and `verify:ci` adds
  the build; the ambient fade uses `1 − exp(−dt/τ)` with a config τ; the
  held mutations can be shed from the Inspect list (their only control);
  upkeep/thirst loss is broadcast as one batched
  `PLANT_DAMAGE` per plant per tick; `validateMovement` is deleted and `INPUT` is
  documented as an ack-only heartbeat; the planet-body draw range and shell
  visibility live in one helper.

Not done, and deliberately out of this pass: inventory persistence (still
in-memory, so a reconnect resets the pouch), real strata/volumetric terrain, and
a wade/swim camera.

### 2026-11-16 — browser pass

Run in Chromium against the dev stack. Evidence here is a written live check;
images are local-only, gitignored and are not cited. The clone carries the code,
tests and these records, not the images.

- **The ground was not being drawn at all**, and this was the "looks weird" part
  of Root Sight and everything else. A trailing comma in a GLSL call stopped the
  soil program from linking; the browser logged `useProgram: program not valid`
  every frame. Fixed, with a string-level regression test in
  `ground/shaderOverrides.test.ts`. Terrain, soil detail, water and the shore
  came back.
- **Root Sight** now opens a real pit: a soft rim, a dry bowl, and the
  roots hanging into it, with the seed sitting at the mouth. `R`
  closes and reopens it. Getting there fixed four separate faults: the aperture
  is floored at the seed's own width (R9); the orbit floor is half the mouth, so
  the eye can be brought over the hole and dived through it (R10, R22); the cavity's
  surface height was being computed with the planet radius added twice, which
  put the whole volume 18 m above the plant (R11); and the opening was lifted to
  the highest ground under the rim, burying the seed in a well on any slope
  (R12). The water that used to stand in the hole is gone too (R13). The bowl
  used to flare 6% wider than the cut one ring below the lip, and that flare had
  no soil behind it: it showed as a brown collar of dots and a crescent of shell
  around the mouth, which made the pit look like it sat below its own hole (R14).
  The flare is gone, the rim band is off, and a colour-coded pass now shows the
  bowl filling the aperture exactly, soil purple and water green around it
  and the same scene with a blue pit on red soil.
- **The pit looks like dug earth (R16-R17).** Its wall and floor are built from
  the *dry* soil colour (0.86 at the lip, 0.62 at the floor) with every shader
  term a shade around 1.0, so it reads as dirt instead of a black void; the grain
  is sampled in cylindrical coordinates (angle x mouth radius, world height) and
  no longer smears down the wall. The rim is flush with the cut and its ring is a
  circumscribed 96-gon, so the sawtooth of sky that used to run round the mouth
  at grazing angles is gone, and the bowl's lip is the same material as its wall, not a separate band,
  the wall so it reads as the lip's shadow rather than a pale line.
- **Growth gizmo.** The ring sits on the part, the arrow points along the aim and
  the ground marker follows the drawn soil; seen from the spawn camera it reads
  correctly. The three-angle and lateral-bud checks
  could not be driven: the preview tooling has no real drag, synthetic pointer
  events do not reach OrbitControls' pointer capture, and the dev panel has no
  "grow one lateral bud" action.
- **Inventory.** Opening `I` shows the pouch and each item's name, prose,
  generated use line and meta line. All six configured items are readable: the
  starting three (Starter Fertilizer, Starter Dung, Growth Essence) plus the
  three that have no other grant path, handed out from the dev panel's new
  Inventory section (`dev_grant_item`). The two seeds and the booster show their
  reason line and a disabled **Unavailable** state rather than a button that
  lies. The prose no longer repeats the "Use:" sentence now that
  the panel generates it.
- **The drawn plant got a second growth pass (2026-11-18).** Two things the
  junction fix exposed, plus one config drift.

  **Ring density follows the bend, not just the length.** A segment was sampled
  with a flat `ceil(length / 0.05)` clamped to 4–12, so a 12 cm internode got
  **four rings** and a strongly bent branch got the same four as a straight stem.
  Four rings cannot draw a flared neck: the radius rule finishes most of its
  necking inside the first quarter, which four evenly spaced rings render as
  three facets. `chainSampleCount(length, bend)` now takes the curve's second
  difference `|start - 2*control + end|` and solves `bend / (8 n²) ≤ tolerance`
  against `chain_sagitta_tol_m`, and `chainSampleFractions` warps the ring
  positions by the same exponent that shapes the radius, so they land where the
  silhouette changes. The floor is 6 rings, the ceiling 16.

  **The WebGPU pass read two keys nobody serves.** It drew tubes from
  `tube_ring_count` and roots from `root_sides`; neither is a key in
  `config/plant_renderer.json`, so the shipped pass silently used its compiled
  defaults (**8 sides**) while the file declared `mesh_tube_radial_segments: 12`
  and only the fallback Three.js path read it. Both paths now read the one key,
  roots have their own (`mesh_root_radial_segments`, 8), and the cost is stated:
  on a 16-node plant, 12 sides and the new rings take 1658 → 2022 vertices and
  2470 → 3118 triangles (+22%/+26%).

  Pinned by six new tests in `PlantMeshBuilder.test.ts` (bend raises the count,
  length raises it, the cap holds, a missing length or bend still answers, the
  sag stays inside the tolerance, the fractions are dense at the joint and exact
  at both ends, and an even spacing when the taper is a straight cone).
- **The UI answers the window instead of a phone's width (2026-11-18).** The
  title's hero was a flat 380px column and its mascot stopped at 232px, so on a
  2560 × 1440 monitor the menu was 15% of the screen — a mobile layout on a
  desktop. The hero is now `--pl-hero: clamp(380px, 30vw, 560px)`, the name box
  shares it, the mascot caps at 300px, and controls grow at `min-width: 1200px`.
  Measured in an iframe harness at seven widths: 390 → 360px (92%, unchanged),
  1280 → 384px (30%), 1440 → 432px, 1920 → 560px, 2560 → 560px (22%). The action
  bar's finger layout now asks `(hover: none) and (pointer: coarse)`, so a
  touchscreen laptop keeps its key badges. See ADR-069.

  Also corrected: `docs/tunables.md` had stale key counts for `dev`, `emotes`,
  `net_proto`, `root_sight` and `water`; every row now equals the number of keys
  its file declares (checked against the files, not by hand).
- **The 3D plant is drawn with the same junction rules as the title's roots
  (2026-11-18).** `jointStartRadius`, `segmentRadiusAt` and `socketInset` live in
  `packages/shared/src/growth/geometry.ts` and both renderers call them, with
  three new keys in `config/growth.json` (`joint_flare_ratio` 1.25,
  `segment_taper_exponent` 2.2, `socket_inset_ratio` 0.15) and three new values
  on `/config/growth`.

  **What the shipped builder actually drew, measured at growth 1 on a 12 cm
  internode:** a trunk-to-branch junction came out at **2.65x its own shank**
  with a **19.4 degree** half angle (0.0450 base / 0.0170 shank), stem-to-vine
  1.86x, stem-to-branch 1.53x, root-to-lateral 1.54x, radicle-to-root 1.50x, and
  a leaf or flower 1.00x. At growth 0 the same probes read 10.59x and above. The
  cause was four separate rules, each the 3D form of the title's flange bug: the
  branch base *was* the parent's radius, the taper was a straight line across the
  whole segment, the tube began 0.9 of the parent's radius out (on its surface,
  not inside it), and every segment's curve was built from its own chord so
  consecutive segments met at unrelated angles — a kink at every node, with
  `maxAngleDiscontinuityDeg` already measured and ignored.

  **What it draws now:** the same junctions read **1.25x and 2.0 degrees**, soft
  organs stay 1.00x, and the parent's radius is taken at the attach *fraction*
  rather than its base. On a chain that forks twice the worst drawn-tangent kink
  fell from **44.9 degrees to 5.0**, and a wide fork now turns by about half its
  fork angle instead of holding the parent's direction and hooking back — the
  first version of the tangent rule did hold it for a full 0.45 of the span, and
  a segment dump showed a branch that climbed its trunk and then doubled back,
  which is why the mix is scaled by alignment.

  **How it is held:** `measureDrawnPlant` gained `maxJointToShankRatio` and
  `maxTangentKinkDeg`, `packages/shared/src/growth/geometry.test.ts` pins the four
  rules (knuckle ratio, parent cap, no knuckle on a soft organ, exact endpoints,
  the neck finishing early, monotone taper, config clamping), and
  `PlantMeshBuilder.test.ts` pins the drawn plant (junction cap, soft organ,
  no joint met at the chord angle, a continuation within 3 degrees of its parent,
  a wide fork under 55% of its fork angle, config honoured over the default).
  A dead `addCurvedTube` — a second copy of the linear taper that nothing
  called — was deleted so the rule has one owner. See ADR-068.

  **Not verified visually.** WebGPU does not initialise in the preview browser
  and the fallback Three.js path needs WebGL, so these numbers come from the
  bundled builder itself and from tests, not from a live view of the shipped
  pass. A 2D silhouette drawn from the same segments was discarded as evidence:
  it closes each tube as its own shape, while the real pass stitches consecutive
  segments through shared rings, so it exaggerates joints into notches.
- **Rerooting.** The crawl settles after roughly 2-3 m on damp ground, so a
  long move is a series of uproots: driven through `dev_uproot_plant` plus
  `dev_reroot` east, the plant covered 117 m in 47 legs without losing nodes,
  and its Root Sight pit followed it. The joints travel with the
  body now: each node's attachment point on its parent is part of the rigid pose
  the crawl rewrites, on the server and in the uproot packets, so an uprooted
  plant no longer comes apart at its laterals (R15). Measured on a live crawl:
  joint gaps stay at 0.05 m (the radicle's seed offset) and 0.00 m for laterals,
  where they were 3.4 m before. The seed joint itself was a second fault: the SDF
  pass drew a seed's children from the seed's contact point rather than the stored
  attachment, so an uprooted plant lifted its seed and left the roots hanging in
  the air. The crawl still moves smoothly: the pose is eased
  toward each packet again, and each joint is carried as a fixed offset from its
  parent, so it is re-derived from the parent's drawn position every frame rather
  than snapped ahead of it (0.00 m joint error across a live crawl).
- **Water stays under the ground (R19).** In a band of zoom levels the rain film
  and the water table used to lie on top of hills: both follow the terrain field
  at about a metre per cell, while in the build that introduced this test the
  drawn ground was that fine only inside the 180 m detail patch, and outside it
  the ~8 m ring triangles could sit decimetres below the field. (That 180 m/560 m
  ground is historical: the guard now samples the current 2 m play disc out to
  620 m and the 20 km transition ring at 64 m, the ring's outer angular spacing.)
  The water shader now tests each fragment against **the ground that is actually
  drawn**, not against the field: the play disc's own grid near the player and
  the transition ring's coarser guard past its edge, taking the lower of the two.
  The old 110 m
  fade is gone, so a lake stays visible when the camera pulls back. How far above
  that ground each sheet may stand before it is thrown away is per surface: the
  table is a subsurface sheet and gets 2 cm, while the rain film and the river lie
  on the ground by design and get 35 cm (the tight value tore brown holes in
  puddles wider than a terrain cell). The river ribbon is also resampled twice per
  surveyed station, so it follows the carved bed between stations instead of
  cutting under it as disconnected patches.

  **The table's own branch of that test cannot fire, and no live check proves it.**
  `rebuildTableMesh` writes every vertex as `min(y, ground - drySinkM)`, so the
  table mesh always sits at least 0.6 m below the drawn ground; discarding water
  that stands above the ground is therefore unreachable for it. Forcing a table
  in dev (49 × 24 m cells, socket closed so the server's 48 × 2 m grid could not
  replace it) and a dev-patched copy raised 0.35 m above the terrain gave frames
  identical with the test on and off. The part of the
  test that does act is the film and river allowance, which trims sheet geometry
  standing above the drawn ground on a slope.
- **The Root Sight pit follows the scene light (R20).** The dug wall and floor are
  unlit geometry, which is what stopped them reading as a flat lit disc at noon
  and a black hole at night, but it also meant the pit kept its noon brightness
  at midnight and became the brightest thing on screen. The bowl shader now takes
  a `uBowlLight` multiplier written every frame from the sun (weighted by how
  high it stands), ambient and sky fill, as a fraction of the measured daylight
  reference: **1.0 at noon, 0.28 at night**, with a 0.2 floor so the pit stays
  readable as dirt in the dark rather than disappearing.
- **Root Sight no longer cuts water when it is shut.** The water's cavity clip
  ran whenever a cavity bowl existed rather than while the cavity was open, so
  with Root Sight closed a disc the size of the aperture was cut out of any lake
  beside the plant. The clip now follows `uRootSightProgress`: zero radius unless
  the opening is actually open.

Also in this pass: `net_proto.max_velocity_units_per_tick` was dropped (with the
cross-field rule that compared root growth speed against it). The rule was not
restored, it was replaced by documentation, because it had no meaning left: it
compared `growth.root_growth_speed` in metres per second with a per-tick
movement cap belonging to an avatar the server does not have. The remaining
bound is the key's own 0.1-10 range, and both growth-speed keys now say so in
their `notes` in `config/growth.json`.

## Not built yet

The rest of the economy: marketplace/mail/trade
(T14/T29/T45) and admin/compliance tooling. The shop, the
spore purse, world drops and drop pickup are built — see "Shop, spores and the
pouch" and "Drops, picking and the way out of the earth" below. C04's UI
checklist ran on 2026-11-22; its damage/uproot/reroot rows belong to T06.

**Touch is a second producer, not a second interface.** Orbit, pan, pinch zoom,
tap-to-select, the reroot pad, the action bar and every panel work on a finger
layout, and C09's remaining gaps are the long-press node menu, a PWA manifest and
real-device verification: the camera is OrbitControls' own touch handling, so no
touch producer exists in `@plant-legacy/input` and nothing has been tested on a
phone.

**Water you can get into.** The medium is modelled (see "Water as a medium"), but
nothing yet lets the eye reach it: river depth is 0.02–0.6 m and the rain sheet is
centimetres, so immersion needs burrowing, the underground water table or a dev
flood (W2). Caustics, god rays, foam and a swim/wade camera are the rest of the
plan's water slice. The earth still has no strata to cut through (A1): what it has
since 2026-11-28 is a closed body - surface, a 20 m wall round the play disc's
rim and a floor under it - so an eye inside it is inside earth rather than under
a skin, but the material between the surface and the floor is still drawn by one
soil shader on those faces, not solved as a volume.

**Inventory caveat.** The pouch and purse are **persisted for signed-in
accounts** (2026-11-22): `player_state` holds one row per account, `main.ts`
loads it before a HELLO, every pouch and purse mutation (purchase, item use,
slot swap, spore award, dev grant) reads and writes the row inside one lock, and
disconnect and shutdown save it. A buy → restart → reconnect check passed
against a temporary Postgres database, and two concurrent 80-spore purchases
against 120 spores left one success, one refusal and 40 spores after restart. It
is still **not the whole T08A contract**: trade, mail and listing do not exist
yet. Guests have no restart copy. Treat it
as a restart copy, not as the finished economy; details
in [`docs/tasks/T08A.md`](./tasks/T08A.md).

**Calamities are placed and survivable at the season boundary (2026-11-28).**
The season defaults to 90 days in `config/world.json`, and the boundary now runs
one *placed* event instead of a global wipe: `config/calamities.json` holds a
four-level threat table (minor / moderate / severe / catastrophic) with weight,
radius and damage, the event lands on a plant's neighbourhood, exposure falls off
linearly to a floor at the rim, and the damage is capped at a share of the
plant's own biomass so the worst roll wounds a seed instead of executing it.
Damage goes through the ordinary damage pipeline, so a survivor keeps its
seasons and a plant at the rim keeps everything. The zoned, repeated,
multi-hazard director is still direction only ([`calamities.md`](./calamities.md),
ADR-078): one event per season, no natural schedule between seasons, no
dev-panel aiming, and no burial of the dead yet.

**V5.4 extension program (approved 2026-11-09; mostly not built):** reactive fauna, material
simulation, volumetric terrain, parametric terrain features, streamed world
objects, ecological succession, and cloud-native orchestration. See
`DESIGN.md` Parts 11 and 16. T56 is in code: the authored arch is real 3D volume
(a signed-distance field meshed by surface nets, with an underside, an overhang
and bed colours), and since 2026-11-30 the crust under the player streams in
halo-welded chunks with real client Rapier trimesh colliders. Root Sight has one cavity
assembly: a bowl whose collar is conformed to the terrain at the cut ring. The
planet beyond that crust is still a heightfield skin; per-voxel materials,
persistence, LOD and deeper streaming are not built. See
[`tasks/T56.md`](./tasks/T56.md).

The C02b WebGPU renderer is a v1 slice with impostor baking, VRAM pooling, GPU
skinning, texture arrays, tier cross-fade, mutation signatures and a planet-body
occlusion test. It still does not share depth with the WebGL environment pass,
which no browser exposes across the two canvases.

The renderer interpolates node positions between ticks (`render/PlantInterpolation.ts`; the dormant-versus-online cue is still open, tracked as 2-B in [`improvement-plan.md`](./improvement-plan.md)). Interest management filters `GROWTH_EVENT` and `PLANT_CREATED` through the reverse cell index; `STATE` and `KEYFRAME` are bucketed once by cell and each player reads only its precomputed interest cells (`broadcastPlantStates` keeps the owner's own plant unconditionally), and their cadence is gated by `client_send_rate_hz` through `stepCadence` (`broadcastCadence.ts`). Binary protocol not on wire.

## Next

Per the audited priority order (ADR-023), amended by ADR-048 and **ADR-050**: T05
Communication, T04 Mutation and T06 damage, uproot and tumbling are implemented;
T06 still needs its in-browser checklist. **C04 is done (2026-11-22)**: health,
damage, reroot, Inspect/Inventory, Settings, death stats, the recent-activity log
and per-device key rebinding are in and passed the UI checklist; the death card
now also gets the whole screen to itself. **T08A** is partial: the `player_state` restart copy
persists an account's pouch and purse across a server restart and every pouch
mutation is row-locked; the duplication audit passed on 2026-11-22. Trade, mail
and listing are next, then the ADR-044 burial fix. AL-01 (benchmark, six fixed
poses, GPU timing, zero-alloc audit) and AL-03 (GPU-band quality controller,
replacing the CPU-fps-based `QualityController`) landed 2026-11-15 and are not
queued work. Shared depth between the WebGPU plant pass and the WebGL
environment pass is **deferred, not a C02b blocker**: ADR-041 gates it on
volumetric terrain (T56), the first geometry tall enough to occlude a plant.
Plant appearance is one analytic ellipsoid SDF for tiers 2 and 3; the L3 atlas
billboard and its baker were deleted on 2026-11-24 (see
[`partitioning-lod.md`](./partitioning-lod.md)). ADR-042's L3 atlas sentence is
historical.
Broadcast cadence now honours `client_send_rate_hz` and `weather_send_rate_hz`;
the per-plant event log is written and read back.
Interest filtering now covers growth events, plant creation,
`PLANT_SYNC`, `STATE` and `KEYFRAME` (INV-TM-10). Known gaps: a dormant plant's
in-flight growth completes without a `GROWTH_EVENT`, so observers see the old
shape until their next sync, and offline plants have no visual "dormant" cue
yet - they look identical to an online player's plant.

## Explicitly not promised

Dates beyond the gate weeks in DESIGN.md, features not in the plan, and any
outcome the players have not built themselves.

## Older passes: shelved

The 2026-11-14 reconciliation and the title, sky, weather, water and ground passes
from 2026-11-20 to 2026-11-26 are kept as evidence in
[`archive/what-works-now-2026-11.md`](./archive/what-works-now-2026-11.md). Nothing
there is current architecture; read it only when a decision needs its history.

## The earth has a body under the whole play area (2026-11-28)

**A metre under the soil, the world was sky.** An eye below the drawn ground saw
black sky with stars, a mauve strip of air at the horizon, and one brown band
across the bottom of the frame - which is what "the underground band" was. Two
things made it, and neither was the shader.

*The body was the wrong size.* `createSoilSlab` builds the walls and the floor
that give the surface thickness, and it was built to `min(180, patchRadiusM * 2)
- 4`: a 176 m square at the world's centre, a bounding radius of 125 m. The play
disc is 620 m, so a player past ±88 m stood **outside the earth body entirely** -
the reported pose was 570 m out - and past its rim there was nothing to be inside
of. It is now a disc of `terrain_radius - SOIL_SLAB_INSET_M` (616 m), because the
ground it fills is round and a square of that width would stand its corners 250 m
outside the rim; the wall follows the rim on 1 290 segments, the floor is a polar
grid, and the body is 19 k vertices. Measured `slabOptions`: `depthM 20`,
`discRadiusM 616`.

*It was 1.6 m thick.* `soil_depth_m` is the topsoil layer the strata and the
roots live in, and the body used to be exactly that - a sheet with a lid, so a
camera a couple of metres down was under the planet, looking at its own floor
from outside with the sky behind it. The body is now at least
`SOIL_BODY_MIN_DEPTH_M` (20 m): the deepest burrow the config allows (12 m) plus
headroom, and `getSoilBodyDepthM` raises the burrow clamp with it.

**And the ground was hidden while the eye was under it.** `EnvironmentRenderer`
set `visible = false` on every surface mesh when `eyeUnderSoil`, so a buried eye
had no surface above it at all - only the body's wall and the dome. The surface
stays drawn now: the soil shader already had the view from inside the earth (its
`uEyeUnderGround` branch) and the camera-centred near-side cut that drops the
pit-facing cap of a 0.45 m bubble round the eye, so the surface reads as the roof
and walls of the space the eye is in, and the roots stay visible through the cut.

Measured in the running client at the recorded buried pose (eye y 0.815, ground
1.763, so 0.95 m under): seven screen rays from centre to corners hit
`planet-play-disk` or `planet-soil-slab` at 1.29-216.6 m, and no ray reaches the
sky dome. Before, the band rows hit an unnamed sky dome at about 925 m and the
slab's far wall at 461-524 m. Eight metres down at the same spot, five rays hit
soil at 11.5-167 m; the roof is 1-2 m above the eye and the floor 20 m below it.
From (560, 12) - twelve metres over the play disc near its rim, looking out - the
ground runs to a clean horizon with no wall, step or slab edge in frame.

Checks: `pnpm verify` exit 0 (client 1 116, server 651, shared 283, weather 24),
`docs:check`, typecheck, biome. Frames: the buried pose at 21:00 and at noon, and
the rim from above. Known limits: at 1 m of burial the eye is in a space 1 m high,
so most of the frame is the underside of the surface close up and reads as flat
earth - the soil's grain and clods are there but there are no bedding planes to
see, because the material is still a shader on faces rather than a volume (A1),
and this pile of work does not attempt the SDF volume of D02/T56.


## The ground under the player is a body (2026-11-28)

**T56's payoff slice, taken before chunking because the underground view is what
was wrong.** The walkable ground is one value per column, so it has no underside
and no inside; every underground frame so far was a trick (a sky dome painted
brown, then a flat fill) and every one of them read as a band, because a solid
colour is not soil. The crust block under the player is real earth instead: a
signed-distance field - solid below `ground(x, z) - crust_skin_m`, above
`ground - crust_skin_m - crust_depth_m`, inside a `crust_extent_m` square, air
sampled round it - meshed by the same surface nets as the arch, so it has a top,
four walls, a floor and a bed fraction per vertex.

Three things make it safe to have next to the surface. Its top sits
`crust_skin_m` (0.35 m) under the drawn sheet and the builder refuses to go
shallower than half a cell plus a centimetre, because surface nets lands a face's
vertices within half a cell of the plane the field put there - the test asserts no
vertex gets closer, so the opaque sheet is always in front from above and the
surface view cannot change. The ground is sampled **once per column** and read
back for every sample above it (the aperture body's build was 95 ms of terrain
calls for 1 200 columns before the same cache made it 22 ms; the test pins the
call count to the column count). And its material is double-sided, because the eye
that needs this body is inside it.

**Historical; removed with the chunk streamer (2026-11-30).** `EnvironmentRenderer`
drew it while the eye was buried - the opposite of the arch's rule, which hides
surface scenery under the soil - and it was hidden only in planet view. It also
followed the eye: the old `crustNeedsRebuild` held the block until the eye drifted
a quarter of its width from the centre (7.5 m for the 30 m block) and the
renderer then rebuilt the same object's geometry where the eye was,
so a camera that flies does not leave its earth behind. The rebuild was measured
before it was put in a frame: 10.8 ms at the old 0.5 m cell, **6.3 ms at the
shipped 0.6 m** (6 826 vertices, 13 648 triangles), so the cell moved to 0.6 m and
following costs one frame's spare time every 7.5 m of travel. The mesher is the
cost, not the ground: 4 356 terrain samples take 1.3 ms, a constant-ground build
still takes 9.6 ms, so the column cache is not where the milliseconds are.

Measured in the running client at the spawn pose (`0, 18, 26`): `crust-volume`
with **14 216 vertices / 28 428 triangles**, bounding radius 22.2 m, centre
`(0, 12.7, 26)`, vertex colours present, material double-sided; the arch beside it
is unchanged at 1 628 vertices. Build cost is not timed: it runs once, during
world construction.

Checks: `pnpm verify` exit 0 (client 1 119, server 651, shared 290 - 7 of them
new for the crust field, mesh, column cache and the follow rule - weather 24),
`docs:check`, `config:validate`, `config:keys`, typecheck and biome. Known
limits: the block is 30 m across, so one frame's rebuild covers the eye and not
the ground between two teleports; it has no collision (physics is still the
heightfield); and it does not cut the Root Sight aperture - the bowl and the
sheet still own the opening.
