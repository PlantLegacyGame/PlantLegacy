import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { craterShape, planetSurfaceGravity } from '@plant-legacy/shared/damage';
import type { CraterRecord } from '../renderers/environment/craterField.ts';
import { craterDropAt, nodeWorldY } from './deformedSurface.ts';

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

describe('deformed ground surface (slice 1)', () => {
  it('leaves the base field alone when nothing has been carved', () => {
    assert.equal(craterDropAt([], 0, 0, 64), 0);
  });

  it('lowers the ground by the crater profile, stopped at the crust floor', () => {
    const record = crater(1);
    const rim = record.rimDiameterM / 2;
    // 100 m impactor: 210 m deep inside a 12 m crust, so the centre is the floor.
    assert.equal(craterDropAt([record], 0, 0, 12), 12);
    // Three quarters out the profile is a quarter of the record's depth, still
    // below the floor for this record.
    assert.equal(craterDropAt([record], rim * 0.5, 0, 1_000), record.depthM * 0.75);
    // The rim and everything beyond are untouched.
    assert.equal(craterDropAt([record], rim, 0, 12), 0);
    assert.equal(craterDropAt([record], rim * 2, 0, 12), 0);
  });

  it('adds overlapping craters but never digs past the floor', () => {
    const a = crater(1, 0, 0, 10);
    const b = crater(2, 4, 0, 10);
    // Above the floor the two bowls add; at the floor they may only meet it.
    const both = craterDropAt([a, b], 100, 0, 1_000);
    assert.ok(both > craterDropAt([a], 100, 0, 1_000));
    assert.equal(craterDropAt([a, b], 2, 0, 3), 3);
  });

  it('does not sink a server node that the server already settled', () => {
    // Node heights are in the fixed frame the simulation settles in, so the
    // crater drop must not be applied to them a second time.
    assert.equal(nodeWorldY(100, -40), 60);
    assert.ok(Number.isFinite(nodeWorldY(100, -12)));
  });
});
