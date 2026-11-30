# What works now: the shelved dated record, 2026-11-14 to 2026-11-26

Shelved on 2026-11-30. These passes are the evidence behind decisions that now live
in the architecture documents. None of them describes what the game does today, and
none is a contract: do not cite this file as current behaviour.

The live record is [`../what-works-now.md`](../what-works-now.md); the one-page
summary is [`../current-state.md`](../current-state.md). The text below is kept as
written, except that relative links were rewritten for this folder.

## Documentation reconciliation (2026-11-14)

The Abyssal material was reviewed against this file and `DESIGN.md`. Nine
decisions are recorded as ADR-041 to ADR-049 in
[`decisions.md`](../decisions.md). What they change about the state described above:

- **Narrowed divergence: the season-end calamity.** The boundary no longer kills
  every plant (2026-11-28: one placed, capped event, survivors carry over), so
  what is still owed is the burial half and the director. RULE_8 (clarified
  2026-11-09) and ADR-044 make a calamity a *burial*: dead biomass must become an
  organic-matter soil field, and terrain edits and voids persist. ADR-078 now
  also changes the event itself: many placed, survivable calamities, with
  survivors carrying into the next season. Neither the burial nor the director
  is built. Planet state does persist today (T25 chunks, edits, voids); the
  bodies do not. The fix is owed in the existing death queue, not in the rule.
- **The billboard path becomes L3-only.** Plant L2 (12–80 px) is specified as an
  ellipsoid SDF (C02, ADR-042); the shipped camera-facing billboards now cover
  L3 (2–12 px) only and carry colour, not lighting.
- **Shared depth is deferred, not abandoned.** C02's transparent canvas stands
  (ADR-041). Unification is now the gate for shipping caves, arches and sea —
  the point where local occlusion first matters.
- **The config count is owned by [`tunables.md`](../tunables.md).** Earlier
  snapshots said 77, 79 or 80; none of those is a source of truth. Read the
  count from that page.
- The renderer work is ranked in
  [`abyssal-garden-source-analysis.md`](../abyssal-garden-source-analysis.md) Part II;
  the task specs behind it are in `DESIGN.md` Parts 11 and 16.

## Drops, picking and the way out of the earth (2026-11-20)

- **World drops are visible and collectible.** `DROP_SPAWN` draws a model - a
  lumpy heap with seeds, a shard with a bright cut face, a knobbed bone - that
  hovers a few centimetres above the surface, spins slowly, casts a soft shadow
  and fades before expiry; a click within `drop_pick_distance_m` reach sends
  `DROP_COLLECT`. The server owns the drop, its expiry and the reward (dung pays
  `earn_dung`, fragments `earn_fragment`), removes it, and reuses `DROP_EXPIRED`
  so every client clears the marker the same way. `KILL_CREDIT` now says so on
  screen.
- **A drop keeps the height it was given.** The marker sits at
  `groundY(x, z) + drop.y`, with `drop.y` measured from the soil line exactly as a
  node's height is. A drop in a tunnel stays in the tunnel and a drop in the pond
  stays on the pond floor; nothing clips a drop to the surface, so none of them
  can shoot up out of the ground or the water. `WorldDrops.test.ts` holds both.
- **`dev_spawn_drop` proves the path.** Dev panel → Uproot & Damage → Spawn Drop
  puts dung, a fragment or remains 1.4 m beside the crown and settles the event
  before answering, so the marker appears even with the simulation paused.
- **Pickup is tested against the real store.** `dropPickup` tests spawn through
  `DamagePipeline.spawnWorldDrop` and collect through the same `collectDrop` the
  socket handler calls, then read `getDrops()`; a replay, an unknown id, an
  expired drop and a plantless player all pay nothing and leave the world intact.

## Title scene: water, snow, wind and wood (2026-11-20)

- **The pointer is in the picture.** Landing rings near the pointer are pushed
  aside with a translate on the ring's own property, snow drifts move a little,
  and a fast pass across the canopy (middle third of the pane, above the ground
  line) sends `pl-title-gust` to the plant, which yields along the same arc a
  released drag uses and springs back.
- **Water lands where it falls.** Rings, puddles and drifts are placed from the
  landing histogram of the drop field (landings per second per column), not from a
  seeded spread across the ground line - see the 2026-11-21 section for the
  measurements.
- **Weather fades.** Rain, splash, fog and wet ground share one 2.6 s opacity fade.
- **The title roots match the plate.** A reach to a find is a filled, tapered
  ribbon with an ink edge and three hairs (`rootGrowth.ts`), revealed from the
  crown by a clip circle instead of a dashed stroke. The tip closes to a hair and
  is drawn with a `Q` curve through the centreline, so it ends in a point instead
  of the flat cut the first version closed with, and the ink edge is a constant
  0.16 units outside the body - it no longer thickens with the root, which is what
  made the thin reaches mostly outline. Tips are staggered by run (three depths,
  a small sideways bias, alternating approach side) so reaches to two close finds
  no longer end on one line.
- **Light comes through the leaves.** `leafThroughLight` has two versions: a low
  moon is a cold silver, a low sun is warm honey. Each leaf carries a screened copy
  of its own outline and there is a light pool behind the canopy; both fade in with
  how much light actually arrives, and rain scatters it before it does. A thin leaf
  always holds a trace of the sky (0.18 at night, 0.05 by day); a disc grazing the
  canopy is what makes it glow - 0.30 at moonrise, 0.22 at sunset - capped at 0.5 so
  the canopy never becomes a lamp. No beam is drawn: it is transmission, not a shaft
  of light.

  The gate is about grazing light, not about a disc sitting "behind" the trunk. The
  bodies travel a semicircle, so a disc is at the middle of the sky only when it is
  overhead (measured across the day: x = 0.5 happens only at y = 1, and at y = 0.5
  the sun is at x = 0.09 or 0.91). The first version asked for centred *and* low and
  therefore fired never - the strongest transmission it could produce was 0.16 at
  midnight with the moon straight overhead. Moonrise and sunset are the real grazing
  hours, and those are what the function measures now.
- **The plant takes the hour and the weather.** A filter on the two drawings
  (never the wrapper, which would clip the roots): dimmer and cooler under the
  moon, warm at golden hour, paler and flatter under snow, greyer in a downpour.
  The night dimming has a knee: dusk keeps most of the daylight, and past a third
  dark the canopy falls to 0.47 at 21:00 and 0.30 at midnight, at 0.63 of its green
  and turned 17-33 degrees towards teal - green is the one hue that survives a
  dim-and-desaturate, so the cool turn is what stops a night canopy reading as a
  daylight tree with the lamp off. The roots dim further (0.47 at 21:00) because they
  are the lightest thing in the drawing.
- **A passing hand rustles the leaves.** A fast pointer pass over the canopy asks the
  plant for a `rustle`: every blade is pushed along the hand's direction and released
  in five waves down the canopy, so the touch travels and each leaf settles on its own.
  It moves the leaves' own `rotate` and `translate` and nothing else: no bend, no sway
  of the trunk or stem.

  The push (120ms) and the spring back (900ms, on a curve that overshoots zero by a
  hair) are CSS transitions rather than keyframes, which is what makes a second pass
  answerable at once: a new touch re-aims the blades that are still moving from
  wherever they are - measured, 260ms after the first pass a reverse pass took the
  same leaf from +3.14deg to -3.14deg - instead of being dropped for the length of the
  settle or restarting from rest. Both leaf kinds are covered now: the seven mascot
  leaves are placed groups and a crown's leaves are leaf-rest groups, and the rustle
  only ever queried the first kind, so on a mature tree it moved nothing anyone could
  see. Before this it was three quick swings either side of rest in 640ms (a leaf
  being shaken) with a 1.38s lockout, and the pointer handler called `gust` - the drag
  gesture - so moving the mouse over the tree leaned the whole plant.

  The touch is local and it follows the hand: the scene sends the pointer with the
  gust, the blades are measured once per pass, and only those within 54px move - with
  amplitude by nearness and the release waves running outward from the touch - so a
  pass over one shoulder leaves the rest of the crown alone (measured: 22 of 119 blades
  moved on a pass, max tilt 1.73deg, median 1.35deg). The push is 90ms and the spring
  720ms: shorter than the hand's own pass, so the leaf reads as brushed rather than as
  pushed by the air behind it. The gust gate is 90ms so a fast sweep is a series of
  touches that travel, not one touch near the end. The plant's destroy clears the
  rustle timers, so nothing writes to detached leaves.

  **Big leaves grow on the wood.** Every crown blade leaves its limb on a short stalk:
  the blade used to pivot straight off the branch's centreline, half buried in it and
  the rest hanging beside it, which is what made a leafy tree read as leaves stuck onto
  sticks. The stalk is drawn from the wood to the blade's base, its length is the
  branch's own half-width plus a unit, and each blade's angle carries up to three
  degrees of its own so an arm's leaves stop arriving in rows. Measured on the built
  tree: 112 crown blades, 112 stalks, and the worst stalk-to-blade gap is 0.00 units.

  **The crown cheers with the stem.** The happy dance used to run only on the seven
  small leaves on the mascot's stem, so a watered tree shook its bottom blades while the
  canopy sat still. Crown blades now turn about their own base by up to 2.4 degrees on
  the same beat - pinned at the twig, never sliding.

  The watering can and the sack are redrawn: the can's handle loops off the back of the
  body at both ends, its rose is a flat fan of holes square to the spout, and its
  droplets exist only while the can is tipped (`is-pouring`). The feed sack is open at
  the top with the mouth folded down and the meal heaped over the rim, granules in it,
  a centred label and the leaf on it.
- **The crown is lit from the moon's side.** At night the half of the tree under the
  moon takes the lit rung of its shade ladder and the other half the shaded one, so a
  night tree reads as lit from somewhere instead of being a flat dark silhouette: the
  same shade-`e` leaf renders `pl-leaf-g` on the moon side and `pl-leaf-c` on the far
  side, and the pair swaps as the moon crosses the sky. The swap has hysteresis (it
  needs the moon 3% of the arc past the middle), because a bare threshold at x = 0.5
  flickered when the arc wobbled by a thousandth: stepping the hour through a moonrise
  in 0.004 steps flips the side exactly once, and wobbling the hour by 0.001 either
  side of the crossing flips it not at all. A soft pool of moonlight lies on the soil in
  front of the plant (screen, at half the moon's wash), and the night sky keeps a deeper
  pass and a stronger Milky Way.
- **The title plate's root grammar is in the mesh path.** Three rules from
  `ui/title/roots.ts`, ported to `renderers/plant/organShading.ts` and
  `MeshPlantRenderer`, all of it maths and no image:
  - **per-organ taper** - the exponent is the organ's, not a global tunable:
    taproot/root 1.0, lateral_root/rhizome/tuber 0.95, feeders 0.9, stem/branch/
    trunk 1.15 (`segmentRadiusAt` now takes an exponent argument, tested);
  - **bark to pale root across the soil line** - the plate's gradient is evaluated
    per vertex from the part's world height against the ground under it
    (`applySoilRamp`), as a multiplier, so a mutation's pigment survives and only
    its lightness follows the soil; depth 0.32 m, root tint 1.55/1.44/1.22, bark
    tint 0.74/0.68/0.6;
  - **ink** - an inverted hull: the same tube, back faces, pushed out along its
    normals by a constant 1.6 cm (`createInkMaterial`), so a thin feeder and a
    thick taproot carry a line of the same width, as the plate's 1.2-unit pad does.
  Roots only for the ink; every organ with wood gets the ramp. Verified on a
  eleven-node root system in Root Sight at noon: pale bodies, ink edge, bark at the
  seed. What is left between it and the plate is *topology*, not shading - the
  server's roots are laterals off a radicle with no forks and no hairs, and the
  plate's beauty is mostly its forks, hairs and sag.
- **The world is the smallest box the camera can reach.** The title world used to
  be 200vw x 230vh with a 140vh horizon, which is 46,000 square vh of raster for a
  camera that never shows more than 1/0.55 of the pane. It is now
  `calc(100vh / 0.55 + 6px)` tall with its horizon at
  `calc(var(--pl-horizon-base) / 0.55 + 2px)`, so it is exactly the pane's reach at
  the pulled-back limit however tall the pane's sky is: 1631 x 1199 CSS px against
  1631 x 1509, a 20.8% smaller layer, 1.95 M px instead of 2.46 M. The width stays
  200vw - the camera's drag needs the margin and every cloud, star and find is
  authored as a share of it. The sky ramp is sized to the world's sky, so its stops
  moved from 70/88/100% to 57.2/82.9/100% and the top stop to 43% of the sky's high
  tone over the deep mix: sampled every 6vh above the horizon at zoom 1, the colour
  is identical up to 36vh, 5/255 out at 48vh and 10/255 at the top edge. Landmarks
  (sky band, care bar, sun, moon, finds) show 0px drift at zoom 1, and at 0.55 the
  world still spans -1px to 658px over a 656px pane. The gesture's frame profile is
  unchanged within noise at this pane size (two interleaved pairs, first run
  discarded: 55/4-over-33ms/50ms max against 47/3/117, then 53/4/67 against 52/4/67)
  and a forced repaint costs ~110ms either way, so this is a smaller layer rather
  than a faster wheel.
- **The 3D world is drawn at the screen's own density.** The quality band's
estimated-timing ceiling was a pixel ratio of 1, and on a scaled display that is
below native: at `devicePixelRatio` 1.425 the canvas was 815x656 where it should
have been 1161x934. The ceiling is now the device's own ratio (`nativePixelRatio`,
passed from `window.devicePixelRatio`), and a quality step pushes the new drawing
buffer into the plant renderer, which used to read it only on a window resize and
so raymarched the plants at 1018x820 inside a 1161x934 buffer. Both are measured
from the live canvas and the live renderer, not estimated. At that density the
world holds 52.4fps (p50 16.7ms, p95 33.4ms, 50.6ms worst over 2.5s) with 250,184
triangles and 6 draw calls, and the quality band keeps the ratio rather than
spending it.
- **The ground does not repeat.** The cut's detail is five scales: eight hand-placed
grains (one per element, so they never tile), aggregate and grit tiled at 137, 211 and
397px - no two sharing a factor - and bedding as four rhythms at 180, 176, 171 and 168
degrees with periods of 63, 137, 191 and 397px. It used to be one 46px rhythm at nine
per cent plus eight evenly spread dots, which read as floorboards. The rock under the
soil is stoned at four scales: boulders over a 631x337 tile, pebbles over 397x211, gravel
over 240x130, and bedding at 24 and 57px, so the 240px repeat of three stones that gave
the band away is no longer findable.
- **The sky belongs to the camera.** The sun, the moon, the stars, the clouds and the
  bank of cloud the rain falls out of are counter-scaled by the camera's own factor
  about the horizon, so they keep the same size and the same place on screen at every
  zoom - pulling back shows more ground and more tree, not clouds fleeing outwards.
  Measured: the sun, moon, a cloud, the storm bank and the sky band have byte-identical
  boxes at zoom 1 and zoom 0.7 (sun 382,8 76x76 both times; band 1631x360 both times),
  and the sky band's own scale reads 1.42857 at 0.7. Looked at on screen at the
  pulled-back limit (0.55) and at 1.4: the band's colour meets the world's gradient
  with no seam at either stop. The band is also no longer sized
  in world units divided by the zoom, so a change of camera no longer re-lays it out a
  quarter of a second after the wheel stops - which is what made the sky seem to fit
  itself late.
- **Weather arrives as a front, not a switch.** Measured from a clear sky, sampling
  the rendered opacity of each layer every 0.4s after the weather changes:

  | t | storm bank | rain | wet ground |
  |---|---|---|---|
  | 0.4s | 0 | 0 | 0 |
  | 1.3s | 0.06 | 0.05 | 0 |
  | 1.7s | 0.15 | 0.14 | 0.01 |
  | 3.0s | 0.44 | 0.39 | 0.21 |
  | 4.3s | 0.60 | 0.65 | 0.41 |

  So the sky turns first, the rain is visibly falling a beat later, and the ground is
  the last thing to go wet - in that order, at those times. Clearing runs the same
  delays in reverse: the rain stops and the ground dries behind it while the sky is
  still clouded.
- **Zooming is 60fps, not four.** The camera's scale used to be written as a custom
  property on the menu root on every frame of the ease; a property the whole tree
  inherits makes the browser recalculate every node under it, and the world had to be
  re-rasterised at each step. Measured on a rain-filled title: 10 frames in 3.9s - a
  266ms median frame and a 1084ms worst - for fifteen wheel notches. The scale is a
  transform on the world with the layer promoted while the camera moves, and the zoom
  variable (which the sky band and the sun's arc are sized from) is written once, 260ms
  after the last notch. Same measurement after: 173 frames in 3.7s, 17ms median, 34ms
  p95, five frames over 50ms and one 217ms re-raster at the very end.
- **The roots never animate.** The root plate used to swing by six tenths of the tap angle
  when the roots were poked. They are the plant's anchor in the ground: nothing moves
  them now.
- **The care props stand on the ground.** The Water and Feed buttons are aligned to
  the soil line (their bottom edge is the line, measured at 354px against a soil top
  of 354) rather than floating half-sunk in it, and both drawings are redrawn: the can
  has a closed looped handle, a rolled rim, a long spout and a rose with holes and
  droplets; the feed is a stitched sack, symmetrical but for the leaf on its centred
  label, with no open top.
- **Leaves have depth, not two greens.** A crown leaf used to be either a bright front
  fill or a dark back fill, chosen per arm, so whole arms were one colour and the
  canopy read as two schemes side by side. Each blade now takes its own rung of a
  seven-shade ladder: bright front tones, a shared mid tone both halves of the crown
  use, and a far plane that is cooler and bluer rather than merely darker - which is
  what distance does to foliage. Measured on the mature crown: 11/17 bright, 34 mid,
  12/14 dark, 13 far, across 112 leaves.
- **The reaches stay underground.** The root band is clipped to the soil cut, so a
  route that bows up past the band's top edge is no longer painted over the soil line
  and across the hills - eight of the runs started just above it. They now begin on the
  line and stay in the dirt, where they can be seen.
- **Moonlight does not go out in the rain.** The through-canopy light was gated by the
  storm for whichever disc won, so a shower dimmed a moon that was not even covered:
  measured at 21:00, a rain took the leaf through-light from 0.220 to 0.208 (a 5% dip
  from the 8% gate) instead of the old 30%. The moon's halo is 0.78 at full night
  (was 0.55) and the night pass is deeper (night wash 0.42 against 0.34, canopy
  brightness 0.25 against 0.30), because a moon that is the only light should read
  like one.
- **A shower is not a storm.** One heat number (rain^1.2 x 0.8 + storm x 0.45) drives
  the drops, the splash rings, the wet grade and the puddles together: drizzle 0.37
  (rings every 812ms, no pooling), rain 0.81, thunderstorm 1.0 (rings 538ms, densest
  drops, longest wakes and the most slant). The storm token also stopped being rain:
  `rain`/`shower` map to rain 0.68, `thunder`/`storm`/`squall` to rain 1 at full cloud.
- **The wet ground is actually wet.** The grade used to live in the scene, and the
  stage is painted over the scene, so the layer that was meant to darken the dirt was
  behind the dirt and never showed. The scene takes a `wetHost` now (the stage, built
  before the scene) and mounts the grade and its eleven flat pools of sky colour into
  it - pools that appear above heat 0.45 and only while it rains, because snow is not
  a puddle. The menu no longer reaches into the scene with a querySelector to move the
  layer after the fact; each layer is built into the host that shows it.
- **Snow lies on the ground.** Flakes stop on the soil line, and what has landed is a
  bank: a solid lid along the whole cut that deepens with the fall (2px + 15px at full
  snow) over a soft belly, plus the drifts that were already there. It used to be a
  scatter of soft blobs with nothing under them, which read as flakes resting on the
  edge of a cut-out rather than as snow that had fallen.
- **The lit turf line.** The soil's top edge was a 3px border, which read as a seam
  between the sky and the dirt. It is 7px now with a soft 26px band of the same light
  under it, so the ground is a surface catching the sky rather than a cut with a line
  drawn on it.
- **The sun's glow is behind the tree, not over it.** The screen wash was 62vmax across
  at 44vmax of gradient, so at most hours it screened a white fuzz over the canopy and
  the trunk - the light in front of the tree, rain or no rain. It is a halo that hugs
  the disc now (30vmax, 20vmax of gradient) at 60% of the old strength, and the wide
  glow the eye reads as light is the disc's own corona in the sky, which the crown is
  painted over. The horizon haze also came down from 21vh at 0.42 to 16vh at 0.3.
- **The moon has light, not just a disc.** A wide, soft halo is painted behind the moon
  and behind the clouds (the sky paints the bodies before the weather), so a cloud
  crossing it is a cloud in front of a light; a second, tighter glow in the screen
  layer is the air between the cloud and the eye. The old screen wash was 62vmax across
  at a third of an opacity - spread that wide it did not read as light at all. The
  moon's own opacity is part of the disc repaint's cache key now, too: two positions
  can be identical while the sky has moved from dusk to dark under them, and the old
  key could leave the moon at a dusk opacity (or hidden) after a clock jump.
- **No warm blob around the base.** The hearth (a 118vw warm radial pool under the
  trunk, strongest in daylight because it was driven by the cloud-shadow strength)
  is gone. The fireflies that shared its variable have their own, driven by the dark.
- **No dev frame pill in the game.** The `?dev` frame meter that sat in a rounded box
  in the corner of the 3D scene, over the hotbar, is removed.
- **The title's hour can be pinned for looking at.** With `?dev=1` the menu exposes
  `window.__plTitle.setHour(phase)`, `setWeather('snow' | 'clear' | ...)`,
  `hour()` and `release()`; they write the same two values the world clock and the
  server's weather write and call the same render, so a dusk, a moonrise or a
  snowfall can be inspected without walking the clock there. Absent unless `?dev=1`.
- **The finds are buried in the world, and so are the reaches.** The band is a piece
  of the world (`100vw` by the soil band, in world units) and every piece is sized in
  world units, so pulling the camera back brings the finds in towards the tree and
  shrinks them with the soil: measured at zoom 1 they are 63-80 px wide with columns
  at x 29 and 718, at 0.55 they are 35-44 px and converge to x 198-620, at 1.4 they
  are 89-112 px and run past the frame edges. Nothing redraws on zoom - the reaches
  are in the same percentage space, so the camera scales their length, taper and ink
  with everything else, and the eight paths are built once. While a care prop is
  dragged its ghost is sized from the button's measured rect. Before this the finds
  were pinned to the pane (constant screen position and size, which made them look
  like they drifted away from the tree as the camera pulled back), the chest was the
  one piece whose caps did not cancel the zoom, the reaches needed a redraw to change
  thickness, and the ghost was a fixed 72 px.
- **The rock belongs to the cut.** The bedrock's top is measured from the soil line in
  the world's units, so pulling the camera back brings the rock up with the dirt
  (measured: 169 px below the line at zoom 1, 93 px at 0.55) instead of holding it at
  a fixed screen distance while the soil shrank around it.
- **A reach ends on its find, not through it.** Each run leaves the crown in a fan,
  leans inwards of its column about halfway down, then turns out at its own row and
  stops just inside the piece's top rim, off centre. Reaches are drawn under the
  pieces, so a neighbour's root passes behind a find rather than over it. Two
  invariants are tested: a tip lands within five units of its piece's top edge, and
  no sample of one run lies inside another piece's box. The body is filled with the
  plate's own depth ramp (pale cream at the soil line to a tan at the bottom of the
  cut), is half the plate's laterals wide, and its hairs are the plate's darker tip
  colour at half opacity; the reaches take the plant's night dimming with the plate.
- **The trunk has no dark lines.** The two dark bark strokes are gone (they read
  as scratches and slid off the silhouette when the tree bent); one warm highlight
  on the lit side keeps the wood round.
- **The weather chip counts in real seconds.** The vitals ticker wakes just past
  the next whole second of the countdown instead of on a fixed one-second
  interval, so the chip no longer holds a number for two seconds and skips one.
- **Picking a node prefers the child.** A parent's pick sphere contains its
  children, so "first hit" selected the parent for a click on the child. The
  spheres are tighter, and `ui/nodePick.ts` resolves the nearest hit with a
  `node_pick_tie_m` window that hands a near-tie to the deeper node.
- **A buried eye leaves by looking up, and only by looking up.**
  `cavityEscapeLiftY` raises the eye at `cavity_escape_lift_mps` while the
  forward vector is above `cavity_escape_look_up` (0.35, about 20 degrees above
  the horizon), stopping at the surface. The lift runs before the cavity wall
  clamp, because that clamp returns early for an eye already inside the opening -
  which is the normal case, and skipping the lift there made looking up do
  nothing. Measured in the browser: 0.80 m under, climbing 0.2 m per 120 ms to
  the surface; looking down stays under.
- **The hotbar and the inventory have separate selections.** Number keys in the
  world select and use a hotbar slot; with the inventory open they move the
  inventory selection only. The bar is one tab stop with arrow-key movement and
  `aria-keyshortcuts`, and its phone slots are 44 px.

## Shop, spores and the pouch (2026-11-20)

- **There is a currency, and it is the server's.** Spores are earned (dung 5,
mutation 15, kill credit 30) and spent in the shop; the balance travels in
`INVENTORY_SYNC.sporeBalance` (protocol v4; the wire is v5). The starting balance is 120, so the
cheapest item is affordable on the first visit.
- **A purchase is a server decision.** `SHOP_PURCHASE { itemId }` names an item;
the price comes from `config/shop.json`, the balance from the purse, and the
grant goes through `addItem` into the same pouch the hotbar and inventory panel
read. A refusal is a `REJECT` with a reason (`insufficient_spores`,
`inventory_full`, `unknown_item`, `shop_closed`), not a silent no-op.
- **The purse is persisted for signed-in accounts.** `player_state` holds the
  pouch and purse, purchases, item use, slot swaps, awards and dev grants read
  and write them under a row lock, and a restart keeps both; the duplication
  audit is still open. See [`tasks/T08A.md`](../tasks/T08A.md).
- **Every advertised earn source now pays.** Dung on use, a mutation level, a
  kill credit, and collecting a drop (dung or fragment, exactly once: the drop
  is removed, so a replayed id finds nothing).
- **The hotbar draws the pouch, not a copy.** Number keys select and use outside
the inventory; inside it they still pick a slot to move or drop.

## Growths that match the roots (2026-11-21)

- **The ink covers what the plate outlines.** Roots, stems, branches and the seed
  take the 5 mm warm-brown hull; flowers and spore sacs get the same hull on their
  own meshes; leaves and cotyledons get a band built outward from their own
  silhouette, because a blade is a surface and an inverted hull on a surface is
  invisible. Seen in game: a cotyledon now has a continuous dark rim.
- **A petiole only narrows.** Soft parts are exempt from the nub swell and clamped
  to `end <= start`, so a cotyledon's stalk leaves the seed wider than it meets
  the leaf instead of the other way round.
- **The cavity's mouth has no seam.** The lip ring borrows the top wall course's
  normals after every rim refit, so it no longer turns pale against the sky when
  a growth changes the cavity's scale. A ring lifted above the mouth plane was
  tried and rejected: it broke the invariant that every rim vertex sits on or
  under the ground it cuts.
- **Root Sight survives growth.** A growth event re-asserts the open target, and
  the camera's underground exemption holds the widest mouth seen since the cavity
  opened, so a rebuild that narrows the mouth for a frame cannot lift the eye to
  the surface. Not reproducible from the dev tools before the change - the mode
  stayed `ON` through `dev_grow_roots` - so this is the defensive half only.

## Outlines that take the light, and weather that lands where it falls (2026-11-21)

- **A growth's outline is its own colour.** Leaves, cotyledons, flowers and spore
  sacs are inked from the node's own material (`inkColourFor`: same hue, a little
  more saturated, a sixth of the lightness), lit by the scene and attached to the
  same atmosphere as the tube hulls. The band under a blade has no thickness - it
  lies in the blade's plane and only grows outward - so it is a drawn outline, not
  a strip of geometry. Checked on one cotyledon at noon and at midnight: a deep
  green line by day, a cool grey-green one under the moon, readable in both.
- **The underground exemption forgets.** The widest mouth seen since the cavity
  opened now decays toward the live radius at 8 % of the gap per frame, so the eye
  cannot stay exempt inside dirt after the mouth narrows.
- **Weather pools where it lands.** The 3D patches are laid out with their rims
  clear of one another (no stacked translucency) and their size and fill threshold
  come from a landing histogram of the drop field. In the 2D title every drop is
  an element with a column, so the landing histogram is the real one: rings, pools
  and drifts are placed and sized from landings per second per column, the settled
  lid is masked by it, and a column no drop falls in stays bare. Measured: 70
  flakes over 48 columns (10 dry), 26 drifts and none in a dry column.
- **Every growth is outlined, in its own colour.** Every segment carries the ink
  line, and above-ground ones use their own pigment deepened rather than the
  roots' brown. The unit is the segment, not the organ type: gating the hull on the
  node type left the stalks of every leaf and seed leaf bare, because a
  cotyledon's petiole *is* that node's tube - so "cotyledon" and "leaf" were being
  skipped as blades while their blades were outlined separately. The seed, which
  is drawn as a sphere rather than a tube, carries the plate's own brown hull as a
  child of the ovoid, so it inherits its scale and follows it when it crawls. The
  ink takes a quarter of the atmosphere in-scatter, so the line stays darker than
  the organ at night as well as at noon.
- **Rain lands where it falls, too.** The splash rings and puddles were already
  placed from the drop field after the drop-element rewrite; this is the rain half
  of that check, run on the title in a thunderstorm. Measured: 100 drops over 48
  columns with 5 dry columns, 34 rings and 9 puddles, **none of either in a dry
  column**, and the puddles sat in the columns with the most drops per second
  (7, 6, 5, 4, 4, 3, 2, 2, 1 in a row, densest first).
- **A seedling is framed from the side - by the game, not by you.** Framing keeps the
  azimuth the player is already looking from, which was right for a pan but wrong
  at spawn: the welcome view looks down 35°, so the three-metre young-plant fit
  put the eye 1.7 m up and the ground line above the top of the frame - a seed in
  a wall of soil, which reads as a camera that is not on the plant at all. A young
  plant's pitch is now capped at the side view the framing was written around
  (`y = 0.2`, about 12°, and never more than 60 % of the half field of view), so
  the horizon stays in the picture with the plant centred. Measured on a fresh
  seed: 3.03 m out at 15.8° down (was 3.04 m at 34.6°), target 0.00 m off the
  seed in x and z. It is scoped to the automatic framings (spawn, plant switch,
  the first-node refit): pressing Space, or double-clicking empty ground, centres
  the plant at the angle the player was already looking from. Measured: at 50.2°
  down, Space left the pitch at 50.4° with the target 0.00 m off the seed.
- **A drop lands on the pile, not under it.** The field falls to the ground line,
  which is where the soil starts, so a column holding a drift had flakes sinking
  into the snow and a pool had drops stopping above its water. Each drop now lands
  on the surface its column carries (`--pl-land-lift`, written from the drift and
  pool shapes when the layer is drawn): the settled lid's 2-9 px plus the crown of
  the deepest drift over it, or the top of a pool. Measured at snow: 70 flakes,
  bare ground 347.8 px against 339.5-347.8 px over crowns 5.9-8.3 px tall; in a
  thunderstorm, 56 drops in pools land 1-3 px lower, on the water.
- **The moon owns the night, in both scenes.** The title's tree is graded by a
  filter rather than painted from the palette, and the filter's floors were low
  enough to crush the canopy to #040806 and the roots to near-black while the
  hills still had colour - so the trunk keeps 0.44 and the roots 0.5 of their value
  at midnight. The moonlight is now twice the night ambient (0.6 against
  0.28: measured in the scene as 0.529 moonlight, 0.28 ambient and 0.28 hemi), so
  a surface facing the moon is moonlit and one facing away is not. And a disc
  behind the crown gets a new `top` term in `leafThroughLight` (over the trunk's column,
  weighted by height, which grazed light could not see): the crown glow rose from
  0.231 to 0.531 at midnight and a second pool lights the upper reaches, so a moon
  coming over the tree lights its top and moves with it.
- **Snow settles on the surface only.** The title's drift band sits above the
  horizon line and its lid is a few pixels of standing snow at the line, so nothing
  is painted down the soil cut.

## Light through the canopy, and a night that keeps its colour (2026-11-21)

- **A leaf is paper, not a wall.** Transmission was gated on `sunWarmth` in the
  WebGPU leaf shader, which is the golden-hour number and is zero after sunset,
  so the moon - the only light the night has - could not shine through a leaf at
  all; the mesh fallback had no transmission. Both now add the same term: the
  alignment of the view ray with the light through the surface (pow 1.8), the
  face turned away from the light (0.35 floor), tinted by the light itself - honey
  by warmth, the moon's cold silver by night. Seen at 21:10 from below a
  cotyledon with the moon behind it: the near blade reads pale and lit, the far
  one stays dark green.
- **Why growth intents "stopped landing":** they were being sent from the title
  screen, where `__plantLegacy.socket` is null and `plantId` is the last session's
  - nothing left the page. In the world the same intents were refused with
  `germination_conditions_not_met`, because a fresh seed's tile must be wet and
  lit to germinate and the clock was at dusk. With the dev gerministration gate
  cleared (`dev_set_growth`, mins 0) radicle and two cotyledons grow in one
  session. The rule itself is unchanged.
- **The night moonlight stays at 0.6.** Measured in the scene as 0.529 against
  0.28 ambient and 0.28 hemisphere, and the night views stay dark ground and
  dark sky with the plant reading against them: brighter than the old 0.3, not
  washed out.

## Title light and 3D stalks (2026-11-21, corrections)

- **The night floor only ever applied to the canopy.** The pale root pigment is
  the brightest thing in the drawing, so the same floor that saved the trunk from
  black turned the roots into cream - brighter than the hills under a moon that is
  meant to be the light. Roots keep 0.34 (`--pl-roots-bright`) against the canopy's
  0.44, and their colour is pulled 60 % into the soil at night.
- **Nothing under the soil is a light source.** Three things had piled up at the
  trunk's foot: the wordmark's fill glow (now zero after dark), the crown
  through-light pool spilling down the trunk (ellipse raised to cy 46 / ry 74, so
  it stays in the canopy), and a root colour lifted towards bone.
- **The torch is in the 2D title, not only the 3D.** The per-leaf overlay is
  screened over every blade and its opacity is `--pl-leaf-through`, which now
  carries the crown-top term: at midnight it is 0.481 against the old 0.220, so
  the moon behind the crown lights the canopy from within.
- **Petioles only narrow towards their blade.** The WebGPU builder used a leaf's
  *blade* radius as its tube's end radius, so every cotyledon stalk was an
  upside-down cone. A soft organ's tube now ends at 85 % of its start radius at
  most; the blade keeps its own full size.

## The title's night, the mist, and its frame budget (2026-11-21, second pass)

- **The bark was outside the night grade.** The trunk is a separate drawing from
  the shoot, and it kept its daytime `#6a4a2b` under a moon that had dimmed the
  canopy to 0.44. What looked like a glow around the static root was the trunk
  painted at noon brightness, with the moon's halo falling on its foot. The
  trunk now takes the same grade, and the halo only reaches -120 % of the disc
  (it used to reach 265 % and light the soil).
- **The canopy is green, not grey, when lit through.** The per-leaf overlay was
  0.481 of pale blue-white screened over every blade. It is 0.34, and after dark
  its colour is pulled 70 % towards pale leaf green - the moon lights a leaf, it
  does not paint it grey.
- **Mist has light in it.** Each disc carries its own shaft layer, graded by the
  weather's fog (0.98 in mist, 0 in a clear sky), drawn with gradients only so it
  costs nothing to keep in step with the arc.
- **The title's stutter was a filter transition and a filtered cloud.** The
  plant's grade is a filter over 900 nodes; transitioning it re-rasterised the
  whole drawing every frame of a 700 ms fade, and the overcast grade filtered a
  cloud that was mid-crossing. Measured in rain: p95 frame time 99.7 ms → 50.2 ms
  at the same 60 fps median.
- **What is still stuttering, and what is not.** An 8 s sample in the rain still
  shows about one ~180 ms frame per second (p99 184 ms at a 16.7 ms median), and
  hiding the plant drawing does not remove it (2 vs 3 long frames in the same
  window), so it is not the grade or the filter any more: it is the title's
  once-a-second sky tick. The plant's grade numbers were also quantised to two
  decimals so a thousandth of a brightness step cannot re-raster it, but that was
  not the hitch on its own. The next step is the palette writer itself: forty
  custom properties rewritten on the menu root each tick is a style recalc over
  two thousand descendants, and they belong on the few elements that read them.

## Wood, roots, and one light (2026-11-21, third pass)

- **Bark is its own material.** It was taking the canopy's night curve - 0.44
  brightness and a -36deg hue turn, which is how brown becomes grey - and the
  branch drawing was outside the grade entirely. The trunk, the limbs and the
  twigs now share one rule: brightness with a 0.62 floor at night, no hue turn,
  full saturation. One brown ramp from the flare to the crown.
- **The roots are one system.** 0.34 was below the point where the pale root
  pigment stops reading as stone: the static roots and the runs to the treasures
  share `--pl-roots-bright`, and it is 0.55 at midnight with the root colour
  pulled 42 % (not 60 %) into the soil.
- **The circle around the trunk was a second moon.** `.pl-menu__wash--moon` was a
  34vmax screen-blended disc at 0.79 opacity over the canopy. Removed; the only
  air around the body is the disc's own tight halo, which now widens with the
  weather's fog instead of a separate beam layer. The `--pl-scene__shafts` beams
  from the last pass are gone: they read as two spokes beside the moon.

## Cleanup, mist, and the hitch that is not script (2026-11-21, fourth pass)

- **The moon wash is gone, not just invisible.** Its rule went last pass; the
  element, the `--pl-moon-dx/dy` writer and a per-second `querySelector` for a
  node that no longer had styling are removed too.
- **Mist is light, not a filter.** Fog now multiplies the haze band's opacity and
  widens the moon's own halo; in mist `--pl-fog` is 0.85, the haze reads 0.87 and
  the halo 1.43x its clear-sky value. No beam layer.
- **The plant's light is written on the plant.** The palette writer sent every
  property to all seven palette hosts, so the crown's grade also invalidated the
  UI layer and the sky band. Plant properties now go to the plant element and to
  the root runs on the soil, and nowhere else.
- **What the once-a-second hitch is.** Long-animation-frame entries for it carry
  `scripts: []` and the whole duration in style/paint: it is a repaint of the
  title's layered gradients, not JavaScript. The disc's `left/top` are quantised
  to a quarter of a percent of the arc and `--pl-wind` to 0.1 so the sky is not
  re-rastered for an invisible change, but samples still show 6-15 frames over
  60 ms in six seconds. **Not fixed.**
- **Leaves on twigs.** The crown's stalks are shorter and thicker, so a blade's
  base sits on the wood instead of beside it; and a rustle reaches 120 px and
  pivots on the blade's base, so a leaf no longer leaves its petiole while it
  moves.

## The hitch, measured and cut (2026-11-21, fifth pass)

- **The profiler named the layer.** Patching `CSSStyleDeclaration.setProperty`
  caught `--pl-hill-far` being written **48 times in 3.5 s to eleven elements** -
  the scene, the soil stage, the screen layer, the weather, the UI and the plant -
  and the browser's long-animation-frame entries for those frames carried
  `scripts: []` with the whole duration in style/paint. It was never JavaScript:
  a hill colour four layers do not paint with was invalidating the entire menu,
  and every tick re-rastered the title's gradient stack.
- **The cut.** The scene's palette is split in two: sky, clouds, hills, moon,
  rain and snow go through `skyVars`, which writes on `.pl-scene` and nowhere
  else; the soil, root and sun colours keep the hosts that actually paint with
  them. Measured after the change: **clear 312 frames in 5.2 s - p50 16.7,
  p95 16.8, p99 16.9, zero frames over 50 ms**; **rain 293 frames - p95 16.8,
  p99 33.4, zero over 50 ms**. What remains is one ~200 ms recolour when the
  palette itself steps, once every ~28 s.
- **The reaches are the plate's roots.** The treasure-reaching runs now draw
  from the plate's own root palette instead of three authored tans, so at any
  hour and in any weather both halves of the root system are the same colour.
- **The rustle is a nudge.** 1.3 degrees at the blade's base within a 90 px
  reach: a pass moves 44-53 groups by half a degree, where 2.7 degrees over
  120 px made the whole crown buzz.
- **The title's sky follows the game's.** The `/world/time` poll carries the
  weather token and `startSkyTimers` now polls once immediately, so leaving the
  world cannot leave the title on half a minute of stale weather. Clear weather
  is a first-class sample on both sides.

## The camera, and weather with a wind (2026-11-21, sixth pass)

- **The drag was writing to nothing.** `parallaxXSelectors` was created, read on
  every frame of a held drag, and never filled - the layer list had been rebuilt
  once without it. Each scene layer now registers itself with its depth, and a
  120 px drag measured **far 34.6 px, mid 59.3 px, near 98.8 px**. The
  slow-frame gate also latched off for the rest of the visit; it is now lifted on
  every press.
- **Space is the camera home.** The game's own recenter key, in the title's
  terms: composed zoom, no drag offset, hover released. Measured with a real
  keyboard press: `scale(2.2)` -> the world transform cleared and
  `--pl-scene-zoom 1.000`.
- **The bodies move between layout steps.** Percentages are a layout, so the
  discs could only be placed every ten seconds; the difference between the body
  and its drawn position now goes out as a translate on two promoted elements
  every frame. The sun's transform changed 1.2 px across 400 ms of a fast title
  cycle, with no hop.
- **Wind moves what is in the air.** `--pl-wind-speed = 1 - 0.45 * wind` shortens
  every cloud crossing (169.7 s at wind 0.5, from 217 s) and speeds the rain.
- **The discs hold at any zoom.** The smooth offset used to be measured
  against a pixel baseline cached at the last layout step, so a wheel zoom
  rescaled the arc and left the body a few pixels off until the next step. It is
  now a difference of two percentages of the arc's own box, read back from the
  disc: with the hour pinned, the sun's centre measured **(114.2, 258.8) at zoom
  2.500 and (114.2, 258.8) at zoom 1.000** - delta zero.
- **Simplified in the same change.** The cached baselines are gone (two pieces of
  state that could go stale), the per-frame closure is one module-level
  `placeSmooth`, the arc box is cached per zoom and pane, the two orb timers are
  one rAF loop, `--pl-wind-speed` goes through the deduped writer, a duplicated
  wind comment is one comment, and the legacy `'Spacebar'` key string is gone.
- **The drag moves the foreground, at 60 fps.** The plant and the care bar ride
  the near plane (`-153.68 px` for a 160 px pull, against `-139.71 px` for the
  near hills and `-48.90 px` for the far ones), and the drag measured p50 16.9 ms,
  max 33.5 ms with the parallax gate left **on**. The ground planes are excluded
  on purpose: measured per layer, the cut soil cost 167-184 ms per moved frame
  and the ground bleed 83 ms, while the plant and the care bar cost 16.7 ms each.
- **A palette step no longer repaints the hills.** The hills measured 217 ms
  median per sky step with three pane-wide gradient stacks re-rastered; they now
  read the same 1/16-of-a-day palette as the soil, and the same A/B measures 50 ms
  median. The plant's grade joined them on the ground clock (it was ~40 ms of
  style recalculation per sky step over its 923 nodes), so `paletteHosts` no
  longer hands it the sky's properties at all. Residual: ~50 ms per sky step,
  and the hills can lag the sky by up to one ground step (~3.7 min) at dawn/dusk
  - not viewed live.
- **The discs hold at high zoom with the clock running.** At zoom **3.100**, 12
  samples over 2.6 s: the smooth offset updated every few frames in sub-pixel
  steps and the disc's rendered centre advanced 1.63 px in steps of at most
  0.82 px - no layout hop while the clock ran.
- **The whole foreground moves, and settles together.** A 160 px held drag now
  moves the ground plane **-125.35 px**, the plant **-153.21 px**, the care bar
  with it, and the far hills **-48.75 px**; the drag measured p50 33.2 ms,
  max 33.7 ms, no frame over 40 ms, gate `on`. On release both settle on the same
  curve (plant -153 -> -66 -> -37 -> -16 -> -8 -> -1 px while the hills go
  -48.7 -> -23.9 -> -13.2 -> -6.4), so nothing snaps.
  The ground is now one composited wrapper (`.pl-menu__ground-plane`) holding the
  cut, its bleed, the moonlight, the finds and the reaches - measured 41 fps
  moving as one layer against 4-12 fps for the cut alone, 13 for the bleed and 43
  for the finds. 30 fps here is the honest number; it is a blit of a pane-and-a-half
  layer, not four re-rastered gradient stacks.
- **Dawn and dusk with the hills on the ground clock.** Checked at hour 0.26,
  0.755 and 0.79 (the last one has the ground palette a half step *ahead* of the
  sky): the hills read as coherent in all three - muted lavender at dawn, warm
  mauve under the horizon glow at dusk - with no visible seam between the hill
  band and the sky. Rounding rather than flooring means the ground can lead or lag
  by up to half a ground step (~30 min of in-game time) and it did not show.
- **Simplified after the fact (same behaviour, less machinery).** The drag's two
  host lists became one (`ParallaxHost` with a `hover` flag and the last transform
  written), which deleted the per-layer scan, the `nearX`/`nearY` strings, the
  `parseFloat`, `depthOf`, the `layers` map, the lazy selector resolver and its
  cache, and both dedupe pairs. The palette lost its dead keys: `--pl-canopy-back`
  / `--pl-canopy-front` / `--pl-frond` and `grass` were written and read by
  nothing (they painted the removed hedge) and are gone from `TitlePalette`, the
  four palettes and the lerp; `hillFar` left the write table because the
  interpolated hill colour overwrites it immediately; `--pl-leaf-rim*` moved to the
  ground clock so nothing writes to the plant from the sky palette. `groundKeys` is
  four keys. The two `@property --pl-px/--pl-py` registrations and the three dead
  `var(--pl-px)` transforms (haze, cloud shadow, stage) are gone. Re-measured after
  the pass: drag still ground -114.24 / plant -139.62 / far hills -44.43 px, gate
  `on`, both settle to exactly 0, and the HUD read `60fps · p95 33ms · worst 50ms`
  on the reload (against `worst 200-217ms` in the same HUD before the palette work;
  that is the palette change, not this pass).
- **The sun and moon glide, continuously.** The orb loop reads the hour *between*
  clock ticks (`hourAt`), so a body moves every frame instead of in one-second
  hops. Measured at zoom 1: the moon's centre moved on 29 of 29 samples, 0.04-0.05
  px per 100 ms.
- **The canopy rustles, it does not switch.** The crown-wide breeze animation is
  gone; a scripted breeze nudges one to three random blades every 2.4-6.6 s, and
  a pass of the hand takes at most the 14 nearest blades, each with its own delay
  (spread 0-250 ms), its own settle length and a little angle scatter. Measured:
  blades 6-67 px from the hand moved, blades further away did not.
- **A cloud keeps its place when the wind changes.** The crossing is a Web
  Animation per cloud and the wind is its playback rate, so a weather tick changes
  the pace and nothing else. Measured across rain -> clear: x 307.999 -> 313.010 ->
  318.499 px, playbackRate 0.91.
- **The moon reads as a light, not a sticker.** Its edge is a plain limb: no dark
  ring at 50% alpha (removed), no blur re-rastered every frame under a moving disc
  (the `drop-shadow` filter is gone). The surface is maria only - the crater rings
  read as bubbles at 76 px and are gone - and the disc is lit nearly white at night
  with one screen-blended glow: its gradient peaks just inside the rim, where the
  disc covers it, and falls away into the air (one layer, one blend, one opacity -
  a separate rim bloom and wide wash were two of everything). Measured at dusk
  (0.82): the disc is at 40% opacity and the glow at 0.23, so it is a dim moon, not
  a white lamp; at 0.97 the disc is at 1 and the glow at 0.79.
- **The tree stands on the ground it is drawn on.** A drag that lifts the soil
  lifts the trunk by the same amount: the plant was registered with a 0.2 share of
  the near plane's vertical travel while the ground plane had none, so a 100 px
  upward drag moved the plant 19.6 px against a still soil line. Now both take 0
  vertically - measured during a 100 px diagonal drag: plant y 0.00, ground y 0.00,
  the plant's foot 0.00 px from the soil line (that same measurement with the old
  0.2 registration: plant y 19.55, foot 19.55 px off the soil).
- **One body at a time.** Each disc fades on its own height rather than on a clock
  switch, so at the dawn/dusk swap both are at the horizon and both at zero: the
  sun's crossfade no longer leaves the moon in the sky with it. Measured across the
  swap: sun 0.70 -> 0.27 -> 0.00 while the moon stayed 0.00.
- **The moon's face has detail.** Nine maria at blur 1.1 (was six at 2.0) over a
  faint highlands lift - crisp enough to read as rock at 76 px without the bubble
  rings. A 1-2 px grain pass went: below what a 76 px disc can show.
- **The reaches are roots.** They leave the crown the plate draws under the trunk
  (x 46-54, y 1-4), are the plate's thickness (half-width 0.16-0.22 against
  0.4-0.5 before), dive to about half the find's depth before travelling, and fork:
  two branches with two feeders each plus three short ones, in the plate's tip
  colour.
- **The reaches join the tree.** They leave the crown at the soil line under the
  trunk's foot (the layer used to be clipped six pixels below the line, so every
  reach began in open dirt), flare to twice their width over the first tenth of the
  run so they merge into the plate's crown, and carry a small waver instead of one
  perfect arc. Thickness is 0.2-0.28 half-width with the plate's own taper, and the
  forks are unchanged in kind: two branches with feeders each, plus three short ones.
- **What the title costs per frame, measured.** Paired toggling in one page (14
  frames per sample, three alternating rounds): moon shown 16.84 ms vs hidden
  16.73 ms; reaches shown 33.3 vs hidden 33.2; rain/wet/splash shown 33.2 vs hidden
  33.2; the 3D world draws 0 frames while the title is up. None of these layers is
  the frame cost - the machine's own rate swings by 4x in blocks, and the first
  sample after a change is always the slow one.
- **The reaches are visible and in the plate's own paint.** Nothing on them is
  thinner than 0.1 units (about 2 px at zoom 1), the crown is 0.34-0.42, the body is
  the plate's cream under the plate's own depth-fade mask, and the forks are its tip
  colour - the brown depth gradient is gone. The main run stops 4.5 units short of a
  find and four grips off its last fifth come onto the piece, so a treasure is held
  by branches instead of spiked by a root's end.
- **No two maria alike.** Every patch on the moon has its own rotation and aspect
- **The reaches are the plate's colour, to the value.** The plate's roots resolve
  fixed cream / tan / ink (the palette vars never reach the plant element), so the
  reaches use those same three values at the plate's 0.3 ink, the plate's depth-fade
  mask, and the plate's whole grade - measured equal: body `rgb(239,227,205)` vs the
  plate's `rgb(239,227,205)`, and `brightness(0.98) saturate(0.99) sepia(0.02)
  hue-rotate(0deg)` on both.
- **The reaches are built to the plate's numbers.** Centripetal Catmull-Rom with
  reflected ends, waypoints under 4 units apart dropped, and the sampled spine
  relaxed until no bend is tighter than 58 px: tightest radius 24-53 px against the
  plate's 42-78 (it was 1-10). Branches leave at 31 degrees rather than 66, a root
  carries two forks with one hair each plus the four grips that hold the find, and
  the body is 52% of its base at half way and 27% at nine tenths, against the plate's
  56% and 9%. Path coordinates are written to two decimals: at one decimal a curve
  through them had a corner at every sample, which no amount of smoothing fixed.
- **The reaches follow the plate's rules by construction.** Both coordinates only
  ever increase: the roots leave the trunk's foot on the soil line (x 48.7-51.3),
  never rise (0.00 units of rise over all eight), never double back (0.00 units) and
  never bend tighter than 80 px, against the plate's 42-78. That is one monotone
  cubic through three knots - the Catmull-Rom, the waver, the waypoint filter and the
  1200-pass relaxation are all deleted.
- **Nothing on a reach fades out.** The body, the branches and the hairs each carry a
  non-scaling stroke (1.4 / 0.8 / 0.6 px, divided by the camera's zoom so it survives
  the world transform): at a 390 px phone width, where a unit is 3.9 px and the
  tapered tip is 0.7 px, the centreline still draws at 1.4 px.
- **Out first, then down - the plate's own profile.** A reach now leaves the trunk's
  foot nearly level and steepens as it travels, the way a plate lateral does, instead
  of diving first and then running flat like a spoke. It is still one monotone cubic:
  out and down, never back, never up.
- **Visible at every zoom.** The wheel's limit is measured at 0.550 and a 390 px phone
  puts a unit at 3.9 px; the body keeps a 2 px centreline on screen and the branches
  and hairs 1.2 / 1.0 px, while the depth fade now ends at 0.72 instead of the plate's
  0.50 so the deep end of a reach is not a ghost.
- **Zooming is not paying for the roots any more.** Measured paired at a fixed
  zoom: the reaches layer cost up to 20 ms of the worst frame (shown 27-49 ms against
  19-27 ms hidden). The group mask is now three fill gradients with the same ramp and
  colours, and the layer's colour grade is dropped while the camera moves; after the
  change shown and hidden are 23 and 22 ms.
- **Roots are named `a_1`, `a_2`, `b_3`.** A run is a letter in burial order and each
  branch is numbered under it, with its kind (`fork`, `grip`, `hair`) - in the data
  (`RootRun.name`, `RootRun.branches`) and in the DOM (`data-root="a"`,
  `data-branches="a_1 a_2 ..."`), so a rule can name the exact branch it is about.
- **The title opens on the whole scene, not a crop.** The camera rests at the fit
  zoom (0.55), where the world is exactly the pane's height, so the sky above the
  crown, the soil band and the menu under it are all on screen at load; `+`/wheel
  still move in, and `0`/Space bring it back to the fit rather than to a crop.
- **The sun and moon no longer jump.** A body that has gone down keeps the place
  where it set while it fades (it used to slide to the arc's top-left corner), and
  the sky refuses to run the discs backwards when a clock tick lands behind the
  frame-by-frame extrapolation, so the flicker on the tick rhythm is gone too.
- **The title's hero column is centred and the whole scene is on screen**: at the
  real pane size the column's centre is 0px from the pane's centre, and the camera
  rests at the fit zoom where the world is exactly the pane's height.
- **The plant stays in the ground.** The plant and the care props pan with the
  ground plane at the same 0.9 as the soil, the finds and the reaches, so a drag no
  longer slides the trunk off its own roots.
- **The reaches fan instead of stacking.** Each find row gets its own lane - a deeper
  find leaves the crown lower, dives nearer the trunk and goes out under the pieces
  above it - so the bottom pair on each side went from 0.13 units apart to 3.95.
- **Every reach starts below the soil line** (1.7 to 3.3 units down, deeper row
  deeper), not on it.
- **Rain splashes where it lands.** The landing buckets are picked by each column's
  share of the whole field now (they were compared against raw rates, which sent
  every ring to the leftmost wet column). Rings span the full width - 0.35% to 95%
  measured - and so do the snow drifts.
- **Verified: the plant, roots, finds and props pan as one.** A 120px pointer drag
  moves the plant, the ground plane and the care props by the same 71px.
- **The ground holds the weather, from one ruleset.** Rain fills standing water in
  the column it lands in and pools grow while it rains; snow settles slowly and
  drifts deepen; both drain, melt or get washed away when the sky changes. The 2D
  title and the 3D rain system call the same pure function
  (`packages/shared/src/weather/surfaceCover.ts`), so the two skies leave the same
  ground.
- **Splashes and drifts follow the live field.** The landing histogram takes the
  wind (a drop is carried downwind for its fall time), and the rings, pools and
  drifts are re-placed when the wind or the intensity changes instead of staying
  where the first shower landed. Measured: 3.70-99.20% at build, 0.73-98.62% once
  the live weather ruled.
- **Measured ground growth on the title:** rain 3 pools (4.4-5.9% wide) then 6
  pools (up to the 12% cap); snow 3 drifts (2.2-3.5 px) deepening to 4.1 px; clear
  sky drains the pools to none and melts the drifts back down. 60 fps / 16.7 ms
  with all of it running.
- **The world's puddles were measured, not assumed.** `__pl.groundCover()` (dev
  handle) reports the 3D ground cover: it read 0 at load, 0.956 after 21 s of the
  scheduled rain and 1.0 after 77 s, then 0.371 once the storm had passed - the
  same rules the title runs, filling and draining on the same rates.
- **One ruleset, no dead knobs.** `surfaceCover` keeps the five rules it runs: the
  unused snow-soak term, `hasCover` and the never-used `rules` override are gone,
  and the docblock describes exactly what the code does.
- **The title's ground has a life on it.** Four seasonal flower clumps, two
  mushroom clusters that come up after rain, a barrel that holds what the ground
  holds, a lamp that comes on at dusk, a mill turning on the mid ridge, birds by day
  and bats by night, a rabbit in the near field and a worm in the cut. Every one is
  code-drawn SVG switched by `ui/title/scenery.ts`, whose gates are pure and tested
  (8 tests); the mushrooms puff spores and the rabbit hops when pressed. Two props
  were cut after looking at the picture: the windsock said what the flowers' sway
  and the mill's sails already said, at a tenth of the size, and the beetle read as
  a smudge beside the finds.
- **The props answer the world, not a timer.** The lane reads the palette's star
  (day/night), the weather's rain (animals shelter), the ground's own soak from the
  shared cover rules (mushrooms, the worm, the barrel) and the world's season number
  (which flowers are out). Measured in the running title: day 0.38 gives blooms 1.00
  / birds 1.00 / lamp 0.00 / rabbit 1.00; hour 0.86 gives the lamp 0.62 with its
  glass at 0.67; and 26 s of rain gave soak 0.34, mushrooms 0.98, worm 0.57 and
  6.9 px of water in the barrel. The gates were low enough to be reached by then -
  at the first thresholds that shower left both the mushrooms and the worm hidden.
- **The title camera is a place, not a pull-back.** It opens at
  `ui.title_home_zoom` 0.72 (not the 0.55 mechanical limit), a released drag is the
  new resting place (`-107.43 px` during → `-119.98 px` after release), and Space
  is the only thing that clears it (`-0.02 px`). Measured in the page, not
  eyeballed.
- **The sun and moon move without a jerk.** The layout runs before the smooth
  pass on the same frame and phase, and the backstep hold is 0.0015 day instead of
  0.02. Measured unpinned over 3.2 s: 193 frames, 2.087 px of travel, a largest
  frame step of 0.014 px, no backwards step and none over 1 px.
- **The camera is a free orbit.** `camera_mode: free` is the default: no terrain
  follow, no target floor and no ground or cavity clamp, so the eye is not dragged
  around by the ground under it, and it may be flown under the soil (measured: an
  orbit drag carried the eye 15.75 m below the drawn surface while playing).
  Movement keys and arrows travel the view - the orbit target and the eye move
  together - and clicking a plant or part frames it, with Space returning to the
  player's own plant. Holding the pivot still while the keys moved only the eye
  was tried and reverted: it turns W into a dolly that stops at the 1 m close-up
  limit, which is exactly where a fresh spawn frames, so the keys read as dead.
  A spectating player (no plant) always uses this rig, whatever the mode says a
  living player uses. `camera_mode: ground` keeps the older walking rig: the
  pivot is the patch of soil under the player, the rig follows the terrain,
  floors the orbit target and rescues an eye a drag has carried under the soil (a
  400 px upward drag at a fresh spawn stopped the eye 0.02 m above the drawn
  surface).
- **Name tags are things in the world.** Their screen size follows
  `render/tagScale.ts` (22 px cap, 16 px at 20 m, 7 px floor) and the texture is
  drawn at `min(2, devicePixelRatio)`. Measured in the mutation gallery at exactly
  5 / 20 / 50 m: 21.99 / 15.94 / 11.57 px, with the sprite 0.278 / 0.806 / 1.462 m
  and the canvas 159 px at dpr 1.42. Inspect prints the owner's display name or
  "Unnamed plant", never an id.
- **Inspect says whether the other player is awake.** Clicking another plant
  shows a state row above its parts: a green dot and "Awake - here, tending
  their plant" while the owner has a live connection, a dim dot and "Asleep - the
  plant grows on its own" when they do not. The server tags each plant with
  `ownerOnline` - presence it already had to know in order to name the owner - so
  the row is right for a plant whose owner logged out mid-session, and a server
  that omits the field leaves the row out rather than claiming a state. The dev
  rival is never connected, so "Spawn Rival + Noon" reads Asleep: live, one node
  seen, 1.0 biomass.
- **The clock says what time it is.** The vitals chip reads
  `◐ Dawn · Season 1 · Day 3 · 07:59` and turns over to `☀ Day` at 08:00, from the
  server's own day fraction (boundaries 05:00/08:00/17:00/20:00).
- **`P` is not a key that does anything.** Regenerating the test plant is a
  dev-panel button; the shipped controls file has no dev-context binding, the
  Settings table filters them, and a test reads the file to keep it that way.
  Live: pressing P left the plant at one node with no toast.
- **The verge belongs to the ground it stands on.** The prop band and the soil layer
  are registered at the ground plane's 0.9 share, so a drag slides them with the
  soil, the plant and the finds instead of leaving them behind: measured, a 120 px
  drag moved the outskirts and the soil `-105.23px`, the same translation as the
  ground plane, while the near ridge took its own -116.93. The mill and the rabbit
  live inside the mid and near layers and ride those depths. The three states were checked in sequence.

## The ground at its edges (2026-11-23)

- **The rim is 96 columns, and that is enough.** The shader cuts the opening per
  pixel and the bowl's lip is a polygon, but a circle sampled at 96 columns sags
  `R · (1 − cos(π / 96))` — 0.5 mm at a 0.9 m mouth, 1.1 mm at 2 m — so the
  polygon and the cut agree to about a millimetre. Every lip vertex rises to its
  own ground and borrows the top course's normals; the lip is deliberately not
  sunk, because a lip below its ground opens a slot of sky at the mouth.
- **The world's last ground patch meets the body.** The patches are built on the
  exact sphere and the body is a polyhedron, so the coarse ring's outer edge used
  to stop metres above the body. The body is now 384 x 192 facets and a perimeter
  skirt hangs from the ring's own edge, from the ring's own height function, down
  past the facet sag (live: 1 240 m wide, 7.27 m deep). Flown to that edge: from
  inside the ring the ground runs to a clean horizon, and from outside the wall
  joins the lip to the body with no sky between them. The join is closed, not
  invisible — the wall's vertical face catches no direct sun and reads as a dark
  stripe, and the last 7.27 m of the world is a step rather than a seam.
- **A buried eye can see the pit.** A 0.45 m bubble of soil is dropped around an
  eye that is under the drawn ground, in the shared soil shader and in the
  aperture body. The pose that used to be a brown wall now shows the shaft's far
  wall, the sky through the opening and the roots. Two exemptions keep it to
  ground nothing is standing on: above the surface it is off, and an eye inside
  the opening's column keeps it off too — that eye is under the sheet but not in
  the earth, and the pit's wall is a stride away. Measured: in the pit the
  shader's `uEyeUnderGround` is 0 and the wall beside the player is whole; on the
  surface at the rim the ground round the mouth is intact. At a grown **4.91 m**
  mouth the same holds — the cut is off everywhere inside the pit — and it does
  its job inside the soil skin just outside the mouth. It is a 0.45 m bubble, so
  0.65 m outside the mouth in the earth the view is still soil: it was built to
  see the pit from the skin, not from anywhere underground.

## Standing water is solved, and the ground draws it (2026-11-25)

> Rewritten 2026-11-25. The sheet pipeline (rain film, water-table plane, side
> sheet, river ribbon) is **deleted**, not hidden: the sheet file is gone and
> nothing can switch it back on. Standing water is the solver in
> `surfaceWaterField.ts` and the one `surfaceWaterMesh.ts` that draws its own
> level; the soil shader still draws damp ground and snow from the same field.
> `config/water.json` `enabled` now gates that single mesh and is **true**, and
> the sea is a separate mesh in ocean mode. The flood is a continuous level
> surface with an interpolated waterline, not a 67 cm staircase of quads. What
> is still owed is depth: the solver clamps a cell to `maxDepthM` (8 cm), so it
> is a film over every hollow and not a lake; a basin solver is the next step.

- **A puddle is where the solver holds water.** The rain sheet used to be a
  texture of discs laid on the terrain: it floated over a slope, ended at its
  own rim and showed through the cutaway in the title. Standing water is now a
  field - `renderers/environment/surfaceWaterField.ts` solves a shallow-water
  grid (rain in, flow downhill into hollows, infiltration, evaporation, snow
  melt at a twentieth of infiltration) and packs surface height, dampness and
  depth into one float texture. The soil shader draws water where that depth is
  positive, so a pool ends where the terrain rises through it and a shoreline
  moves when the terrain does. The cells are 1.6 m (`surface_extent_m` over
  `surface_cells`), which is what decides how round a pool can be. The grid is
  80 x 80 and solves at most one tick per frame: at 192 x 192 the solver walked
  36,000 cells several times a frame and camera movement fell to 11 fps in rain.
- **The edge bends inside the cells.** The field is sampled from a noise-warped
  position (up to 0.6 of a cell), so the shoreline meanders within the grid
  instead of stepping along it. The warp cannot invent water on dry ground:
  every value it reads is a cell the solver filled. A millimetre of depth noise
  on top breaks what is left of the contour into a waterline.
- **The rim is wet before it is water.** A dark damp band (`wet_ground_opacity`,
  drying at `wet_ground_dry_per_s`) surrounds every pool and follows it as it
  shrinks, so a puddle that has just drained leaves darkened soil rather than a
  clean edge and then nothing.
- **The reflection is the sky's own gradient.** A pool reflects `sky_horizon` at
  a grazing ray and `sky_zenith` underfoot, mixed under a Fresnel curve with a
  small broad sheen so water is still water when looked at from above. The body
  colour comes from `water_body` and `water_deep`; the deep end takes over as
  the light path through the water lengthens, and `water_absorption_per_m` is
  the ocean's number, not the pool's - a pool is centimetres deep and its murk
  is the shader's own.
- **Snow lies where water would.** The same depth channel draws white drifts in
  snow mode, with the damp band as their soft edge, so a drift fills a hollow
  and thins on a rise for the same reason a puddle does.
- **The ground has strata.** The soil shader adds horizontal strata seams and
  gullies driven by world height and noise, so a cut bank reads as layered
  earth rather than one colour.
- **The title pour arrives.** Watering runs an arc of droplets from the can to
  the plant's ground line, ending in a wet patch, two rings and three thrown
  droplets; feeding drops three morsels and one bouncing crumb. The layer is
  emptied on leaving the title and never draws below the ground line, so nothing
  falls through the picture into the soil cutaway.

## The level of detail is a joint, not a line (2026-11-25)

**Historical:** superseded by the 2026-11-27 disc/ring/globe rebuild.

The ground the player walks on is two meshes: a 180 m patch at 0.7 m vertices,
and a coarse ring around it celled in metres. They used to *overlap*. The ring's
hole was cut per triangle, so a triangle with one vertex outside still reached
most of an eight-metre cell into the fine patch; the ring was built two
centimetres lower so those coplanar slivers would not z-fight. On flat ground
that worked, and on a hillside it drew a thin jagged line across the ground
wherever the coarse interpolation stood above the fine surface - the seam read
as a slice through the hill, visible from both sides.

- **The ring begins where the patch ends.** Every ring vertex that falls inside
  the hole is snapped onto the hole's square, so the coarse mesh starts exactly
  on the fine patch's boundary and no sheet lies over another. Both are built on
  the same skin, so there is no step and no drop to hide.
- **The joint is closed by an apron.** The two meshes meet along one line but not
  at the same vertices: the coarse chord cuts across the fine edge's small rises
  and can leave a crack a millimetre wide. `planet-terrain-apron` hangs a metre
  from the fine patch's rim, built on the fine patch's own edge vertices, and
  fills it. It is the same seam the far skirt already closed from outside.
- **It is the same ground on a sphere.** Both patches sample one height function
  (curvature drop + relief + skin) at whatever tessellation they have, and both
  store patch-local metres under the same radius placement, so the joint is a
  centimetre of vertex spacing, not two planes that happen to meet.

The same eye-level view across the seam, taken from the far side of it, checks
the joint.

## The horizon has hills and the water has one surface (2026-11-25)

Two flat things were left in the world: a horizon that was the bare sphere, and
water that was drawn as a separate sheet beside the ground. Both are gone.

- **The far field is ground, not a backdrop.** `planetSurface.ts` gained a second
  relief, `farFieldRelief`: three octaves at 900, 420 and 210 m, 1.5 to 23.5 m
  high, faded in from the play patch's radius over 0.9x that radius. At the
  patch's own rim it is exactly zero, so the ring and the far field share the
  bare sphere there and the 620 m seam is one surface by construction - no skirt,
  no blend strip. From the rim it rises instead of sagging, so the silhouette is
  a line of hills rather than an arc, and nothing in it can be inside the planet
  body that is still drawn underneath: the relief is always at or above the
  sphere, by design.
- **The ring is cheap because it is only a silhouette.** `createTerrainFarField`
  reuses `createTerrainPatch` with a 6 km extent, 64 segments (94 m cells) and the
  same hole the 1 240 m ring already cuts, and the ground shader cuts it with the
  same outer cut. At 2 km it is ten-odd cells per hill, which is what the eye
  needs; the detail lives in the 180 m patch.
- **Water is one mesh whose height is the solve's own level.** `surfaceWaterMesh.ts`
  builds a `cells x cells` grid at the field's cell centres, puts the field's
  level (bed plus column, the R channel) in the vertex height and its column (B)
  into `aWater`, and shades it with the same `waterMaterial.ts` the sea uses:
  absorption, Fresnel sky, ripples, sun glitter, aerial perspective. The sheet's
  own square edge is faded at 0.8/0.99 of the extent and the grid moves with the
  field origin, so there is no visible edge to the water.
- **The shoreline is a contour, not a quad edge.** The material's edge fade cuts
  where the interpolated column crosses the minimum visible depth, so the
  waterline runs through a cell - the 67 cm staircase the old field drew is gone -
  and a pool ends where the terrain rises through it, because the level came from
  the terrain under it in the first place.
- **The old pipeline is deleted.** The sheet renderer (rain film, water-table
  plane, side sheet, river ribbon) and its test are removed; `riverMask.ts` keeps the surveyed river mask and the water table
  for the underwater questions, and `config/water.json` `enabled` now gates the
  one surface mesh and is true. `describeWaterSurfaces()` reports one surface,
  `getWaterDebug()` reports its volume, depth and cell count.

What is still owed is depth: a cell clamps to `surface_max_depth_m` (8 cm), so
the flood is a film that follows every hollow rather than a lake in the low
ground. That is S31's remaining half, and it is a solver change, not a drawing
one.

## Weather stands on the ground it falls on (2026-11-25)

A drop is anchored in the world and stands on the terrain under it, baked once
per wrap from the same height function the ground is drawn from. What it was
compared against was in a different space: its column is local to the rain
volume, which sits at the ground under the eye, while the baked ground height is
a world height. At a 20 m ground every drop below 20 m was culled - the shower
existed only in the top of its column, in the sky above the player's head, which
is what "rain not showing" looked like. The offset is now added before the
comparison, so the field fills the air from the soil line up, and the landing
fade happens at the soil line rather than at the eye's ground height. Snow is
culled by the same test and was fixed with it.
## The sky is a layer you can leave (2026-11-25)

The world is a planet: 100 km of rock with a shell of gas on it, and space
outside that. The renderer now knows the difference. Everything below reads one
number, the eye's altitude above the terrain under it.

- **Air has a thickness.** `airDensityAt` is the share of the column still
  overhead - full at the soil, one e-fold thinner every 8.5 km, nothing at
  60 km. It is the same gas the fog is made of, counted twice: overhead as sky,
  along the ground as haze.
- **The sky fades to space.** The dome's gradient is the lit air, so it dims to
  black as the column runs out, while a lit rim remains where the line of sight
  grazes the shell. That rim sits at the planet's own dip
  (`arccos(R / (R + altitude))`) - the planet's edge, not the astronomical
  horizon - so the world from orbit is a dark disc with an atmosphere on its
  edge rather than a flat backdrop with a blue ceiling.
- **Stars hold above the air.** They used to exist only at night because night
  was the only time the sky was unlit; above most of the shell they are there
  in daylight too, which is what space looks like.
- **Clouds are a deck.** The bands are drawn on the dome, but they are pinned to
  1.4-2.6 km and leave the view once the eye is over them: climbing goes through
  the deck instead of into a painted sky.
- **The view reaches as far as the eye can see.** Fog reach scales with altitude
  (320 m at the soil, tens of kilometres at 20 km) and the camera's near/far
  planes scale with it, so the planet is visible from orbit instead of being
  clipped by a 2.5 km far plane. At the soil nothing changed: the same 320 m
  view, the same sky, the same horizon.

Weather is server-authoritative, and that was checked against a second client:
forcing rain through the server (`dev_set_weather`) turned both clients to rain
and drew the field in the second window, so a client that shows no rain is a
client that has not received (or has not reloaded into) the current weather.

- **The dev panel, the camera and the orbital face (2026-11-25).** The panel is a
  column again, so every tab's controls are on screen and every command reaches
  the server (`dev_fill_energy`, `dev_pause_simulation`, `dev_end_season` all
  answered and took effect). Camera presets move the eye - `Top Down` is 150 m at
  78 degrees, `Side View` 80 m at 6, `Far View` 300 m at 12, `Orbit Planet` and
  `From Local` a planet-scale pose - and the camera tab shows the live smoothing
  and distance bounds rather than guessed ones.

  **The wheel reaches the whole planet.** The maximum orbit distance is a
  constant 250 km (it was `camera.far * 0.9`, about 2 km), so 130 notches of the
  wheel take the local camera from 3 m to 250,000 m with the far plane at
  400 km. That is the developer's way out: the same wheel, no command.

  **Growth options stay true.** The panel asks again every 1.2 s while it is
  open, keyed on energy, biomass, water and minerals, so a card that read
  "Needs more energy" at click time reprices as soon as the plant has it
  instead of keeping the price from the frame it was opened on.

  **The planet has a face from orbit.** The soil shader is a plot shader: from
  50 km it averages into one brown disc. A shell 50 m above the body
  (`ORBITAL_SHELL_OFFSET_M`, wide enough to clear the depth buffer at 250 km)
  fades in
  between 25 km and 60 km, where the play patch is smaller than a pixel, and
  paints soil provinces, vegetation, drifting cloud with its shadow, the sun's
  terminator and the band of air at the limb. At the soil it does not exist:
  the ground, the plant and the play area are unchanged.



### The camera in orbit, the sky at altitude and the tags over rivals (2026-11-25)

**Planet view is its own rig.** Entering it clears the ground camera's focus tween, its look-up pitch and any drag pitch in flight, and it keeps its own near/far and its own distance limits; `applyCameraRange`, `applyCameraPan`, `updateCameraFocus` and the pitch all return while it is active. The polar range is a full turn, so orbiting under the planet is how the player looks up at it, and right-drag pan is off because it would walk the target off the centre. ESC, Reset View and Local View leave it. `window.__plantLegacy.setPlanetView(true|false)` and `planetView()` drive it from the console. **The buried-eye test knows about the orbit**: it compares the eye's y to the terrain height, which is the right question for a camera standing on the pole's tangent plane and the wrong one for an orbit (the whole lower hemisphere is below y = 0). `setPlanetViewActive` exempts the orbit, so the body, its shells and the orbital face all stay drawn when the player orbits under the planet - they were switched off as "buried" and the frame emptied to stars.

**Height is measured from the planet's centre.** `eyeAltitudeM` is `|camera - centre| - radius` whenever the eye is more than 2 km above the surface, and the ground-relative reading (with relief) inside that. The old flat reading put a camera 223 km up at 300 km from the centre at 123 km, and the air, the far plane, the fog reach and the sky were all sized for it. The far plane and the near plane follow the real altitude: 400 km of far at 200 km up, a near plane that scales with height.

**The sky is one colour field, not two halves.** A single `airShare` (the air density, with no floor) decides how much of the horizon's colour is in the eye's sky, above and below the horizon alike, so the two cannot meet in a line. Below the horizon the ground's own haze gives way to space as the air thins - a climb to 10 km no longer paints three quarters of the planet's place black. The limb glow scales with the air, so a planet seen from orbit sits in black space with stars rather than inside a pink circle; the orbital shell paints the body's own bright edge.

**Name tags are names.** `PlantLabels.ts` draws the name with a soft shadow and nothing else: no plate, no border, no status dot. The size follows `tagScale.ts` (12 m, 14 px, falloff 0.85, 6-18 px), so a rival across the field is small and quiet instead of the same size as one at arm's length.

**A title pour reaches the ground.** Droplets hold their opacity to 97% of the fall and fade as they land; each pour owns its pieces and cleans up only those, so pouring again does not erase the first pour's drops in mid-air; meal lies on the soil for 3.2 s; and the wet patch is a 22 px stain anchored at the surface line that grows downward and darkens the soil it soaks into.

Checks: `pnpm verify` exit 0 (client 1024 tests, server 527), `tagScale.test.ts`, `rivalTagLabel.test.ts`.

### The aim, the note and the air along the ray (2026-11-25)

**The aim has a second reading.** A curved tube in the air cannot say which way it leans toward the camera: three dimensions are drawn on two, and a foreshortened arrow is ambiguous exactly where aiming matters. The gizmo now also draws the horizontal half of the aim *on the soil*, from under the node out to the ground it would reach (`groundPath` and `groundHead` in `growthAimGizmo.ts`, geometry rebuilt each frame in `updateGrowthDirectionLine`). It is a tapered tube at a third of the arrow's own gauge, 1.6-5 cm across against brown ground, with a matching head and the same green or amber ink; it is hidden when the aim has less than 6 cm of horizontal reach, where there is no heading to tell.

`rotateGrowthAim(dx, dy, snapToStep)` snaps yaw and pitch to 15 degrees while Shift is held, and the compass in the option card reads in metres: `away and right - 15 degrees down - 0.82 m out - -0.21 m up`, or `straight up - 0.72 m` for a vertical aim. `growthAimCompassWords` is the one place those words are made, so the card and any future readout cannot disagree.

**The extra information has a home that does not block the screen.** The old per-card drawer expanded over the play area whenever a pointer crossed the row. It is now `#growth-note`: a fixed field note at the lower left, 248 px wide with a 46 vh ceiling, `pointer-events: none`, marked with a leaf dot and a left rule. It carries the same content the drawer did - label, the four cost pills, the description, the warning when there is one - and it opens on hover or focus. Clicking a card pins the note to that card (`is-pinned`, amber rule) and a hover over a sibling no longer takes it away, because the numbers being read are the ones being aimed.

**Air is measured along the ray, not at its end.** `transmittance()` asked the height of the surface point and nothing else, which is right only for a view from inside the same air. At 40 km the eye stands above almost all of it, so a hill 20 km away was still mixed with sea-level in-scatter and read as the horizon's white - the arch and the props washed out for the same reason, since `standardAtmosphere` clamped every fragment to `max(0, y)`. `atmosphere.ts` now has `transmittanceRay`/`applyAtmosphereRay` and a four-midpoint GLSL mirror (`atmoApplyRay`): density is integrated between the eye's height and the target's, the ground shader passes `atmoHeightAboveGround(cameraPosition)` and the target, the SDF plants and every patched standard material pass `cameraPosition.y`, and the water shader - which had no atmosphere at all - shares the same model through `setWaterAtmosphere`. From the ground the two models agree to 1e-6, so nothing in the play area changed; from altitude the planet keeps its colour and the distant ground gains the graded haze instead of a flat white wash.

**The orbit gives the eye back where it took it.** Leaving planet view restored a hard-coded seat, `camera.position.set(0, 18, 26)`, whose 18 m was the play area's soil when it was written. The relief has since risen to about 21 m there, so the returning eye stood three metres inside the hill and the screen filled with brown. `setPlanetView` now copies the eye's position and the orbit target on the way in and puts them back on the way out; verified live as `before [0.55, 21.51, -1.19] -> orbit -> after [0.55, 21.51, -1.19]` with the seed projected at (640, 268) in front of the eye.

**The ground has land cover, and it reaches the horizon.** Every structure the soil shader had - clods at half a metre, damp patches at metres, strata, gullies - faded out by about 90 m, so beyond that the plain was one flat brown all the way to where it met the sky, and the planet seen from orbit was two browns in even blotches. The shader now also reads *provinces*: a noise at about 360 m and a second at about 1.8 km mix lichen (the foliage ramp's shade step, pulled 45% back toward bare earth) onto the gentle ground and a paler dry earth onto the crowns of the broad rises, at 0.22 and 0.14 weight. Steep faces keep their cover thin, because cover sheds off a slope and the eroded brown should show. These scales survive to the horizon and to orbit, which is what turns the distant plain from a cut-out into land - the planet now resolves into continents rather than patches.

**Relief stops running along the lattice.** Value noise on a square lattice puts its features on that lattice's rows, which is what made a hillside read as one dune with two or three parallel crests. `terrainUnitAt` now samples its own coarse noise first and displaces the sample point by up to 0.55 of a base wavelength (capped at 140 m) before the octaves are read, so crests bend around each other. The displacement is authored in the field's own units, so a coarser or finer field warps by the same fraction of its wavelength; the field stays deterministic, inside its amplitude, and smooth across a one-metre step.

Checks: `atmosphere.test.ts` 15 pass (including the level-ground agreement, the altitude ordering and the "more of its own colour" case), `terrainField.test.ts` 15 pass (including the warp's one-metre smoothness), `npx tsc -p apps/client --noEmit` clean, and the live run: the note opens at (18, 547, 248, 99) with its pills, pins on the aimed card, `devAimShadow` reports an 85-vertex ribbon 0.46-0.53 m long with its head at the tip, the compass reads `away and right - 15 degrees down - 0.82 m out - -0.21 m up`, the world renders with no shader errors after the change, and from planet view the disc keeps its brown and green at 273 km instead of washing to the horizon's white.

### The whole planet, its sea, its spin and its moon (2026-11-25)

**The orbit floor was the zoom defect.** `setPlanetView` set `controls.minDistance` to `radius * planet_view_min_distance_multiplier`, whose 1.004 default is 400 m of altitude - so the only ground the camera could be brought down to was the detailed patch it happened to start over. The working floor is now `planet_view_clearance_m` above the *drawn relief under the eye* (`reliefAtDirection`), with the multiplier left as a hard lower bound at 1.0002. Verified in the live page: a wheel zoom from 200 km settles at 400 m from the centre on the old limit; the new limit is the relief plus 60 m anywhere on the body. `planet_view_zoom_speed` and `planet_view_rotate_speed` tune the hand controls for a globe, and a dev time change re-frames the orbit on the lit face (`planetViewUserAdjusted = false` plus `framePlanetViewTowardSun`).

**The bare ball is gone.** `renderers/environment/planetRelief.ts` evaluates one seamless relief field by direction on the sphere and builds three displaced-sphere tessellations (64/128/256 facets, chosen by eye altitude with a 1.6x coarsening hysteresis). A level is a tessellation, not a second terrain: every level samples the same function, and `planetRelief.test.ts` asserts that at a shared direction every level stores the same height (to the vertex attribute's float32 spacing), so a switch changes sampling density and drops no relief. The field is exactly zero inside `FAR_FIELD_EXTENT_M + 200`, where the far patch is also zero, so the globe and the play area meet on one line. `planetSurfaceReliefAt` is the authored field plus the global one; the orbital shell's mask is baked from it equirectangularly (512x256) so the coast the shell paints is the coast the ground draws.

**Water everywhere, and a moon that exists.** `createPlanetSea` is a sphere at sea level over the same field with its polar cap removed (the local dome owns that piece, and the two surfaces agree to under half a metre along the join), carrying its own water column per vertex so shelves are pale and basins dark. The body turns about its pole by the hour angle - relief, sea and orbital face together - and the moon is a lit body on a six-radii orbit as well as the dome's disc. The clear colour goes to black with the air density, which is what the purple frame above the planet was: the background was lerped to the horizon colour at every altitude.

Checks: `pnpm verify` exit 0 (client 1036 tests, server 527), `planetRelief.test.ts` 5 pass, `orbitalShell.test.ts` and `celestial` suites pass, and a live render at 120 m over the far side (level 2, 446k triangles, no shader errors) with the orbit frame's corner pixels reading `[0,0,0]` with the sky dome and `[5,6,7]` without it. The rendered look was not reviewed on screen after the change: the preview window was not being drawn while the work was done.

### Verified on screen: the globe, its coast, its moon (2026-11-25)

**The polar crater was the sea's own hole.** Cutting an eleven-kilometre cap out of the planet sea to let the local dome own it left a hole that the dome cannot fill from orbit - at a hundred kilometres out the tangent-plane dome is fifty kilometres under the surface - so what showed through was the relief sphere's polar triangle fan: a grey disc with a starburst of its own edges. The sea sphere has no hole now (it is water at the same level as the dome over the play area, so the overlap cannot be seen) and the orbital shell stops smearing the mask's one-texel polar row into radial streaks by fading to the play area's own sample over the last few degrees.

**The world is a landmass, not a shoal.** The far field's hills were biased a metre and a half under sea level, which made the play area an island a few hundred metres across in an infinite teal sheet: from three kilometres the whole screen was water with one thin strip of sand, and the horizon was a drawn line. They are eighty metres high now, so the world sits on a real island with valleys and a coast at four to six kilometres, and the ground under the plant is part of the same landform the globe shows. Sea level is still 6 m, so the basins and inlets fill and the far field's own noise decides the shoreline.

**One sheet of water, not two.** The local ocean dome reached 150 km when it was the only sea; with the planet sea under it, at a hundred kilometres from the pole the two surfaces crossed and drew a single straight line across the whole view - the "vertical line on the LOD square" that was not a terrain seam at all. The dome is 14 km now, past the authored shelf and still within a metre of the sphere, and the planet sea carries everything beyond it.

**No pop at the switch, measured.** At the two altitudes where the drawn relief level actually changes - 9 km for 64 to 128 facets, 1.7 km for 128 to 256 - the frames rendered from the two levels are pixel-identical (0 differing pixels over the whole 1161x934 buffer): the local ground patches cover the switch there, and where they do not (12 km) the change is a mean of 2 of 255. The levels are the same surface sampled more finely, so there is nothing to pop.

**The moon has a face.** Its body was a plain sphere; it now carries a drawn surface of maria and craters, so a body in space is recognisably the same moon the sky dome draws. Its orbit (six planet radii) and radius (0.27 of the planet's) are the original values: from planet view it trails well off the disc's limb, which is where a moon that far out belongs. Craters are the only change.

**Zoom, from the far side.** A wheel zoom from 200 km over a point 105 km from the pole now reaches 63 m above the relief there - level 2, no crater, water under it - which is the case the old 400 m floor made impossible.

Checks: `pnpm verify` exit 0 (client 1036, server 527) after every change. Known limits: the planet sea is sampled every 2.4 km, so close-up open ocean away from the play area shows depth banding and foam speckle (the dome covers the world's own coast exactly); and a random spot on the globe is more often water than land, so zooming in anywhere usually lands on sea.

### The globe at arm's length (2026-11-26)

**The eye was clearing the wrong surface.** `reliefAtDirection` sampled the relief field with the *world* direction while the relief meshes are rotated by the body's hour angle, so from noon onwards the camera's floor came from the opposite side of the planet and the eye could sit under the ground it was meant to be above. The unspin now lives in that one function.

**The water was banded, not the land.** The planet sea took its column per vertex and the sphere has 128 latitude rings, so every vertex on a ring carried the same depth and the shader interpolated *along* it. From 60 km the ocean came out as concentric arcs of shelf and basin that had nothing to do with a coast - the "pattern of terrain and water at certain zoom levels". The sea now uses one column for the whole body (`uOceanDepthM = 14`), and the coastline is the orbital face's job, where the mask has a kilometre to a texel.

**A bullseye at the pole.** The polar cap of the sea had been cut away for the local dome, and from orbit the cut showed the bare shell as a grey ring. Cutting it smaller only made a smaller ring: the sphere is whole again, sits six centimetres proud of the dome it overlaps, and the shell's shelf gradient is two metres of depth instead of six, so the play area's island no longer wears a pale halo.

**An eye-following ground disc was tried and removed.** It drew the height function finely wherever the eye went, which was the right idea, but its radial grid showed as a diamond lattice of ground and water, its water plane z-fought the terrain from below, and it hid the globe's own surface. The reasons it existed are real - the levels sample the relief every 390 m, so sixty metres above the far side is a smooth shell - but a second surface is not the way to get them: it has to be the levels' own detail, not a patch that follows the camera.

**A camera tilt to the horizon was tried and removed.** Below 2 km the planet-view rig looked towards the horizon rather than at the centre, which is right for arriving at a ground, but it wrote the body's up into `camera.up` and that vector outlived the orbit: back on the ground the sky was rolled and the mouse no longer matched the rig. An orbit camera aims at the centre until a rig owns the local look direction.

Checks: client 1036 tests, typecheck and biome clean. Known limits: terrain away from the play area is still the globe's 390 m sampling, so a zoomin to the ground elsewhere gives a smooth surface with the right sea, not hills; the sea's coast at 30-100 km is the mask's 1.2 km texels, which reads as a ragged edge rather than a shore.

### The relief level that followed the eye (2026-11-26, removed 2026-11-27)

**Removed on 2026-11-27 with the single-disc terrain.** `planetReliefChunks.ts` was the same surface as the levels - the same `planetReliefAt`, the same ground material - built as a quadtree over the six faces of a cube-sphere. A patch was split while its arc was longer than 0.6 of the distance to it, down to twelve metres: at sixty metres up the ground under the eye was sampled every metre or two, and the limb was still a handful of degrees per patch. 160 patches, 121 vertices each, geometry cached by face/depth/cell and rebuilt at most every 220 ms or 40 m of travel, so a moving eye cost a partial rebuild rather than a new mesh. It replaced the sphere level under 30 km instead of sitting on top of it - one surface, nothing hidden, nothing overlapping.

Cube faces avoid the pole pinch of a latitude/longitude sphere, and two patches at the same depth share their edge vertices exactly (a test asserts both, face seams included). Where different depths meet, each patch's boundary ring is pushed into the body as a skirt, emitted with both windings, so a T-junction fills with ground rather than sky.

**"Buried" was being decided on the pole's flat plane.** The soil test compared the eye's height with the *authored* terrain at its (x, z) - correct over the play area, and thirty kilometres wrong over the far side, where that plane is far below the body's own surface. An eye sixty metres above the far side was classified as underground: the planet's skin was hidden, the sky was told the eye was buried, `eyeAltitudeM` read zero, and the LOD believed the eye was on the ground. Classification is now radial past the far field, with the relief under the eye subtracted so the number is the height above the ground rather than above the bare sphere.

**The blur when the world gets heavier was the band spending resolution.** `QualityController` treats resolution as its first lever, so a heavier scene - more plants, a finer terrain level - was drawn at 0.75 of the screen and upscaled; the raymarched plant, the finest thing on screen, took the worst of it. `resolution_floor` is 0.9: the lever still exists (the config's own test asserts it must), the worst case is a tenth of the frame rather than a quarter, and the band reaches draw distance and the tier before it upscales anything.

Checks: client 1042 tests (six of them the chunk level: bounded leaf count, deep patches near the eye, every vertex on the field, no seam within a face, none between faces), typecheck, biome, `config:validate`, `config:keys`, `docs:check`. Known limits: close to the ground the chunk level is the global relief only - the authored play-area patches still own the pole - and a camera that moves faster than 40 m per 220 ms gets a coarser ring until it slows.

### The detail reached the eye, and the sea stopped covering it (2026-11-26)

**The tree was building the wrong end of the planet.** `selectReliefPatches` walked the cube depth-first from face 0, and every node checked its own split rule against a leaf budget that was already nearly spent by the time the walk reached the face the eye was on: all 160 leaves went to the first faces visited, and the ground under a camera sixty metres up was a depth-4 patch nine kilometres across with ten cells - a smooth plane at any zoom. The selection is now a global priority refinement: the patch with the largest "arc over distance" need is split next, wherever it is, so the finest patches land under the eye (the deepest is depth 13, twelve metres of arc) and the rest of the globe stays coarse. 220 patches, and the set is cut around the eye rather than around a face.

**The frame of ocean was the ocean.** The relief there is an archipelago a few hundred metres wide, and a low camera aimed near the horizon sees water: hiding `planetSea` exposed the rolling chunk ground under the identical camera. The low-altitude tilt now looks about thirty degrees below the horizon, through a scratch matrix so `camera.up` is never written.

**The sea painted over the land it lay behind.** The body's sea was transparent with `depthWrite` off, so it was drawn after the terrain, and at every pixel where the ground under it was further than the water's own fragment - every pixel of a coast seen from above - the depth test passed and the water covered the land. The far-side camera therefore saw open ocean where the terrain was, which reads as "the chunk level does not reach the screen" when the level is drawn and the water is in front of it. The planet sea is opaque and writes depth; the only thing lost is the four per cent of sky that showed through it.

**The ground's grain was a projection, not a surface.** The soil's detail, clods and bump sampled `vSoilWorldPos.xz`, a flat plane through the pole: on a sphere that field folds into concentric rings centred on the play area - which is where they were reported - and the same lookup paved the water with squares. The ground's detail is sampled on `soilSurface`, the arc and azimuth the shader already had. The same change was tried on the sea and reverted: the arc runs to 157 km there, and a ripple field multiplied by it aliases into a lattice far finer than the flat one, so the honest fix for water is a 3D field on the unit direction, which is not written yet.

**The far side is a continent now.** `SEA_BIAS_FRACTION` is 0.15 instead of 0.40, so the land the globe shows is land and a camera can be put over inland relief rather than over a shoal. Sea level and the play area are untouched: the relief is exactly zero inside its holdoff, so this only changes the body beyond six kilometres.

Checks: `pnpm verify` exit 0 (client 1042, server 527), `docs:check`, typecheck, biome on every touched file. Measured live at 161-224 m above an inland high spot with the sun at 0.5: 219 patches before a 300 m hop, 219 after, with 182 of them replaced, 50 at depth 11 or finer and the deepest at 13. Known limits: those frames read soft because the field's finest octave is 21 m of height over 160 m of ground and the far-side sun is high - the relief is there, the light on it is gentle; and the sea's own ripple still uses the flat field, so open water away from the play area keeps a faint square grid.

### Water on the surface, and a zoom that arrives (2026-11-26)

**The sea's waves are a gradient, not a projection.** World xz is a flat plane through the pole: a wave field sampled there folds into concentric rings around the play area and a lattice of squares everywhere else, and both turn as the camera moves - the tiled water a low eye saw. A wave needs no coordinates: a train along direction k has height `sin(dot(p,k) - wt)` at a surface point p, so its slope is k times the cosine projected into the tangent plane. `seaSurfaceNormal` sums five such trains, none a multiple of another and all tilted off the axes, on the body's own surface point; three orthogonal trains of related frequency had summed to a standing lattice of bright points, which is why the first version looked like rows of white dashes. The trains also retire by their own wavelength with distance from the eye, scaled by the eye's altitude - a ripple is a highlight within a hundred metres and an aliasing dotted line at a kilometre - so the sea keeps water in the near field and a surface colour at the horizon instead of banded stripes all the way out. `uEyeAltitudeM` had no writer at all and is now fed from the renderer.

**The far side's speckle was one texel of coast.** The orbital face decided sea with a hard step at sea level, and the mask is a kilometre to a texel: every texel was entirely sea or entirely land, so coasts staircased and every borderline texel inside a continent showed as a bright square. The shoreline is now antialiased over the height the ground falls across one texel of the mask's own slope, and the gradient that shades the relief is clamped, so a single texel that disagrees with its neighbours cannot become a bright facet.

**Zoom traversed the ground instead of descending onto it.** Two faults. OrbitControls dollies by a fraction of the distance to its target, and on a planet that target is the body's centre a hundred kilometres away, so one notch near the ground moved the eye ten kilometres and the only ground an eye could reach was the seat it started on. And a wheel did not count as taking the camera (`pointerdown` was the only thing that stopped the orbit following the sun), so zooming kept the eye being lerped across the lit hemisphere - it slid over the ground and arrived somewhere else. The orbit's own zoom is off while it is active, the wheel moves the altitude by a fraction of the altitude itself (with a floor of the configured clearance above the ground under the eye), and a wheel now marks the camera as taken. A wheel also re-aims at the cursor by at most half a radian: the screen ray is degenerate when the orbit looks straight down its own up vector, which is exactly over the play area's pole, and one bad ray used to throw the eye to the far side of the planet.

**A relative height, signed.** The dolly and the floor both clamped the relief at zero, so a basin below the base sphere held the eye that depth above the ground and a descent stalled short of its floor.

**The level under the player was the bare sphere.** `planetReliefAt` is the *global* relief and is exactly zero inside the authored play area's holdoff, because the authored patches own that cap - so a chunk level built from it alone was a smooth sphere under the one place a player can stand: sixty metres up, a flat orange plane crossed by the patches' own straight edges. The patches are now meshed from `planetSurfaceReliefAt`, the same combination the orbital mask and the eye's own height already use.

Restored at the owner's request: `SEA_BIAS_FRACTION` is 0.40 again and the planet sea is transparent with `depthWrite` off, with the wave work and the shoreline band carrying the look instead of an opaque surface.

Checks: `pnpm verify` exit 0 (client 1042, server 527), `docs:check`, typecheck and biome clean. Measured live from a 200 km orbit: twelve wheel notches at the screen centre descend 145 km to 4.2 km with 0.8 degrees of aim drift, and a full descent stops at the 60 m floor and holds there with no drift. Known limits: with the land-to-sea ratio back at 0.40 the far side is mostly water, so a 60 m frame over it usually lands on sea and I did not get a frame that shows the relief reading - that is still open.

### The sea's own polygons, and the frames that were never where I put them (2026-11-26)

**The geometric water-and-land patchwork was the sea's sag.** A sphere of polygons lies inside the sphere it stands for, and on a body a hundred kilometres across a 2.4 km quad dips seven metres below it. The sea therefore fell *under* the planet body at every quad centre, and the body's own facets poked through its ocean in a lattice - the bright geometric squares at planetary zoom, and the water-and-dirt patchwork at sixty metres. The sea is 512 rings now (1.2 km facets, two metres of sag) and is lifted by that sag, so no facet can fall below sea level. Measured at the same time: the chunk level was never being covered - a raycast through the centre pixel hits `planet-relief-patch-...` first, with the relief spheres, the orbital shell and the body all below and hidden.

**Ground under water is water's.** The chunk level drew every quad of the field, including the ones wholly below sea level, and a transparent sea over submerged soil shows the dirt through the water as bands of differently shaded ground. A quad whose four corners are all under the sea is dropped from the patch now; the coast is the sea's line against the ground's own last above-water triangle, and the ground stops where the water starts.

**Every placement drifted because the orbit follows the sun.** `stepPlanetViewCamera` lerps the eye towards the lit side until the player takes the camera, and only `pointerdown` used to take it. Every automated 60 m placement was therefore quietly slid elsewhere between the frame that chose a spot and the frame that drew it - which is why so many "inland" frames came back as open sea. The frames below were taken with the camera taken.

Checks: `pnpm verify` exit 0 (client 1042, server 527), `docs:check`, typecheck, biome, the six chunk-level tests. Frames: a 60 m eye over land (a slope and a ridge line, no water in frame), and the sea at 60 m, 2 km and 30 km - smooth at all three, with only a faint ripple banding near the horizon at 60 m and thin sharp-edged islets at 30 km. Known limits: the far side's relief is gentle (about 26 m over two kilometres at the spot shown) and the far-side ground carries no soil texture, so a 60 m frame reads as a smooth slope rather than as hills; the coast of a low island at 30 km is still the mask's kilometre-wide texel edge.

### Waves that survive the distance, and the orbit you can leave (2026-11-26)

**The far sea was featureless because its waves were measured in the wrong unit.** A wave train is a wave vector, and a train long enough to be seen from two kilometres - a few hundred metres - has a wave vector of about 0.02. Its slope is that vector times the amplitude, so at the weight a two-metre ripple uses it tilted the surface by a quarter of a degree: invisible. The two long trains carry weights that match their amplitude now, and they retire on `fwidth` of their own phase (a train is dropped when its phase changes more than about a radian per pixel) instead of on a distance - the screen decides what survives, so the same field is ripples at arm's length and a swell from orbit without any cut-off banding. From two kilometres the surface's *slope* is still invisible (high sun, looking down, a five-degree tilt moves neither the fresnel nor the glint), so the body's sea also carries two half-kilometre trades in its colour, a few per cent either side of the mean; two directions that never repeat do not band.

**A test for the waterline.** The old patch suite's waterline test built a flooded patch with a sea above its whole field and asserted it kept only its skirts, built a partly flooded one and asserted every surviving grid triangle had a corner above the water, and asserted a dry patch kept every one of its hundred quads. That suite was removed with the chunked terrain on 2026-11-27; the finding still explains why the sea cut is per triangle, not per quad - a quad with one corner above the sea used to contribute a triangle entirely under it.

**Mid-scale hills.** The relief octaves were weighted towards the nine- and four-kilometre continents (0.42 and 0.24) with a thin top (0.05 at 160 m), which is a smooth slope at sixty metres. The weights are 0.30, 0.20, 0.16, 0.18, 0.16, 0.12: the same amplitude, spent where an eye on the ground can see it.

**The orbit had no way out.** The planet view is a mode with no close button, and while it is up `stepPlanetViewCamera` re-places the eye on the orbit every frame - so the ground camera's drag and its -/+ dolly did nothing visible and the player's plant was nowhere on screen. Escape now leaves the orbit and puts the camera back on the exact seat it left (measured: 0 m from where it started). The -/+ keys also move the altitude while in orbit, the same measure the wheel uses, because a metres-per-second dolly along a hundred-kilometre radius was invisible; and if anything ever leaves the rig's zoom switched off, the ground camera turns it back on.

Checks: `pnpm verify` exit 0 (client 1043, server 527), `docs:check`, typecheck, biome. Frames: a 60 m eye over inland hills (a dune ridge and a falling slope, no water in frame) and the sea at two kilometres. Known limits: the far sea's swell is a colour trade rather than a shaded surface at that height - the honest fix is a finer normal from a longer wave, which would need the wave amplitude in metres rather than a slope gain; and the rain that arrived during the checks turned the water's palette grey in the frames taken after it.

### The sea was being painted with the sky (2026-11-26)

**Every wave the sea drew was thrown away by its own haze.** The water's aerial perspective asked the atmosphere for the density along the ray using `max(0, cameraPosition.y)` and `max(0, vWaterWorld.y)` - world height above the pole's plane. That plane is the ground only around the play area: two kilometres over the ocean at 88 km from the pole the eye's y is -49000 and the fragment's is -49001, both clamped to zero, so the air was told the eye stood at sea level and the surface lay at sea level for the entire chord. Two to four kilometres of that thick air came out at ninety-nine per cent haze, `color` became `uSkyColor`, and every swell, ripple and glint the shader had computed was multiplied into nothing - which is why a twenty per cent swell still measured a flat 162 down a column. The heights are radial against the sea's own sphere when the surface is the body's sea (`uPlanetSeaCentre.w > 0.5`); the dome near the pole keeps the world-y path. From two kilometres the same column now runs 168 to 150 with a trough and a crest in it.

**One long swell is a corduroy.** With the haze gone the first frames showed what the colour term really was: a single train of parallel bands across the whole disc at thirty kilometres - not the concentric rings the term was written to replace, but banding by another name. Two long trains (2.4 km and 1.8 km) that cross, plus a 700 m and a 460 m pair for the sea's own texture from two kilometres, each retired by `fwidth` of its own phase, read as a lumpy cross sea at thirty and as fine swell at two.

**Root Sight: the sky floor.** A pit eye has `uEyeUnderGround` at zero (by design - it is the mode that stops the soil being drawn over the eye), so the dome was handing it the below-horizon *air* rather than earth for any direction under the horizon. `uEyeInPit` paints earth below `dir.y < 0` while leaving the real sky above the mouth, and `skyDome.test.ts` asserts the branch and its uniform.

Checks: `pnpm verify` exit 0 (client 1049, server 527), `docs:check`, typecheck, biome. Frames: the sea at 2 km and at 30 km in clear weather, and the opened cavity from the ground at 2.4 m and at 6 m.

Known limits, stated plainly: I could not reproduce a visible sky-flip in this build. The pale plate below a pit eye that looked like the dome's air is the **ocean** seen through a hole in the ground - hiding the sky dome leaves it unchanged, and hiding the dev cavity mesh is what opens the hole; with the cavity mesh drawn, the region the `uEyeInPit` branch affects is solid ground and the before/after frames of the opened cavity are pixel-identical. The branch is right to have and is tested, but it is not what produced that frame.

### Banding is a projection problem, not a wavelength problem (2026-11-26)

**The ground's rings were a polar unwrap.** A noise field needs a coordinate, and every coordinate the soil had was a 2D map of a sphere: world xz is the plane through the play area, and arc-by-azimuth is a polar map. Both fold a field into concentric circles centred on the pole - which is the patch the player stands in, so the rings were not a far-field artefact but the ground at the plant. The grain, the clods, the damp patches, the cover provinces and the gullies are all sampled in 3D on the surface point now (`soilField` = the fragment's own position on the body's sphere, in metres; `soilNoise3`/`soilFbm3`), so there is no pole to fold around and no seam to close. The frame that showed a topographical swirl across the soil now shows irregular earth.

**The sea's swell is noise on the same principle, and it was the last of the bands.** Four cosine trains in the sea's colour were still a pattern: two long ones are a corduroy of parallel stripes across the disc, a crossing pair is a woven checkerboard, and from thirty kilometres the eye finds whichever frequency the screen kept. The colour swell is a value-noise field on the surface point (2.6 km, 1.1 km, 470 m and 200 m octaves, each retired by its own `fwidth` footprint), drifting four metres a second along one direction. There is no wavelength and no heading to lock on to, so 2 km reads as swell and 30 km as broad irregular patches - measured 167 to 151 down a column at 2 km, no stripe or lattice at 30.

Checks: `pnpm verify` exit 0 (client 1050, server 527), `docs:check`, typecheck, biome. Frames: the sea at 2 km and 30 km in clear weather; the play-area ground before and after the 3D field.

Known limits: Root Sight's sky floor (`uEyeInPit`, earth below `dir.y < 0` for an eye standing in the opening) is still in place and still correct, but in every pose I could put an eye in - a forced 3 m aperture, the eye 1 m under the sheet inside the column, looking level and looking down - the cavity geometry covers the region below the horizon, so the dome is never visible there and the before/after frames are pixel-identical. I have not reproduced a visible sky-flip in this build; the pale plate that looks like one under a pit eye is the ocean showing through a hole in the ground.
