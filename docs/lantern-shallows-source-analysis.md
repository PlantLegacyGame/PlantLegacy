# Lantern Shallows — independent source analysis

**Scope:** one external repository, read exhaustively in its application code, and
what of it is worth taking into this one. Upstream `https://github.com/ChetasLua/lantern-shallows`, commit
`eaee0ab` ("Add Lantern Shallows"), **MIT, Copyright 2026 Chetas Lua** — so porting
with the notice is permitted. No Lantern Shallows code has been copied here; every
claim below is a reading of the shipped file.

**Method.** `git clone`, then the payloads decoded and the single script extracted
and reformatted for reading (`research/lantern-shallows/extracted/app.full.js`,
30 981 lines at 100 columns, of which ~24 700 are three.js r187). The 8.6 MB world
payload was gunzipped and its header parsed. Line numbers below are from that
reformatted copy and are given only to help find a function again; the stable
handle is the function name. The clone and the extracted copies are kept under
`research/` (git-ignored, like the Abyssal Garden reference checkout).

---

## 1. What is in the repository

| | |
|---|---|
| Files | `README.md`, `LICENSE`, `index.html` — nothing else |
| Code | 738 723 bytes of script in one `<script>`, three.js r187 bundled and minified |
| Data | `d-world` 4.8 MB gzip (→ 8.65 MB), `d-sky` 160 KB JPEG, `d-planet` 183 KB WebP |
| Markup | 24 KB, one stylesheet of 17.5 KB |
| History | one commit |
| Build | none. Open the file. Needs WebGL 2 and `DecompressionStream` |
| Runtime deps | none; two Google Fonts at runtime, system-font fallback |

The README's own summary is accurate: about 0.76 MB of code and markup, the rest
is embedded data. The game is a first-person walk through a river valley, reading
nine kinds of life to free their light, then a ship and a seven-world system.

---

## 2. The container: 8.6 MB of valley in 700 KB of payload

`od()` decodes `d-world` as `gzip → [u32 LE header length][JSON header][typed
blocks]`. The header carries three things:

- `meshes[name] = {verts, lo[3], scale[3]}` — the vertex count and the box the
  positions were quantized into.
- `arrays["<name>.<attr>"] = [byteOffset, length, type]` where type is one of
  `i2 i1 u1 u2 u4 f4`.
- `colliders = [[x, z, r], …]` — the valley's collision is a list of circles.

`rd()` expands a mesh: positions are `Int16` about +32767 scaled into
`lo … lo + 65535·scale` (so a 16-bit cube per axis, per mesh), normals are `Int8`,
`acol` is RGBA8 and `aext` RG8. Instances are **seven floats** per placement:
`x, y, z, scale, yaw, tiltX, tiltY`.

Two things are worth stealing and one is not. Worth stealing: the *shape* — one
JSON header plus flat typed blocks is the cheapest honest container for authored
scatter, and it decodes straight into `BufferAttribute` views with no copy. Worth
stealing: quantization with an explicit per-mesh box, which makes the error a
number you can compute rather than a surprise. Not worth stealing for us: an
authored valley is exactly the thing a planet-scale game cannot ship as data,
which is why `planet-scale.md` §3.4 places by hash instead. The container is for
*props*, not for terrain.

---

## 3. Instancing: a prop table, then chunks, then truncation as LOD

`Iv(name)` is the whole vegetation policy in one function: a per-type record of
`{dist, chunk, wind, cast, refl, prox, glow}`.

| type | dist | chunk | wind | casts | reflects |
|---|---|---|---|---|---|
| `tree` | 900 | 40 | 0.045 | yes | yes |
| `tree_far` | 900 | 150 | 0.0002 | no | yes |
| `shrub` | 900 | 150 | 0 | no | no |
| `fern` / `leaf` / `spiral` | 75 | 20 | 0.012–0.022 | yes | yes |
| `lantern` | 90 | 24 | 0.018 | yes | yes |
| `coral` | 80 | 24 | 0.004 | yes | yes |
| `reeds` / `bloom` | 70–80 | 20 | 0.01–0.03 | yes | yes |
| `grass` | 42 | 12 | 0.11 | no | no |
| `moss` | 19 | 8 | 0.3 | no | no |
| `lily` | 70 | 20 | 0 | no | no |
| `rock` | 130 | 28 | 0 | yes | yes |
| `pebble` | 24 | 10 | 0 | no | no |

`ad()` then builds the world: every instance is dropped into a spatial hash keyed
by `floor(x/chunk), floor(z/chunk)`, and **each cell becomes one `InstancedMesh`**
with its own bounding sphere, so frustum culling happens per chunk. Before the
matrices are written, each cell's list is sorted by `(i · 2654435761) >>> 0` — a
hash of the source index, not a random shuffle. That ordering is the trick:

```
mesh.count = ceil(full * density)
```

`ld()` runs every frame: a chunk is visible while `hypot(centre − player) − radius
< dist · range`, and its `count` is set from the preset's `density` (with `grass`,
`moss`, `pebble`, `shrub` and `tree_far` thinned, and a further ×0.65 past 38 m
for anything that is not a tree or a rock). Because the permutation is stable,
lowering density removes a *consistent scattered subset* rather than the last row
— no popping edge, no buffer rewrite, no CPU work beyond setting one integer.

Per-instance colour is derived, not authored: `setColorAt` with a brightness
`0.84 + 0.32·hash` and a warm/cool skew of `±0.14` on the red and blue channels
around green. One attribute, and a stand of eighty ferns stops looking cloned.

**Transferable:** the whole of it, including the `count` truncation, which is the
cheapest LOD we could adopt. `partitioning-lod.md` describes tiers by
representation (mesh, impostor, band); this is a fourth axis — *how many of them*
— and it costs one integer per chunk.

---

## 4. Terrain

The heightfield is two monotonic axis arrays plus an `Int16` grid scaled by
0.004. `Nv()` builds an `heightAt(x, z)` by binary search on both axes and
bilinear interpolation, then cuts the grid into 96×96-cell chunks, computing
normals analytically from the four neighbours (`−dh/dx, 1, −dh/dz` normalized,
with the index clamp repeated at the edges). Each chunk carries per-vertex `acol`
(RGBA8) and `aglow` (RGB8); the material reads both, so "this grass is slightly
warmer and glows at the tips" is a vertex attribute rather than a second material.

Vegetation uses one shared material, `Ic({wind, prox, glow})`, whose vertex shader
does the sway (`wind` metres per type), the proximity response (`prox`, how much a
near player bends it) and the emissive `glow`. One program for every plant type,
with three numbers distinguishing a reed from a moss clump.

---

## 5. Water, which is the best thing in the file

The river surface is **a depth mesh, not a plane**: `dd()` samples the same
`heightAt` on a non-uniform grid — x from −420 to 560 with 0.3 m spacing where the
river is and up to 14 m far from it, z from −90 to 30 — and writes
`depth = max(−heightAt, −0.05)` per vertex, dropping any quad whose four corners
are all deeper than −0.049. The vertex shader then does the rest:

- `discard` where `depth < −0.03`; opacity `smoothstep(0.03, 0.70, depth)`.
- **Reflection is a mirrored camera with an oblique near plane.** `S()` sets up a
  reflection camera whose position is mirrored in y, then rewrites the projection
  matrix's third/fourth columns from the clip plane (`T.multiplyScalar(2/T.dot(w))`,
  the standard oblique-frustum construction) so nothing below the water is drawn
  into the reflection. It renders the whole scene into 512×288, once, and the water
  samples it with `vProj` — the *vertex*-interpolated projection of the unperturbed
  surface — plus a normal offset that is deliberately distance-damped
  (`/(1 + dist·0.06)`), so the reflection calms down with distance instead of
  sparkling.
- Fresnel `(0.0255 + 0.9745(1−cosθ)^5)·1.25 + 0.025`; deep colour lerped to night
  by `uNight`; a 900-exponent sun glitter at 60× only in daylight.
- Waves are six octaves of value noise plus three fixed underwater spring sources,
  and **sixteen ripple slots** `vec4(x, z, t, amp)` in a ring buffer (`ripple()`
  writes, wraps at 16) that the fragment shader expands into expanding rings with
  `exp(−age·1.1)` and `exp(−front²·14)`.
- The bioluminescent plankton is derived from the wave field itself: a shoreline
  band plus `stir = clamp(|hx − h0| + |hz − h0|)·3 − 0.08` gated by a high-frequency
  noise — the water lights up exactly where it is being *disturbed*.

**Transferable and cheap:** derive the surface from the ground function, keep one
fixed-size ripple ring buffer, and make disturbance visible. Our `planet-scale.md`
§3.8 asks for water that agrees with the terrain at every scale; this is a working
400-line answer for the near band.

---

## 6. Sky, and one environment map for everything

`ud()` does five jobs in one place:

1. `skySample()` decodes an 8-bit equirect sky with `q/(1 − min(q, 0.985))` — an
   inverse of the tonemap the image was baked with, so a JPEG behaves like HDR.
2. A dome shader adds the moon disc with `fwidth`-based angular antialiasing
   (`smoothstep(0.0132 + aa, 0.0132 − aa, ang)`), stars from hashed cells at
   `d·260` with per-cell twinkle and colour temperature, and an aurora built from a
   banded noise curtain masked by elevation.
3. The sky is rendered once into a 512×256 equirect target and converted with
   `PMREMGenerator.fromEquirectangular` → `scene.environment`. Every PBR material
   in the game is lit by a photograph of the sky it is under.
4. The baked `d-planet` billboard: a quad on the sun's great circle at 40 units,
   additive, with `t.rgb²·2` to keep it bright without clipping.
5. `atmosphere()` — a fog/aerial-perspective function — is injected into every
   material's `fog_fragment` chunk, so fog and sky cannot disagree.

**Transferable:** the reverse-tonemap decode (so a baked sky can drive an env map),
and the discipline of exactly one sky-derived environment for the whole scene.

---

## 7. Spores

`cd()` builds one `Points` object: the valley's authored spores (5 floats each:
x, z, size, warm, phase) plus 900 ambient motes. The vertex shader drifts them with
three sine terms, wraps the ambient ones vertically (`mod(y + t·rate, 9)`), sizes
them `info.x·uScale / −mv.z · 2.4` clamped to 1.2–26 px, twinkles, and multiplies by
`uNight` so only the ambient motes appear at night. Additive, depth-write off,
frustum culling off.

**Transferable:** a `Points` cloud with size attenuation clamped in *pixels* is the
right way to keep motes from becoming either invisible or screen-filling; ours has
spore rendering already, and the clamp is the part that survives resolution changes.

---

## 8. The orbit view: planets baked on demand, in tiles

`qa` is a planet "forge". For a body it renders the planet's *procedural material*
into a cube target — six faces, each split into `ceil(size/384)²` scissored tiles,
with an `await` between tiles so a bake can never block a frame — producing a colour
cube, a normal cube and optionally a cloud cube. The material takes `uType`
(a planet-kind enum), `uPass`, `uSeed % 97`, `uEps = 2.2/size`, cloud cover and four
palette colours. Rings are a separate 1-D texture (`Zv`).

The cache is the interesting part: keyed `p:<id>` for a planet, `sky:<id>` for the
billboard version; `keep([...])` disposes every entry not in the list. Travelling a
seven-world system therefore holds a bounded set of cubes, and VRAM is a function of
how many bodies are near, not of how many exist. `Rd()` reuses the same forge at
radius 1500 for the planets visible from the ground, and `Cd()` fades each in with
`veil = 0.8,0.84,1 × smoothstep(age,0,2.5)`.

Planet surfaces in the system view are **generated in the browser from a seed and a
palette when you launch** — the README says so and the material confirms it. Nothing
about a planet's surface is data.

**Transferable:** the tiled cube bake (as the orbit-view LOD), and `keep/free` as
the eviction rule. `planet-scale.md` §5.2 splits rendering between the disc and the
orbit view; this is a concrete, boring, correct implementation of the orbit half.

---

## 9. Hit volumes derived from the mesh, not authored

`Ur` builds the scan targets. For each of the nine species it has a `protos` regex
(`/^lante/`, …) matched against mesh names; every instance of a matching mesh gets
a small set of spheres computed from that mesh's **bounding box × instance scale**:

- the great parasol: an ellipse under the cap (`r = d·0.34` at `0.82·h`) plus three
  trunk spheres;
- a flat disc: one sphere, `r = max(1.15·scale, 0.32)`;
- everything else: `r = clamp(min(width, height·1.4)·0.38, 0.3, 1.1)` at half
  height.

Instances outside a playable box (`|x| > 45`, `z > 36`, `z < −85`) are skipped, so
the wilderness behind the camera costs nothing. The consequence is worth naming:
**no plant has an authored collider**. The plant's own generated geometry defines
where it can be touched, which means a new plant cannot ship without one.

---

## 10. Persistence

One key, `lantern-shallows-v1`, holding `{found, collected, finished, time}` where
each `found` entry is `[speciesId, thumbnailDataURI]`. `restore()` re-types
everything (array check first, data-URI prefix check per thumbnail, `Number(time) ||
0`), re-spawns only the uncollected seeds near the player, and a finished save
restores `uNight = 1` and the gathered mantas. `reset()` removes the key.

The thumbnail is a canvas capture stored inline — a save file can carry a picture of
each species the player has read. Cheap, and it is the reason the journal feels
personal without a server.

---

## 11. Audio: 150 lines, no files

The whole soundscape is synthesised at boot: a 4 s noise buffer (one-pole low-passed,
`l = 0.96l + 0.2·rand`), then two beds built from it — wind (`lowpass 320 Hz`, with a
0.07 Hz oscillator on the cutoff) and water (`bandpass 1500 Hz`) — plus an 8-voice
pad (four chords × two detuned triangles, chord change every 11 s with
`setTargetAtTime(…, 2.2)`) through a 700 Hz low-pass at 0.045 gain. `chirp()` fires
insect chirps every 1.8–7.8 s (more frequent at night), `burst()` is a band-passed
noise hit used for footsteps (`900 + rand·700 Hz` on a hard surface, `260 + rand·120`
on soft) and `tone()` handles everything pitched with slide, pan and a reverb send.
The reverb is a convolver fed by the same noise buffer.

For our `art-bible.md` audio direction this is the proof that a bed, a pad and three
one-shot generators are enough to carry a whole valley.

---

## 12. Quality presets

Three tuples, and the tuple is the design:

| preset | ratio | range | density | shadow | refl |
|---|---|---|---|---|---|
| high | 1.5 | 1.1 | 1.0 | 2048 | 0.5 |
| medium | 1.15 | 0.85 | 0.72 | 1536 | 0.4 |
| low | 0.85 | 0.62 | 0.45 | 1024 | 0.3 |

Default is `high` on a fine pointer and `medium` on `(pointer: coarse)`; the choice
persists in `localStorage['ls-quality']`. Changing it disposes and nulls the shadow
map so the new size actually takes, resets the reflection target, and re-runs the
setup — a preset change is a rebuild, not a uniform write. Note there is no auto
mode; NACRE has one, this does not.

---

## 13. What to take, ranked

Ranked by visible or architectural value ÷ cost, and only where it answers
something this repository has already written down as open.

1. **Water as a depth mesh off the shared height function, with one fixed ripple
   ring buffer** (§5). Answers `planet-scale.md` §3.8. Small.
2. **Instanced chunk table + `count` truncation over a hashed permutation** (§3).
   Answers `partitioning-lod.md`'s missing fourth axis. Small, and it also lowers
   the cost of every distant stand without a new mesh.
3. **Reverse-tonemapped sky → one PMREM environment for the scene** (§6). Answers
   art-bible pillar 3 ("painterly, no photographic high-frequency texture") and
   makes every material agree about the sky. Small.
4. **Hit volumes derived from generated bounds** (§9) for inspect/scan. Removes a
   class of authoring work and makes the rule "a plant without bounds cannot ship"
   enforceable. Small.
5. **Tiled cube bake + `keep/free` eviction** for the orbit view (§8). Answers
   `planet-scale.md` §5.2. Medium.
6. **The quantized prop container** (§2) if and when authored prop packs appear.
   Medium, and only after the data model says who owns the file.
7. **Procedural audio bed + pad + one-shot generators** (§11). Medium, and it is
   the shape `art-bible.md` already specifies.
8. **Quality as one tuple** (§12) — five numbers, one `localStorage` key, a rebuild
   on change. Answers `improvement-plan.md` 3-D. Small.

---

## 14. What not to take

- **The single 7.8 MB file.** Base64 in HTML, no build, no modules, no tests, no
  types, three.js bundled and minified inside the same script. It is a delivery
  format for a jam entry, not an architecture.
- **The oblique-clipped mirror for an ocean.** At 512×288 for a pond with a 40 m
  view it is right; for a valley of plants at planet scale it doubles the scene
  draw for a reflection nobody can resolve. Our `improvement-plan.md` 3-D.2 already
  orders the cheap chain first (HDR, exposure, GI) and SSR later.
- **One `InstancedMesh` per (type, chunk) at 20–40 m chunks.** Sensible at 900 m of
  draw distance and thirty prop types; on a planet it is thousands of draw calls.
  Take the *policy* (chunking + truncation), not the chunk sizes.
- **The authored valley itself, and the prose.** The words are theirs and good;
  they are not ours.
- **`toneMapping = LinearToneMapping` with no HDR target.** The file shows what it
  costs: every emissive channel is clamped, and the plankton glow is a fixed 0.35
  because there is no headroom to push it further.

---

## 15. What this says about our documents

Each row is a place where a document here leaves a question open and Lantern
Shallows has a working answer. The right response is a section in the existing file.

| Our document | What it says today | What Lantern Shallows answers | Where it would go |
|---|---|---|---|
| `planet-scale.md` §3.8 | Water is described as needing to agree with the terrain at every scale | A depth mesh sampled from `heightAt` on a non-uniform grid, opacity from depth, discard at the shoreline, 16 ripple slots | A `#### The near band` paragraph: derive, do not author; one ring buffer, drawn once |
| `partitioning-lod.md` | Tiers by representation; no density axis | `count = ceil(full · density)` over a hash-sorted instance list, plus per-type `dist/chunk` | A `#### How many` subsection next to "What to count" |
| `art-bible.md` (audio) | Buses, ducking, one generated space | The generator set: filtered-noise beds, a detuned pad with a chord clock, `tone/burst/chirp` | A `#### The generator set` list: five primitives and what each is for |
| `art-bible.md` (light) | Emissive mutation channels are the readable signal | Vertices carry `acol` + `aglow`, so glow is per-vertex and per-species, not per-material | A line under the emissive rule: glow is an attribute, so a plant can glow at the tips only |
| `ui-inventory.md` §Text | Species have names; no catalogue rule | A catalogue entry is `{id, name, latin, protos, blurb}` and `protos` binds species to meshes | Extend the text section with the species record and its regex binding |
| `state-machines-and-invariants.md` | Persistence rules are server-side | A reader that distrusts its own save: type every field, cap lists, re-spawn only what is missing | A client-persistence row: the shape of the record and the distrust rule |
| `improvement-plan.md` 3-D | Renderer cost and image quality, no preset tuple | Five numbers, one key, rebuild on change | One sentence in 3-D's acceptance list |

---

## 16. Limits of this reading

- **Not run.** No frame times, no draw-call counts, no measurement of the
  truncation trick's visual cost. Every performance statement above is a reading of
  the code, not a profile.
- The ~24 700 formatted lines of three.js r187 were not read; three.js is a
  dependency we already have at 0.187.
- The 8.6 MB world payload was parsed by header only. The per-mesh vertex counts
  and the exact instance totals are not reported here.
- §8's planet shader body was read for its inputs (`uType`, `uSeed`, `uRing`,
  `uAir`, `uCloudy`, `uEmit`, `uGas`) and not line by line.
- **Coverage.** Of the ~6 300 non-three.js lines: read at function level —
  `od`, `rd`, `Iv`, `Lv`, `Ic`, `ad`, `Nv`, `ld`, `cd`, `ud`, `dd`, `S` (the
  reflection camera), the instance pool and planet forge, the player/ship class,
  the Hesper body table, `Rd`/`Cd`/`Pd`, `Ur` (targets, save, restore, reset),
  the audio class, the quality presets and the boot sequence. Skimmed only: the
  finale, the mantas, the journal UI internals, photo mode, and the camera and
  input bindings. Every system named in a heading above was read; the ones that
  are not named were not.
