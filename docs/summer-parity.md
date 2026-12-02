# Browser build → Summer port: what is replicated

**Status:** a working inventory, 2026-12-02. The browser client (`apps/client/`)
is the reference; the Summer/Godot port (`summer/`) is the copy. This page says
what has been brought over, what is honestly still missing, and which owner page
holds each detail. It is not a spec and it does not restate tunables.

The port is a **local playable grove**, not the browser demo: same authority
rules, same config, a smaller world (80 m arena against the 620 m disc). The
80 m is now a tangent patch of the planet, not a separately generated flat
field: ground height, normals and gravity come from the site's
`Planet.surface_frame`, and soil from the planet's local field. The gaps below
are sized by how much of the browser's behaviour is absent, not by effort.

## Controls and camera — replicated

The control surface and the camera are owned by [`controls.md`](./controls.md)
§ Summer build. In one line: named actions from `config/controls.json`; orbit,
pan, zoom and recenter with the browser's OrbitControls conventions (its angular
rate, distance-proportional pan, `0.95 ^ zoomSpeed` wheel step and 60° lens);
damping converted from a per-frame factor to a time constant; a snap-in,
ease-out spring arm — without it the first windowed join put the eye inside a
hillside and the whole world rendered black; one-finger pan, two-finger orbit,
pinch zoom and double-tap recenter on touch; per-device rebinding; and a click
that frames a part. The body is rooted: the movement keys pan the camera, and
only a genome with `movement.translocate` (`motile_crown`) moves the plant. That
gate reads the shipped mutation catalog (`network/genes.gd`) and is enforced in
`player_owner.gd`. The authority now rolls one gene per paid growth (starters
first, then the weighted catalog), puts the genome in the garden document and
persists it with the save; the client refreshes body, HUD and settings from that
one revision. `PL_GENE` remains a development seed for a body that starts
mutated.

Not brought over: a walk across the whole 100 km globe (the play surface is one
site's 80 m patch, not the full sphere), the dev camera's unclamped distance,
Root Sight's burrow floor and `camera_min_distance_root`, and per-state framing
(the port has one framing, the player's body).

## The rest of the browser client

| Browser area | Port status | Notes |
|---|---|---|
| Server-authoritative growth, resources, pose checks | Replicated | Paid grow command, inspect menu, direction gate |
| Spherical planet (relief, biomes, frames) | Partial | The arena is a real site patch on `network/planet.gd` (`network/planet_surface.gd`): planet relief + curvature, surface normals, gravity and soil. The globe preview and biome rules outside the patch remain skeleton |
| Plant mesh renderer (`MeshPlantRenderer`) | Skeleton | `client/plant_mesh.gd` builds seed, tapered organs, blades, flowers and spore sacs; the arena instances tapered organs, not per-type leaf meshes yet |
| Procedural water | Skeleton | Planet sea shell from `water.json` in the preview; no water in the arena |
| Procedural sky | Skeleton | Palette-driven day/night sky and sun replace Godot's grey default; weather is absent |
| Mutation genes | Partial | Full catalog, tags, unlocks, upkeep, the locomotion gate and an authority roll on every paid growth (starter first, weighted later). No environment triggers or per-mutation growth effects yet |
| Growth panel and gizmo | Partial | Each card prints its gene sector and the world shows the allowed direction fan; no hover tooltip or per-node mutation badges |
| Root Sight cutaway | Not built | The port draws a heightfield skin, not a volume |
| Weather, day/night | Partial | The sky has a day/night curve; the authority runs no weather and the port keeps the clock at noon |
| Seed choice, spawn | Replicated (4 archetypes) | Cards, exact seed id, authority validation |
| HUD, action bar, key card | Replicated | Same badges and hints, rebuilt on rebind |
| Settings → Controls, per-device rebind | Replicated | `user://controls_overrides.json`, `plant_legacy.controls.v1` schema |
| Pause menu, title screen | Not built | The port starts in the grove |
| Chat, emotes, inspect neighbours | Not built | No chat transport in the port |
| Inventory, hotbar, shop, spores | Not built | Growth is the only spending path here |
| Death, heirloom, lineage | Not built | The grove's plant persists; no season |
| Calamity, crater, terrain edits | Not built | Static seeded field |
| Audio | Not built | Browser audio is a stub too |

## What "replicate it well" means next

1. **Grow the patch into the globe.** The site patch has curvature, gravity and
   soil, but still no sea, biome transitions or traversal beyond 80 m.
2. **M2 look.** Per-type leaf/flower meshes, adhesion and the environment
   renderer are the largest visual gap.
3. **Mutation effects.** Acquisition now works; the environment triggers and the
   per-mutation growth-shape effects are still missing.
4. **Root Sight.** The browser's signature interaction; the port has no soil
   volume to cut.
5. **The panels.** Settings and the growth panel exist; chat, inventory, emotes,
   shop and the pause menu are the rest of the browser's UI.

Each of these is a program, not a pass. This page exists so the port's claims
stay honest in the meantime.
