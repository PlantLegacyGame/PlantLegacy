import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ConditionLatch,
  type ConditionReading,
  classifyCondition,
  DEFAULT_LEGIBILITY_CONFIG,
  envelopeWidth,
  upkeepBand,
  validateLegibilityConfig,
} from './index.ts';

const none: ConditionLatch = { water: false, light: false, minerals: false, health: false };

function reading(overrides: Partial<ConditionReading> = {}): ConditionReading {
  return {
    waterFraction: 0.35,
    mineralFraction: 0.3,
    light: 40,
    healthFraction: 0.45,
    ...overrides,
  };
}

describe('T60 condition classifier', () => {
  it('puts a value between stress and recovery in holding, and a stressed one in strained', () => {
    const holding = classifyCondition(reading({ waterFraction: 0.34 }), none);
    assert.equal(holding.state, 'holding');
    assert.deepEqual(holding.causes, ['water']);
    assert.equal(holding.latch.water, false);

    const strained = classifyCondition(reading({ waterFraction: 0.24 }), none);
    assert.equal(strained.state, 'strained');
    assert.deepEqual(strained.causes, ['water']);
    assert.equal(strained.latch.water, true);
  });

  it('keeps a stressed axis latched through the band until recovery', () => {
    const stressed = classifyCondition(reading({ waterFraction: 0.24 }), none);
    const stillStrained = classifyCondition(reading({ waterFraction: 0.34 }), stressed.latch);
    assert.equal(stillStrained.state, 'strained');
    assert.deepEqual(stillStrained.causes, ['water']);
    assert.equal(stillStrained.latch.water, true);

    const recovered = classifyCondition(reading({ waterFraction: 0.35 }), stillStrained.latch);
    assert.equal(recovered.state, 'thriving');
    assert.deepEqual(recovered.causes, []);
    assert.equal(recovered.latch.water, false);
  });

  it('distinguishes a never-wilted 0.40 health from one that is recovering', () => {
    const holding = classifyCondition(reading({ healthFraction: 0.4 }), none);
    assert.equal(holding.state, 'holding');
    assert.deepEqual(holding.causes, ['health']);
    assert.equal(holding.latch.health, false);

    const wilted = classifyCondition(reading({ healthFraction: 0.34 }), none);
    const recovering = classifyCondition(reading({ healthFraction: 0.4 }), wilted.latch);
    assert.equal(wilted.state, 'wilting');
    assert.equal(recovering.state, 'wilting');
    assert.deepEqual(recovering.causes, ['health']);
    assert.equal(recovering.latch.health, true);
  });

  it('lets health wilting outrank a resource shortage', () => {
    const result = classifyCondition(reading({ waterFraction: 0.24, healthFraction: 0.34 }), none);
    assert.equal(result.state, 'wilting');
    assert.deepEqual(result.causes, ['water', 'health']);
  });

  it('reads light 39 as holding and light 40 as thriving', () => {
    const holding = classifyCondition(reading({ light: 39 }), none);
    assert.equal(holding.state, 'holding');
    assert.deepEqual(holding.causes, ['light']);
    const thriving = classifyCondition(reading({ light: 40 }), none);
    assert.equal(thriving.state, 'thriving');
  });

  it('caps the cause list and always returns one state', () => {
    const result = classifyCondition(
      reading({ waterFraction: 0.2, mineralFraction: 0.1, light: 10, healthFraction: 0.2 }),
      none,
    );
    assert.equal(result.state, 'wilting');
    assert.equal(result.causes.length, DEFAULT_LEGIBILITY_CONFIG.causeLimit);
    assert.deepEqual(result.causes, ['water', 'light']);
  });
});

describe('T60 legibility bands and validation', () => {
  it('reads the upkeep band from the scaled bill, not a definition base', () => {
    assert.equal(upkeepBand(0.05), 'light');
    assert.equal(upkeepBand(0.051), 'steady');
    assert.equal(upkeepBand(0.149), 'steady');
    assert.equal(upkeepBand(0.15), 'heavy');
  });

  it('turns an arc span into the three qualitative widths', () => {
    assert.equal(envelopeWidth(45), 'narrow');
    assert.equal(envelopeWidth(70), 'medium');
    assert.equal(envelopeWidth(100), 'wide');
  });

  it('rejects a recovery threshold that cannot clear its stress latch', () => {
    const bad = { ...DEFAULT_LEGIBILITY_CONFIG, waterRecoverFraction: 0.25 };
    assert.ok(validateLegibilityConfig(bad).some((issue) => issue.startsWith('water:')));
    assert.ok(
      validateLegibilityConfig({
        ...DEFAULT_LEGIBILITY_CONFIG,
        upkeepHeavyMinEnergyPerS: 0.04,
      }).some((issue) => issue.startsWith('upkeep:')),
    );
    assert.ok(
      validateLegibilityConfig({
        ...DEFAULT_LEGIBILITY_CONFIG,
        envelopeWideMinSpanDeg: 40,
      }).some((issue) => issue.startsWith('envelope:')),
    );
  });

  it('rejects receipt and preview limits outside their integer ranges', () => {
    assert.ok(
      validateLegibilityConfig({
        ...DEFAULT_LEGIBILITY_CONFIG,
        acquisitionReceiptMs: 999,
      }).some((issue) => issue.startsWith('acquisition receipt: duration')),
    );
    assert.ok(
      validateLegibilityConfig({
        ...DEFAULT_LEGIBILITY_CONFIG,
        acquisitionReceiptTraitLimit: 1.5,
      }).some((issue) => issue.startsWith('acquisition receipt: trait limit')),
    );
    assert.ok(
      validateLegibilityConfig({
        ...DEFAULT_LEGIBILITY_CONFIG,
        cardPreviewUpkeepDecimals: 4,
      }).some((issue) => issue.startsWith('card preview: upkeep decimals')),
    );
  });
});
