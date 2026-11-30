import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_LEGIBILITY_CONFIG } from '@plant-legacy/shared/legibility';
import { trackMutationAcquisitions } from './mutationReceipts.ts';
import type { MutationStateView } from './mutationState.ts';
import type { ToastOptions } from './UIShell.ts';

const held = {
  id: 'old',
  name: 'Old mutation',
  energyPerSecond: 0,
  biomassPerSecond: 0,
};

const acquired = {
  id: 'thick_cortex',
  name: 'Thick cortex',
  level: 1,
  maxLevel: 1,
  effectTags: ['metabolism', 'canopy_size'],
  energyPerSecond: 0.14,
  biomassPerSecond: 0,
};

function captureShell(): {
  calls: ToastOptions[];
  shell: { announceToast: (options: ToastOptions) => void };
} {
  const calls: ToastOptions[] = [];
  return {
    calls,
    shell: { announceToast: (options: ToastOptions) => calls.push(options) },
  };
}

function state(mutations: MutationStateView['mutations']): {
  plantId: string;
  mutations: MutationStateView['mutations'];
} {
  return { plantId: 'p1', mutations };
}

describe('mutation acquisition receipts', () => {
  it('announces an added mutation through announceToast and advances the baseline', () => {
    const { calls, shell } = captureShell();
    const baseline = trackMutationAcquisitions(
      shell,
      { plantId: 'p1', ids: ['old'] },
      state([held, acquired]),
      DEFAULT_LEGIBILITY_CONFIG,
    );

    assert.equal(calls.length, 1);
    assert.equal(
      calls[0]?.message,
      'Mutation acquired: Thick cortex \u00B7 metabolism \u00B7 canopy size \u00B7 steady upkeep 0.14 E/s \u00B7 0.00 B/s',
    );
    assert.equal(calls[0]?.kind, 'info');
    assert.equal(calls[0]?.durationMs, DEFAULT_LEGIBILITY_CONFIG.acquisitionReceiptMs);
    assert.deepEqual(baseline, { plantId: 'p1', ids: ['old', 'thick_cortex'] });
  });

  it('never announces the first state for a plant', () => {
    const { calls, shell } = captureShell();
    const baseline = trackMutationAcquisitions(
      shell,
      null,
      state([acquired]),
      DEFAULT_LEGIBILITY_CONFIG,
    );

    assert.equal(calls.length, 0);
    assert.deepEqual(baseline, { plantId: 'p1', ids: ['thick_cortex'] });
  });

  it('keeps the baseline moving while receipts are disabled', () => {
    const { calls, shell } = captureShell();
    const disabled = {
      ...DEFAULT_LEGIBILITY_CONFIG,
      acquisitionReceiptEnabled: false,
    };
    const baseline = trackMutationAcquisitions(
      shell,
      { plantId: 'p1', ids: ['old'] },
      state([held, acquired]),
      disabled,
    );

    assert.equal(calls.length, 0);
    assert.deepEqual(baseline, { plantId: 'p1', ids: ['old', 'thick_cortex'] });
  });
});
