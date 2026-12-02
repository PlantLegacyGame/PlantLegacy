# Summer port, file by file

What every Summer script, scene and resource does, from its header. The parity inventory is [`summer-parity.md`](./summer-parity.md); this page answers the smaller question of what each file owns. Generated `.godot`/`.summer` folders and the config mirror are not listed.

## client (26 files)

### summer/client/

- `summer/client/camera_rig.gd` — The port's orbit camera, built to the browser rig's conventions.
- `summer/client/controls_store.gd` — Per-device key overrides on top of `config/controls.json`.
- `summer/client/game_hud.gd` — The local M1 HUD.
- `summer/client/growth_aim.gd` — Screen aim for the growth gesture.
- `summer/client/growth_gizmo.gd` — The growth direction gizmo: a fan of arrows drawn in the world for the chosen part, clipped to that node type's gene sector.
- `summer/client/input_actions.gd` — Named actions for the Summer client, built from the canonical controls config.
- `summer/client/main.gd` — What each player runs: choose a seed, join the grove, show every plant, and ask the authority to grow a selected part toward a chosen point.
- `summer/client/main.tscn` — Scene.
- `summer/client/palette.gd` — The art bible's palette, resolved from `config/palette.json`.
- `summer/client/planet_mesh.gd` — A procedural globe: the missing spherical planet as one mesh.
- `summer/client/planet_preview.gd` — A playable-size proof of the spherical planet skeleton.
- `summer/client/planet_preview.tscn` — Scene.
- `summer/client/plant_mesh.gd` — Procedural organ meshes, the skeleton of the browser's plant renderer.
- `summer/client/plant_view.gd` — One plant as the clients see it.
- `summer/client/player_archetype.tres` — Resource.
- `summer/client/player_observer.gd` — Someone else's player.
- `summer/client/player_observer.tscn` — Scene.
- `summer/client/player_owner.gd` — Your own player.
- `summer/client/player_owner.tscn` — Scene.
- `summer/client/settings_sheet.gd` — Settings → Controls: per-device rebinding on top of the input action table.
- `summer/client/sky_view.gd` — Procedural sky and sun for the port, following the browser's day/night rules.
- `summer/client/sow_panel.gd` — The sowing choice before a player enters the grove.
- `summer/client/terrain_view.gd` — Draws the same height field the authority places players and plants on.
- `summer/client/touch_controls.gd` — Multi-touch movement for the mobile builds.
- `summer/client/ui_theme.gd` — The Summer HUD's theme, built from the browser's design tokens.
- `summer/client/water_view.gd` — A procedural water shell, the skeleton of the browser's ocean.

## network (14 files)

### summer/network/

- `summer/network/archetypes.gd` — Seed archetypes, read from the canonical `config/archetypes.json` mirror.
- `summer/network/composition.tres` — Resource.
- `summer/network/config.gd` — Read-only access to the generated config mirror.
- `summer/network/game.gd` — Shared by the client and the authority: ids, streams and shared rules.
- `summer/network/genes.gd` — Mutation genes, read from the canonical `config/mutations.json` mirror.
- `summer/network/grove_field.gd` — The shared grove field for the Summer port.
- `summer/network/grove_save.gd` — The grove checkpoint's wire shape, shared by the authority and the save-budget test.
- `summer/network/growth.gd` — Pure growth rules, ported from packages/shared/src/growth and apps/server/src/ops/growth/rules.ts.
- `summer/network/planet.gd` — The spherical planet, as rules rather than a scene.
- `summer/network/planet_surface.gd` — The playable patch of the 100 km planet.
- `summer/network/plant_snapshot.gd` — A plant's full node graph, packed for the renderer.
- `summer/network/player_schema.tres` — Resource.
- `summer/network/terrain.gd` — The live 80 m arena's ground, shared by both sides.
- `summer/network/world_manifest.gd` — The small manifest that binds a grove save to the field that produced it.

## tests (17 files)

### summer/tests/

- `summer/tests/camera_rig_runner.gd` — Checks the port's orbit camera against the browser's rig conventions: the framing numbers come from `config/render.json`, one window-height drag turns the view a full circle, the polar bound holds, zoom clamps to the …
- `summer/tests/foundations_runner.gd` — The skeleton checks for the systems that make the port a plant on a planet: mutation genes and the locomotion gate, the spherical planet's geodesy and seeded relief, palette roles, the day/night sky curve, the water s…
- `summer/tests/golden_runner.gd` — Headless P1 data-core proof.
- `summer/tests/growth_aim_runner.gd` — The growth gesture is only real if a click produces the direction the authority's node sector accepts.
- `summer/tests/growth_authority_runner.gd` — Authority-level paid growth proof.
- `summer/tests/growth_ui_runner.gd` — The growth menu's contract, without a window: - the authority returns the same prices and refusals a grow command uses; - a seed offers a radicle, cotyledons and a gated stem, and the stem opens only after the crown i…
- `summer/tests/input_actions_runner.gd` — Checks the UI control layer: every port action is registered with the keys `config/controls.json` declares, a rebind reaches the HUD's badges and key card without a restart, the settings sheet's key-capture path behav…
- `summer/tests/lifecycle_runner.gd` — Persistent plant identity without a live Spawner.
- `summer/tests/mutation_runner.gd` — The authority mutation receipt.
- `summer/tests/plant_graph_runner.gd` — The graph state document is what every client draws.
- `summer/tests/restore_runner.gd` — Data-level restore proof for the grove authority.
- `summer/tests/save_budget_runner.gd` — Measures the worst-case grove save before the authority reaches the platform limit.
- `summer/tests/terrain_collision_runner.gd` — Checks that the rendered height field has a collision surface, not just a mesh.
- `summer/tests/terrain_field_runner.gd` — Checks the seeded shared height field used by both the authority and client.
- `summer/tests/touch_controls_runner.gd` — Checks the mobile overlay's touch ownership and action mapping without a device.
- `summer/tests/world_manifest_runner.gd` — Checks the v2 grove save's manifest guard against the field the game is actually standing on.
- `summer/tests/worldgen_runner.gd` — Proves the Summer grove-generation contract before the 620 m body is wired in.

## dev (9 files)

### summer/dev/

- `summer/dev/aim_probe.gd` — Development-only end-to-end probe for the growth gesture.
- `summer/dev/dev_probe.gd` — Development-only harness: autopilot and the anti-cheat probe.
- `summer/dev/grow_probe.gd` — Development-only paid-growth probe.
- `summer/dev/ui_capture.gd` — Development-only: render the HUD once and save the frame to a PNG, so a windowed run can be checked without a human watching the screen.

### summer/dev/spike/

- `summer/dev/spike/budget.gd` — Throwaway budget harness.
- `summer/dev/spike/budget.tscn` — Scene.
- `summer/dev/spike/joint_blend.gdshader` — The two behaviours the spike is testing, ported from DESIGN.md Part 14.1.2: near an end a capsule stops being a cylinder and becomes a sphere around the joint, so the two capsules that meet there share one continuous …
- `summer/dev/spike/spike.gd` — Throwaway web spike, 2026-12-01.
- `summer/dev/spike/spike.tscn` — Scene.

## authority (4 files)

### summer/authority/

- `summer/authority/main.gd` — The grove server.
- `summer/authority/main.tscn` — Scene.
- `summer/authority/player_archetype.tres` — Resource.
- `summer/authority/player_model.tscn` — Scene.

*70 files. Generated by `tools/code-map.mjs`.*
