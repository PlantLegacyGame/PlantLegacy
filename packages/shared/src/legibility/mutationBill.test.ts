import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mutationBillDrift, sumMutationBill } from './mutationBill.ts';

describe('mutation bill contract', () => {
  it('sums both halves of every row and ignores malformed numbers', () => {
    assert.deepEqual(
      sumMutationBill([
        { energyPerSecond: 0.1, biomassPerSecond: 0.02 },
        { energyPerSecond: 0.25, biomassPerSecond: Number.NaN },
        { energyPerSecond: undefined, biomassPerSecond: 0.03 },
      ]),
      { energyPerSecond: 0.35, biomassPerSecond: 0.05 },
    );
  });

  it('reports no drift when the total is the row sum within tolerance', () => {
    const rows = [
      { energyPerSecond: 0.1, biomassPerSecond: 0.02 },
      { energyPerSecond: 0.2, biomassPerSecond: 0.03 },
    ];
    const total = sumMutationBill(rows);
    assert.equal(mutationBillDrift(total, rows), null);
    assert.equal(
      mutationBillDrift({ ...total, energyPerSecond: total.energyPerSecond + 1e-7 }, rows),
      null,
    );
  });

  it('reports each half of a real drift separately', () => {
    const rows = [{ energyPerSecond: 0.1, biomassPerSecond: 0.02 }];
    const drift = mutationBillDrift({ energyPerSecond: 0.15, biomassPerSecond: 0.01 }, rows);
    assert.ok(drift);
    assert.ok(Math.abs(drift.energyPerSecond - 0.05) < 1e-12);
    assert.ok(Math.abs(drift.biomassPerSecond + 0.01) < 1e-12);
  });
});
