# T25 manual checklist

Run `pnpm dev`, open `http://localhost:4173/?dev=1`.

**Status: partly walked 2026-11-30.** A thick shallow root cluster was grown in
daylight and its drawn/collider heights measured, and the fixed root gate was
walked on a normal high-ground spawn; the walk, slope, mature-root and
persistence boxes below are still unperformed. What the tests do pin, so the walk would mostly
be confirming rather than discovering: `apps/server/src/ops/terrain.test.ts`
(lowering only for a shallow tunnel, a deep tunnel that records volume and leaves
the surface alone, the per-edit volume cap, a dry void collapsing into a dimple,
and a snapshot that restores edits and voids),
`physics/plantColliderPlan.test.ts` (which parts get a collider and how much),
`world/soilPhysics.test.ts` (a void's own stability). What remains unverified
by anything is the human part: walking 500 m over a rise, standing on a slope,
or orbiting a mature plant without the camera sinking. A box left open here is a
gap in verification, not a claim that the feature is missing — and a box ticked
here would be a claim that somebody stood on the ground and looked.

## Ground

- [ ] Walk across the 620 m play disc: the ground rises and falls. At the disc
      rim, note the 20 km transition ring's seam; the 620 m boundary is the known
      limitation described in `planet-scale.md` §2.1, not a passing no-seam check.
- [ ] Stand on a slope: the camera does not sink into the hill, and the orbit
      target follows the surface.
- [ ] Walk to the disc rim: the player stays on the disc heightfield; the ring
      and the global globe are scenery, not walkable ground. Do not expect to
      walk on the outer ring.

## Plant colliders

- [ ] Rain or debris (when wired) stops on a leaf instead of passing through.
- [ ] Camera orbit around a mature plant: the camera is pushed in by a branch
      instead of clipping through it.
- [ ] With two plants nearby, roots and stems of one do not collide with the
      other (plants are static relative to each other).
- [ ] A 100-node plant does not drop frames while growing (collider rebuilds
      are debounced at 10 Hz).

## Root Sight

- [ ] Press `R`: the cutaway follows root branches rather than one sphere.
- [ ] A rival plant's roots nearby open their own bubbles; a distant rival does
      not widen the opening.
- [ ] Orbit below the surface: the camera follows roots underground instead of
      being clamped above the grass.
- [ ] Close Root Sight: the camera returns above the ground.
- [ ] Roots inside the opening are drawn; roots outside it are hidden by soil.

## Soil edits and persistence

- [ ] Grow a shallow root run: the surface around it sinks and a ring of raised
      soil appears. A seedling root is ~2 cm across, so its sink is sub-millimetre
      and invisible; check the numbers, or use a mature, thicker root. The
      thick-root check below did this numerically, but not on foot.
- [ ] Grow a deep root run: no surface change, but Root Sight shows a tunnel.
- [ ] Wait: a dry, loose tunnel collapses and the surface dimples.
- [ ] Restart the server and reconnect: the same tunnels still appear in Root
      Sight.
- [ ] `TERRAIN_REGION_REQUEST` in the network tab returns a `TERRAIN_REGION`
      and a `TERRAIN_EDITS` packet, and no other client receives them.

## Live status

- Surface height deltas now move the lit disc. A live cluster of 44 shallow
  laterals at x=575.81, z=-59.98 lowered the drawn surface by **92.5 mm** at the
  tunnel cell; the displaced ring rose **0.9 mm** about 1.5 m out. The 2.4 m
  heightfield collider did not sample that 0.5 m cell and stayed at its pre-edit
  height, leaving the player surface **107 mm above the drawn ground** at the pit
  centre. The 2 m drawn disc spread the same 0.5 m sink across one vertex, so the
  pit looked several metres wide.
- Fixed with a 128 m local detail patch at the root, 0.25 m corners, shared by
  the drawn mesh and a Rapier heightfield in Rapier's column-major order. The
  coarse disc and play heightfield are lowered 3 m under the patch. After the
  fix the live patch was centred at 574.754, -59.983 (the root, not the stale
  camera target), the fine ground at the tunnel's corner was **-0.07788 m**
  against a base of **-0.01543 m**, and the coarse collider read **-3.01185 m**
  under it. The focused test in `terrain/terrainDetailPatch.test.ts` pins the
  0.5 m sink, the mesh-to-grid heights and the non-transposed collider matrix.
  The pit has not yet been walked on foot or judged in a close-up screenshot.
- Root depth is now plant-space everywhere (`y=0` at the soil line). A wild spawn
  on 15.97 m of relief at 213.10, 187.85 grew its radicle and recorded its tunnel;
  the old absolute-height gate would have refused that normal root as
  `below_crust`.
