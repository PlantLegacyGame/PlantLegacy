import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_LEGIBILITY_CONFIG } from '@plant-legacy/shared/legibility';
import {
  addedMutations,
  cardPreviewLines,
  conditionCauseLabel,
  conditionSummary,
  inspectMutationRow,
  mutationReceiptLine,
  traitLabels,
  upkeepBandLabel,
} from './legibility.ts';

describe('the Inspect legibility copy', () => {
  it('names the condition and the causes that produced it', () => {
    assert.equal(
      conditionSummary('wilting', ['water', 'light']),
      'Wilting \u00B7 dry soil \u00B7 low light',
    );
    assert.equal(conditionSummary('holding', []), 'Holding');
  });

  it('has a readable name for every condition axis', () => {
    assert.equal(conditionCauseLabel('minerals'), 'mineral shortage');
    assert.equal(conditionCauseLabel('health'), 'tissue damage');
  });

  it('caps trait tags by the configured limit, not by the effect count', () => {
    assert.deepEqual(traitLabels(['photosynthesis', 'growth_speed', 'leaf_size'], 2), [
      'photosynthesis',
      'growth speed',
    ]);
    assert.deepEqual(traitLabels(['photosynthesis'], 0), []);
  });

  it('prettifies an effect tag the client copy does not know', () => {
    assert.deepEqual(traitLabels(['unknown_tag'], 1), ['unknown tag']);
  });

  it('labels the three upkeep bands', () => {
    assert.equal(upkeepBandLabel('light'), 'light upkeep');
    assert.equal(upkeepBandLabel('steady'), 'steady upkeep');
    assert.equal(upkeepBandLabel('heavy'), 'heavy upkeep');
  });
});

describe('the Inspect mutation row projection', () => {
  const base = {
    name: 'Bioluminescent lamina',
    kind: 'expressive',
    level: 2,
    maxLevel: 3,
    traitTags: ['photosynthesis', 'bloom'],
    upkeepBand: 'steady' as const,
    energyPerSecond: 0.12,
    biomassPerSecond: 0.004,
  };

  it('leads with kind, level, band and traits, and keeps the bill secondary', () => {
    const row = inspectMutationRow(base, 0.124);
    assert.equal(row.kindLine, 'expressive \u00B7 Level 2/3');
    assert.equal(row.bandLine, 'steady upkeep');
    assert.equal(row.traitLine, 'photosynthesis \u00B7 bloom');
    assert.equal(row.rawLine, '0.004 B/s \u00B7 0.120 E/s');
    assert.ok(!row.kindLine.includes('E/s'));
    assert.ok(!row.bandLine.includes('E/s'));
    assert.ok(!row.traitLine.includes('E/s'));
    assert.equal(row.upkeepShare, 1);
  });

  it('words the blocked reason instead of echoing the machine code', () => {
    assert.equal(
      inspectMutationRow({ ...base, levelBlocked: 'insufficient_biomass' }, 0.124).blockedLine,
      'Insufficient biomass to grow.',
    );
    assert.equal(
      inspectMutationRow({ ...base, levelBlocked: 'no_such_reason' }, 0.124).blockedLine,
      'That action was refused: no such reason.',
    );
    assert.equal(inspectMutationRow(base, 0.124).blockedLine, '');
  });

  it('builds the same row from any mutation id', () => {
    const firstInput = { ...base, id: 'one' };
    const secondInput = { ...base, id: 'another_id' };
    assert.deepEqual(inspectMutationRow(firstInput, 0.124), inspectMutationRow(secondInput, 0.124));
  });

  it('splits the total upkeep without inventing a share for an empty plant', () => {
    assert.equal(inspectMutationRow(base, 0.248).upkeepShare, 0.5);
    assert.equal(inspectMutationRow(base, 0).upkeepShare, 0);
  });
});

describe('the mutation acquisition receipt', () => {
  const mutation = {
    name: 'Glassleaf',
    level: 1,
    maxLevel: 3,
    traitTags: ['photosynthesis', 'leaf_size'],
    upkeepBand: 'light' as const,
    energyPerSecond: 0.03,
    biomassPerSecond: 0.01,
  };

  it('names the mutation, target level, traits and billed upkeep', () => {
    assert.equal(
      mutationReceiptLine(mutation, DEFAULT_LEGIBILITY_CONFIG),
      'Mutation acquired: Glassleaf \u00B7 level 1/3 \u00B7 photosynthesis \u00B7 leaf size \u00B7 light upkeep 0.03 E/s \u00B7 0.01 B/s',
    );
  });

  it('omits the level for a one-level mutation and traits when there are none', () => {
    assert.equal(
      mutationReceiptLine({ ...mutation, maxLevel: 1, traitTags: [] }, DEFAULT_LEGIBILITY_CONFIG),
      'Mutation acquired: Glassleaf \u00B7 light upkeep 0.03 E/s \u00B7 0.01 B/s',
    );
  });

  it('uses the receipt trait and decimal limits', () => {
    const config = {
      ...DEFAULT_LEGIBILITY_CONFIG,
      acquisitionReceiptTraitLimit: 1,
      acquisitionReceiptUpkeepDecimals: 0,
    };
    assert.equal(
      mutationReceiptLine(mutation, config),
      'Mutation acquired: Glassleaf \u00B7 level 1/3 \u00B7 photosynthesis \u00B7 light upkeep 0 E/s \u00B7 0 B/s',
    );
  });
});

describe('the mutation acquisition baseline', () => {
  it('never treats the first state or a different plant as an acquisition', () => {
    assert.deepEqual(addedMutations(null, { plantId: 'p1', mutations: [{ id: 'a' }] }), []);
    assert.deepEqual(
      addedMutations(
        { plantId: 'p1', ids: ['a'] },
        { plantId: 'p2', mutations: [{ id: 'a' }, { id: 'b' }] },
      ),
      [],
    );
  });

  it('reports only new ids, in state order, without duplicates', () => {
    assert.deepEqual(
      addedMutations(
        { plantId: 'p1', ids: ['a', 'b'] },
        { plantId: 'p1', mutations: [{ id: 'b' }, { id: 'c' }, { id: 'c' }, {}] },
      ),
      ['c'],
    );
    assert.deepEqual(
      addedMutations(
        { plantId: 'p1', ids: ['a'] },
        { plantId: 'p1', mutations: [{ id: 'a' }, { id: 'b' }] },
      ),
      ['b'],
    );
    assert.deepEqual(
      addedMutations(
        { plantId: 'p1', ids: ['a', 'b'] },
        { plantId: 'p1', mutations: [{ id: 'a' }] },
      ),
      [],
    );
  });
});

describe('the level-up card preview', () => {
  const base = {
    key: 'photosynthesisMultiplier',
    before: 1.12,
    after: 1.25,
    capped: false,
    upkeepBeforeEnergyPerSecond: 0.12,
    upkeepAfterEnergyPerSecond: 0.138,
    upkeepBeforeBiomassPerSecond: 0.01,
    upkeepAfterBiomassPerSecond: 0.012,
  };

  it('shows the plant multiplier and the mutation row before and after', () => {
    const lines = cardPreviewLines(base, DEFAULT_LEGIBILITY_CONFIG);
    assert.equal(lines.effectLine, 'Photosynthesis 1.12\u00D7 \u2192 1.25\u00D7');
    assert.equal(
      lines.upkeepLine,
      'Mutation upkeep 0.120 \u2192 0.138 E/s \u00B7 0.010 \u2192 0.012 B/s \u00B7 steady',
    );
    assert.equal(lines.disabled, false);
    assert.equal(lines.title, '');
  });

  it('shows a band change only when it happens', () => {
    const lines = cardPreviewLines(
      { ...base, upkeepAfterEnergyPerSecond: 0.16 },
      DEFAULT_LEGIBILITY_CONFIG,
    );
    assert.ok(lines.upkeepLine.endsWith('steady \u2192 heavy'));
  });

  it('keeps a leaner metabolism card separate from the level-raised row bill', () => {
    const lines = cardPreviewLines(
      {
        ...base,
        key: 'energyUpkeepMultiplier',
        before: 0.94,
        after: 0.86,
        upkeepAfterEnergyPerSecond: 0.138,
      },
      DEFAULT_LEGIBILITY_CONFIG,
    );
    assert.equal(lines.effectLine, 'Metabolism 0.94\u00D7 \u2192 0.86\u00D7');
    assert.ok(lines.upkeepLine.includes('0.120 \u2192 0.138 E/s'));
  });

  it('marks a capped size card and disables it', () => {
    const lines = cardPreviewLines(
      {
        ...base,
        key: 'sizeMultiplier',
        before: 2,
        after: 2,
        capped: true,
      },
      DEFAULT_LEGIBILITY_CONFIG,
    );
    assert.equal(lines.effectLine, 'Canopy size 2.00\u00D7 \u2192 2.00\u00D7 \u00B7 at cap');
    assert.equal(lines.disabled, true);
    assert.equal(lines.title, "At the body's size ceiling");
  });

  it('uses the configured preview decimals', () => {
    const lines = cardPreviewLines(base, {
      ...DEFAULT_LEGIBILITY_CONFIG,
      cardPreviewDecimals: 0,
      cardPreviewUpkeepDecimals: 1,
    });
    assert.equal(lines.effectLine, 'Photosynthesis 1\u00D7 \u2192 1\u00D7');
    assert.ok(lines.upkeepLine.includes('0.1 \u2192 0.1 E/s'));
  });
});
