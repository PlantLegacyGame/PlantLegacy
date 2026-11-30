# What Plant Legacy is, and how it should feel

**Status:** a reading of the owner's intent, written 2026-11-29 from `DESIGN.md`
Part 1 and the rulings, Part 19 and the art bible, `config/`, and
[`what-works-now.md`](./what-works-now.md). It is not a second spec: where this
page and `DESIGN.md` disagree, `DESIGN.md` wins, and where it describes how
something feels, it is describing a target, not a feature claim. Built/not-built
status stays in [`feature-inventory.md`](./feature-inventory.md).

Why it exists: the repo can say what the systems do and what they cost, but not
why a player should want to be inside them. This page is that answer, in one
place, so a system can be judged by whether it serves the feeling.

**Jump to:** [Promise](#1-the-promise) · [Player](#2-what-the-player-is-in-the-games-own-terms) ·
[Pillars](#3-experience-pillars) · [Verbs](#4-what-a-player-can-actually-do) ·
[Loop](#5-the-loop-at-four-tempos) · [Scenarios](#6-the-atmosphere-of-each-scenario) ·
[Guardrails](#7-tone-guardrails) · [Open questions](#9-open-questions-and-the-default-this-page-assumes) ·
[Gaps](#11-what-each-scenario-is-missing-ranked).

## 1. The promise

You are a plant on a planet that was here before you and will outlast you. You
germinate, split yourself between dark soil and open sky, and grow a body out of
what you can reach. Other players are doing the same, close enough to touch, and
the weather, the water and the ground are not scenery: they are the terms of your
life. Nothing is reset for your convenience, and nothing is explained to you
beyond the first three lines. What you become is a record of what you did in a
place that remembers it.

The feeling to protect, in one sentence: **being small, rooted, and legible to
your neighbours, under a sky that does not care about you.**

## 2. What the player is, in the game's own terms

- **The plant, not a pilot.** There is no character holding a watering can. The
  camera is a witness, and the body on screen is the whole of you.
- **Two appetites in one organism.** Light and space above; water and minerals
  below. Every shape you grow is a bet on one of them.
- **A neighbour, not a protagonist.** The world is shared; other players' plants
  are entities with the same rules, not content generated for you.
- **Mortal and inheritable.** A season can kill you, and the world runs while you
  are logged out. What survives is a descendant carrying what you actually
  carried, not a checkpoint.

## 3. Experience pillars

Each pillar states the feel, what it looks like in play, and what would break it.
They are the tests to apply to any new system.

### 3.1 You are the body

*Feel:* ownership, exposure, a little claustrophobia. The camera can leave you,
but the consequences cannot.

*In play:* growth is aimed from a node outward and costs the plant's own
resources; damage is felt as damage to parts you chose; Root Sight peels the soil
back to show anatomy that is yours.

*Breaks it:* a cursor that grows things for you, an inventory that plays the game,
HUD numbers that matter more than the shape on screen.

### 3.2 Everything visible is something that happened

*Feel:* a place with a history, not a level with a theme.

*In play:* damaged tissue keeps its scar, a pit stays a pit, the crust remembers a
tunnel, a crater stays cut into the ground after the event that made it, a dead
plant's biomass feeds the soil another plant grows from.

*Breaks it:* decoration that implies history it does not have, resets that erase
the record, effects that vanish when the event ends.

### 3.3 One continuous world

*Feel:* no seams, no loading screens in the fiction, no "underground level".

*In play:* the same height field draws the ground, the soil under it, the horizon
and the globe; Root Sight cuts the same surface rather than switching scenes; a
pond is water you can stand in, see through and swim under; the sky is a layer you
can climb out of without leaving the planet.

*Breaks it:* a separate cave scene, a texture where a volume should be, a boundary
the player can see and cannot cross without an explanation.

### 3.4 Light is the hero, the interface is quiet

*Feel:* painterly, warm, readable; the HUD is furniture, not a voice.

*In play:* one directional light and a hemispheric ambient, sun and moon on real
arcs, weather that tints the same air the plants stand in, a palette where every
surface asks for a role instead of a hex. The HUD uses the world's own colours,
fades rather than pops, and never announces an achievement with a fanfare.

*Breaks it:* bloom and grading as a substitute for lighting, panels that cover the
organism, celebration effects, a second colour language invented by CSS.

### 3.5 Depth is discovered, not explained

*Feel:* curiosity with teeth. The game trusts you to notice.

*In play:* a three-line first-spawn card and contextual tooltips are the whole of
the tutorial; mutation effects are read off the plant and its stats, not a wiki;
calamity forecasts state facts ("coastal inundation expected in 2 days, low ground
below 4 m") and never editorialise; the best moments are not scripted.

*Breaks it:* quest markers, tutorial chains, tooltips that explain strategy,
narrators, jokes written into the UI.

### 3.6 Other players are the weather

*Feel:* company without a lobby; rivalry without a match; reputation without a
scoreboard.

*In play:* ten thousand plants per world is the design target; interest management
means the field is populated by real neighbours; proximity chat and emotes are the
only conversation; a kill is credited to the plant that did it; nothing is
instanced away.

*Breaks it:* sharding players out of each other's sight, NPCs that talk, matchmaking
that arranges fair fights, leaderboards that flatten a place into a ranking.

### 3.7 Restraint is the tone

*Feel:* dry, physical, occasionally very funny because nobody tried to be.

*In play:* a physics system doing its job while a player reacts; damage shown as a
vignette, a plain log line and a dull crack; death handled as consequence, not
punishment; no stingers, no confetti, no bounce easing, no rarity glow.

*Breaks it:* the game pointing at its own jokes, cruelty as a feature, kindness as
a reward table.

## 4. What a player can actually do

Verbs, not features. The status is the summary of
[`feature-inventory.md`](./feature-inventory.md); the ID column is where the
detail lives.

| Verb | What it means in the fiction | Where it is today |
|---|---|---|
| Choose a seed | Four archetypes and a place on a 100 km planet: a balanced Verdant, a thirsty Deeproot, a light-hungry Sunspire, a hardy Stoneheart | Built (F91) |
| Germinate | Spend the seed's reserves to put a radicle into soil and a shoot into air | Built (F16) |
| Grow | Pick a node, pick a direction, pay the cost; roots below, shoots above, each with its own limits | Built (F17–F19); touch aiming is the open gap |
| Read the ground | Light, moisture, minerals, weather and a forecast, as tiles the plant actually draws from | Built (F21, F67) |
| Open the earth | Root Sight cuts the soil away to show your roots and a rival's, without telling anyone else you are looking | Built (F61), partial |
| Mutate | Acquire, carry, pay upkeep for and shed mutations that repaint the organism and change what it can survive | Built (F26–F30) |
| Take damage | Weather, tools, herbivores, terrain and starvation all pass one pipeline; parts wilt, break, or come away | Built (F32–F38); browser checklist open |
| Be uprooted | Lose your anchor, crawl, tumble, and try to root again before you starve | Built, partial (F33–F35) |
| Make a living | Earn spores from dung, mutations, kills and fragments; buy six items priced 20–80; carry ten slots | Built (F39–F45) |
| Meet neighbours | Proximity and world chat, emotes, inspect another plant, block and report | Built (F46–F49) |
| Die and continue | Three paths at death: a new seed, an heirloom with gene items, or genes retrieved with spores | Partial (F92): the heirloom seed works; the gene and spore paths are unverified |
| Endure a season | A 90-day season, a placed season-end calamity with a crater, survivors carrying into the next season | Season roll and crater built (F25, F89, F90); catalogue and forecasts are direction |
| Dig | Sparse soil edits and root tunnels, one authored deep crust at 64 m | Partial (F51, F90) |

Not a verb yet, and deliberately not promised: parasitism, symbiosis, guilds,
trade, mail, territory, mounts, fauna to tame, water biomes, the campaign. Their
specs exist; none of them should be described to a player as present.

## 5. The loop at four tempos

The same loop, read at four scales. A change that only works at one scale is
probably a feature, not a system.

**Thirty seconds.** Read the light, the moisture, the weather, the neighbours.
Decide: grow, wait, root toward water, thicken, shed, hide. Pay. Watch the shape
change. Read again.

**Ten minutes.** A weather front arrives and leaves; a storm fills the hollows and
the aquifer; a drop appears and is collected; a stranger's plant appears at the
edge of interest and turns out to be shaped for shade; a part is damaged and the
choice is repair or abandon.

**Ninety days.** Growth windows, small hazards, a mid-season pressure, a late
escalation, a finale that may be survived. The plant that survives is the same
plant in the next season, on transformed ground.

**A lineage.** Death, the death record, an heirloom seed, a descendant carrying the
same mutations and the ancestor's name. The planet keeps the traces: a crater, a
tunnel, a fossilised scar.

## 6. The atmosphere of each scenario

Short vignettes, written to be checkable against the build — §11 ranks what each
one is still missing. Each has what you see,
what you hear, what the interface does, the intended feeling, and the thing that
would ruin it. Sound is mostly direction today: `config/audio.json` is a stub and
the only shipped sound is the title's creak, so treat every audio line as the
target, not as a claim.

### 6.1 The title

*See:* one plant on a plate of soil, rain or snow or clear light depending on the
world clock, roots reaching for finds, leaves transmitting a low sun or a cold
moon. The pointer is in the picture: passing it over the canopy rustles the leaves,
droplets land where the drop field says they land.

*Hear:* wind, rain layered by intensity, a creak of wood.

*Interface:* the least it can be; a way in, a way to sign in, the shop, nothing
that explains the game.

*Feel:* a held breath. The world is already running and you are about to join it.

*Ruin:* a logo animation, a music sting, a mascot talking.

### 6.2 Choosing a seed

*See:* four cards with a colour, a sentence and a multiplier; a map with named
areas and an exact-coordinate field; the spore balance in the corner.

*Hear:* the title bed continuing underneath, not a menu loop.

*Interface:* facts. "Slow above the soil, thirsty below it." No ratings, no
recommended pick, no rarity.

*Feel:* the first real decision, and a small one — a temperament, not a class.

*Ruin:* tiers, a "best for beginners" badge, a power rating.

### 6.3 The first dark

*See:* a seed in soil, a radicle going down, the camera low, the surface closing
overhead. Root Sight opens by itself when the first root grows.

*Hear:* near-silence, a soft stretch.

*Interface:* one three-line card; hints that appear once and never again.

*Feel:* smallness, and the first hint that the interesting half of the world is
under your feet.

*Ruin:* a tutorial arrow, a checklist, a voice.

### 6.4 Daylight growth

*See:* a plant you built, in a field of other plants you did not, with canopy
shadows moving across the ground and the horizon carrying real hills.

*Hear:* wind through your own leaves, insects, distant weather.

*Interface:* vitals and a clock, small enough to ignore; the grow readout appears
only when you are deciding.

*Feel:* patient construction. The pleasure is in the silhouette changing.

*Ruin:* floating numbers over nodes, a build grid, a "growth complete" chime.

### 6.5 Underground

*See:* the soil cut away in a soft-edged bowl around the target; your roots cream
with a warm amber edge, a rival's cool teal and striped so the difference survives
colour blindness; strata darkening with depth; a hollow where water is.

*Hear:* muffled, close, damp — the surface heard through earth.

*Interface:* nothing new. The mode is shown by the cutaway, not by a badge.

*Feel:* privacy and trespass at once. You can see them; they cannot see you
looking.

*Ruin:* x-ray vision that reveals the whole map, a minimap of roots, labels on
every root.

### 6.6 Weather

*See:* clear light with hard shadows; rain cooling and desaturating everything,
wet specular on soil, rings in puddles; a thunderstorm darkening the sky, the
canopy swaying hard, short lightning that does not strobe.

*Hear:* rain on leaves and soil, wind rising before the front, thunder from far to
near.

*Interface:* a chip and a forecast line with numbers, never drama.

*Feel:* the sky as a participant. You plan around it.

*Ruin:* weather as a screen filter, lightning as a full-screen flash, rain that
falls through canopy.

### 6.7 Water

*See:* a film on the soil after rain, hollows filling to a pool with a dark
middle, a river moving downhill, the sea at the edge of the disc; from below, a
bright rippling window overhead and dim green mirror everywhere else.

*Hear:* flow, lapping, the change of pressure when your head goes under.

*Interface:* nothing; depth is read from the water and your own body.

*Feel:* a medium with weight. Water is not paint.

*Ruin:* a blue plane with an edge, swimming that ignores the surface, fog that
does not change underwater.

### 6.8 Danger

*See:* local darkening where a root is pressed, a limb going thin and pale as it
wilts, a trunk leaning past the point where it can hold, then the wet tearing of
an uproot, the crawl, the tumble.

*Hear:* a dull crack, a tear, then wind and soil.

*Interface:* a plain log line, an edge vignette, and facts about what did it.

*Feel:* consequence with a paper trail. You can read why it happened.

*Ruin:* a red flash, a health bar over the plant, a death that is not explained.

### 6.9 Night

*See:* a 60-minute day cycle with two-thirds light; the canopy dimming with a
knee so dusk keeps its colour, turning slightly teal at midnight; small light
pools rather than a blue filter.

*Hear:* crickets, low wind; the mix thinning.

*Interface:* the same as day, at lower contrast.

*Feel:* quiet, not sleepy. Some mutations and habits belong to this hour.

*Ruin:* night as a tinted overlay, a brightness slider as the only answer.

### 6.10 Neighbours

*See:* another plant at the edge of your interest range, shaped by choices you did
not make; its scars; its shade falling on your leaves.

*Hear:* nothing until they speak; then a proximity chat line, an emote.

*Interface:* inspect shows facts about the plant, not the player's stats page.

*Feel:* the field is inhabited. Reputation is something you remember, not a number.

*Ruin:* nameplates at distance, a global chat tab as the main social surface,
matchmaking.

### 6.11 Making a living

*See:* a dung or a fragment on the ground where something happened; a spore chip;
six items in a shop, priced plainly.

*Hear:* a soft tap; nothing celebratory.

*Interface:* the balance is the server's; prices are numbers; the pouch is ten
slots and a hotbar.

*Feel:* a small economy embedded in the field, not a storefront the game stops for.

*Ruin:* daily rewards, a battle pass, a "claim" button, rarity colours.

### 6.12 The season ends

*See:* a forecast, then a placed event: sky, wind, ground shake or a bright line
and a shockwave; a crater cut into the soil with a bowl you can walk into; plants
under it lowered with the ground, scarred where the event reached them.

*Hear:* the event's own voice, then the aftermath: water where the ground dropped,
wind over bare soil.

*Interface:* the forecast states where, when and what; the aftermath is read from
the ground.

*Feel:* the planet as a force with a schedule. Survival is a position and a body,
not a roll.

*Ruin:* an automatic wipe, a cutscene, a message that says "you survived".

### 6.13 Death and the next life

*See:* the plant gone to biomass; a death record; a blank heirloom seed; a
descendant that carries the mutation set and the ancestor's name.

*Hear:* nothing triumphant. Soil.

*Interface:* plain wording, the three paths, the cost in spores or gene items.

*Feel:* continuity without immortality. The lineage is the save file, and it is
paid for.

*Ruin:* a resurrection button, an XP carry-over that erases the loss, a
"prestige" fanfare.

### 6.14 Leaving, and coming back

*See:* the field as you left it, then the field as it became: a neighbouring
plant bigger, a limb you had lost, a hollow where rain stood for a day, a death
record waiting if the world reached you while you were away.

*Hear:* the ambience resuming where it was, not a re-entry fanfare.

*Interface:* plain log lines for what happened; no "welcome back" reward, no
summary card selling you the time you missed.

*Feel:* the world did not wait for you. Relief that you survived it, or the
specific grief of reading how you did not.

*Ruin:* offline progress capped for safety, a daily login bonus, a pop-up that
summarises your absence as an achievement.

### 6.15 What the world becomes (direction, not built)

Caves, arches and overhangs in the same soil language; reactive fauna with needs
and no words; succession after a calamity; terrain that re-styles itself across
deep time; a separate campaign planet for story. The test for all of it is §3.3:
the same world, deeper, not a new mode.

## 7. Tone guardrails

Things the game does not do, drawn from the rulings rather than taste:

1. No fanfare, confetti, bounce easing, stingers or achievement effects. Events
   appear as ordinary log lines.
2. No rarity, tiers or glow that implies power. A mutation describes what it does.
3. No NPCs that speak, in multiplayer. Fauna have needs and reflexes, not words.
4. No tutorial that explains depth. Three lines, tooltips, then trust.
5. No resets of the planet, and no quiet regeneration of what was destroyed.
6. No power that only money can reach; no earn cap that punishes playing more.
7. No moderation of player expression beyond the five-line legal floor.
8. No screen-wide flashes, no strobing lightning, no colour-only cues.
9. No prose that promises a feature the build does not have.
10. No jokes written into the interface. The comedy is the physics and the players.

## 8. What I understand you are asking for

Stated plainly, so it can be corrected:

- **A world, not a game show.** The value is the space of possibilities and the
  records left in it, not authored beats or rewards for attendance.
- **Smallness as the pleasure.** The player should feel like one organism among
  many, on ground that was not made for them, with a sky that is indifferent.
- **Physicality over abstraction.** Light, water, soil, weight, tearing, settling.
  If a system can be felt through the body on screen, it should be; if it can only
  be read in a panel, it is suspect.
- **Quiet confidence.** The interface and the audio step back so the world can be
  looked at. Depth is discovered by players, then told to each other.
- **Consequence that persists.** Scars, tunnels, craters, descendants, names. The
  planet remembers, including the parts that hurt.
- **Other people as the content.** The systems exist to make encounters between
  players possible, not to produce a single-player story with strangers nearby.

## 9. Open questions, and the default this page assumes

These are the places where taste, not the repo, decides. Each has the assumption
this page made; change the assumption and the vignettes change with it.

| Question | Assumed here | Why it matters |
|---|---|---|
| Is the game ultimately comforting or indifferent? | Indifferent, with moments of beauty; comfort is what players make | Decides whether death is softened, whether weather is punishing, whether the UI reassures |
| How much awe should a calamity carry? | Awe at the sky, dread at the ground; no spectacle for its own sake | Decides event scale, camera behaviour, sound design |
| Is a neighbour a collaborator or a competitor by default? | Neither; the systems allow both and the game never labels it | Decides whether chat defaults to helping, whether inspection is framed as threat |
| How loud may the game ever be? | Never loud; generative ambience, music off by default, no stingers | Decides audio budget and whether events get musical cues |
| How attached should a player be to one plant? | Attached enough to mourn it, detached enough to start again | Decides death UX, heirloom friction, how much the camera lingers |
| Is the plant a character or a build? | A body with a temperament, not a personality; the archetype is a bias, not a class | Decides whether the game ever voices the plant |

If the answers move, update this section first, then the scenarios it changes; do
not let a system quietly decide the tone by accident.

## 10. Where this sits in the docs

- The rules and the scope: [`DESIGN.md`](../DESIGN.md).
- The visual language this page describes: [`art-bible.md`](./art-bible.md).
- What is built: [`what-works-now.md`](./what-works-now.md), and per feature
  [`feature-inventory.md`](./feature-inventory.md).
- The season and its hazards: [`calamities.md`](./calamities.md).
- What a player presses: [`controls.md`](./controls.md).
- The destructible planet this page's §6.12 depends on:
  [`design/diggable-planet.md`](./design/diggable-planet.md).
- The genetic layer behind mutation, growth and lineage, with its source check:
  [`design/genetic-survival.md`](./design/genetic-survival.md).

## 11. What each scenario is missing, ranked

The ranking is by **how much of the described feeling is absent**, and by how many
scenarios one absence touches — not by effort or by how fun the fix is. A gap that
silences every vignette outranks a gap that spoils one. Size is a rough cost: S is
a sitting, M a slice, L a program. Statuses are from
[`feature-inventory.md`](./feature-inventory.md); nothing here is scheduled by
being written down.

| # | Gap | Scenarios it blocks | What the vignette promises, and what exists instead | Why it breaks the feel | Evidence | Size |
|---|---|---|---|---|---|---|
| 1 | **Sound.** No environment bed, weather mix, growth creak, damage crack, uproot tear, UI tap or generative music | 6.1–6.15 (every "hear" line) | Each vignette names wind, rain, crickets, muffled earth or a wet tear. Today `config/audio.json` is a stub and the only shipped sound is the title's creak | A silent world reads as a diorama; the sky cannot be a participant if it is mute, and damage without a crack is a number | F86 (`✗`), C06 | L |
| 2 | **Plant body fidelity.** Junction adhesion and taper, and the three-axis growth aim | 6.3, 6.4, 6.8 | "The pleasure is in the silhouette changing." Junctions still show G03 adhesion/taper gaps; the aim gizmo is a P0 row whose behaviours G6–G9 have never been verified | You are the body: seams at every fork and an aim you cannot trust make the organism a model of a plant, not one | F55 (`◐`, G03), F19 (`◐`) | M |
| 3 | **A real underground.** Root Sight is a shader cutaway on a heightfield skin, not a volume you are inside | 6.5, 6.8, 6.12 | "The soil cut away in a soft-edged bowl… strata darkening with depth." The cut and its collar exist, but the material between surface and floor is one soil shader on faces, and the planet is still a skin | Privacy and trespass need thickness above you; a cut plane gives you a diagram of a hole | F61 (`◐`, A1/A8/R1–R5/U03), F50 (`◐`), F62 (`◐`) | L |
| 4 | **The deep crust has no collider and nothing draws a root into it.** The authored 64 m region is a data limit, not a place | 6.5, 6.12 | "A crater cut into the soil with a bowl you can walk into." Roots are refused below 12 m outside the region by a server gate, but no body can stand in the bowl or descend into the crust | The most promised physical moment — going into the earth — ends at a heightfield you cannot leave | F90 (`◐`), F51 (`◐`) | M |
| 5 | **The season has no director.** One placed event at the boundary; no catalogue, zone shapes, forecast schedule, aftermath or dev aiming | 6.12 | "The planet as a force with a schedule." There is one roll at day 90 with a linear falloff and a biomass-capped hit | A single surprise per 90 days is weather, not a season; there is nothing to prepare for and nothing to read afterwards | F25 (`◐`), [`calamities.md`](./calamities.md) C1–C3 | L |
| 6 | **No per-time-of-day grading, HDR or post.** Light is the hero, but bright values clip | 6.1, 6.6, 6.9, 6.12 | "Warm direct light, cool shade… small light pools rather than a blue filter." There is one directional light, a linear tone map, a DOM vignette and grain; no grade per hour, no bloom or exposure | The hour changes the sky but not the image, so dusk, storm and night read as tints of the same photograph | F58 (`✔`), A03 in [`art-bible.md`](./art-bible.md) | M |
| 7 | **Water you can enter.** The medium is modelled; the eye cannot reach it and pools are centimetres deep | 6.7 | "From below, a bright rippling window overhead." A surface grid and a confined aquifer exist, with Snell's window shading, but no swim/wade and no volume to be inside except a dev flood | A medium you can only look at is scenery; the underwater half of the vignette is unreachable | F60 (`◐`, D01/D04), F65 (`◐`) | L |
| 8 | **Burial and aftermath.** Dead biomass does not become soil, and an event leaves no field behind | 6.12, 6.13, 3.2 | "Its structural biomass becomes organic matter… the changed ground remains readable: wet soil, salt crust, ash, scorch." Persistence of edits exists; the burial half of RULE_8 does not | Without burial, death and calamity are deletions rather than transformations, and "everything visible is something that happened" loses its strongest case | ADR-044, [`calamities.md`](./calamities.md) §3.3, F89 | M |
| 9 | **Title still awaiting its art rebuild.** Occasional 180–230 ms title tick | 6.1 | "A held breath… the least interface it can be." The scene, mascot, weather and pointer interaction are built; the palette pass and A02 rebuild are open, and the title can stall | The first ten seconds are the whole tone; a hitch there reads as a browser game, not a world already running | F01 (`✔` open issues), A01/A02 | M |
| 10 | **Damage, uproot and tumbling unverified end to end.** Tumbling still integrates on a flat plane | 6.8, 6.13 | "A dull crack, a tear… consequence with a paper trail." The pipeline, thresholds, reroot and kill credit are built; no browser checklist has run, and the tumble does not know about slope | The most emotional scenario is the one nobody has watched; a flat-plane tumble breaks the ground's authority exactly when it matters | F33 (`◐`), F35 (`◐`), F34 (`◐`) | S |
| 11 | **Dormant and away plants look identical to online ones.** No offline cue, no away state the eye can read | 6.10, 6.14 | "The world did not wait for you." Offline simulation and away deltas work; a dormant plant has no visual cue and its in-flight growth can complete unseen | Returning is only poignant if you can tell what changed while you were gone; identical plants hide the cost of absence | F57 (`◐`), 2-B in [`improvement-plan.md`](./improvement-plan.md) | S |
| 12 | **Inheritance is half a system.** The heirloom seed works; the gene-item and spore-retrieval paths are unverified, and offspring seeds cannot be planted | 6.13 | "The lineage is the save file, and it is paid for." Death screen offers the heirloom; the pouch recognises offspring seeds and does not plant them | Lineage is the long loop; if only the free path works, the death economy is a button, not a choice | F92 (`◐`), item descriptions in `config/items.json` | M |
| 13 | **The economy stops at the shop.** No boosters, trade, mail or listings | 6.11 | "A small economy embedded in the field." Spores, six items, drops and a persisted pouch exist; boosters are held, trade and mail are unbuilt | An economy with one sink and no exchange is a vending machine; the social half of making a living is absent | F40 (`✔`), T13A/T14/T45 unbuilt | L |
| 14 | **Neighbours are present but not persistent.** Block is session-only; no reputation, guilds or territory; the 10k target is far above the 50–100 detailed plants built | 6.10 | "Reputation is something you remember, not a number." Chat, emotes, inspect, block and report work; nothing survives a session except the plant itself | A field of strangers you cannot recognise twice is a crowd, not a society | F46–F49, T43/T44/T49 unbuilt, RULE_14 | L |
| 15 | **60 fps at 1080p is not met.** Measured 39.6 fps at a true 1080p buffer on the dev machine; 60 fps at 1152 px | 6.4, 6.6, 6.7, 6.12 | "Patient construction" implies a calm frame. The budget target is RULE_26's 60 fps; the measured worst case is 39.6 with GPU time dominant | Stutter and input lag contradict the quiet, weighty tone more than any missing effect | [`what-works-now.md`](./what-works-now.md) 2026-11-27 entry, F56 | M |
| 16 | **Spawn choice is textual.** Four cards, a map and coordinates, but no preview of what that seed looks like or how it grows | 6.2 | "The first real decision, and a small one — a temperament, not a class." Cards give a colour, a sentence and multipliers; the body arrives later | A temperament should be seen, not read off multipliers; otherwise the choice is a stat pick with better copy | F91 (`✔`) | S |
| 17 | **A crater has never been looked at in the ground.** The disc rebuild, the queries and the heightfield are pinned in Node | 6.12 | "A crater cut into the soil with a bowl you can walk into." The ground now deforms, the collider follows it and the settle is tested; no frame has been rendered with one | A rebuilt surface nobody has seen is a claim, not an atmosphere; a seam at the rim or a normal artefact would spoil the one new physical landmark | F89, `deformedSurface.test.ts`, `groundCollider.test.ts` | S |
| 18 | **Everything after the season is direction.** Fauna, succession, material simulation, volumetric terrain, campaign | 6.15 | Caves in the same soil language, animals with needs and no words, a world that re-styles across deep time | This is deliberately not a gap to close now; it is listed so the ranking does not pretend the current world is the finished one | T54–T59, C10/C11 | L |

**Reading the order.** Items 1–4 are the ones where the vignette is currently a
description of something else. 5–8 are the systemic absences that make a whole
scenario thin rather than a moment weak. 9–15 are real but bounded. 16–17 are
verification and polish, cheap and worth doing before showing the game. 18 is the
horizon.
