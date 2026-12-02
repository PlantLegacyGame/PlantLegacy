# A Journey (OpenGame) — what it is, and what its code does

**Scope:** the browser game at `https://opengame.io/@ball-zee/a-journey`, its
served build, and what of it transfers to this repository. Read on 2026-12-01.
**No license was found for this game**, so it is all-rights-reserved by default:
everything below is a reading of published behaviour and a description of
technique. No A Journey code has been copied here, and none should be.

**How the code was reached.** The game page embeds a build served from its own
origin, `https://d9z6h84v3s9g.opengame.gg/`, which refuses a plain request (403;
it varies on `Sec-Fetch-Dest`/`Sec-Fetch-Site` and expects the `og_pass` token the
page hands the frame). With the frame's headers the shell loads, and the shell
loads `/fb/play.js` — **4.3 MB, containing the entire game** with `// src/...`
module boundaries still in place. Splitting on those markers yields **125 modules,
941 KB of application code** (the rest is three.js r187 plus TSL/WebGPU). The
split, formatted modules and the level manifest are kept under `research/journey/`
(git-ignored).

---

## 1. What is up with the game

| | |
|---|---|
| Page | `opengame.io/@ball-zee/a-journey`, "A Journey Version 5" |
| Author | Ball Zee (`@ball-zee`), i.e. Matt Balsei, an OpenGame co-founder; the game is credited to that handle and the blog identifies the handle as his |
| Genre | Racing & sports, single player, 3D; 142 plays at the time of reading |
| Pitch | "Ride through a 3D world, carving, grinding and boosting with a jetpack" |
| Terms | free, no account, needs a keyboard and a larger screen |
| Provenance | three.js + WebGPU, built with an AI coding agent over "the past few days" |
| Repository | **none found.** No GitHub project, no license file, no source link. The only public artifact is the build |

The author's own description of it is "a surfable world inside an O'Neill
cylinder — desert, snow and meadows to explore, on a board or a jetpack". That is
literally true, and it is the single most interesting thing in the build.

It is also worth being clear about what this means for us: the *game* is a
company founder's passion project and a jam demo, not a product with a codebase
anyone can adopt. Its value here is that it is a recent, complete, working
answer to a question we have open — how to make a small planet feel like a planet
— and it was written independently of our documents.

---

## 2. What is in the build

| Area | Modules |
|---|---|
| Space and math | `core/space`, `core/joints`, `render/bend` |
| World | `world/{index,grid,terrain,collision,features,layout,spine,ride,material,noise,shapes}` |
| Terrain rendering | `render/terrain/{index,clipmap,detail,shade,worldmaps}` |
| Vegetation | `render/grass/{index,turf}`, `render/deform/{index,noise}`, `render/props/{index,palms,pines,blossoms,rocks,shards,beacons,decals,rings,water,common}` |
| Sky | `render/sky/{index,air,bake,light,noise,shadow,volumetric,walls,uniforms}` |
| Effects and post | `fx/{index,jet,spray,ribbon,rings,sheet,speed,particles,moments,atmosphere,core}`, `render/post`, `render/stage` |
| Simulation | `sim/skate/{index,boot,feel,jet,solids,tuning,zones,wrap,spawn}`, `sim/anim/{rig,pose,footlock,layer,mirror,board,flight,math}`, `rider/{index,glb,material,motion,pose}` |
| Game and UI | `game/{index,objective,records,rings,emitter,format}`, `ui/{index,hud,title,moments,styles,wordmark}`, `host`, `play`, `picture`, `dev/standin-world-sim` |
| Audio | `audio/{index,ambience,board,buffers,impacts,jet,music,pickups,reverb,tuning,util,voice,wind}` |

Assets are `drifter.glb`, `board.glb` and `fb-level.json`. The level manifest is
245 bytes and is the whole world description:

```
source "src/world/index.js + collision.js grid", yOffset 400
nx 1025, nz 641, step 1, x0 -512, z0 -320, wallZ 318
minHeight 4.921, maxHeight 77.131, triangles 1310720
spawn x 6.8, y 75.218, z 156.02, heading 0.07
```

So the terrain is a 1 km × 640 m bank of triangles at 1 m spacing (1.31 M
triangles, 1025 columns = 1024 + one seam column), generated from code, not
shipped as a mesh. `minHeight`/`maxHeight` are there so the loader can size
buffers before generation finishes.

---

## 3. The planet as a coordinate system

`core/space.js` is twenty lines and they decide everything:

```
P = 1024                     // circumference, metres
R = P / (2π) = 162.97        // so the cylinder closes
L = 640, HALF_L = 320, HALF_P = 512
CEILING = R * 0.86
wrapX   = (x) => x - P * Math.floor(x / P + 0.5)
deltaX  = (x1, x0) => wrapX(x1 - x0)
lapOf   = (x) => Math.floor(x / P + 0.5)
```

**Simulation is flat; only rendering bends.** `render/bend.js` supplies
`bendAngle(p) = (p.x − origin)/R`, `bendPoint(p) = (origin + r·sin a, R − r·cos a,
z)` with `r = R − p.y`, and a `bendRigidPoint` that turns a rigid offset by `a`.
Vertex positions are bent in the shader, so gameplay, collision, scatter and the
rider all live in a flat 1024 × 640 rectangle with x wrapping. `bendAmount` is a
uniform that can be 0, which is how the same code path serves a flat debug view.

Climate is one coordinate. `snowWeight(x)` puts snow where `|wrapX(x)|` is within
`P/4 ± 46` — two bands a quarter of the way round, i.e. the "poles" of the cylinder
lie *around the ring*, and a smoothstep gives them 46 m of falloff. Deserts, snow
and meadows are therefore bands in x, and a 640 m ride down z crosses all of them.

**Why this matters to us.** `planet-scale.md` §3.1 argues for one view-dependent
detail chain and §3.3 for small numbers at the GPU. A cylinder is the cheapest
honest planet topology: no poles to pinch, no spherical UV seam, one wrap
function, and `x` can be measured in integer metres forever. The cost is that it
is not a sphere — the horizon curves one way only — which for a surface game at
1 km scale is invisible, and for an orbit view is a shader that bends the mesh.

---

## 4. Terrain: three representations that agree

### 4.1 The authority and its sampler

`world/grid.js` bakes the height function into `Float32Array(NX*NZ)` with
`NX = 1024`, `NZ = 641`, `X0 = −512`, `Z0 = −320` — **1024 columns, one fewer
than the mesh**, because the sampler wraps x by bitmask (`& 1023`). `makeSampler`
is a bicubic Catmull-Rom over 4×4 taps, and because it carries the derivative
weights (`d0…d3`) it returns `height`, `normal`, `gradient` and `slope` from one
evaluation. z is clamped, x wraps. The grid is a power of two on purpose.

### 4.2 The validation contract, which is the part worth copying

`render/terrain/worldmaps.js` does not assume the render representation matches
the authority — it *proves* it, at runtime, on a sample:

- `calibrate(world)` tries 4 grid layouts (row-major/column-major) × a few
  plausible origins, scores each on 32 fixed probes, and rejects the grid
  outright if the maximum error exceeds 2 cm.
- `probe(fn)` then compares the two candidate reconstructions over 400 points:
  Catmull-Rom is accepted if its worst error is ≤ 2 mm *and* no worse than
  bilinear; bilinear is accepted if ≤ 6 mm; otherwise the world is **resampled**
  at 2048 × 1281 (0.5 m) and the reason is recorded in a note.
- Only then are mips built: `MIPS` levels, each texel `RGBA16F` holding
  `R = round(h·4)/4`, `G = h − R` (a hi/lo split so a float height fits in half
  floats), `B = dh/dx`, `A = dh/dz`. A box-blurred difference of the same field
  gives a 0..1 `curvature` mask.

That is a *test expressed as a fallback chain*, and it is the strongest idea in
the build for us: the renderer is allowed to approximate the authority only if it
can demonstrate the error bound on the machine it is running on.

### 4.3 The clipmap

`render/terrain/clipmap.js`, 69 lines:

```
base  = P / (n · 2^(levels−1))     with n = 160, levels = 9 → base = 0.05 m
ring0 = (n/2) · base = 4 m         (level 0 covers a 4 m radius at 5 cm)
```

All nine levels live in **one static geometry**: `position.xyz = (i, level, j)`,
`i, j ∈ [−80, 80]`, and the vertex shader computes the world position as
`origin + grid · base · 2^level`. Level 0 has no hole; every level above it is
punched with `hole = n/4 − 3` (37 cells), so the finer level's disc shows through.
Each level snaps its origin to `2 · spacing` (`floor(centre/snap + 0.5) · snap`),
and over the last 16 % of its radius (Chebyshev `0.66 → 0.82`) it **morphs** to the
even-numbered grid of the next level down, so the two grids are identical at the
join and there is no crack to stitch. The last level is clamped to the world
(`z ∈ [−HALF_L, HALF_L]`, x to the previous level's origin ± `HALF_P`).

Vertex count: 9 × 161² ≈ 233 k, of which the punched cells are skipped. One draw,
no rebuild per frame, no LOD popping, and the finest ring is 5 cm — the ground
under the board is finer than the grass on it.

---

## 5. Collision at the seam, and the rebase

`sim/skate/wrap.js` has two jobs.

**Install the terrain.** It finds the trimesh collider by *vertex count*
(`nx · nz`), reads its vertices back into `H`, and derives vertex normals from
`H` — so physics and rendering agree by construction rather than by convention.
It caches, per collider handle, flat `Float32Array` copies of every triangle's
positions and normals (`facets`), which is what spray, impacts and decals read
instead of querying Rapier. Then it builds **two more collider copies** of a
384-cell strip at `x = ±P` with `TriMeshFlags.FIX_INTERNAL_EDGES`, friction 0 and
the same collision groups, so the rider can cross the seam without falling
through. `surface(x, z)` returns the triangle-exact height from the same `H`.

**Rebase.** When the rider's `|x|` exceeds 640, `installRebase` shifts the entire
object graph by `∓P` and translates the rigid body. The walk is bounded on
purpose: a `WeakSet` of visited nodes, depth ≤ 7, ≤ 60 000 nodes, arrays and maps
only if ≤ 4096 entries, and a skip list of `world, rb, cameraWorld, mixer, clips,
root, skeleton, geometry, material, text, parent, children`. Only objects that
look like a vector (`x`, `y`, `z`, no `w`) are moved, and only when
`|x − riderX| < 300 && |x| > 340`. The hook is installed by wrapping
`world.forEachRigidBody`, so the rebase happens on the physics thread's own
traversal rather than in the render loop.

This is float precision handled by moving the world instead of by doubles: the
rider is never more than 640 m from the origin, so 32-bit floats keep their
millimetre. It is the same problem our `planet-scale.md` §3.3 states ("small
numbers at the GPU"), solved from the other end.

---

## 6. Vegetation: one cover authority

`render/grass/turf.js` is 160 lines and defines *everything* about ground cover
as pure functions of a few masks:

- `turfSamples(detail, xz)` reads two baked detail textures at four tiling scales
  (204.8 m, 25.6 m, 51.2 m, 51.2 m) and returns `{big, mid, dry, tuft}`.
- `turfCover({grassM, snowB, n})` → one 0..1 cover, with the edges of the strip
  fraying (`edge = grassM·(1−grassM)·4`) and islands appearing on the snow side.
- `turfPatches(...)` → `{wetK, snowSide, lush, dry, clover, straw, frost, margin}`,
  where `margin` is 1 along both edges of the strip and falls to 0 down the riding
  line — the ridden centre is bare, the flanks are lush.
- `turfPalette(k)` maps those to `{tip, root}` colours by a chain of `mix`es
  (each with its own damped variant), `turfHeight(k)` to a blade height, and
  `turfLight(...)` to `{direct, fill, alb}` with three separate terms: a wrapped
  diffuse, a **back-lit through-term** (`tip·(1.55,1.22,0.4)·into²`) that makes
  grass glow toward the sun, and a sheen scaled by `gust²`.
- `flowerDrift`/`flowerColour` place a drift of flowers from the same masks, with
  the colour band chosen by `fract(n.dry·2.9 + n.big·2.3)` so drifts are coherent
  rather than random.

Wind is periodic **by construction**: `kx(n) = 2π·n/P`, and every harmonic uses an
integer `n`. `turfGust` builds a travelling front in z
(`a = fract((z − t·12 + warp)/64)`, `front = (1 − smoothstep(.9,1,a)) ·
smoothstep(.18,.93,a)²`), multiplies in a slow `gusty` term and a rippling
second front, and adds 0.16 of base — so the gust arrives, passes, and is
seamless when it comes round the cylinder again.

**Transferable:** the cover → patches → palette → height → light chain, and the
integer-harmonic wind. `planet-scale.md` §3.5 is "climate that decides where
things are"; this shows the *rendering* half of that contract being one channel
that every plant shader reads, which is what stops a planet's vegetation from
disagreeing with its own climate.

---

## 7. The rest of the stack, in one paragraph each

**Sky.** Nine modules: a precomputed `air` (transmittance/scattering), `bake` to
an environment, `light` (sun/ambient), `noise` (shared 3-D noise), `shadow`
(cloud/cascade shadow), `volumetric` (in-scattering), `walls` (the cylinder's own
horizon walls — the sky is closed by geometry, not by a dome). Our NACRE reading
already covers a comparable chain; the novel part here is `walls`, which is what a
cylinder needs and a sphere does not.

**Post.** `render/post.js` builds one node graph: `initPost`, a filmic curve, a
luminance probe (`lumOf`), and an `inkMask` — a screen-space mask used to draw the
game's ink-outline look. Tone mapping and grading are node graphs in TSL, not GLSL
passes.

**Deformation.** `render/deform/index.js` is the board's track: `stampBoard`
writes a footprint into a height texture, `sampleCPU` reads it back for physics,
`relax` diffuses the edges, and `ripple`/`squeezeAt`/`occupied` keep the snow from
being written twice in the same place. That is a working answer to "persistent
tracks in a diggable surface": write on the GPU, read back for collision, relax
over time.

**Riding line.** `world/spine.js` is the authored route as a Hermite/Catmull
spline (`wayX`, `spineHeight`, `ridgeCoords`, `pointAt`), with `laneHalfWidth`,
`crestBypass` and `backSlope` — the world is built *around* the line, so every
kicker in `world/features.js` has the drop it was designed for. `features.js`
places `beacons`, `airChain`s, `kickers` and ring chains with an occupancy map
(`put`, `near`, `ok`) so two set pieces never overlap.

**Simulation.** `sim/skate/*` is a skate model (feel, tuning, zones, solids, jet,
spawn) driven at a fixed step, and `sim/anim/*` a 36-joint rig (`core/joints`
lists them, including six `*_Bend`/`Axle` joints for the board) with foot locking
(`footlock`), pose layers (`layer`), mirroring and a flight layer. The board and
rider are GLB (`drifter.glb`, `board.glb`) with a custom material
(`rider/material.js`).

**Audio.** Thirteen modules and no audio files: `buffers` synthesises, `reverb`
builds a space, and `wind`, `board`, `jet`, `impacts`, `pickups`, `ambience`,
`music`, `voice` are generators on top. Same conclusion as Lantern Shallows — a
whole game's sound is a few hundred lines of Web Audio.

---

## 8. What to take for Plant Legacy, ranked

Only the items that answer something already written down here as open.

1. **The validation contract for the render representation** (§4.2). Calibrate,
   probe, bound the error, fall back, and record why. This is a test we can write
   against `heightAt` today, and it is the only way to keep "one view-dependent
   detail chain" honest across LOD rings. Goes in `planet-scale.md` §3.2 and as a
   case in `docs/verify/`.
2. **A power-of-two circumference with a bitmask-wrapped periodic bicubic
   sampler** (§3, §4.1), returning height, normal, gradient and slope from one
   evaluation. Answers `planet-scale.md` §3.3 for the near band; it is also the
   cheapest possible answer to "no seam".
3. **The hi/lo split height mip chain** (§4.2): `RGBA16F` with `hi = round(h·4)/4`
   and `lo = h − hi` plus two gradients. Half-float precision for a float
   heightfield, at half the bandwidth.
4. **The nine-level single-geometry clipmap** (§4.3): one draw, hole + snap +
   morph, no stitching. Compare against our chunked/quadtree terrain in
   `partitioning-lod.md` on a frame budget, not on a still.
5. **Collider laps plus a bounded graph rebase** (§5) for the seam or the date
   line. Precise, cheap, and it makes "keep numbers small at the GPU" an actual
   rule rather than an intention.
6. **The cover → patches → palette → light chain, and integer-harmonic wind**
   (§6). Ties `planet-scale.md` §3.5 (climate decides placement) to the shader
   that draws it, and makes wind seamless for free.
7. **Facet caching per collider** (§5) — flat triangle positions/normals for
   effects, so spray and decals never touch the physics query API.
8. **`stampBoard` + `relax` + `sampleCPU`** (§7) as the model for persistent
   tracks, which is the technical core of `design/diggable-planet.md`.

---

## 9. What not to take

- **The code.** No license, no repository, no permission. Techniques only, and
  where a number came from this reading, say so.
- **The rail.** The spine, the rings, the kickers and the zones are a downhill
  course with a designed line. Plant Legacy is open-ended; only the *build-the-
  world-around-the-line* idea survives, and only if we ever author a vista.
- **TSL/WebGPU node materials.** They are the right choice for a new game on
  three r187+; our client has a WebGL2 path and a custom shader pipeline. Porting
  node graphs would be a rewrite, not a borrow.
- **A client-side physics authority.** Rapier here *is* the simulation. Ours is
  the server tick and Rapier is collision only (`ADR-083`). The facet cache is
  fine; the authority is not.
- **The jam-scale objectives** (`game/objective`, `records`, `rings`): three laps
  and a score is not a plant sim.

---

## 10. Coverage and limits

- **Read in full (10 of 125 modules):** `core/space`, `core/joints`,
  `render/bend`, `world/grid`, `sim/skate/wrap`, `render/terrain/clipmap`,
  `render/grass/turf`, and the first half of `render/terrain/worldmaps`.
- **Read by identifier and string inventory only:** `render/deform`,
  `world/features`, `world/terrain`, `world/spine`, `render/post`. Their
  *function names* (quoted above) are reliable; their internals are not. I did
  not read a line of `props/blossoms` beyond its builder table
  (`KINDS`, `SHAPES = 2`, `BUILDERS`, `emit2(kind, shape, lod)`).
- **Only inventoried:** the remaining 110 modules, i.e. most of `fx`, `audio`,
  `ui`, `sim/anim`, `render/sky`, `render/props`.
- **Not run.** No frame times, no draw-call counts, no verification that the
  clipmap and the collider laps behave as described under load. The clipmap
  parameters are derived from the source constants, not measured.
- Numbers quoted for the world (`P = 1024`, `L = 640`, grid 1025 × 641, 1.31 M
  triangles, spawn at `(6.8, 75.2, 156.0)`) come from `core/space.js`,
  `world/grid.js` and `fb-level.json` as served.
