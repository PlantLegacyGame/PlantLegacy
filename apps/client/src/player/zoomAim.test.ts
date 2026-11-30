import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { boundedZoomTarget, groundZoomRetargets, planetAltitudeAfterStep } from './zoomAim.ts';

const BOUNDS = { terrainRadiusM: 620, maxAheadM: 2_000 };
const EYE = { x: 0, z: 0 };

describe('ground zoom retarget', () => {
  it('re-aims only while closing in', () => {
    assert.equal(groundZoomRetargets(-100, 'ground'), true);
    assert.equal(groundZoomRetargets(100, 'ground'), false);
  });

  it('leaves a plant binding alone', () => {
    assert.equal(groundZoomRetargets(-100, 'plant'), false);
  });
});

describe('zoom aim (camera)', () => {
  it('accepts a screen-centre point on the drawn ground', () => {
    const point = { x: 12, y: 3, z: -8 };
    assert.equal(boundedZoomTarget(point, EYE, BOUNDS), point);
  });

  it('keeps the current target when the centre ray misses', () => {
    assert.equal(boundedZoomTarget(null, EYE, BOUNDS), null);
  });

  it('refuses a point off the drawn ground or absurdly far ahead', () => {
    assert.equal(boundedZoomTarget({ x: 700, y: 0, z: 0 }, EYE, BOUNDS), null);
    assert.equal(boundedZoomTarget({ x: 0, y: 0, z: 2_500 }, EYE, BOUNDS), null);
    assert.equal(boundedZoomTarget({ x: Number.NaN, y: 0, z: 0 }, EYE, BOUNDS), null);
  });

  it('measures the bound from the eye, not the body centre', () => {
    const point = { x: 500, y: 0, z: 0 };
    const short = { terrainRadiusM: 620, maxAheadM: 500 };
    assert.equal(boundedZoomTarget(point, EYE, short), point);
    // 50 m on the far side would make the point 550 m ahead, past the bound.
    assert.equal(boundedZoomTarget(point, { x: -50, z: 0 }, short), null);
  });

  it('scales the altitude by the step', () => {
    assert.ok(Math.abs(planetAltitudeAfterStep(100, 0.9, 60, 1_000) - 90) < 1e-9);
    assert.ok(Math.abs(planetAltitudeAfterStep(100, 1.1, 60, 1_000) - 110) < 1e-9);
  });

  it('cannot zoom through the floor or past the ceiling', () => {
    assert.equal(planetAltitudeAfterStep(70, 0.5, 60, 1_000), 60);
    assert.equal(planetAltitudeAfterStep(950, 2, 60, 1_000), 1_000);
    // Already inside the clamps: the step is not allowed to push it out.
    assert.equal(planetAltitudeAfterStep(40, 0.5, 60, 1_000), 40);
    assert.equal(planetAltitudeAfterStep(2_000, 2, 60, 1_000), 2_000);
  });
});
