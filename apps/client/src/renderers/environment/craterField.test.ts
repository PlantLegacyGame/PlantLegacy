import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { craterShape, planetSurfaceGravity } from '@plant-legacy/shared/damage';
import { addCrater, type CraterRecord, isUnderCrater, MAX_DRAWN_CRATERS } from './craterField.ts';

/** The shipped body: 100 km radius at 3,000 kg/m³ (`config/render.json`). */
const BODY = { radiusM: 100_000, densityKgPerM3: 3_000 };

function crater(id: number, x = 0, z = 0, diameterM = 100): CraterRecord {
  const shape = craterShape({
    impactorDiameterM: diameterM,
    impactSpeedMPerS: 20_000,
    impactAngleRad: Math.PI / 4,
    surfaceGravityMPerS2: planetSurfaceGravity(BODY),
    bodyRadiusM: BODY.radiusM,
  });
  return { id, x, z, rimDiameterM: shape.rimDiameterM, depthM: shape.depthM };
}

describe('client crater field (D2)', () => {
  it('keeps the newest craters, bounded and without duplicates', () => {
    let craters: readonly CraterRecord[] = [];
    for (let id = 1; id <= MAX_DRAWN_CRATERS + 3; id += 1) {
      craters = addCrater(craters, crater(id, id, 0));
    }
    assert.equal(craters.length, MAX_DRAWN_CRATERS);
    assert.equal(craters[craters.length - 1]?.id, MAX_DRAWN_CRATERS + 3);
    // A re-sent edit replaces its own bowl; it does not stack a second one.
    const before = craters.length;
    craters = addCrater(craters, crater(craters[craters.length - 1]?.id ?? 0, 99, 0));
    assert.equal(craters.length, before);
    assert.equal(craters[craters.length - 1]?.x, 99);
  });

  it('ignores a record that is not a crater', () => {
    const craters = [crater(1)];
    assert.equal(addCrater(craters, { id: 2, x: 0, z: 0, rimDiameterM: 0, depthM: 10 }), craters);
    assert.equal(addCrater(craters, { id: 3, x: 0, z: 0, rimDiameterM: 10, depthM: 0 }), craters);
  });

  it('knows which ground lies under a rim', () => {
    const record = crater(1);
    const rim = record.rimDiameterM / 2;
    assert.equal(isUnderCrater([record], 0, 0), true);
    assert.equal(isUnderCrater([record], rim * 0.99, 0), true);
    assert.equal(isUnderCrater([record], rim, 0), false);
  });
});
