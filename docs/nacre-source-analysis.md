# NACRE — independent source analysis

**Scope:** one external repository, read in full, and what of it is worth taking
into this one. Every claim below is cited to `index.html` at the commit named in
§1; nothing here is inferred from the game's marketing copy, and no NACRE code has
been copied into this repository.

**Jump to:** [1. What is in the repository](#1-what-is-in-the-repository) ·
[2. Engine shape](#2-engine-shape) · [3. What to take, ranked](#3-what-to-take-ranked) ·
[4. What not to take](#4-what-not-to-take) · [5. A first slice](#5-a-first-slice) ·
[Part II — the systems Part I skipped](#part-ii--the-systems-part-i-skipped) ·
[Part III — what it says about our documentation](#part-iii--what-it-says-about-our-documentation)

**Second pass (2026-11-30).** Part I covered the renderer, the world builder and
the world layout. Part II covers what it did not: the body, the camera, the audio
architecture, the environment state machine, streaming and save/resume. Part III
is the part that matters for our own paperwork — it takes each place where a
document here leaves a question open and names NACRE's working answer to it, with
the line to check.

**Method:** `git clone --depth 1`, then a scanner over the single source file to
list shader programs, registered meshes, GLSL include blocks, top-level functions
and constants, followed by line-window reads of every render pass, the world
builder, the audio layer and the narrative runtime. Line numbers are from
`index.html` as shipped. Findings about our own client are from
`apps/client/src`, `docs/improvement-plan.md` and `docs/art-bible.md`, not from
the plan documents.

**Sibling analyses (2026-12-01).** `lantern-shallows-source-analysis.md` and
`a-journey-source-analysis.md` apply the same method to two further browser
games. This document stays the reference for the post chain, the cascades, the
body and the audio routing; the two new ones cover water depth meshes, planet
clipmaps and terrain/cover validation, and each cites this file rather than
restating it.

---

## 1. What is in the repository

| | |
|---|---|
| Upstream | `https://github.com/ainthropos5-beep/nacre` |
| Licence | MIT, `Copyright 2026 ainthropos`, full text in `LICENSE` |
| Files | `README.md` (one line: "yes only 700 KB"), `LICENSE`, `index.html` |
| Code | **721 157 bytes**, 2 888 lines, one async IIFE |
| History | three commits — `4f021e8` "Create README.md", then `11f055f` and `cb7a612`, both "Add files via upload" (2026-11-29) |
| Runtime | raw **WebGL2** (`antialias:false, depth:false, preserveDrawingBuffer:false`) |
| Assets | none. No image, model, font or sound file |
| Build | none. Two inline scripts, one inline stylesheet, strict CSP with SHA-256 hashes (line 2) |
| Tests | none |

It is a first-person, walk-and-listen narrative game about grief, set on a shell
the size of a small country, with a 14-shot film mode, a chapter scrubber, a
journal and about 160 sound IDs. Everything on screen — geometry, materials,
noise, sky, clouds, water — is generated at boot by shader or by JavaScript.

**53 fragment programs**, **63 registered base meshes** (plus numbered variants),
**9 GLSL include blocks**, and a narrative manifest whose `lines` array is the
largest single data block in the file.

### The one finding worth stating plainly

**The sound is a container, not content.** `window.NACRE_AUDIO` (line 51) maps
every ID to the integer `1`, and `clip()` (line 2610) treats `1` as "fetch
`audio/<id>.webm`". That directory does not exist, so every `play()` resolves to
`null` and the game runs silent for speech and effects. What *is* real is a small
procedural score engine — convolution reverb with a generated impulse, a
six-oscillator detuned pad, FM bells, filtered noise thunder (lines 2579-2592) —
and an `OfflineAudioContext` renderer for the whole film soundtrack (line 2836).
So the ambitious audio manifest is a design note, and the part that actually works
is the synthesised bed. Read it as "here is the shape of a 160-cue sound design",
not "here is 160 sounds".

---

## 2. Engine shape

The frame is a full deferred pipeline with a real post chain, which is the part
that matters to us (line 2383):

1. **LUT + environment**: sky-view, transmittance and multiscattering LUTs
   (1378-1403), one cube face of the probe per frame (`F.frame % 6`, 2391).
2. **Culling**: four shadow cascades plus the main view, each with its own
   distance band and LOD bias (`minR = [0,.55,2.6,18]`, `lodBias = [1.5,2.2,3.2,5]`,
   2393); terrain tiles selected into the same lists.
3. **Shadows**: four cascades, a dedicated terrain shadow shader, then skinned and
   static casters (2397).
4. **G-buffer**: albedo+AO, octahedral normal+roughness+metal, emission+material
   model, and motion vectors (1608-1617).
5. **Half-res depth/normal** (`P_linz` → `P_half`, 1806-1811).
6. **Screen-space GI** from the depth pyramid, temporally accumulated and blurred
   (1812-1840), then **SSR** into the same temporal machinery (1841-1853).
7. **Lighting**: sun with soft cascaded shadows + contact shadows + cloud shadow,
   ambient from the probe, GI, SSR, a box-projected interior probe for the
   cathedral interior, and a per-material BRDF with three extra lobes (thin film,
   cloth, glass) (1872-1914).
8. **Clustered point lights** as instanced screen-quad spheres (1915-1930).
9. **Sky, volumetric clouds, volumetric light** — each temporally reprojected
   against motion vectors (2405-2407).
10. **Composite** fog/clouds/volume by depth-aware bilateral upsample (1950).
11. **Forward**: water as two camera-centred radial meshes, then the authored
    forward hooks (2411-2412).
12. **Post**: TAA → motion blur (with per-shot shutter) → DOF (aperture per shot)
    → 7-level bloom → histogram auto-exposure with clamps → grade, grain,
    vignette, fade (2419-2427).

Quality is three static presets plus an **auto** mode that scales render
resolution in 10 % steps from an EMA of frame time, with a 420-frame hold after
each change to stop it oscillating (2839-2848).

---

## 3. What to take, ranked

Ranked by (visible impact × fit to our gaps) ÷ cost. The first two close items we
have already written down as missing: `improvement-plan.md` 3-D.2 ("no HDR
target, bloom or post chain") and 3-D.3 ("shadows are one map on a timer").

| # | Take | Fixes | Cost | Where it is in NACRE |
|---|---|---|---|---|
| 1 | HDR target, exposure and tonemap; bloom last and low | 3-D.2 | M | 2419-2427, 2201-2241 |
| 2 | Cascaded shadows with receiver-plane bias + contact shadows | 3-D.3, art-bible pillar 1 | M | 1729-1733, 1885-1890 |
| 3 | Void-and-cluster blue noise + baked material texture array | everything downstream | S | 404-417, 450-465 |
| 4 | Baked wave field + camera-centred radial ocean mesh | water | S | 1968-1977 |
| 5 | Half-res depth/normal, then screen-space GI (and later SSR) | flat ambient | L | 1806-1853, 1959 |
| 6 | Min/max height pyramid + range-morph terrain skirts for the far band | planet LOD | M | 649-681 |
| 7 | Camera rails baked before scatter, so nothing blocks a sightline | world layout | S | 1300-1322 |
| 8 | Async beat scripts for directed moments | narrative authoring | S | 2771, 2785-2802 |
| 9 | Vertex-shader animation modes instead of per-organ CPU updates | plant motion | S | 1541-1554 |
| 10 | Auto-quality EMA with hold | feel on weak GPUs | S | 2847-2848 |
| 11 | Audio architecture: four buses, ducking, generated reverb, footsteps from terrain | art-bible: audio direction open | M | 2602-2620, 2721 |
| 12 | Environment target/current contract, and temporal invalidation on a cut | SM-08, and TAA/exposure correctness | S | 2696-2697, 2880 |
| 13 | Message catalogue with speaker, tag and duration per line | ui-inventory: no catalogue | S | 2672-2677, 2771 |

### 1. The post chain, which is a worked example of our missing 3-D.2

**Read this against pillar 3.4 first.** `game-vision.md` §3.4 lists "bloom and
grading as a substitute for lighting" as a way to break the pillar. Nothing below
is a substitute for lighting: the parts that matter are the HDR target (so
emissive values stop clipping), the histogram exposure with clamps (so day/night
is readable without re-authoring every material), and a tone curve. Bloom is the
last 10 % of the chain and should stay there — NACRE's is a seven-level pyramid at
a 0.62 up-mix, which is a soft veil, not a glow effect. The grade is one exposure
multiply, a saturation scalar and a warm/cool balance, all of which our palette
already implies.

Concrete and portable, in this order: motion blur sampling the scene with a
reprojected velocity buffer and a per-shot `shutter`; DOF as a separate gather
with a circle-of-confusion from `aperture` and `focus` (both are per-shot
animated values, which is how a 14-shot film gets its look); seven bloom
downsamples with a 0.62 up-mix; a **log-luminance histogram** average with
`expLo`/`expHi` clamps and a 1.8/s adaptation rate that snaps on cuts
(`F.expSnap`, 2425); and a final pass that does exposure, saturation, warm/cool
grade, sharpen, vignette and blue-noise dither in one draw. Our client sets
`LinearToneMapping` so exposure is a no-op and clips emissive mutation channels;
this is the smallest complete design that stops that.

### 2. Cascaded shadows — the specific math worth copying

The cascade setup itself is ordinary (four splits at 26/110/480/2300 m, 2048²
each, per-cascade texel world size `uShT`). What is not ordinary is the
filtering, and it is where the visible quality lives (1885-1890):

- **Normal offset scaled by texel size and grazing angle**:
  `w + n*texel*(.9 + 2.4*sqrt(1-nl²)) + sun*texel*.4`. Cheap, and it kills most
  acne without any depth bias.
- **Receiver-plane bias from a blocker gather**: 8 taps of a pre-filtered depth
  array, keep only taps in front of the receiver (`d > p.z + 2e-5`), average the
  blocker depth, then turn the *depth gap* into a penumbra radius
  (`gap*.016/texel`, clamped 1.1–26 texels for cascade 0, 0.9–12 beyond). The
  result is contact-hardening soft shadow from one map and no extra pass.
- **12-tap Vogel disk** with a golden-angle rotation for the final estimate.
- **Cascade edge blend**: when `max(|p.xy-.5|)` crosses 0.44→0.485, mix in the
  next cascade's single tap. No visible seam, one extra fetch only at the border.
- A separate `shadowHard` for volumetrics and a `shadowPCF` used only where a
  transmissive (leaf) surface needs a second, cheaper lookup.

There is also **`contact()`** (1890): ten taps down the sun ray in screen space
against the linear depth buffer, which darkens the crease where a plant meets the
ground — the "contact shadow under a near plant" that 3-D.3 says we lack.

### 3. Blue noise and baked materials

`bakeBlueNoise()` (404-417) is a ~30-line void-and-cluster generator producing a
64² two-channel RG8 texture at boot. It is then the jitter source for volumetric
steps, SSR importance sampling, SSAO directions, dither and TAA — one asset, no
download, no per-frame hash noise. For "painterly materials, no photographic
high-frequency texture" (art-bible pillar 3), `bakeTextures()` (450-465) is the
other half: eight 1024² slices of a `sampler2DArray` baked by shader, each slice a
height field converted to a normal map at a per-material strength
(`str = [9,9,7,5,8,6,9,6]`), with an explicit material enum (467) from NACRE and
GOLD through BARK, LEAF, MEMBRANE, MOSS, JADE, SHELL, EYE. Zero assets, one
palette, guaranteed consistency — the thing our art bible asks for and our
`organPalette.ts` solves per-organ rather than per-material.

### 4. Water: bake the spectrum, then draw rings

`P_wave` (1968-1971) sums 44 directional deep-water waves — wavelength from a
seeded hash, dispersion `w = sqrt(9.81k)`, amplitude `0.105/l^1.28` — into a 512²
RGBA16F texture holding height, slope and curvature, once per frame, then mips
it. The water shader samples that field with a mip chosen by distance instead of
evaluating waves per pixel. The mesh is a **camera-centred radial grid** with
exponentially spaced rings (`r = 0.4*(420000^t - 1) + 12t`, 1977): 190 rings ×
300 sectors covers 0 m to the horizon with no popping and a fixed vertex count,
and a second small grid does the interior pool. On a planet, the same construction
gives an ocean shell that never runs out of vertices at the horizon.

### 5. Half-res depth/normal, and what it enables

`P_half` (1809-1811) builds a half-res depth+normal buffer by picking, per output
pixel, either the nearest or the farthest of four texels according to screen
parity — a dilation that keeps both silhouettes without a separate pass. Every
screen-space effect then traces this buffer, and every consumer upsamples
bilaterally weighted by absolute depth difference (`upDepth`, 1959). The GI that
sits on top (1812-1829) is horizon-based: 2 slices × 6 steps each side, with the
cosine-weighted visibility integral solved analytically rather than accumulated
per step, then neighbourhood-clamped temporally (±1.6σ) and depth/normal-blurred.
That is the cheapest path from "flat ambient + one directional light" to
ambient occlusion that responds to a canopy.

### 6. Terrain: the pyramid, and the skirt trick

The interesting part is not the quadtree — ours is chunked and better tested. It
is two details (649-669, 677-681):

- **Min/max height pyramid** built from the 2048² outer heightmap at 8 levels, so
  a tile's vertical extent is known before it is visited and the frustum test is
  an AABB test, not a centre-distance test. Cheap rejection of whole mountain
  ranges behind the camera.
- **Range-morph skirts**: each tile instance carries `uRange`; in the vertex
  shader, once the tile is past 45 % of its range, the outer ring of vertices is
  pulled inward by up to two grid cells (`g -= fr*m`). Cracks close by vertex
  morphing, with no stitching geometry and no halo samples. That is a real
  alternative to drawing a stitched ring where the fine play disc meets the
  coarse band — worth measuring against the current crater rim work.

### 7. Bake the camera path, then reject scenery near it

`SHOTS` (1300-1314) is 14 keyframed shots: position, look-at, FOV, roll, exposure,
cloud cover, rain, wind, fog, indoor blend, core light. `railLUT` (1317)
re-parameterises each Catmull-Rom curve by arc length so camera speed is uniform
regardless of control-point spacing. Then — the trick — every rail is sampled into
`KEEP`, and `pathClear()` (1322) rejects any scattered tower, tree or rock within
13 m of any sample. Scatter can never block a scripted view, and the world builder
runs before the player ever sees it.

We have the same problem in a different form: spawns, vistas and the orbit descent
must not be occluded by procedural growth. Running the sightline set first and
treating it as a placement exclusion is a few lines, not a system.

### 8. Beat scripts as coroutines

Directed moments are `async` functions that read top to bottom (2785-2802):

```js
await say('n10');                       // subtitle, waits for its own duration
await until(() => dist(p, a) > 7);      // wait for the player to act
const c = await uiChoose([...]);        // a choice, "say nothing" included
await race(until(() => near(x, 22)), wait(14));
```

Cancellation is a run token (`ST.run`), `say()` queues through a promise chain so
lines never overlap, and `Enter` sets `ST.skip`. Two details are worth stealing
regardless of the engine: **`say()` falls back to `max(1.9, text.length*0.064)`
seconds when no voice clip exists**, so a scene is authored once and works with or
without audio; and a line is chosen from the player's own stats
(`still/total > .30 ? 's2' : back > 7 ? 's3' : …`) — the character comments on how
you played, which is a design idea we can use in the journal rather than in
cutscenes.

### 9. Animation modes in the vertex shader

`animL` (1541-1549) is eight modes — sway, flap, bell, tentacle, manta, spin,
flutter, breath — selected by a per-vertex enum packed into a material attribute,
with the per-instance seed and a per-vertex weight. `sway()` adds a two-scale gust
from the wind direction and a dot-product phase over world position, so a whole
forest moves coherently for free. No skinning, no CPU update, no animation clips.
Our plants already animate; moving the modes into the vertex shader and driving
them from a packed attribute would remove per-organ updates and give the canopy a
single wind field, which is what art-bible pillar 1 is asking for.

---

## 4. What not to take

- **The single-file architecture.** 721 KB of one HTML file with no build, no
  modules, no tests and no type checking is a delivery format, not a design. The
  file is legible only because of consistent local conventions (`GLSL.*` includes,
  `P_*` programs, `MB` builders), and it has one commit.
- **The instance data path.** Instances are read with `texelFetch` on a float
  texture indexed by an integer vertex attribute (1532), a WebGL2 workaround for
  having no storage buffers. WebGPU gives us storage buffers; porting this would be
  a step backwards.
- **The CSP.** Two inline scripts pinned by SHA-256 (line 2) is correct for a
  single artifact and impossible for a Vite build without regenerating hashes on
  every build.
- **The probe cadence.** One cube face per frame (2391) means a probe six frames
  stale; fine for a walking game with a static sun, wrong for anything that has to
  respond to a player-placed light.
- **Quality presets tuned for one machine.** Ultra assumes 4096² shadow maps and
  260 000 scatter instances; auto-mode assumes a desktop GPU budget. Our client
  also runs on integrated graphics.
- **The narrative tone.** It is specific and good, and it is not ours. Take the
  runtime, not the lines.

Licence: MIT permits reuse with the copyright notice. Given the `noai, noimageai`
robots meta and the single "Add files via upload" commit, if we port the shadow
or post code we should keep the notice in the header of the ported file and say
where it came from.

---

## 5. A first slice

The cheapest change that makes the client look different on the next run, in
order, each independently shippable:

1. **Blue noise + material array** (a day). Generate the 64² void-and-cluster
   texture and two or three baked material slices at boot; use the noise for the
   existing dither and AO sample rotation. No pipeline change.
2. **HDR target and a minimal post chain** (a few days). Render to a float target,
   tone-map it, add a histogram exposure with clamps, then grade/grain/vignette in
   the final pass. Add bloom last and keep it low; §3.4 of `game-vision.md` is
   explicit that grading is not a substitute for lighting. This is 3-D.2, and it
   unblocks the emissive mutation channels that are currently clipped.
3. **Cascades, then contact shadows.** Two cascades at first, with the normal
   offset and the blocker-gather penumbra; add `contact()` in the same pass. This
   is 3-D.3 and art-bible pillar 1, and it is the single largest visual win
   available to us.
4. Then measure before going further: half-res depth/normal plus screen-space GI
   is the next tier, and it should be decided on a frame budget, not on how good
   it looks in a still.

Deferred until there is a reason: SSR, volumetric clouds, skeletal creatures,
facial morphs, the film-mode rail system (we have no film mode), and the audio
manifest.

---

## Part II — the systems Part I skipped

Everything here is still cited, still MIT, and still judged against our own
documents rather than against the game's genre.

### The body: a spring per degree of freedom, then IK (`Motion`, 2622-2663)

One class drives every character in the game, and its contract is small enough to
write down:

- **Every DOF is a named damped spring**: `sp(key, target, freqHz, damping, dt)`
  integrates `v += (w²(target−x) − 2ζwx) h` with `h = dt / ceil(dt·f·8)`, so a
  stiff channel stays stable at a long frame. `kick(key, impulse)` adds a jolt;
  landing and footfall use it.
- **Gait is phase-based, not animation clips.** A duty factor lerps 0.64 → 0.46
  with speed and 0.34 at a run; stride lerps with speed; `Tc = stride / speed`;
two feet at phase `φ` and `φ+0.5`. The swing foot targets `hip + velocity·aheadOf`
  — where the body *will be* when the foot lands — which is why it does not skate.
- **The body reads the feet, not the other way round.** Per-foot `load` becomes
  pelvis sway, pelvis yaw, pelvis roll, and a height drop solved from the stance
  ankle; acceleration becomes lean and a lateral bank; yaw rate becomes twist.
- **Legs are two-bone IK** with a pole vector (`ik2(hip, ankle, 0.442, 0.452,
  pole)`), so kneel, air and glide are three different *targets*, not three poses.
- **Arms are springs aimed at poses**: `aim(q, target, k)` slerps the whole limb
  toward a named pose by a scalar, so `reach`, `listen` and `carry` compose.
- **Cloth is a verlet chain** with stiffness, drag and gravity, three constraint
  iterations, capsule collision against the body's own limbs, a ground floor, and
  a wing-out rest pose that opens with glide (2652-2663).

Why it matters to us: `game-vision.md` §3.1 is "you are the body", and the
strongest impression of a body comes from *lag* — lean before turn, foot before
weight. A list of channels with a frequency and damping each is a specification we
could write without porting a line of their code, and it is the kind of thing that
silently rots without one.

### The camera: a state table, not a controller (`2738-2743`, `2694-2699`)

| State | Boom | FOV | Other |
|---|---|---|---|
| Walk / still | 4.4 m | 57° | shoulder 0.5 m |
| Glide | 6.2 m | 66° | — |
| Mounted (large) | 5.4 m | 64° | bank from yaw rate |
| Mounted (fast) | 19 m | 64° | bank, 0.25 roll into the rig |
| Breathing | 4.4 m | 50° | aperture widens |
| Listening | 4.4 m | 52° | aperture widens |
| First person | 0.05 m | 57° | +0.22 m eye offset |

Every one of those is an exponential lerp with a per-state rate (`1−exp(−dt·2.6)`
for the boom, `2` for the FOV), so a state change is a settle, not a cut. The
collision half is the interesting part:

- `camBlock(a, b)` (2694) is a cylinder sweep over a 40 m spatial hash — a
  quadratic against each widened cylinder, five samples along the boom, and it
  returns `t ∈ (0,1]`. The boom then uses **asymmetric smoothing**: `camT` snaps
to the blocked value immediately and only eases back out at 3/s, so the camera
never spends a frame inside geometry.
- `floors(x, z, y)` (2696) returns "the highest floor not above `y + 0.75`" and is
  hand-authored for every walkable surface — the shell's terraces, the well stair,
  the corridor ramps, moving platforms. It is the entire step-up system, and it
  is one function.
- Walls are separate clamps (`naveWalls`, 2702): keep `r` inside the shell radius,
  keep the corridor's `|x|` outside 27 m, push out of the portal frame.
- Shake is a decaying scalar (`exp(−3dt)`) injected by *world* events — a nearby
  colossus footfall sets `shake = max(shake, 0.10·sat(260/dist))` (2733).

We already have a spring arm (`docs/controls.md` names it in the dev-camera row)
and orbit caps. What we do not have written down is the table: which screen state
asks for which boom, FOV and damping, and the rule that a blocked boom snaps in
and eases out. That table is a page, and it is the difference between "the camera
feels fine" and a camera that can be tuned by anyone.

### Audio: four buses, one limiter, and rules that are decisions (2602-2620)

This is the most complete answer in the repository to a question our own art bible
used to leave open (until 2026-11-30, `art-bible.md` line 3 said audio direction
was still open; its `## Audio direction` section now records the routing below).

- **Chain**: sources → bus → `DynamicsCompressor` (threshold −10 dB, ratio 4,
  attack 4 ms, release 220 ms) → limiter (threshold −6 dB, ratio 20) → destination.
  Buses are `master`, `music`, `amb`, `sfx`, `voice`; `music` and `amb` pass a
  shared low-pass so "listening" can dull the world without dulling a voice.
- **Reverb is generated**: a 4.5 s stereo impulse built from filtered noise with
  a `(1−t)^2.8` tail and a 700-sample fade-in, into a `ConvolverNode` at 0.5, with
  a 0.25 send from `sfx` and 0.10 from `voice`. The reverb return's gain rises from
  0.28 outdoors to 1.1 indoors (`lerp(.28, 1.1, F.indoor)`, 2618) — the indoor
  room is the same reverb, turned up.
- **Ducking is a rule, not a hand animation**: while `SND.talking`, music → 0.42
  and ambience → 0.6, both at a 0.5 s time constant (2618). Speech does not duck
  itself.
- **Listening is a filter, not a mute**: `SND.lp` sweeps 20 kHz → 620 Hz at a
  0.12 s constant as the listen key is held.
- **Positional audio is HRTF** with `refDistance 6`, `maxDistance 4000`,
  `rolloffFactor 1`, per-cue overrides (`ref` for a close voice, 60-80 m for a
  colossus).
- **Ambience beds are per place**, crossfaded by weight (`ambience(want)`, 2617):
  a map of id → 0..1, looped sources whose gain is set every frame. Entering a
  biome is a weight change, not a track change.
- **Footsteps come from the ground functions**: `stepSound()` (2721) picks
  `stone / salt / wet / sand / grass` from the same `biomesJS` and `heightAt` the
  renderer uses, picks one of four variants, randomises rate ±6 % and volume with
  run speed, and fires on stride half-phase from `playerStep` (2715). The sound of
the world is derived from the world, so it cannot disagree with it.
- **Music loops before its tail**: the deck schedules the next pass at
  `duration − 7 s`, fades 2.2 s, and restarts (`spin`, 2616). A token
  (`SND.tok`) cancels a stale crossfade, so two tracks never overlap after a fast
  scene change.

What is *not* there: the samples. `PACK[id] === 1` means "fetch `audio/<id>.webm`"
and the directory does not exist (2601-2610), so `play()` returns `null` for every
cue and the game runs silent. The architecture is real; the content was never
uploaded. If we take the architecture, the lesson is to ship one cue end to end
before writing 160 names.

### The environment contract, and why a cut needs three throwaway frames

`GAME.env` is the *current* environment; `GAME.envT` is the target;
`GAME.envK` is the rate. `setEnv(target, rate)` writes the target, `snapEnv`
jumps, and every consumer reads `env` — clouds read `cov`, rain reads `rain`,
vegetation reads `wind`, materials read `wet`, audio reads the same struct, and
`keyLight()` derives sun colour and elevation from it (2696-2697, 2718). No
consumer is allowed to read the target. This is precisely what
`state-machines-and-invariants.md` SM-08 says we are missing: *"`applyWeatherState`
only sets targets; `update` lerps toward them. But `isRaining` and
`currentWeatherState` switch instantly, so rain particles and lightning react
before sky/fog finish blending. There is no transition state or timer."*

The second half is the temporal contract. Every effect that keeps history has a
reset flag: `F.reset` (TAA + GI + SSR histories), `F.expSnap` (exposure jumps
instead of adapting), `F.lumReset`, and `DIR.cutKey`, which is a
string that changes whenever the camera cuts. When it changes, the loop runs
**three full frames at 1/240 s that are never shown** before resuming (2880), so
the buffers are warm at the new camera. That is the invariant our effects will
need the day the first temporal pass lands, and it is cheaper to write now than to
debug later.

### Streaming: hashed chunks with recycled instance rows (2447-2469)

Scatter is a two-level chunk grid (192 m and 56 m) with a **fixed 256-item budget
per chunk**; a chunk's contents are a pure function of
`mulberry(cx·73856093 ^ cz·19349663 ^ level·83492791)`, so a chunk regenerates
identically after being unloaded. Unloaded chunks return their instance rows to a
free list (`SCAT.free`) instead of shrinking a buffer, so the GPU buffer is
allocated once. Each level applies its own content rules — level 0 skips
`r < 1640 m` so the coarse ring never intrudes on the fine world, level 1 skips
rock sizes it cannot resolve.

We already place things by hash (`planet-scale.md` §3.4). The two parts worth
comparing are the **fixed per-chunk budget** (a chunk can never blow the frame)
and **row recycling** (no reallocation on a boundary crossing).

### Mesh LOD by generator quality, not by decimation (`1372-1374`, `565-568`)

Every character is generated three times at three quality scalars —
`mkStrider()`, `mkStrider(.45)`; `mkFolk()`, `mkFolk(.36)`, `mkFolk(.17)` — from
one generator that takes `q` and rounds its segment counts through it
(`n = k => max(6, round(k*q))`). Nothing is decimated, so a low LOD is a
*simplification of the same form*, not a shrunken high LOD, and the bounds are
computed from the generated mesh. `regMesh` then sorts LODs by distance band and
draws with a 400 000-triangle visibility cap.

For `plant/PlantMeshBuilder.ts` this is a stronger contract than a triangle
budget: `q` is documented once (what it may change: segment counts, leaf density,
micro-detail; what it may not: silhouette, colour, placement), and every LOD is
the same generator at a different `q`. Our `partitioning-lod.md` describes tiers by
representation (mesh / impostor); this describes tiers by *input*.

### Save and resume: a beat number, validated on read (`2772-2773`)

One `localStorage` key holds `{v, beat, journal, stats, layers, mantle, done,
six}`. `loadGame()` re-types every field (arrays filtered to strings, capped at
200), and `ST.wanderOnly` loads the save but refuses to advance the story — a mode
that exists so "wander the world" never damages a run. `Begin this part again`
re-runs one beat without touching the journal.

The pattern to steal is the *shape*: a small, versioned, written-on-beat record
whose reader distrusts it. Our persistence docs are server-side and far more
rigorous; the client-side half (what the browser keeps, and what it does with a
corrupt value) is not described anywhere in `docs/`.

### The message catalogue (`MANIFEST.lines`, `WHO`, `plain`, `variant`, 2672-2677)

Every spoken line is an ID into one table: `LINES[id] = {t, v}` where `t` is text
with `[...]` pause tags and `v` is a speaker key; `WHO[v]` maps the key to a
display name; `plain(t)` strips the tags for the subtitle; `variant('step_salt', 4)`
picks a numbered take; `prefetch(...)` warms the next two cues before the player
reaches them. `say()` computes a duration from the clip if there is one and from
`max(1.9, len·0.064)` if there is not (2771), so the same scene works muted.

The subtitle surface is one element with three rules worth copying: `aria-live="polite"`,
a CSS variable `--subs` that scales *every* subtitle size (speaker label included),
and a speaker line in the accent colour above the text. There is no per-character
styling and no second place where a line can appear.

---

## Part III — what it says about our documentation

This is the part with the least to do with rendering and the most to do with the
next month. Each row is a place where a document here says something is open, and
NACRE's working answer to it. The right response is usually a **section in the
existing file**, not a new file.

| Our document | What it says today | What NACRE answers | Where it would go |
|---|---|---|---|
| `art-bible.md` | ~~"audio direction (C06) … still open"~~ | The whole bus/duck/reverb/footstep architecture in Part II | **Done 2026-11-30, then refitted to this game:** `## Audio direction` is written — the buses, a `mustHear` duck, the medium filter (air/water/buried), one generated space with an enclosure gain, and contact sounds read off the one surface function. The single-player parts were cut: no footsteps (the player is rooted), no narration, and no "indoors" gain in a world with no buildings |
| `ui-inventory.md` | "Text is inline strings inside builders; there is no message catalogue" | `LINES` / `WHO` / `plain` / `variant` / `prefetch`, and the 0.064 s-per-character fallback duration | A `## Text` section: one table keyed by ID, speaker keys resolved in one place, tags stripped for display, duration from clip or length |
| `ui-inventory.md` | "Three styling systems, not one", ~60 inline style blocks in `main.ts` | A 40-line stylesheet with 7 root tokens (`--ink --dim --line --amber --sea --glass --subs`), two font stacks, one `:focus-visible`, one `prefers-reduced-motion` block, one phone breakpoint | Not a rewrite plan — a **token list** as the target, so a component can be judged against it without a migration |
| `compliance-policy.md` | T40 still needs "age gate, terms of service, privacy policy, parental rules" | The title-screen disclosure (`#careful`, line 43): what the game contains, that it sends nothing anywhere, what it keeps in the browser, that it is best with headphones, and "stop whenever you like" | A `## What the player is told` section: the plain-language note, where it appears, and the rule that it must match `config/compliance.json` |
| `improvement-plan.md` 2-C | Accessibility acceptance is "`prefers-reduced-motion` for shakes/toasts" | Reduced motion also defaults **flash softening on** (2843), subtitle scale is a user slider, choices are keyboard-numbered, the gamepad drives menu focus with d-pad + A, and `H` hides all writing | Widen 2-C's acceptance line; it is currently narrower than what we already ship in components |
| `state-machines-and-invariants.md` SM-08 | "There is no transition state or timer" | `env`/`envT`/`envK` with `setEnv(target, rate)` and `snapEnv(target)`; every consumer reads the interpolated value | Formalise SM-08 exactly as written there: target, current, rate, and the rule that no consumer may read the target |
| `state-machines-and-invariants.md` (whole) | No rule for temporal buffers | `F.reset` / `F.expSnap` / `F.lumReset` / `DIR.cutKey`, and three unseen warm-up frames after a cut (2880) | A new invariant, `INV-RS-…`: a teleport, camera cut or respawn invalidates every history buffer, and the first frames after it are not presented |
| `partitioning-lod.md` | Cost is described in prose ("draw calls scale with organs"), with no counters | `stats.draws/tris/inst`, `VIS_CAP = 400000`, per-mesh-and-LOD profiler (`__prof`), quality tiers as one tuple | A `#### What to count` subsection: four counters, and the rule that only render scale moves at runtime (2839-2848). Written here rather than in `tick-budget.md`, whose subject is the server tick, not the frame |
| `partitioning-lod.md` | Tiers described by representation (mesh, impostor, band) | A generator quality scalar `q` with a documented contract for what it may and may not change | A paragraph under the plant mesh section: the same generator at three `q`, no decimation, bounds from the generated mesh |
| `controls.md` | Bindings, gestures and a dev-camera row; no feel spec | The camera state table (boom, FOV, damping per state), asymmetric spring arm, step-up function, walls as clamps, shake injected by world events | A `## Camera feel` section, and the seven-row table from Part II |

**Applied so far (2026-11-30).** `art-bible.md` §Audio direction (the whole
routing); `state-machines-and-invariants.md` SM-08 shape and the new `INV-RS-17`;
`ui-inventory.md` §"What a single system would have to publish" and §Text;
`controls.md` §Camera feel; `partitioning-lod.md` §"What to count" and §"LOD by
generator input"; `compliance-policy.md` §"What the player is told"; and the 2-C
acceptance list in `improvement-plan.md`. Each one copies a *decision* and cites
this file for the reasoning, so the two cannot drift apart silently.

They were then **refitted to this game** rather than left as a port: the audio
section lost footsteps, narration and the "indoors" gain and gained calamity
phases in the beds, the underwater/buried medium filter and contact sounds; the text
section lost captions and prefetch and gained `CALAMITY_WARNING` slots, the
log-versus-toast split and "a forecast is a fact"; the camera section gained the
planet view, the Root Sight soil rule and junction framing; the LOD section gained
"a tier may not drop mutation information". The reference is cited where a number
came from it; the rules are ours.

### What does not transfer to our documents

- **The narrative delivery.** Pillar 3.5 lists "narrators" as a way to break
  `game-vision.md`, and NACRE is a narrated game. Its dialogue, its journal and its
  chapters are the opposite of what we are building. The runtime (`async` beats,
  cancellable by a token) transfers only if we ever author a directed moment —
  the first dark, a season end — and even then we want the beat runner, not the
  voice.
- **The single-file structure as a documentation shortcut.** NACRE needs no docs
  because it is 2 888 lines with consistent local conventions and one author. We
  are a repository with a server, a client, a protocol and ten thousand plants;
  the conventions have to be written down, which is why the table above points at
  sections rather than at code to imitate.
- **The 160-name audio manifest.** It is a naming scheme with no content behind
  it. A doc that lists cue names without a rule for who owns the file is the
  failure mode this repository's `tunables.md` exists to prevent.

### The documentation slice, in order

1. **`## Audio direction` in `art-bible.md`** — the only pillar with an explicit
   "open" note from the file's own author. It is also the cheapest to write,
   because the decisions (four buses, duck on speech, filter for listening,
   footsteps from terrain) are already settled in our codebase's vocabulary.
2. **The temporal invariant** in `state-machines-and-invariants.md` — one row, and
   it prevents a class of bug that is very hard to see after the fact.
3. **`## Text` in `ui-inventory.md`** — a stated known gap, and the shape is small
   enough that writing it down is a design decision rather than a migration.
4. **`## GPU side` in `tick-budget.md`** — we measure the server and not the
   frame; Part I found the shadow and post work that will need the numbers.
5. **`## What the player is told` in `compliance-policy.md`** — T40 will need it,
   and writing it now keeps the policy and the product saying the same thing.
