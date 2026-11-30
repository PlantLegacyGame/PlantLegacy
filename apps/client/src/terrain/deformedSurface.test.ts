import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { craterShape, planetSurfaceGravity } from '@plant-legacy/shared/damage';
import type { CraterRecord } from '../renderers/environment/craterField.ts';
import { craterDropAt, deformedSlopeAt, nodeWorldY } from './deformedSurface.ts';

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

  it('adds the crater wall to the base slope instead of reading the field alone', () => {
    const flat = { x: 0, y: 1, z: 0 };
    // A 45-degree base keeps its angle where no crater reaches.
    const base = { x: -Math.SQRT1_2, y: Math.SQRT1_2, z: 0 };
    assert.ok(Math.abs(deformedSlopeAt(base, null, 0, 0) - Math.PI / 4) < 1e-9);

    // A bowl that falls twice as fast as the base slope exactly cancels it:
    // the drop is subtracted, not added to the field's gradient.
    const bowl = (x: number, z: number) => Math.max(0, 4 - x * x - z * z);
    const downEast = { x: 2 / Math.sqrt(5), y: 1 / Math.sqrt(5), z: 0 };
    assert.ok(Math.abs(deformedSlopeAt(downEast, bowl, 1, 0)) < 1e-9);
    // On flat ground the same bowl is a wall, and its rim returns to flat.
    assert.ok(Math.abs(deformedSlopeAt(flat, bowl, 1, 0) - Math.atan(2)) < 1e-9);
    assert.equal(deformedSlopeAt(flat, bowl, 3, 0), 0);
  });

  it('does not sink a server node that the server already settled', () => {
    // Node heights are in the fixed frame the simulation settles in, so the
    // crater drop must not be applied to them a second time.
    assert.equal(nodeWorldY(100, -40), 60);
    assert.ok(Number.isFinite(nodeWorldY(100, -12)));
  });
});
