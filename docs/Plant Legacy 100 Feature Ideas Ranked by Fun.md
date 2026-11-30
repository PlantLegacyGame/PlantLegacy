# Plant Legacy: 100 feature ideas, reviewed

**Status:** review, 2026-11-28. The 100 ideas are all still here, each with a
verdict, and the order is now mine rather than the author's. The criterion is
**fun per week of work that fits this game**, with cost inside the score. Anything
that contradicted a shipped rule is either rewritten into something that works or
named as refused with its replacement.

**Checked against:** `CONTEXT.md` (phase, what is built, locked decisions),
`docs/decisions.md` ADR-001 to ADR-092, `docs/calamities.md` (the calamity
catalogue and the propagule rules), `docs/planet-scale.md` (disc, globe, what is
scenery), `docs/procedural-systems.md` and `docs/plant-legacy-cuda-review.md`
(what was already refused and why), `config/growth.json` (the node and trait
vocabulary), `config/items.json`, `config/resources.json`, and the source itself
for the four claims marked *checked* below.

**The rulings that decided most of this list.** Each entry names the one it hit.

**Jump to:** [Second opinion](#second-opinion--my-ranking-not-the-lists) ·
[Build next](#part-1--build-next-30-in-my-order) ·
[After the demo](#part-2--after-the-demo-53) ·
[Already built](#part-3--already-built-13-and-the-one-thing-to-improve-in-each) ·
[Refused](#part-4--refused-and-what-replaced-them-4) ·
[What changes](#what-this-review-actually-changes).

- **Pre-alpha is a donation-supported single-player itch.io demo** — no paid
  Spores, no registration, no mobile build (ADR-079). Anything social, economic or
  account-shaped is therefore *after the demo*, not deleted.
- **No rarity**, anywhere, ever (RULE_20). Seed and gene value comes from what it
  does, not from a colour tier.
- **Spores are the only currency.** There is no sugar, rent, scrip or second coin.
- **Account-bound means untradeable** (RULE_23), which kills half the inheritance
  economy as originally written.
- **The camera is an independent entity and there is no player avatar** (locked
  decision 1). "Scout", "spirit" and "walk there" ideas have nothing to walk.
- **Roots take resources, they do not deal damage** (ADR-051). Damage has five
  sources — `weather`, `tool`, `herbivore`, `terrain`, `starvation` — and a sixth
  would be a decision (E18 added starvation to the wire).
- **Growth is two-step, gene-gated and server-authoritative**; mutations are
  chance plus pressure (ADR-053), bought in levels and chosen as cards (ADR-058),
  and a mutation can wilt (ADR-057). There is no ability bar to hang skills on.
- **Calamities are placed, forecast and survivable, with no luck roll** (ADR-078),
  and the catalogue is already written. Many "new" disasters are on it.
- **Lineage only passes through a propagule the plant actually made** — seed from
  a mature flower, spore, bulb, tuber or rhizome (`calamities.md` §4).
- **No planet-wide simulation and no new global grid**: the disc is simulated, the
  100 km globe is scenery, and the soil is 5 m cells with 1 m chunks near plants
  (ADR-076, ADR-090, ADR-091).
- **Fauna (T54) and succession (T59) are approved and unbuilt.** Ideas that need
  them are not refused; they are queued behind them.

**Verdicts.** *Build next* (30), *After the demo* (53), *Already built* (13),
*Refused, replaced* (4). Every original number appears exactly once, so this list
still reconciles with the one it replaces.

**Claims checked in the source on 2026-11-28**, because the first draft asserted
them from memory. Four from the first pass: the seed bank is a `calamities.md` §4
table row with no field, key or code behind it; canopy shade sums *every* plant's
canopy, so a neighbour does shade your tiles (the draft had that exactly
backwards); `world_events` keeps `plantId`, `ownerId`, `cause`, `source`,
`totalBiomass`, `nodeCount` and nothing else — no name, no position; and the title
audio is a stick-slip creak synth keyed on the part you bend, with no gene input.

Six more from the second pass. **Orographic lift is real and tested**: the
windward face gains humidity over flat ground and the lee gains none
(`climateField.test.ts`, bugfix K26–K27). **The wind is not a field**: `config/`
carries one prevailing speed and direction, used to advect the weather and to
sample the upslope — `ClimateSample` returns temperature, humidity, cloud,
precipitation, kind and storm, no wind, and no message on the wire carries it.
**The pouch is ten slots** (`items.json` `inventory_slots` 10). **Wild flora does
not exist yet**: `grep` finds no generator in `apps/` or `packages/`; ADR-085
decides how it will be generated and T59, the task that would build it, is
unbuilt. **ADR-060 is the body anchor, not ownership** (`ownPlantAnchor.ts`); the
one-owner fact is the schema, `world_plants.owner_id` NOT NULL and one row per
plant. **`player_state` persistence is real**: table `007`, one row per account
holding `slots` and `spores`, read and written under a row lock by
`playerStatePersistence.ts` — with the caveat that with no `DATABASE_URL` there is
no database to survive into.

Six more from the third pass. **There are five damage sources, not four**:
`DamageSource` in `packages/shared/src/damage/index.ts` is `weather`, `tool`,
`herbivore`, `terrain`, `starvation` (E18 added the fifth to `PLANT_DAMAGE`).
**ADR-086's emotes are not built**: the ADR is accepted as a T05 extension and
says "Not built", and what ships is `config/emotes.json` `emote_definitions` —
six cosmetic effects with a label, a `body`/`particle` type and `range_px`.
**Three size classes are real**: `render.json` `size_classes` is `normal`,
`large`, `giant`, each with a camera-distance and detailed-plant multiplier
(ADR-027: size class is presentation). **The `floating_leaf` groundwater minimum
is enforced**, not just configured: `floating_leaf_min_groundwater` is read in
`growth.ts` and a leaf without water is refused with `floating_leaf_needs_water`.
**The 21-resource economy is a proposal that was refused**, and its wording is
`plant-legacy-cuda-review.md` §5 — `config/resources.json` holds 56 tuning keys,
not 21 channels. **ADR-059 is mutation appearance, not a genome palette**: style
is data per mutation id, composed per organ family, and the wire carries one
integer `visualSignature`; no seed carries a hue.

Four from the fourth pass. **The event log is richer than this review said** —
seven types (`growth`, `damage`, `uproot`, `reroot`, `upkeep`, `tier_change`,
`removal`), each with a `tick` and a `data` object — but it is bounded by
`event_log_compaction_threshold` and deleted with the plant's row. **There are 45
mutation styles, not twelve**: `mutation_visuals.json` `styles` has one entry per
mutation and the ordinal in declaration order is the `visualSignature`; the twelve
was the hardcoded table ADR-059 replaced. **Seeds are not world objects**: they
are pouch items (`heirloom_seed_basic`, `offspring_seed_basic`), and `DropKind` is
`fragment | remains | dung` only. **The water-table height is per point and
computed**, not stored: `waterTableHeightAt` takes the regional ground smoothed
over `groundwater_table_smoothing_m` and subtracts `(1 - level) *
groundwater_table_depth_m`.

---

## Second opinion — my ranking, not the list's

A second opinion was asked for, so this is mine and it does not follow the
original order. The question behind every score is **what would a player feel
first, per week of work, in the thing we are actually shipping** — a
single-player demo on a 620 m disc. Cost is inside the score, because an idea that
needs a system we do not have is not a fun idea yet; it is a wish.

**My top ten, in order:** 8 disasters (the demo's drama), 14 fire as a tool, 34
fossil seeds, 50 time-lapse replay, 44 blight, 66 wind-borne seeds, 24 growth
rings, 56 canopy gap, 42 history timeline, 89 memorials. Part 1 continues in that
same order. Every entry keeps its original number, so nothing is lost and the old
list still maps onto this one.

**Where I disagree with the original ranking.**

- **Their #1 is heir applications**, the least buildable thing on the list: the
  demo has no accounts, and lineage already passes physically through a propagule.
- **Their #3 (death feeds the world) and #59 (water table) are shipped**, and two
  of the best systems in the repo. Ranking finished work as an idea hides it; that
  is the biggest correction here.
- **Their #8 (disasters) is the demo's spine, and I rank it first**, above the
  gene-shop ideas they put near the top.
- **Their #19 (offline growth) is shipped** — and its other half, a mobile app, is
  refused outright by ADR-079.
- **Their #78 (dream mutations) breaks a hard rule** (ADR-078: no luck roll). It
  ranks high because free gifts feel good; it is the refusal in Part 4 the original
  author will miss most, and the dormant energy drip keeps the feeling.
- **Their #27, #83 and #98 all assume a body in the world.** The camera is free and
  independent; there is nothing to scout with, follow, or stand in.
- **Their #75 (NPK) is a nutrient model** that the 21-resource refusal already
  killed; one mineral pool with litter is the version that survives.
- **Their #35, #69 and #80 need a second simulation** — a water body, an era clock,
  a tide table — where a field, a calamity cluster and a moon phase do the job.

---

## Part 1 — Build next (30), in my order

Ranked by that same fun-per-week score. Each entry names the system it already
runs on, so "medium" here means "medium for this repo", not "medium for a game".

**1.8 — Disasters with adaptations.** *Build next, medium, and it is the demo's
spine.* The catalogue is already written and the recommended first four are
meteor (point + ring), flood (coastal band), earthquake (point + aftershock) and
wildfire (moving path): impact, water, structure and fire, each reusing the
existing damage pipeline and terrain edits. The "adaptations" half is mutations
that already exist; what they need is a hazard to be good against.

**1.14 — Fire as a tool.** *Build next, medium.* Wildfire is already a catalogue
entry; lighting one is an item or a tool hit, spreading is a per-cell fuel/heat
pass on the existing coarse grid, and firebreaks are the T25 terrain edits that
already exist. The rule to keep: a fire you set is forecast like any calamity, or
it is griefing with extra steps.

**1.34 — Fossil seeds.** *Build next, small.* `calamities.md` §4 carries a
**seed bank** row — "soil, from a previous drop... only if it was already there" —
and that is all it is: a table row. There is no field, no config key and no code
for it anywhere in `config/` or `apps/`, and the per-cell soil stores hold water,
minerals, organic matter and wear, not propagules. So this one is real work, not a
wiring job: a per-cell propagule field, a dormancy/viability rule, and the T25 dig
path to reach it. Worth it because it is the only idea here that a design document
already promised. (The T20 phrase "scars fossilize" is a different idea — scars
become landmarks and mineral traces, `deep_time.json` is unbuilt — do not merge
them.)

**1.50 — Time-lapse replay.** *Build next, small.* DESIGN already promises a
replayable deep-time time-lapse, and ADR-039 deliberately kept a snapshot plus an
event log rather than a rebuild-from-history save. The replay is a client
rendering of the log at speed; it must not become a second simulation.

**1.44 — Blight and disease.** *Build next, medium.* Catalogue entry already
exists (blight/pathogen, root rot/spore bloom). Density-dependent spread over the
coarse grid punishes the copy-paste grove without a new damage source: it is
weather-class damage with a zone that grows.

**1.66 — Wind-borne seed travel.** *Build next, medium, and it needs two things
that do not exist.* Seeds are **not** world objects: they are pouch items
(`heirloom_seed_basic`, `offspring_seed_basic`), and the only drops the world
spawns are `fragment`, `remains` and `dung` (`DropKind`). And there is no wind to
drift them: `config/climate.json` holds one prevailing speed and direction, used to
advect the weather and to measure the upslope for orographic lift, and neither
`ClimateSample` nor any message exposes it. So the work is a propagule drop kind
with its own pickup and plant-from-ground path, plus a wind sample (direction and
strength at a point, ideally with gusts). Still the cheapest way to make "where my
offspring lands" a real question, but it is a week, not an afternoon.

**1.24 — Growth rings and scars.** *Built.* `PlantSeasonRings` folds every logged
event into one summary per season — growths by node type, damage events, biomass
lost, nodes destroyed, uproots, reroots, tier changes — bounded by
`world.season_rings_max` and stored in `world_plants.season_rings`; the death
record carries it, so a ring outlives both the log's compaction and the plant's
own row. The counters ride `PLANT_SYNC` and `PLANT_CREATED`, and `SeasonRings`
draws one band per season on the ground, widening outward, its width from the
season's growth and its darkness from its damage, plus a lesion on each part
below full health. A season the plant sat out has no ring: rings are events, not
a calendar.

**1.56 — Canopy gap rush.** *Build next, small — the mechanic already works; build
the moment.* `updateLight` sums the canopy nodes of **every** plant within 4 m of a
cell centre, so a giant dying really does brighten the tiles it shaded, today. What
is missing is that nobody notices: no event, no cue, no reason to look up. Build a
one-shot "gap opened" event when a cell's light jumps past a threshold, plus a
light-rise cue, and the rush becomes a thing players plan around.

**1.42 — Player-written history.** *Build next, small.* Plant deaths are already
appended to `world_events` before the plant row is deleted — but the payload is
only `plantId`, `ownerId`, `cause`, `source`, `totalBiomass` and `nodeCount`, and
the per-plant event log is deleted with the row. So there is no name, no position
and no growth history to read: the timeline needs `name` and `x`/`z` added to the
death payload first (it is JSONB, so adding fields breaks nothing). Do not build a
"lore" editor; the history should be what happened.

**1.89 — Memorial groves.** *Build next, small, after 1.42's payload fields.* The
death record exists but carries no position, so a memorial marker has nothing to
stand on yet; once `x`/`z` and a name are in the payload, a memorial is a marker
and a read. Same work as 1.42, not extra.

**1.79 — Microclimates.** *Build next, small, and it is a real term, not a flag.*
`climateField` already derives humidity from advected noise plus orographic lift
over the real height field, so a grove cooling the air and feeding humidity is one
new term in a field that already has the plumbing — not a new weather model. It
gives the player a lever on weather and it is the only entry here that changes
*where* it rains.

**1.54 — Bloom events.** *Build next, small, split.* A world-wide mass flowering
triggered by season and weather is one flag and a shader; the *contest* around it
is social and goes to Part 2. Keep the bloom in the demo: it is the cheapest
"the world noticed" moment available.

**1.68 — Pollen storms.** *Build next, small.* A weather state plus the T53
pollination range plus a germination bonus while it lasts. It is the one weather
state that is *good news*, which the game currently lacks.

**1.4 — Gene discovery log.** *Build next, small.* The mutation catalogue is
config — 45 mutations, each with a style in `mutation_visuals.json` — so a log is
a read over it plus a persistent "first found by" row. Lands on T15/T51 gene
provenance (RULE_30). Worth it because it converts a config list into a hunt with
a name attached.

**1.41 — Hybrid vigour and inbreeding.** *Build next, medium.* Genes already carry
constraints; this needs parent identity on a seed and a diversity term in the
offspring roll. Lands on T53. It makes the breeding half of the game a decision
instead of a slot machine.

**1.53 — Climate-locked mutations.** *Build next, small.* There is a real climate
field (temperature, humidity, orographic lift) rather than "regions", so a mutation
whose offer depends on local climate is a lookup, not a biome map. This is the
honest version of "explore to find genes".

**1.30 — Epigenetic memory.** *Build next, small, needs an ADR.* A plant that
survived a calamity gets a biased mutation offer afterwards. It fits ADR-053's
"chance plus legible pressure" only if the bias is visible before the roll (the
offer shows the pressure), so write that down before coding it.

**1.37 — Gene reroll shrine.** *Build next, small, needs ADR-058 amended.* A
reroll is a re-deal of the card hand for spores, using the same seeded stream as
the offer (ADR-088). It fits the card economy exactly; it does not fit "shrine" —
make it a UI action on the level-up card, not a building.

**1.51 — Life stages.** *Refused as written, replaced.* "Unlock abilities" needs
verbs the game does not have. Replacement: stages change **costs and risks** —
upkeep per biomass, growth time, how much a gust or a drought hurts — which is
data the growth and damage configs already carry. Size classes (`normal`, `large`,
`giant`) already exist in `render.json`, each with a camera-distance and
detailed-plant multiplier, and ADR-027 says outright that size class is
presentation — so it changes framing and detail, which is exactly the lever this
entry wants.

**1.63 — Limb sacrifice.** *Build next, small.* Shedding exists (ADR-057) and
damage already removes biomass; a self-prune intent that drops a limb and its
upkeep is a new intent on an existing state machine. It gives the player a way out
of a bad build without waiting for a calamity.

**1.75 — Soil minerals, reviewed.** *Refused as written, replaced.* Three
nutrients is the 21-resource proposal in miniature — the row refused in
`plant-legacy-cuda-review.md` §5 — and it was refused with it. The
replacement keeps the *interesting* half — that soil quality has a history — with
one pool: litter from dead tissue raises a cell's mineral regeneration, so a grove
enriches its own ground and a clear-cut does not.

**1.31 — World events with a restoration goal.** *Build next, small.* The
calamity director is the event system; "burned valley" and "spreading blight" are
two catalogue entries, and a restoration goal is a zone read after the event. No
new scheduler.

**1.33 — Meteor seed showers.** *Refused as written, replaced.* "Alien genes"
needs a gene pool that does not exist. Replacement: a meteor event scatters
propagules and biases the mutation offers inside its zone — the calamity, the
drops and the mutation pressure, all of which exist.

**1.71 — Erosion and soil.** *Build next, medium, partial already.* Collapse is
per-edit (T25) and landslides are a catalogue entry; the missing piece is slope
stability after mass death, which is one stability pass over the height field.
Roots holding soil is already the growth-resistance rule.

**1.48 — Amber.** *Build next, small.* A resin node plus an item in `items.json`;
resin traps a gene fragment when the plant is damaged nearby and hardens into a
tradeable item later (trade is post-demo; the item is not). Cheap collectible with
a real provenance hook (RULE_30).

**1.46 — Seed sling.** *Refused as written, replaced.* There is no ability bar.
Replacement: an item whose use plants a seed at an aimed point within a configured
range — the planting path and the projectile visual already exist, and aiming is
the growth-direction UI that already exists.

**1.61 — Herbarium codex.** *Build next, small.* A UI over four sets that exist:
mutations, items, calamities and the climate classes. No new simulation.

**1.96 — Gene map.** *Build next, small.* The mutation catalogue has levels,
prerequisites and 45 styles; a map is a graph over that config. No new data.

**1.97 — Photo mode and lineage portraits.** *Build next, small.* The canvas can
be captured; a portrait is a captured frame plus the ancestor chain the event log
already knows. The shareable half is post-demo only because sharing is.

**1.88 — Grove harmonies.** *Build next, small, but it is more work than it
looked.* The title screen has a real synth (`plantSound.ts`): a stick-slip creak
model with four wood modes, a knock and a per-part rustle, driven by how you drag
the stem. It is keyed on the *part you bend*, not on a genome, and it exists only
in the title UI — the world has no audio hook at all. So per-genome tones need a
gene-to-pitch/timbre map, a world-side hook, and voice limiting for many plants;
the synth's body is reusable. One of 4.84 and 1.88 survives — this one (see 4.84).

---

## Part 2 — After the demo (53)

Fun, and blocked on something real: multiplayer without registration, trade, mail
and listings (T14/T29/T45), fauna (T54), succession (T59), or a second body in the
world. Ordered by what the demo is missing most.

**2.11 — Cross-pollination.** Queue behind T53, which the calamity doc already
names as the pollination range. Spore sacs exist; what is missing is a second
parent in range.

**2.12 — Grafting.** Already a *ruled* feature: locked decision 2 lists grafting
as a server transaction, and T15/T51 own gene extraction. It needs two plants that
both belong to someone, so it is post-demo, not speculative.

**2.13 — Great Beasts.** T54 fauna. The rule to hold: a beast damages through the
existing pipeline (weather-class, zone-based) and never gets its own combat system.

**2.15 — Succession.** T59, approved and unbuilt. It is the system that makes
"pioneer plants stabilise bare ground" true, and it should own the light and
mineral rules rather than adding a second competition model.

**2.17 — Animals as ecosystem.** T54, plus C11 for rendering.

**2.40 — Animal arms race.** T54 plus a generation model for fauna; it is the
long-term answer to "one build dominates", and it needs beasts to exist first.

**2.43 — Symbiotic creatures.** T54.

**2.45 — Migrating herds.** T54 plus the calamity zone machinery for their routes.

**2.47 — Hitchhiker seeds.** T54 (a passing animal) or the drifting seed in 1.66,
which is the demo-sized version. Build the drift first; the wind sample it needs is
smaller than a beast.

**2.52 — Scent and signal.** There is no scent field and there will not be one.
Emotes as *roles and goals solved with IK* are ADR-086, which is accepted and
**not built**; what ships is `config/emotes.json` — six cosmetic definitions with
a label, a `body`/`particle` type and a range in pixels. So the working version is
a lure item that T54 fauna respond to, plus signal wording added to the existing
wheel; the readable body language waits for ADR-086.

**2.58 — Micro-ecosystems on giants.** Cosmetic bark life plus T54 shelter. Keep
it as a look, not a simulation.

**2.82 — Hollow trunks.** Same: geometry and shelter, no new rules.

**2.5 — Playstyle archetypes.** The archetypes already exist as the growth menu —
`climbing`, `buoyancy`, `defense`, `aeration`, `clonal_spread`, deep roots, shade —
so this entry is now *labelling*, and labels matter in a game with a shop. The
"carnivore" archetype is refused: roots do not damage (ADR-051).

**2.9 — Mutagen sites.** Replaced: no mutagen field. A *hot zone* is a calamity
(radiation storm, volcanic vent) whose aftermath biases mutation offers — the same
mechanic as 1.30 and 1.33, with the zone shape the catalogue already defines.

**2.10 — Tenants on giants.** Replaced: one plant is one owner — `world_plants`
has a single NOT NULL `owner_id` per row and a body anchor that resolves *your*
plant (ADR-060, `ownPlantAnchor.ts`) — so a second player living on a giant has
nowhere to be a row. The workable version is an **epiphyte**: a mutation plus the
`climbing`/`vine` growth that lets your plant climb a giant and take light from its
trunk, with the giant's own shade still applying. That is one plant, one owner,
and the same feeling.

**2.1 — Heir applications.** Replaced: there is no account-level heir slot and the
demo has no registration. Lineage already works through a propagule the plant made
(`calamities.md` §4), so the social version is a **seed offering**: the parent
leaves a seed as a world object or a mailable item with terms attached; whoever
plants it inherits the genes. Post-demo because mailing is.

**2.18 — Inheritance contracts.** Same, and RULE_23 means a contract can only ever
cover tradeable propagules — an account-bound gene or item cannot be willed.

**2.22 — Adopted traits.** Needs the heir path above plus T15 gene inventory.

**2.25 — Rival heirs.** A seed batch already produces several propagules; sibling
competition for one patch is emergent, not a system. Post-demo only because
several players are.

**2.32 — Seed auctions.** T14 marketplace. Under RULE_20 an auction cannot sort by
rarity tier; it sorts by what the genes do and who wants them.

**2.2 — Root networks.** Replaced for now: roots already compete for the same 5 m
cell, which is the interesting half. Nutrient *sharing* needs a persistent link
between two owned plants, which is a new model; if it comes, it comes after
grafting (2.12), which is the ruled version of the same idea.

**2.16 — Chemical warfare.** Replaced: no toxin damage source. **Allelopathy** as
resource denial — a root trait that lowers a neighbour cell's available minerals —
gives the same slow PvP without a fifth damage channel.

**2.28 — Fungal partners.** Replaced: no second organism. A mycorrhiza root trait
multiplies mineral uptake and costs energy, and starves if the plant is under
energy pressure — the "neglect and it leaves" feeling without a symbiont entity.

**2.26 — Ancient landmark trees.** Replaced and re-timed: there is no wild flora
in the build at all. ADR-085 decides that ambient canopy will be *generated* from
a region seed and a species record rather than stored, and T59 — the task that
would generate it — is unbuilt; `grep` finds no generator in `apps/` or
`packages/`. So landmark trees are content on top of T59, not a shortcut around
it. Post-demo, and behind succession.

**2.27 — Spirit mode.** Replaced: the camera is already free and independent, so a
"drifting spore" is the existing camera plus your own propagule. The version worth
building is post-death control of the seed you left, which is the lineage rule
already, not new authority.

**2.21 — Mimicry.** Appearance is already composed per organ from config
(ADR-059), so a mimic is a visual preset, not a system. It only becomes a *lie*
when another player is scouting you — hence Part 2.

**2.23 — Nemesis system.** Death records and kill credit exist; a nemesis is a
query over them. Post-demo because it needs rival players.

**2.6 — Groves.** No guild system and a small world; the version that fits is
named stands — a name on a region — before any group owns anything.

**2.36 — Mentor lineages.** Needs accounts and recognition between players.
**2.38 — Lineage reputation.** Same table as 2.36.
**2.39 — Bounty board.** Needs trade and escrow.
**2.64 — Grove tournaments.** Needs several groves.
**2.49 — Legacy vote on death.** Needs several heirs under different accounts.
**2.87 — Sponsored sprouting.** Needs mail and currencies to transfer.
**2.81 — Seed mail.** T29; RULE_23 caps what can be mailed.
**2.73 — Animal trade caravans.** T54 plus trade, and no good answer for raiding
without PvP rules.
**2.74 — Harvest crafting.** T08A items beyond the pouch; the pouch is ten slots
and a crafting bench needs more.
**2.94 — Seed vault.** Replaced: the pouch already is the vault. `player_state`
holds `slots` and `spores` in one row per account, read and written under a row
lock (ADR-081), so a seed you chose not to plant survives a restart once Postgres
is configured — which locally, with no `DATABASE_URL`, it is not. Nothing to add
except more slots (`inventory_slots`, currently 10).
**2.95 — Peaceful zones.** Needs PvP to be meaningful; tools are the only
player-to-player damage and the demo is single-player.
**2.90 — Name the land.** Replaced: shared naming needs moderation and a
persistent namespace. The demo version is personal map notes, stored locally.
**2.86 — Ghost heirs.** Replaced: there is no ghost to build. A seed is a pouch
item, not a world object, so "a propagule left where it fell" does not exist
today — it is the drop kind 1.66 asks for, and once it exists anyone can pick it up
and plant it, which is the whole feature. Becoming ambient wild flora is T59
(ADR-085: generated, not stored), and that is unbuilt.
**2.80 — Moon phases and tides.** Replaced: tides need a water-level model the
solver does not have (water is a local sheet plus groundwater). Moon phase can
still drive night bloom, bioluminescence and nocturnal fauna.
**2.55 — Reflective leaves.** Needs a neighbour light model. If it comes, cap the
added light per cell and make it cost energy; an uncapped light buff makes shade
meaningless.
**2.60 — Lightning rods.** Lightning already picks a target; a mutation that biases
that pick is cheap but low value until other players can stand near you.
**2.62 — Vine bridges.** Replaced: `vine` grows a long span — still *your* plant.
Bridging two plants is a shared structure, which nothing supports.
**2.72 — Natural dams and terraces.** Replaced by a **root terrace**: a growth
that raises soil (a T25 edit) to slow water, capped per plant. Dams and ponds are
a terrain-and-water project, not an idea.
**2.77 — Rustle language.** The chat-free channel exists but is cosmetic: a wheel
of six labelled effects (`emoteWheel.ts`, `config/emotes.json`), while ADR-086's
role-and-goal emotes are unbuilt. A vocabulary players can *read* is therefore
either more cosmetic signals plus leaf animation now, or the ADR-086 work; either
way it is not a new protocol family.
**2.91 — Decomposer roles.** T59.
**2.92 — Seasonal challenges.** Local per-device goals for the demo, server-wide
after it.
**2.93 — Hall of Records.** Local records for the demo; per-world after it.
**2.65 — Fruit with real properties.** A mature flower already produces a
propagule; a fruit is that item carrying its own sugar, toxin and seed traits from
the parent's genes. Lands on T15/T51 with `items.json`, and it makes harvesting a
choice rather than a button.

**2.35 — Water biomes.** Replaced: salt, currents and kelp are a second water
model. The demo-sized version is **wet margins** — pond and shore plants using
moisture, groundwater and the `floating_leaf` node, whose
`floating_leaf_min_groundwater` minimum is already enforced in the growth check
(the refusal is `floating_leaf_needs_water`).
**2.69 — Ecological eras.** Replaced: one season is 90 days and calamities are
placed (ADR-078), so a second "era" clock would fight it. An era is a cluster of
related calamities inside the director.

---

## Part 3 — Already built (13), and the one thing to improve in each

**3.3 — Death feeds the world.** *The best system here.* A death deposits
minerals into the soil (`dead_root_deposit`, `dead_plant_deposit`) and drops
fragments, remains and dung that any plant can take up. Improvement: the
"heirloom seed" half is not built, and it needs no new *system* — a mature flower
already makes a seed — but it does need a fourth drop kind (`DropKind` is
`fragment | remains | dung` today) plus its pickup path, so the seed can lie beside
the remains. One variant, not a lineage table.

**3.19 — Growth while offline.** Dormant tiers already catch up (`currentTick -
lastTick`) instead of replaying ticks. Improvement: none needed. The *mobile app*
half is refused outright — ADR-079 says no mobile build.

**3.20 — Seasons that change the rules.** 90-day seasons, a weather field, a
forecast broadcast and a calamity catalogue. Improvement: make the season change
*visible* in the sky and the palette a day early, so players prepare.

**3.29 — Genetic load.** ADR-053 gives every mutation a cost through maintenance
and shedding (ADR-057). Improvement: show the upkeep of a mutation on its card,
before it is chosen.

**3.7 — Vertical layers.** Light blocking per node, canopy shade per cell, root
depth, Root Sight, underground detection. And better than this review first said:
`updateLight` and the transpiration pass both loop over **every** plant and sum
`canopy`-layer nodes within 4 m of a cell centre with a linear falloff, so another
plant's leaves do darken your tiles and do raise their transpiration. Improvement:
the radius is fixed per node, so a giant's crown shades exactly as far as a
sapling's leaf — scale the contribution by node biomass or by how many canopy
nodes sit together.

**3.57 — Locust swarms.** A scripted herbivore swarm is already one of the five
damage sources (`DamageSource` includes `herbivore`). Improvement: promote it from
a timer to a forecast calamity zone.

**3.59 — Water table.** Groundwater per cell with flow, capillary rise, root
reserve, a per-point table height, and 1 m fine chunks near plants. The height is
computed rather than stored — `waterTableHeightAt` takes the regional ground
smoothed over `groundwater_table_smoothing_m` and subtracts
`(1 - level) * groundwater_table_depth_m` — so a hollow really can sit below it and
pool. Improvement: none; it is the most finished system here.

**3.67 — Pattern and colour genetics.** *Built as mutation appearance, not as
inheritance.* Every held mutation contributes a tint, variegation, glow, bark and
thorn term to each organ family it targets, from `config/mutation_visuals.json`
(ADR-059), and the wire carries the result as one integer `visualSignature`. There
is no heritable colour gene — a seed does not carry a hue — so colour as a
*breeding* trait is not built; it would be T15 gene items feeding this same
appearance system. Improvement: say that in the UI, so players stop expecting a
colour to breed true.

**3.70 — Day/night energy cycle.** Photosynthesis fills energy by day; upkeep and
night transpiration spend it. Improvement: a clearer HUD line between energy and
biomass (they are different things, RULE-locked).

**3.76 — Weather sense.** The forecast is already broadcast (`WEATHER_UPDATE`).
Improvement: give elders a *longer* forecast rather than a new sense.

**3.85 — Guided germination.** T00A onboarding overlay, hint card and config
thresholds. Improvement: teach the two-step growth quote, which is the one rule
new players lose a plant to.

**3.99 — Dormancy.** Active/Near/Dormant with cheap catch-up. Improvement: none.

**3.100 — Anti-abuse safeguards.** 2026-11-27 pass: per-address socket cap,
per-player reply cooldowns, an action bucket, block-list cap, JWT length rule,
display-name rate limit. Improvement: a report queue that a human actually reads,
which is operational rather than code.

---

## Part 4 — Refused, and what replaced them (4)

**4.78 — Dream mutations.** *Refused.* A random mutation while dormant is luck
without a decision, which ADR-053 ties to growth and ADR-078 refuses for calamities.
The dormant tier already gives the thing players actually want — progress while
away — as a slow energy drip. Replacement: dormant plants accumulate toward their
next growth card, and nothing is rolled for free.

**4.83 — Scout pods.** *Refused.* There is no avatar to stand in, so the camera
already scouts. Replacement: none needed; a "remember this spot" map pin costs
nothing and does the job.

**4.84 — Reed instruments.** *Refused as duplicate.* It is 1.88 with a smaller
scope; one audio system, not two. Replacement: 1.88 (grove harmonies).

**4.98 — Pet sprouts.** *Refused.* A companion that follows you needs a follower
entity and AI, and the camera has no body to follow. Replacement: `clonal_spread`
lets a plant put up small satellite sprouts around itself, which is decorative and
already a growth trait.

---

## What this review actually changes

- **30 ideas are buildable now**, and every one names the system it lands on. The
demo needs the first twelve of them; the rest are cheap wins behind that.
- **53 are post-demo**, and almost all for the same reason: trade, mail, guilds,
  heirs and rivalries need a multiplayer population the pre-alpha demo does not
  have (ADR-079). They are queued, not deleted.
- **13 were already built**, and they were being ranked as if they were not. That
  is the largest correction in this pass.
- **4 are refused outright** and a dozen more were rewritten in place because the
  original could not work here: carnivore plants, real taxes in sugar, inherited
  accounts, NPK soil, tide tables, NPC caravans, scout drones and dream mutations
  all died on a ruling, and each one has a smaller mechanic that keeps the feeling.
- **My order is a second opinion, not a correction of the world.** It ranks the
  demo first; the original ranks the dream game. Where the two disagree, the
  difference is almost always "this needs other players", which is exactly what
  ADR-079 took off the table for now.
- **What the list is not.** It is not a task order and it authorises nothing. A
  feature becomes work when it lands in DESIGN and gets an ADR where it changes a
  ruling — which is what happened to the soil, the wear and the seeds this month.
