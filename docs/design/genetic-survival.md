# Genetic survival: genome, body and lineage

**Status:** design exploration, 2026-11-30. This is our rewrite of an external
design document, "Design Document: Genetic Plant-Survival Game". It is not a
second spec: [`DESIGN.md`](../../DESIGN.md) wins on scope and rules, and built
status stays in [`feature-inventory.md`](../feature-inventory.md). The original is
not stored verbatim: several of its claims did not survive source checking, and
the parts that did were rewritten around what this game already is.

**Related:** [game-vision.md](../game-vision.md) (the feeling),
[calamities.md](../calamities.md) (season pressure and lineage),
[T56](../tasks/T56.md) (the volumetric ground a root can enter),
[decisions.md](../decisions.md) (mutation upkeep, heirlooms, visual signatures).

## 1. The promise

You are not a gardener. You are the plant. You begin as a seed on a shared,
persistent planet, and from the moment you root, survival is a negotiation
between three things: what you inherited, where you are, and what you choose to
grow into. Other players are plants with the same terms, not content generated
for you.

The genetic layer must serve one feeling: **your body is the character sheet.**
A trait is not a percentage you spend; it is a reach you have, a place you can
grow, a thing your tissue does under stress. The player should learn their
genome by living in it, not by opening a spreadsheet.

This is already the game's direction. The mutation set is a persistent biological
change with an upkeep bill; growth is aimed from a node outward and paid for from
the plant's own resources; death continues only through something the plant
actually made. What this document adds is a genetic layer underneath those
verbs: how variation arises, how it becomes legible, how much of it is heritable,
and how players might trade it.

## 2. What exists today, and what this proposes

The current game has a **mutation set**, not a nucleotide genome. That
distinction is load-bearing: a proposal that quietly replaces the mutation system
with Mendelian alleles would be a different game, and would contradict the
mutation upkeep and heirloom rules already in `DESIGN.md`.

| Layer | Built today | This design adds |
|---|---|---|
| Identity | Four seed archetypes; each plant starts from a chosen seed | Latent dispositions inside the seed's starting set |
| Growth | Node-by-node growth, aimed, paid from energy/biomass; roots below, shoots above | Genetic ranges on direction and branching, visible before the choice |
| Mutation | Persistent mutations acquired as cards, with upkeep and visual signatures; some are shed | Mutation *eligibility* driven by resource history, morphology and local environment |
| Inheritance | Heirloom seed restores the owner's latest mutation set; gene-item and spore paths are unverified | Stabilisation of a somatic change into reproductive tissue; breeding only after reproduction exists |
| Engineering | Gene items and graft are designed, not built | A process grammar for extraction, compatibility and transfer; no syringe fiction |
| World | Shared persistent world, seasons, terrain edits, player neighbours | Selection pressure from other players' bodies and transformed ground; refugia against runaway hostility |

The rest of this document describes the target layer in that order of dependency.
Nothing here should be described to a player as present.

## 3. The genetic layer as a legible character sheet

Every plant, player or wild, carries a genetic state that sets three things:

- **Resource affinities.** Preferred ranges and stress thresholds for water,
  light, minerals and nutrients. This follows weed-breed-js's useful shape: the
  plant compares current readings with its strain's preferred ranges and reports
  stress where they diverge, rather than reducing the relationship to one number.
- **Growth parameters.** Branching probability, branching angle, rotation-angle
  range, internode length and structural flexibility. These are the morphology
  genes; the body is their expression.
- **Latent traits.** Potentials that are present but not expressed, or expressed
  only under particular conditions. Florisium's Mendelian starters are the clean
  example: homozygous parents produce predictable children, and hidden recessive
  combinations surface in later generations. In Plant Legacy, latency should be
  rarer and stranger than a simple recessive allele; it should be discoverable
  through a life, not solved on a breeding chart.

The interface contract is qualitative first:

| Raw state | What the player should perceive |
|---|---|
| Water below tolerance | "The soil is pulling harder than your roots can answer." |
| Light near saturation | Leaves angle away; the growth preview narrows toward shade |
| Mineral surplus | New tissue is cheaper; the body looks overfed, not "buffed" |
| Structural limit reached | The next node's allowed arc visibly shrinks |
| Latent trait near expression | A colour, pore or growth habit appears at the margin of the body |

Raw values may exist in Inspect for debugging and for players who want them, but
they are not the primary language. The plant's posture, colour, tissue and allowed
growth range carry the information first.

## 4. The node is the unit of expression, not a separate organism

Gardener Plant Creator's model is the right reference: every growing part carries
a copy of the plant's genetic parameters, and a part can mutate as it is made.
The developer describes each branch, leaf, flower and fruit as carrying a full
genome copy with a chance of random mutation during growth. That is a better fit
for aiming growth than a single global genome edited in a menu: the decision of
*where* to grow becomes the decision of *which local conditions* the new tissue
will express.

For Plant Legacy, the rule should be:

- A new node inherits the plant's current genetic state, plus a possible local
  change.
- The local change is **somatic** by default. It affects this body only.
- Heritability requires **stabilisation in reproductive tissue**: the plant must
  spend resources on a seed, bulb, tuber, rhizome, spore or equivalent that
  carries the change. A graft, a wound response or a metabolic edit does not
  become inherited just because it helped.
- The shoot apical meristem is the functional bottleneck. Plants do not have an
  animal-style segregated germline, but most somatic mutations still do not reach
  offspring. The game should model the bottleneck, not claim a clean germline.

This gives the player a real choice: take the immediate benefit in the body, or
pay to put it into the next generation. It also keeps the existing heirloom rule
honest. An heirloom seed is a blank vessel; the mutation set comes from the
owner's death record, not from a purchased seed or a graft.

## 5. Survival is the cost of the body

The loop is continuous, not a turn-based optimisation:

- **Water** from soil moisture, rain and nearby water.
- **Light** through leaf area and placement; self-shading is a real cost.
- **Minerals and nutrients** through roots, with lineage-specific profiles.
- **Space** as a physical resource; crowded nodes shade and abrade each other.
- **Structure** as a limit: a stiff stem resists damage and refuses some arcs.

Trade-offs must be felt in the body before they are understood as numbers:

| Genetic choice | Immediate benefit | Cost the player feels |
|---|---|---|
| Faster extension | Reaches new light or water first | Higher nutrient drain; thinner tissue; more upkeep |
| Thicker cuticular wax | Less water loss through the leaf surface | Construction cost; slower expansion; different leaf texture |
| Stiffer stem | Resists wind, abrasion and breakage | Narrower growth arcs; less able to exploit gaps |
| Larger leaf area | More photosynthesis | More water loss and self-shading; higher support cost |
| Deeper taproot | Access to deep moisture | Slower to establish; poor in shallow or rocky ground |

One correction matters for naming. **Cuticle thickness is not drought
tolerance.** Cuticular wax composition and cuticular conductance are the traits
that directly slow water loss; thickness contributes more to mechanical strength
and leaf lifespan. If the game offers a drought trait, it should name wax,
conductance or stomatal control, not "thicker cuticle" as a shorthand for
everything.

The environment selects among variation; it does not hand out the variation the
plant needs. Stress can change expression and, in this game's abstraction, make a
mutation more *eligible*. It must not be described as directed mutation.

## 6. Mutation should be earned, triggered and chosen

Florisium's mutagens are instructive but not a model to copy. There are 19,
combining one to five gives the strongest results with diminishing returns, and
the bottle shape tells you which organ family a mutagen affects. What the public
record does **not** support is the stronger claim that mutagens are labelled only
with symbols and their effects are guesswork; the wiki names every mutagen and
its effect. The real lesson is narrower: a consumable that forces a change is a
slot machine unless the player can read what it does and pursue the conditions
that make it possible.

Plant Legacy should use **state-based eligibility**, with weighted outcomes:

1. **Resource imbalance.** Sustained surplus or survival through deficit on one
   axis makes a related change eligible. A plant that endures dry cycles without
   wilting may become eligible for wax or conductance traits; one that thrives in
   low light may become eligible for light-harvesting efficiency.
2. **Growth pattern.** A body grown wide and sprawling may become eligible for
   structural reinforcement; a tight vertical column for apical dominance. The
   genome responds to the body the player has built, not to a menu choice.
3. **Environmental interaction.** Neighbours' root networks, shade, shared soil
   and player-transformed ground can make symbiotic or competitive changes
   eligible. This is where single-player genetics becomes a multiplayer system.
4. **Generational pressure.** Changes stabilised in reproductive tissue can be
   inherited and compounded. Selection can make a heritable trait more common in
   a lineage; the game should never imply that a somatic adaptation is directly
   inherited.

When a mutation becomes eligible, the player should get a decision, not a popup
that has already happened: accept it into the body, reject it, or hold it for
later. Rejection should cost the opportunity or part of the surplus that earned
it, not merely close a window. The existing mutation upkeep is the right long-term
cost shape: a mutation is tissue you carry, not a permanent free upgrade.

## 7. Engineering and exchange: use the grammar, not the syringe

Genetics: Resequenced provides a clean process grammar, and its details check out:
organic matter is scraped from a creature, processed into cells, extracted into
DNA helices, decrypted to reveal a gene, filled into a plasmid with DNA Points,
inserted into a syringe containing the host's own blood, and re-injected into
that host. Only the blood's owner can accept the genes. Compatibility is real:
genes can require other genes and can be restricted to certain entities.

None of that biology belongs in a plant game. A plant does not extract its own
blood, and a syringe is the wrong fiction for a rooted organism. What transfers
is the **sequence**: obtain material, identify it, pay a complexity cost, check
compatibility, deliver it to living tissue, and live with the result.

| Vector | Fiction | What it costs | Heritable? |
|---|---|---|---|
| Self-metabolic edit | The plant spends stored energy and specialised compounds to alter meristematic tissue | Resources, time, metabolic capacity; only affects new growth | No, unless the change is stabilised in reproductive tissue |
| Symbiotic vector | A fungus, insect or mineral catalyst in the soil carries or enables a gene | Finding or cultivating the vector; compatibility with the root system | No by itself |
| Player-to-player | Root graft or pollen transfer between two plants | Consent or proximity, compatibility, immune cost, trust | Graft: no. Pollen: yes, as reproduction |

**Recommendation:** player-to-player exchange is the most interesting direction
for this game, because it turns genetics into society. A graft should be a
somatic transfer that can help a neighbour now; pollen should be reproduction and
therefore heritable. Neither should be a menu trade of abstract "DNA points".
Gene items and the designed graft verb are the natural carriers; heirloom seeds
remain the death-continuation path, not a marketplace for someone else's build.

Compatibility should constrain builds. A deep-taproot gene in a shallow, sprawling
root system may fail to express, cost more, or produce a malformed organ. This is
not a rarity tier; it is anatomy.

## 8. Directional growth is the moment-to-moment game

The player's agency is the growth aim. The genome sets the envelope, and the
player chooses inside it:

- **Branching probability** sets how readily a node splits.
- **Branching angle** sets the angle between the new axis and its parent.
- **Rotation range** sets how far the branch may swing around the parent axis;
  narrow ranges produce parallel planes, wide ranges produce full, bushy bodies.
- **Internode length and flexibility** set reach and risk.

These parameters are conventional functional-structural plant vocabulary, not a
citation to one paper; they are useful because they describe a morphological
space rather than a list of named plants.

The constraint must be visible as a body limit: a translucent cone or arc at the
growing tip, not a hidden number the player memorises. The preview should change
with light, mechanical crowding and the node's own tissue, so the player reads
both genetics and environment in the same gesture.

Local conditions can weight mutation eligibility for that node: a tip grown into
a bright, dry gap is a different bet from one grown into damp shade. That is an
abstraction, and it should be labelled as one. It is not a claim that a plant
chooses the mutation it needs.

The feedback loop is the design:

**genome → allowed growth → player choice → local environment → eligibility →
new tissue → changed genome → new allowed growth**

The player is not just navigating a body. They are steering a lineage through
spatial decisions.

## 9. The genetic interface

The genome view should be an internal, diegetic layer, not a paused spreadsheet.
It opens over the world, can be dismissed, and shows:

- The plant's current expressed traits, in qualitative terms.
- The allowed growth envelope for the selected node, in the world as well as in
  the panel.
- Latent or unexpressed potentials only as hints, never as a full solution.
- The history of what was accepted, rejected or stabilised, and what it cost.
- For a lineage, the inherited set and the ancestor it came from.

A rotating double helix is a fine visual, but it is not the mechanic. The mechanic
is comparison: what this change would do to this body, this soil and this
neighbour. If the helix does not answer that, it is decoration.

No rarity colours, no tiers, no glow that implies power. A mutation describes what
it does, consistent with the art bible's mutation-signature rule.

## 10. The shared planet as a selective landscape

The multiplayer target is a persistent planet where other players' bodies change
the terms of survival. A stand of deep-rooted, water-hungry plants can dry a
patch; a broad canopy can shade out the ground below; a crater or a tunnel can
change where water collects. Those are selection pressures, and they are made by
players, not by a designer's script.

Three cautions:

- **Selection, not drift.** Ecological succession is mostly natural selection and
  genetic turnover. Genetic drift—random allele-frequency change—belongs in small
  founder populations and isolated refugia, not as the general label for "the
  meta changed".
- **Refugia.** If the world can be made permanently hostile too quickly, a new
  sprout has nowhere to begin. Stable pockets, succession resets and recoverable
  ground are design requirements, not charity.
- **Honest scale.** Stars Reach can promise a persistent, simulated galaxy where
  every cubic metre is modifiable; this game cannot promise that yet. Its built
  world is a 100 km body with a detailed play disc, sparse soil edits and an
  authored deep crust. The genetic ecosystem should be designed for the ground the
  game can actually simulate, and say so.

## 11. What to build first

The dependencies run one way: no breeding before reproduction; no meaningful
genome screen before there is a genome to inspect; no exchange before persistence
and trust.

1. **Make the existing mutation set legible.** Qualitative stress states, visible
   growth envelopes, and a body that reads its own traits. No new genetic model.
   The implementable spec is `DESIGN.md` T60.
2. **Add eligibility telemetry.** Record resource history, morphology and local
   environment per plant; expose whether a mutation trigger is close. Server-side,
   deterministic, tested. This is the foundation for earned mutation.
3. **Add stabilisation.** Let a somatic change be invested into reproductive
   tissue, with a cost and a clear inheritance rule. This is the bridge to
   lineage, and it fits the existing heirloom fiction.
4. **Build reproduction before breeding.** Pollen, seed production and offspring
   need a real pipeline before Mendelian ratios mean anything. Until then, do not
   ship a diploid allele screen.
5. **Then exchange.** Graft first (somatic, immediate, social), pollen second
   (heritable, slow, reproductive). Compatibility and consent before trade.
6. **Then the genome interface.** It should visualize decisions that already
   exist, not invent a second game.

## 12. Cautions and refusals

- **No spreadsheet.** Raw values are available for inspection, never the primary
  decision surface.
- **No directed mutation.** Stress changes expression and eligibility; it does
  not aim at the change the plant needs.
- **No Lamarckian shortcut.** Somatic edits, grafts and node mutations are not
  inherited unless stabilised in reproductive tissue.
- **No second genetic canon.** The mutation set, gene items and heirloom rules in
  `DESIGN.md` stay authoritative; this layer sits underneath them, not beside them.
- **No Mendelian breeding before reproduction exists.** Florisium's ratios are
  correct for Florisium; they are not a reason to build a breeding screen for a
  game with no pollen pipeline.
- **No "thick cuticle" shorthand for drought tolerance.** Name wax, conductance
  and stomatal control.
- **No permanently hostile world.** Refugia and recovery are part of the
  multiplayer design, not a post-launch balance patch.
- **No inherited marketplace build.** A bought seed cannot import a mutation the
  owner never carried; the heirloom is a descendant, not a transferable save.

## 13. Source check

Checked 2026-11-30. Only claims supported by a public source are kept as fact;
everything else is design intent or was removed.

| Source | What the source supports | What changed in this rewrite |
|---|---|---|
| [Florisium](https://apps.apple.com/us/app/florisium/id6742157438) | Genetically unique flowers, breeding, natural mutations, environmental influence; [wiki](https://florisium.fandom.com/wiki/Genetics): Mendelian inheritance, homozygous starters, hidden recessives; [mutagens](https://florisium.fandom.com/wiki/Mutagens): 19, 1–5 strongest with diminishing returns, bottle shape indicates organ family | Kept the Mendelian lesson and the diminishing-returns warning. Removed the claim that mutagens are symbol-only guesswork; the wiki names every mutagen and effect. |
| [weed-breed-js](https://github.com/rewired/weed-breed-js) | Simulation of growth, environmental factors and costs; plant detail compares readings with the strain's preferred ranges and flags stress factors | Kept the preferred-range/stress model. It is a reference for comparison, not for the game's economy. |
| [Gardener Plant Creator](https://store.steampowered.com/app/2813710/Gardener_Plant_Creator) | Free plant editor for *Gardener: Master of Trees and Flowers*; nucleotide genome files; the [developer's post](https://www.reddit.com/r/Permaculture/comments/1cdu0kr/gardener_plant_creator_a_free_procedural_plant/) states each branch, leaf, flower and fruit carries a full genome copy with a chance of random mutation during growth | Kept per-part genome copies and local mutation. Changed "node" to "growing part" to match the source. |
| [Genetics: Resequenced](https://www.curseforge.com/minecraft/mc-mods/genetics-resequenced) | Scraper → organic matter → cells → DNA helix → decryptor → plasmid with DNA Points → syringe; only the blood's owner accepts the genes; gene requirements and entity restrictions exist | Kept the process grammar and compatibility. Removed the syringe/blood fiction from the plant game; it does not transfer to a rooted organism. |
| [Stars Reach](https://starsreach.com/overview/) | Persistent, simulated planets; players terraform, reroute rivers, burn and regrow forests; the world is designed to keep changing while players are offline | Kept persistence and player-shaped ecology as a target. Refused the "every cubic metre" scale claim for Plant Legacy; its built world is smaller and must say so. |
| Branching morphology vocabulary | Branching probability, branching angle and rotation range describe a morphological space | No single paper was supplied, so no citation is claimed. Treated as standard functional-structural vocabulary, not as a verified source. |

The genetic layer is not a second game laid over this one. It is the body's
history made visible: what the seed carried, what the ground selected, what the
player chose to grow, and what was paid forward.
