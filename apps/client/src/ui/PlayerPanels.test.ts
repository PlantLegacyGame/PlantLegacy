import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classifyCondition, DEFAULT_LEGIBILITY_CONFIG } from '@plant-legacy/shared/legibility';
import { Window } from 'happy-dom';
import { createPlayerPanels, type PlayerPanelsView } from './PlayerPanels.ts';
import type { PlantStatsSummary } from './plantStats.ts';

const dom = new Window();
Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.document });
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom });

function stats(overrides: Partial<PlantStatsSummary> = {}): PlantStatsSummary {
  return {
    healthFraction: 0.9,
    biomass: 40,
    biomassRatePerSecond: 0,
    peakBiomass: 40,
    energy: 50,
    storedWater: 0,
    waterCapacity: 20,
    storedMinerals: 8,
    mineralCapacity: 20,
    nodeCount: 6,
    peakNodeCount: 6,
    mutationCount: 1,
    mutationUpkeepPerSecond: 0.4,
    mutationBiomassUpkeepPerSecond: 0.07,
    ageSeconds: 60,
    dayNumber: 1,
    clock: '08:00',
    ...overrides,
  };
}

function view(overrides: Partial<PlayerPanelsView> = {}): PlayerPanelsView {
  return {
    stats: stats(),
    phase: 'rooted',
    rerootWindowRemainingS: null,
    nodes: [],
    mutations: [
      {
        id: 'photosynthesis_boost',
        name: 'Photosynthesis Boost',
        energyPerSecond: 0.4,
        biomassPerSecond: 0.07,
      },
    ],
    inventory: [],
    maxSlots: 8,
    ...overrides,
  };
}

describe('Inspect panel', () => {
  it('shows Strained with dry soil when the plant store is empty', () => {
    // The same classifier the live client runs, fed the store the server just
    // wrote to 0. This is the path from a real plant reading to the words in
    // the actual panel, not a copied string in a unit test.
    const condition = classifyCondition(
      { waterFraction: 0, mineralFraction: 0.4, light: 50, healthFraction: 0.9 },
      undefined,
      DEFAULT_LEGIBILITY_CONFIG,
    );
    assert.equal(condition.state, 'strained');
    assert.deepEqual(condition.causes, ['water']);

    const panels = createPlayerPanels();
    try {
      // The app mounts both panels after creating them; the component itself
      // only mounts the phone switch.
      document.body.append(panels.inspect, panels.inventory);
      panels.setOpen(true);
      panels.update(view({ condition: { state: condition.state, causes: condition.causes } }));

      const badge = document.querySelector<HTMLElement>('#pl-condition');
      assert.ok(badge);
      assert.equal(badge.hidden, false);
      assert.equal(badge.dataset.state, 'strained');
      assert.equal(badge.textContent, 'Strained \u00B7 dry soil');
    } finally {
      // The panel owns a 200 ms ticker; a failed assertion must not leave it
      // holding the test process open.
      panels.dispose();
    }
  });

  it('draws the server bill, not a second sum of the rows', () => {
    const panels = createPlayerPanels();
    try {
      document.body.append(panels.inspect, panels.inventory);
      panels.setOpen(true);
      panels.update(
        view({
          stats: stats({
            mutationCount: 2,
            mutationUpkeepPerSecond: 0.4,
            mutationBiomassUpkeepPerSecond: 0.07,
          }),
          mutations: [
            { id: 'a', name: 'A', energyPerSecond: 8, biomassPerSecond: 8 },
            { id: 'b', name: 'B', energyPerSecond: 8, biomassPerSecond: 8 },
          ],
        }),
      );

      assert.equal(
        document.querySelector('#pl-mutation-summary')?.textContent,
        '2 held \u00B7 0.40 E/s \u00B7 0.07 B/s \u00B7 0.18% biomass/s',
      );
    } finally {
      panels.dispose();
    }
  });
});
