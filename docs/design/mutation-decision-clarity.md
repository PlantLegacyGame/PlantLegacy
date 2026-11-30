# Mutation Decision Clarity — T60a

**Status:** implemented 2026-11-30; unit/integration tests pass, browser checklist
not yet run.
**Depends on:** T04 (mutation levels, `MUTATION_STATE`), T60 (mutation
legibility), C04 (toast and Recent activity surfaces).
**Config owner:** `config/genetic_legibility.json`.
**Scope:** two player-facing moments — a mutation arriving, and a level-up card
being chosen. No new mutation effects, acquisition rules, costs or models.

## Intent

T60 made the held mutation set readable. It did not make the two decisions
around that set readable:

- a mutation can arrive with no explanation beyond a new row and a changed bill;
- a level-up card says `×1.10 growth speed` and leaves the player to remember the
  current value, calculate the result and notice the upkeep change.

This slice closes both gaps with facts, not advice. The player should be able to
answer “what did I just get?” and “what does this card actually change?” without
opening a wiki or doing arithmetic.

## Guardrails

- No recommendation, ranking, “best card”, score or optimal value.
- No fanfare: the receipt uses the existing quiet toast and Recent activity log.
- No per-mutation-id copy in the client. Names, kind, traits and card labels come
  from the existing config and server data; the client only formats them.
- Preview is read-only. It never writes plant state, rolls a mutation, spends a
  resource or changes which cards are dealt.
- The preview is computed from the same server functions that apply a level. It
  is not a second multiplier table.
- All numbers that control display, limits and timing live in config.

## 1. Acquisition receipt

### Behaviour

The client already receives `MUTATION_STATE` after a growth and after a dev
grant. It keeps the last mutation-id set for the current plant. When a state
packet adds an id that was not in the previous set, one receipt is shown for that
mutation.

The receipt is a normal `UIShell.toast` with `kind: 'info'` and the configured
duration. It is also kept by Recent activity because the shell logs every toast
it shows. It does not open a panel, block input or add a sound.

Initial state, reconnect and state resync are baselines, not acquisitions:

- previous state is null, or the plant id changed → record the ids, show nothing;
- a state packet adds no id → show nothing;
- a state packet removes an id (shed) → show nothing;
- a level change on an existing id → show nothing;
- a later state packet repeats the same id → show nothing.

This deliberately does not announce mutations acquired while the player was
offline. Those are already visible in Inspect; retroactively announcing them
would need a server-side acquisition history, which is a different slice.

### What the player sees

One line, wrapping as needed:

```text
Mutation acquired: Glassleaf · level 1/3 · denser chlorophyll · light upkeep 0.03 E/s · 0.01 B/s
```

Rules:

- Name comes from the mutation state (`name`).
- `level n/max` is shown only when `maxLevel > 1`.
- Up to `acquisition_receipt_trait_limit` trait labels are shown, in server
  `effectTags` order, using the existing client tag labels and de-duplication.
  The trait clause is omitted when no traits exist; the level clause is not.
- The band is the existing T60 band from the billed energy per second. The
  E/s and B/s are the billed values already in `MUTATION_STATE`, both using
  `acquisition_receipt_upkeep_decimals`.
- If the receipt is disabled in config, no toast and no log entry are made.
- If more than one mutation is added by one state packet, one receipt is shown
  per new mutation in state order. Normal acquisition produces one.

No cause is inferred. “Because light pressure was high” or “because the tile was
dry” is not in this slice; the server’s acquisition trigger is not part of the
state payload.

### Pure projection

Add a small client-side pure helper at the same layer as `inspectMutationRow`:

```ts
addedMutations(
  previous: { plantId: string; ids: readonly string[] } | null,
  next: { plantId: string; mutations: readonly { id?: string }[] },
): string[]
```

It returns only ids present in `next` and absent from `previous`, after the
plant-id and null-baseline checks. The panel/toast layer formats the receipt, so
the ordering and duplicate rules are testable without a browser.

## 2. Level-up card before/after previews

### Numbering

`levelOffer.level` stays the mutation’s **current** level. Add
`levelOffer.targetLevel = levelOffer.level + 1`. The player is buying
`targetLevel`, so every visible number uses the target:

```text
Choose a card for Glassleaf · level 2/3
```

A level 1 mutation buying its second level therefore reads `2/3`, not `1/3`.
The existing `level` field is kept unchanged for older clients; a client that
receives no `targetLevel` falls back to `level + 1`.

### Server data

`MUTATION_STATE.levelOffer.cards` gains an additive `preview` object. No new wire
message and no protocol bump are needed; older clients ignore the field.

```ts
interface MutationCardPreview {
  key: string;                       // the card's effect key
  before: number;                    // plant-wide effect multiplier now
  after: number;                     // plant-wide effect multiplier after the card
  capped: boolean;                   // no change because an existing cap holds it
  upkeepBeforeEnergyPerSecond: number;
  upkeepAfterEnergyPerSecond: number;
  upkeepBeforeBiomassPerSecond: number;
  upkeepAfterBiomassPerSecond: number;
}
```

The server builds the preview with one pure projection from the same source as
the real level:

1. resolve current effects with `mutationEffects(plant, config)`;
2. project the card onto a copy of the mutation list and resolve again, so size
   caps and every product behave exactly as they do after the real level;
3. compute the projected billed upkeep with the same `mutationBilledUpkeep`
   path, including the level’s `upkeep_per_level`;
4. return the before/after values without mutating the plant or the pending
   offer.

Every card effect is a multiplier, including `energyUpkeepMultiplier`. The effect
line therefore always uses the plant-wide multiplier; there is no
`energy_per_second` effect unit. The two upkeep figures are this mutation’s
billed row, not the sum of every held mutation.

The effect and the row bill are different facts and are both shown:

- a level adds `upkeep_per_level` to this mutation’s row bill, so every card’s
  `after` row is usually higher than its `before` row;
- `Leaner metabolism` lowers the plant-wide energy-upkeep multiplier, which is
  not part of the per-mutation row bill. Its card shows both the lower
  metabolism multiplier and the higher row bill; neither is hidden or renamed
  as the other.

### What the player sees

The existing deal heading gains the level it buys:

```text
Choose a card for Glassleaf · level 2/3
```

Each card keeps its existing label and gains two quiet lines:

```text
Denser chlorophyll
Photosynthesis 1.12× → 1.25×
Mutation upkeep 0.120 → 0.138 E/s · 0.010 → 0.012 B/s · steady
```

A band change is shown only when it changes:

```text
Mutation upkeep 0.120 → 0.160 E/s · 0.010 → 0.013 B/s · steady → heavy
```

`Leaner metabolism` shows the lower metabolism multiplier and the row bill the
level itself raises:

```text
Leaner metabolism
Metabolism 0.94× → 0.86×
Mutation upkeep 0.120 → 0.138 E/s · 0.010 → 0.012 B/s · steady
```

At a size cap:

```text
Larger form
Canopy size 2.00× → 2.00× · at cap
Mutation upkeep 0.120 → 0.138 E/s · 0.010 → 0.012 B/s · steady
```

The card is disabled with the title `At the body's size ceiling`. The server
refuses a manually submitted capped card with `REJECT { reason:
'effect_capped' }`, so a level cannot be spent for no change. This uses the
existing `max_size_multiplier`; it is not a new cap.

Rules:

- The effect name is derived from the effect key, not from the mutation id.
- Multipliers use `card_preview_decimals`; E/s and B/s use
  `card_preview_upkeep_decimals`.
- The before/after snapshot refreshes whenever a new `MUTATION_STATE` arrives, so
  a changed level, blocked reason or body size cannot leave stale numbers open.
- Card order, card randomness and the existing energy/biomass cost stay
  unchanged. Nothing is sorted by “best” value.
- The preview is text in the button, so keyboard focus and screen readers get it
  without relying on hover.
- Taking a card keeps the existing spend/apply flow. The deal closes, the row
  shows the new level and bill, and no acquisition receipt fires for the level.

## 3. Config

Add to `config/genetic_legibility.json` (version 1.1.0):

| Key | Type / range | Default | Effect |
|---|---|---|---|
| `acquisition_receipt_enabled` | boolean | true | Show the acquisition receipt at all |
| `acquisition_receipt_ms` | integer, 1000..10000 | 4500 | How long the receipt toast stays up |
| `acquisition_receipt_trait_limit` | integer, 0..6 | 3 | Maximum trait labels in the receipt |
| `acquisition_receipt_upkeep_decimals` | integer, 0..3 | 2 | Decimal places for receipt E/s and B/s |
| `card_preview_decimals` | integer, 0..3 | 2 | Decimal places for multiplier previews |
| `card_preview_upkeep_decimals` | integer, 0..3 | 3 | Decimal places for preview E/s and B/s |

No new values belong in `config/mutations.json`; card labels and steps remain
where they are. No per-mutation preview table is allowed.

## Acceptance criteria

### Acquisition

- On the first `MUTATION_STATE` after join or reconnect, no receipt appears,
  even when the plant already holds mutations.
- A completed growth that acquires a mutation shows exactly one receipt, within
  one state packet, and the same state does not show it again.
- A dev grant that adds a mutation shows the same receipt.
- The receipt reads `Mutation acquired: <name> · <level clause> · <traits> ·
  <band> <E/s> E/s · <B/s> B/s`, with the level clause omitted for a one-level
  mutation and traits omitted when there are none.
- The receipt is in Recent activity and disappears after
  `acquisition_receipt_ms`; it never blocks input or opens a panel.
- A shed, a level-up, a duplicate state packet or a state with no new ids does
  not produce a receipt.
- With `acquisition_receipt_enabled` false, no receipt toast or log entry is
  produced.

### Level cards

- Opening a level-up deal shows the mutation name and `targetLevel/maxLevel`
  (`level 2/3` when a level 1 mutation buys its second level), plus one card for
  each server-dealt card.
- Every card shows the effect it changes as a plant-wide multiplier, its before
  and after values, and the mutation’s before and after billed E/s and B/s.
- Every card shows one upkeep line; the band arrow appears only when the band
  changes.
- `energyUpkeepMultiplier` shows its metabolism multiplier and the row bill; the
  row bill is not relabelled as the metabolism effect.
- The projected `after` E/s and B/s include the level’s `upkeep_per_level`; they
  match the next real `MUTATION_STATE` within the configured rounding.
- The row bill after a `Leaner metabolism` card may rise even though the
  metabolism multiplier falls; both values are shown and tested.
- A projected multiplier that is unchanged solely because of
  `max_size_multiplier` reads `at cap`, the card is disabled, and a direct
  client request for it is refused without spending energy or biomass.
- The preview never labels a card recommended, best, strongest or colour-codes a
  winner; card order is the server’s existing deal order.
- Refreshing `MUTATION_STATE` while the deal is open replaces the preview
  numbers; no stale numbers remain.
- Taking a card spends the existing cost, applies the existing level, closes the
  deal, updates the row and does not trigger an acquisition receipt.

### General

- All display numbers, limits and durations above come from
  `config/genetic_legibility.json`; no magic decimals, limits or toast durations
  in client code.
- `pnpm config:validate`, `pnpm config:keys`, `pnpm docs:check`, shared tests,
  server tests and the client suite pass.
- `docs/protocol.md` documents the additive `preview` field on
  `MUTATION_STATE.levelOffer.cards`; `docs/tunables.md` lists the new config keys.
- The manual checklist below is run in the browser at desktop and phone widths.

## Tests

### Shared / server

- `previewMutationCard` returns before/after for every multiplier effect key.
- Projected E/s and B/s equal the actual post-level billed upkeep at the next
  state for level 1→2 and 2→3.
- A leaner-metabolism card lowers the metabolism multiplier while the row bill
  rises with `upkeep_per_level`; both are asserted in one preview.
- A size card at `max_size_multiplier` returns `capped: true`, equal before and
  after, and the level request is refused with `effect_capped`.
- `targetLevel` is `level + 1`; a level 1 offer displays `2/3`.
- The preview does not mutate the plant, the pending offer or the stored
  mutation cards.
- Existing `MUTATION_STATE` tests still pass without `preview`; a client paired
  with an older server simply omits the lines.

### Client

- `addedMutations`: null previous, same plant with no additions, one addition,
  multiple additions, removal, level-only change, plant change and duplicate
  packet.
- Receipt formatting: max level 1, trait cap, no traits, 0/2/3 decimals, band
  wording.
- Card formatting: multiplier, E/s, band unchanged, band change, `at cap`, zero
  traits.
- No per-mutation-id branches in the receipt or card formatter; a corpus of
  every mutation id produces labels from effect keys only.

### Manual browser checklist

1. Grow until a mutation is acquired; read the receipt without opening a panel,
   then find the same line in Recent activity.
2. Reload or reconnect; confirm the existing mutation produces no receipt.
3. Use the dev grant for a second mutation; confirm the same receipt path.
4. Open a level-up deal; compare both cards’ effect and upkeep lines.
5. Take `Leaner metabolism`; confirm the next Inspect row and bill agree with
   the preview, including the level increase.
6. Take a size card near the cap; confirm `at cap`, the disabled state and the
   refusal.
7. Check both a one-level mutation and a multi-level mutation for the level
   clause.
8. Check the receipt and card lines at a phone width; confirm they wrap without
   covering the Grow button or the plant.
9. Confirm the receipt and card text are announced by the existing live region
   or are readable as normal button text.

## Non-goals

- No acquisition cause, pressure explanation, mutation history or provenance.
- No offline-acquisition receipt.
- No new mutation effects, level costs, card steps or acquisition chances.
- No recommendation or optimal-card logic.
- No touch or keyboard growth aiming; that is a separate follow-up.
- No change to the Inspect row projection beyond reusing its labels and band
  helper.
