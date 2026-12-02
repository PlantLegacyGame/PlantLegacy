# Current state (2026-12-02)

One page for what is true now. The detailed evidence, dated entries and older
architecture notes stay in [`what-works-now.md`](./what-works-now.md); this page
does not replace a task record or a test.

## Playable now

- Server-authoritative growth, resources, mutation, damage/uproot, weather,
  day/night, persistence and accounts.
- Chat, emotes, block/report; shop, spore purse, pouch, world drops; title,
  spawn scene and exact-coordinate spawn.
- T25 terrain: 620 m play disc, 20 km ring, 100 km globe, sparse soil edits,
  root tunnels, collapse, growth resistance, and a crater that lowers the drawn
  ground and its colliders.
- T56 has started: the authored arch is real volume, and the crust under the
  player streams in halo-welded chunks with client Rapier trimesh colliders
  (2026-11-30).
- C02/C02b plant rendering, Root Sight and C04 HUD; the in-browser checklist
  is complete except T06's rows.

## Partial or open

- **P01 Summer port:** a local playable grove has seed choice, a persistent
  plant, node-graph rendering, paid growth and aim. Its 620 m body is not built;
  the measured field lives in `network/grove_field.gd`, and the live 80 m arena
  is a planet-anchored patch (relief, curvature, normals, gravity and local soil
  from `network/planet_surface.gd`), but the 620 m body is not wired in. See
  `summer-world-generation.md`.
- **T25:** the client folds the server's per-cell region height deltas into the
  crater-deformed surface, so tunnels, collapse and their displacement rings
  move the drawn ground, colliders, water guard and every ground query.
- **T56:** per-voxel materials, persistence, LOD and deeper streaming are not
  built; only the authored arch and the local crust are volume.
- **C02b:** shared depth between the WebGPU plant pass and the WebGL environment
  pass is still open (ADR-041).
- **T06:** the in-browser checklist has not run; T02's substrate multiplier is
  still 1.0.
- **T08A:** trade, mail and listings are not built.
- **Water:** the surface and cave aquifer are solved; a swim/wade camera and
  caustics/god rays remain (W2).
- **V5.4:** T54, T55, T57, T58, T59, C10, C11 and O04 are approved, not built.

## Read next

- Direction written 2026-11-30, not yet built: audio and the mix
  ([`art-bible.md`](./art-bible.md) §Audio direction), the text catalogue and
  "a forecast is a fact" ([`ui-inventory.md`](./ui-inventory.md)), camera states
  and junction framing ([`controls.md`](./controls.md)), LOD by generator input
  ([`partitioning-lod.md`](./partitioning-lod.md)).
- Evidence and older passes: [`what-works-now.md`](./what-works-now.md); shelved
  history: [`archive/`](./archive/README.md).
- Current defects: [`bug-inventory.md`](./bug-inventory.md).
- Task order and records: [`tasks/README.md`](./tasks/README.md).
- Values and ownership: [`tunables.md`](./tunables.md).
- Feel and player verbs: [`game-vision.md`](./game-vision.md).
