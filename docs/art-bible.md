# Art bible

**Status:** in use (T00). Owned by the C-series rendering tasks; updated at every gate. The pillars, the organism anatomy, the mutation-signature rules, the water rules and the audio routing are populated; the sky/weather palette notes (C03) are still open.
**Source of truth:** DESIGN.md Part 19. This file exists so every AI session shares
one visual language; it is not a second spec. The experience these pillars are in
service of — how each place and moment is meant to feel — is
[`game-vision.md`](./game-vision.md).

## Pillars

1. Light is the hero — warm direct light, cool shade, visible canopy shadows.
2. Readable silhouettes — detail lives in gradients and shader noise.
3. Painterly materials, believable forms — no photographic high-frequency texture.
4. Quiet interface — the HUD disappears into the world's palette.

## Direction

Stylized naturalism (D-18). PBR-lite, one directional light, hemispheric ambient,
rim light on plants, aerial-perspective fog.

**What is built, and what is still direction (verified 2026-11-16):**

- *Built:* the shared atmosphere model (`renderers/environment/atmosphere.ts`,
  one air for ground, plants and the sky), the underwater medium
  (`underwater.ts`, §Water below), sky dome and celestial arcs, weather tinting.
- *Direction only:* **per-time-of-day colour grading** and any bloom or exposure
  work. The client sets `LinearToneMapping` so exposure is not a no-op, but there
  is no HDR target or post chain — the vignette and grain are a DOM overlay — so
  bright and emissive values still clip rather than grade. The ranking for fixing that is Wave 3-D in
  [`improvement-plan.md`](./improvement-plan.md); the reasoning is §12.2 of
  [`abyssal-garden-source-analysis.md`](./abyssal-garden-source-analysis.md).
- *Direction only:* cascaded or contact shadows. There is one shadow map,
  refreshed on a timer.

## Palette

The colour source of truth for A01 is `config/palette.json`: seven ramps authored
in OKLCH (lightness, chroma, hue) on one lightness ladder, plus a `roles` map that
names the step each surface should ask for. Nothing quotes a hex directly - the
swatches below, and every hex in them, are generated from that file by
`tools/palette`.

Why OKLCH: a step means the same value in every material, so the ground, a stem
and the HUD cannot drift apart a shade at a time; and the hue can drift along the
ramp without breaking it - warm at the light end, cool in shadow, which is pillar
1 (light is the hero) written in data instead of in taste. The second table is
the one to build against: a surface asks for a role, never for a step.

`pnpm palette:write` regenerates this section and `docs/assets/palette.svg`;
`pnpm verify` fails when either is stale, and `node tools/palette/build.mjs`
rejects a step outside sRGB rather than documenting a clipped hex.

The interface follows the same rule, and does it with no colours of its own.
`apps/client/src/ui/theme.ts` publishes the whole file once at boot: every step
becomes `--palette-<ramp>-<step>` and every role `--palette-<role>`. `styles.css`
defines its ramps from those steps - mixing two ladder stops in OKLAB where the
HUD needs a value between them, and mixing toward black or white at the two ends
the ladder cannot reach - and its semantic tokens (paper, hazard, the panel
ground) from `config/ui.json`'s design tokens, which name a role each and are
published as `--pl-theme-*`. A missing palette therefore publishes nothing and
the HUD loses its colours loudly instead of keeping a stale second copy.

`apps/client/src/styles.palette.test.ts` holds the line: it fails on a hex in the
root block, on a `--palette-*` name the file does not have, and on a design token
`ui.json` does not declare. The one conversion (`packages/shared/src/color`) also
draws the swatches, so the sheet and the game agree by construction.

![Palette ramps: one row per material, one cell per step](./assets/palette.svg)

<!-- palette:start -->
### Ramps

One lightness ladder (0.92 / 0.78 / 0.60 / 0.42 / 0.25) across every material:
step 100 is the lightest, 900 the darkest, and the hue drifts toward the warm
end at the top of the ramp and the cool end in shadow. The hexes are derived,
never authored.

| Ramp | Use | 100 | 300 | 500 | 700 | 900 |
|---|---|---|---|---|---|---|
| `soil` | ground, cut faces, the pit wall and every dust the world kicks up | `#eee2d8` | `#d2b094` | `#a07659` | `#654435` | `#2e1d17` |
| `bark` | stems, branches and the woody rim of a junction | `#ece2dd` | `#c8b2a7` | `#9a7866` | `#60473a` | `#291f1b` |
| `foliage` | blades, sprouts, the lit side of a canopy and the plant's own glow | `#dfe9d4` | `#a7c194` | `#609047` | `#315925` | `#162614` |
| `water` | the sheet, the body of a pool and the medium under it | `#d8e8ea` | `#9bc0be` | `#578b8c` | `#26555b` | `#14242a` |
| `sky` | the dome, fog and the horizon line the eye reads height against | `#dde6ed` | `#a8baca` | `#69839d` | `#394f69` | `#192230` |
| `ember` | heat, hazard and the one warm accent the interface may use | `#faded2` | `#e6a68e` | `#c45e3d` | `#7e311d` | `#351811` |
| `ink` | outlines and the seams between organs; warm near-neutral, never black | `#e7e4e1` | `#bdb6af` | `#897e74` | `#534b44` | `#24211e` |

### Roles

The name a surface should ask for, so no material quotes a step directly.

| Role | Step | Hex | Use |
|---|---|---|---|
| `soil_lit` | `soil.300` | `#d2b094` | ground facing the sun |
| `soil_mid` | `soil.500` | `#a07659` | ground in plain light |
| `soil_shade` | `soil.700` | `#654435` | ground under the canopy or in a pit |
| `soil_wet` | `soil.900` | `#2e1d17` | damp soil and the stain a shore leaves |
| `bark_mid` | `bark.500` | `#9a7866` | stems and branches |
| `bark_shade` | `bark.700` | `#60473a` | underside of a limb |
| `bark_pale` | `bark.300` | `#c8b2a7` | roots and the pale wood below the soil line |
| `leaf_lit` | `foliage.300` | `#a7c194` | sunlit blade |
| `leaf_body` | `foliage.500` | `#609047` | the plant's base colour |
| `leaf_shade` | `foliage.700` | `#315925` | blade in shadow |
| `leaf_sprout` | `foliage.100` | `#dfe9d4` | new growth and the rim of a tip |
| `water_shallow` | `water.300` | `#9bc0be` | a film of water over soil |
| `water_body` | `water.500` | `#578b8c` | the body colour of a pool |
| `water_deep` | `water.700` | `#26555b` | absorption at depth |
| `sky_horizon` | `sky.100` | `#dde6ed` | the horizon band and distant fog |
| `sky_zenith` | `sky.700` | `#394f69` | overhead, before the sun tints it |
| `ink_line` | `ink.900` | `#24211e` | every outline |
| `paper` | `soil.100` | `#eee2d8` | panel fill where the interface must sit on the world |
| `ui_ground` | `soil.900` | `#2e1d17` | the HUD's dark ground |
| `accent_life` | `foliage.500` | `#609047` | health, growth, the plant's own accent |
| `accent_hazard` | `ember.500` | `#c45e3d` | harm, drought and warnings |
| `flower` | `ember.300` | `#e6a68e` | petals, the plant's one warm bloom |
| `flower_centre` | `ember.100` | `#faded2` | the pale centre of a bloom |
| `ui_panel` | `bark.900` | `#291f1b` | the dark chrome a panel sits on |
| `ink_dim` | `ink.300` | `#bdb6af` | secondary text and hairlines |
| `ink_pale` | `ink.100` | `#e7e4e1` | a pale neutral surface, cooler than paper |
| `accent_sprout` | `foliage.300` | `#a7c194` | new growth in the interface and the plant's tender parts |
| `accent_sky` | `sky.500` | `#69839d` | the informational accent, read as distance |
| `accent_soil` | `soil.500` | `#a07659` | earth in an icon or a chart |
| `sunlight` | `soil.100` | `#eee2d8` | the sun's own colour, on a lit edge and wherever a shader adds light |
| `sky_bounce` | `sky.500` | `#69839d` | sky light falling back onto the ground, so a slope stays readable under cloud |
<!-- palette:end -->

### The plant

`renderers/organPalette.ts` is where the organism picks the palette up, by role:
trunk on `bark_shade`, young shoots on `leaf_shade`, roots on `bark_pale` (pale
bark, so the soil line does not split one organ in two), leaf on `leaf_body`, the
seed leaf on `leaf_lit`, the bloom on `flower` with a `flower_centre` centre,
spore on `soil_mid` and seed on `soil_shade`. Only three of those are plant-only
roles: the rest were already names for the paint, and reusing them is the point
of a role map - a shoot is foliage, a spore is earth. The nine organ materials
are created colourless and painted once at boot, so a palette that fails to load
stops the mesh plant renderer instead of letting it fall back to a compiled-in
second set of colours; health and mutation tints multiply on top of these base
colours.

### The world

Light is not paint, so the palette gained two roles for it: `sunlight` (the sun's
own colour, on a lit edge and wherever a shader adds light) and `sky_bounce` (sky
light falling back onto the ground, which keeps a slope readable under a low or
absent sun). `renderers/worldPalette.ts` resolves those once at boot together
with `water_shallow`, `water_body`, `water_deep`, the damp `soil_wet` and the
precipitation `sky_horizon`, and the soil shader, the plant shader, the water
material, the rain and the underwater tint all take their colours from it - none
of those files carries a hex.


## Organism Anatomy & Visual Fusion (C02 / T02)

Plants in Plant Legacy are living organisms, not collections of intersecting geometric blocks:
1. **Unified Organism Skin (SDF `smin`):** Primitive capsules and node spheres are fused mathematically using smooth minimum (`smin`). Forking branches, lateral roots, and the root crown form smooth organic collars and fillets without polygon clipping, internal end-caps, or floating parts.
2. **Seamless Root-to-Canopy Continuum:** The subterranean root system and the aboveground shoot/trunk are one continuous anatomical structure penetrating the ground at $y = 0$. In Root Sight, the earth peels back to reveal the subterranean anatomy of that same unbroken organism.
3. **Continuous 3D Texture Language:** UV-free 3D Fractional Brownian Motion (fbm) noise flows across joints and branches without seam distortion or UV stretching. Woody bark on stems, fibrous pale texture on roots, and translucent chlorophyll on foliage.
4. **Living Motion:** Procedural 3D wind field displaces branches organically (higher nodes sway further with time-varying harmonics) with zero CPU animation overhead.

## To be filled by

- **C01** — quality tiers, dynamic resolution, debug overlay budget. *(landed; see `render/QualityController.ts`)*
- **C02 / C02b** — plant materials, mutation visual signatures, LOD appearance. *(landed; see `docs/archive/tasks/C02.md`, `C02b.md`)*
- **C03** — sky, weather, terrain, cutaway reuse. *(landed; see `docs/archive/tasks/C03.md`)*
- **C06** — audio direction. *(written in §Audio direction; the engine is not built — F86)*

## Asset policy (D-19)

All assets free (CC0 or permissive), self-hosted, recorded in `ATTRIBUTION.md`.
C01's asset loader must fail the build when an asset has no attribution entry.
Avoid NonCommercial licenses: real-money Spores make the project commercial.

## Mutation signature rules

A signature describes what a mutation does, never how strong it is. No rarity
glow, no tier colors, no unique meshes. All of it paints the shared plant
material (RULE_20).

The style itself is data, not code (RULE_3, ADR-059): `config/mutation_visuals.json`
holds one record per mutation — organ family, pattern, tint and strength,
variegation, glow, bark thickness and darkening, thorn density — and every held
mutation composes into it. The "three shader parameters" limit this file used to
quote is superseded by that record; what still holds is that the amounts are
capped (`values.caps`), stacked values are clamped rather than multiplied
open, and the renderer knows no mutation by name.

## Water and what it does to light

Water is a medium, not a decal (ADR-062). Two looks have to agree:

1. **Above it** — the sheet is a lid you see: Fresnel sky at grazing angles, the
   water's own body colour where you look down into it, absorption darkening with
   depth (Beer–Lambert), rain rings and downstream streaks, foam-free shoreline
   (the damp-soil stain is the shore).
2. **Under it** — the same surface is a ceiling: a bright, rippling *Snell's
   window* within ~48.6° of vertical, total internal reflection (dim, greenish,
   mirror-like) everywhere outside it. The view between is the water's colour, not
   the sky's: fog collapses to a few metres, direct sun is eaten with depth, and
   there is no horizon.

Rule: the colours are the roles `water_deep`, `water_body` and `water_shallow`,
named by `water_deep_color`, `water_shallow_color` and `water_sky_color` in
`config/water.json` - `palette_role` entries, so the config chooses which paint
and the palette owns the hex. One set paints the medium, the fog and every
sheet, so a pond cannot be blue from above and green from inside.

Rule: **water has no straight edge.** The sheets are square grids, so their alpha
falls off radially as well as with distance (`sheet_edge_fade`); a lid of water
that stops on a line is a texture, and from a high camera it read as a square of
water in the middle of the world.

## Audio direction

The world is one planet, filled with other players' plants, under calamities that
do not stop. That is the brief the mix has to serve: a field that is never empty,
weather that is always somewhere, and a warning a player has to be able to hear
over both. DESIGN.md §19.9 says what it should sound like — sparse, organic,
synthesised from the same simulation the picture uses; this section says how it is
*routed*, so a new cue cannot invent a third reverb. `config/audio.json` is the
file; nothing here is a literal.

The numbers are a starting set from a reference implementation (NACRE, MIT; see
`nacre-source-analysis.md` Part II), not measurements of ours. They belong in
`config/audio.json` so C06 can tune them against a real mix. The routing itself was
re-cut where that game's shape does not match ours: there are no footsteps because
the player is rooted, no narration, and the room a sound sits in is the medium —
open air, water, or the inside of the crust — not a building.

### The chain

Four source buses — **music**, **bed**, **sfx**, **voice** — each with one gain,
feeding **master**, then a `DynamicsCompressor` (threshold −10 dB, ratio 4,
attack 4 ms, release 220 ms), then a limiter (threshold −6 dB, ratio 20,
attack 2 ms) and out. Master is what the mute switch and the hidden-tab rule
address.

`voice` is reserved: nothing speaks yet. It exists so that a spoken notice, if one
is ever made, arrives with a gain of its own and a place in the ducking rule, rather
than as a fourth thing invented at the last minute.

Rule: **the limiter is the only place a peak is caught.** No cue pre-limits itself
and no bus carries its own compressor, so a loud moment is one decision and not
four. Each bus gain is persisted with the other settings (C04); no cue writes a
bus gain.

Rule: **nothing plays on a hidden tab.** `visibilitychange` zeroes master rather
than pausing sources, so a tab that comes back is in the state the mix says it is
in and not the state it was left in.

### Ducking is a rule, not an animation

When something the player *must* hear plays — a `CALAMITY_WARNING` read-out, the
season-end notice, an uproot or repair a player triggered — music drops 7.5 dB and
bed 4.4 dB at a 0.5 s constant, and both come back the same way. `sfx` and `voice`
never duck themselves.

Rule: **ducking reads one flag**, `mustHear`, set by the message handler that
delivers the news — not by the cue. A cue that checks "is a warning up" is a second
answer to the question and one of the two is stale; a cue that never plays cannot be
allowed to leave the mix quiet.

Rule: **a warning is never only a sound.** `calamities.md` §7 requires a text
alternative for every sound cue, so the mix may make a warning louder but must not
be the channel that carries it.

### The medium is a filter, not a mute

One low-pass sits on **music and bed**: 20 kHz in open air, 620 Hz underwater, and
the same sweep when the eye goes under the soil in Root Sight. `sfx` and `voice`
pass through, so a neighbouring plant tearing loose is still audible from the bottom
of a pond. The sweep is 0.12 s — fast enough that the crossing is part of the
sensation, slow enough not to click.

Rule: the filter sits on the shared bus, so a cue cannot be exempt from it by
accident and a new bed cannot arrive with its own brightness. The medium is the same
state the renderer already holds (`underwater.ts`, the buried-eye clamp), never a
second depth test written for audio. If we add an attention state, it drives this
filter rather than a second one.

### One space, generated at boot

Reverb is a single stereo impulse built from filtered noise — 4.5 s, a `(1−t)^2.8`
tail, a 700-sample fade-in so it starts as air rather than a click — into one
`ConvolverNode`. `sfx` and `voice` send to it; music and bed do not. Its return gain
follows enclosure: 0.28 in the open, up to 1.1 under the crust, driven by the same
buried factor the fog and the sky read.

Rule: **there is one space.** Under the ground is the same impulse louder, not a
second one authored for caves; there is no third room for a pond, because a bright
tail is the one thing that breaks the illusion of standing under a lid of water
(§Water). A cue that needs its own reverb is a cue that has not decided where it is.
Underwater, the return closes to 0.1 — the medium is already in front of the bed,
and the tail is what would give it away.

### Beds are weights, not tracks

A bed is a map of id → 0..1 recomputed each frame from the simulation: hour,
weather, water and depth, the phase of the nearest calamity (`forecast`, `active`,
`aftermath` — `calamities.md` §3.1), and the field's own density where the client
already knows it, from the plants interest management has sent. Entering a place, a
storm, or the forecast of an event is a weight change, never a track change, which
is why the mix does not grow with the number of places or the number of events.

Rule: **a bed is a function of the simulation.** If it needs a file, it is a
one-shot and belongs in `sfx`, not in `bed`. Content is synthesised per §19.9 —
wind from the wind field, rain from precipitation, rustle from wind times canopy
mass — so a crowded field is a louder field without anyone authoring a track for
"crowded".

### Contact sounds are read off the ground

Nothing here walks, so the cue is not a footstep: it is **contact** — a radicle
pushing into soil, a reroot, an uproot, a drop landing, a plant settling after a
crater. The material is queried, not authored: the same surface function the ground
mesh and its collider are built from (`terrain/deformedSurface.ts`, the one surface
function), plus the water state, decides soil, stone, wet or shore, and the palette
role `soil_wet` is already the name for the damp case.

Rule: **the sound of the ground is derived from the ground.** A per-biome table of
contact sounds is a second copy of the terrain, and it will disagree with the picture
the first time a crater lowers the surface under a plant — which, in a game whose
seasons end in impacts, is every season. Volume comes from the force the event
already carries (the creak's `forceNow()` is the model), never from a fixed gain per
cue.

### What a cue owes

`ui/title/plantSound.ts` is the standard, and it is the only shipped sound. Its
docstring states the physical model (stick-slip, not noise), where each number
came from, and what was deliberately removed after listening — a negative result
is part of the design. A cue that cannot say why it sounds like that is taste, and
taste does not survive the second session.

*Built:* the title plant's creak. *Owed:* the engine, the beds, the one-shots and
the music — F86, C06, `config/audio.json` is still a stub.
