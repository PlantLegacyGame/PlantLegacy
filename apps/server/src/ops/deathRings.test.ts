import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inheritedRingsFromDeaths } from './deathRings.ts';
import type { SeasonRing } from './plantSeasonRings.ts';

function ring(season: number): SeasonRing {
  return {
    season,
    startedTick: season * 100,
    lastTick: season * 100 + 50,
    growths: 2,
    growthsByType: { stem: 2 },
    damageEvents: 0,
    biomassLost: 0,
    nodesLost: 0,
    uproots: 0,
    reroots: 0,
    tierChanges: 0,
  };
}

function death(ownerId: string, rings: SeasonRing[] | undefined) {
  return { plantId: `p_${ownerId}`, ownerId, cause: 'damage', seasonRings: rings ?? [] };
}

describe('inheritedRingsFromDeaths', () => {
  it('keeps the newest death per owner', () => {
    const map = inheritedRingsFromDeaths([
      death('acct_a', [ring(3)]),
      death('acct_a', [ring(1), ring(2)]),
      death('acct_b', [ring(9)]),
    ]);
    assert.deepEqual([...map.keys()].sort(), ['acct_a', 'acct_b']);
    assert.deepEqual(
      map.get('acct_a')?.map((r) => r.season),
      [3],
    );
    assert.deepEqual(
      map.get('acct_b')?.map((r) => r.season),
      [9],
    );
  });

  it('does not fall back to an older plant when the last one left no rings', () => {
    // The seed descends from the plant that just died. Handing it the seasons of
    // a plant two generations back would be the wrong ancestor.
    const map = inheritedRingsFromDeaths([death('acct_a', []), death('acct_a', [ring(1)])]);
    assert.equal(map.has('acct_a'), false);
  });

  it('tolerates a payload written as a JSON string', () => {
    const map = inheritedRingsFromDeaths([JSON.stringify(death('acct_a', [ring(4)]))]);
    assert.deepEqual(
      map.get('acct_a')?.map((r) => r.season),
      [4],
    );
  });

  it('keeps the rows that parse when others are malformed', () => {
    const map = inheritedRingsFromDeaths([
      'not json',
      null,
      { ownerId: 7, seasonRings: [ring(1)] },
      death('acct_a', [ring(2)]),
      { ownerId: 'acct_c', seasonRings: 'nonsense' },
    ]);
    assert.deepEqual([...map.keys()], ['acct_a']);
  });

  it('is bounded', () => {
    const payloads = Array.from({ length: 10 }, (_, i) => death(`acct_${i}`, [ring(1)]));
    assert.equal(inheritedRingsFromDeaths(payloads, 3).size, 3);
    assert.equal(inheritedRingsFromDeaths(payloads, 0).size, 0);
  });
});
