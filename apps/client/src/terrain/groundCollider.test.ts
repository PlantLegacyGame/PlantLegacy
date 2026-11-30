import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { CraterRecord } from '../renderers/environment/craterField.ts';
import { craterDropAt } from './deformedSurface.ts';
import { heightfieldHeights, heightfieldSample, terrainBandHeightAt } from './groundCollider.ts';

const CELLS = 64;
const WIDTH = 128;

/** A crater small enough to sit inside the sampled square: 40 m rim, 20 m deep. */
function crater(): CraterRecord {
  return { id: 1, x: 0, z: 0, rimDiameterM: 40, depthM: 20 };
}

/** A gentle base field, so a drop is distinguishable from the terrain. */
const base = (x: number, z: number): number => 3 + x * 0.05 - z * 0.02;

describe('ground heightfield (slice 1)', () => {
  it('samples the same surface the disc is drawn from', () => {
    const craters = [crater()];
    const heights = heightfieldHeights(
      CELLS,
      WIDTH,
      (x, z) => base(x, z) - craterDropAt(craters, x, z, 12),
    );
    // Cell corners on this grid: 2 m spacing, so these all land on a sample.
    for (const [x, z] of [
      [0, 0],
      [10, -10],
      [16, 16],
      [-30, 16],
    ] as const) {
      assert.ok(
        Math.abs(
          heightfieldSample(heights, CELLS, WIDTH, x, z) -
            (base(x, z) - craterDropAt(craters, x, z, 12)),
        ) < 1e-5,
        `sample at ${x}, ${z}`,
      );
    }
  });

  it('carries the crater floor into the collider', () => {
    const craters = [crater()];
    const undeformed = heightfieldHeights(CELLS, WIDTH, base);
    const deformed = heightfieldHeights(
      CELLS,
      WIDTH,
      (x, z) => base(x, z) - craterDropAt(craters, x, z, 12),
    );
    const centre = heightfieldSample(deformed, CELLS, WIDTH, 0, 0);
    const before = heightfieldSample(undeformed, CELLS, WIDTH, 0, 0);
    assert.ok(Math.abs(before - centre - 12) < 1e-5, 'the centre falls to the crust floor');
    // Outside the 20 m rim the two matrices are the same ground.
    assert.ok(
      Math.abs(
        heightfieldSample(deformed, CELLS, WIDTH, 60, 60) -
          heightfieldSample(undeformed, CELLS, WIDTH, 60, 60),
      ) < 1e-5,
    );
  });

  it('keeps the coarse band below the fine disc where they overlap', () => {
    const ground = (x: number, z: number): number => 10 + x * 0.01 + z * 0.02;
    // Inside the play radius the band must lose to the fine collider...
    assert.equal(terrainBandHeightAt(0, 0, ground, 620), ground(0, 0) - 500);
    assert.equal(terrainBandHeightAt(619, 0, ground, 620), ground(619, 0) - 500);
    // ...and outside it the band is the only ground, so it is exact.
    assert.equal(terrainBandHeightAt(621, 0, ground, 620), ground(621, 0));
    assert.equal(terrainBandHeightAt(0, -1_000, ground, 620), ground(0, -1_000));
  });

  it('rejects a matrix that does not match its cell count', () => {
    assert.ok(Number.isNaN(heightfieldSample(new Float32Array(4), CELLS, WIDTH, 0, 0)));
    assert.ok(Number.isNaN(heightfieldSample(new Float32Array(65 * 65), CELLS, WIDTH, 100, 0)));
  });
});
