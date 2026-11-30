import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  budgetedCellSize,
  type GroundCoverPlacementOptions,
  insideRootSightCavity,
  placeGroundCover,
} from './groundCoverPlacement.ts';

const BASE: GroundCoverPlacementOptions = {
  maxInstances: 500,
  density: 1,
  radiusM: 5,
  cellSizeM: 0.5,
  heightM: 0.3,
  heightVariation: 0.5,
  slopeLimitRad: 0.95,
  waterMarginM: 0.02,
  centerX: 0,
  centerZ: 0,
  groundYAt: () => 0,
  slopeAt: () => 0,
  waterDepthAt: () => 0,
  seaSurfaceYAt: () => null,
  cavityOpen: false,
  cavityCenterX: 0,
  cavityCenterZ: 0,
  cavityRadiusM: 0,
};

describe('ground cover placement', () => {
  it('fills a dry, flat field inside its instance budget', () => {
    const spots = placeGroundCover(BASE);
    assert.ok(spots.length > 0, 'a dry flat field should grow cover');
    assert.ok(spots.length <= BASE.maxInstances);
    const unique = new Set(spots.map((spot) => `${spot.x.toFixed(4)}|${spot.z.toFixed(4)}`));
    assert.equal(unique.size, spots.length, 'two blades landed on the same point');
  });

  it('is deterministic for the same field', () => {
    assert.deepEqual(placeGroundCover(BASE), placeGroundCover(BASE));
  });

  it('keeps every blade out of standing water', () => {
    assert.equal(placeGroundCover({ ...BASE, waterDepthAt: () => 0.2 }).length, 0);
  });

  it('keeps every blade out of the sea', () => {
    assert.equal(placeGroundCover({ ...BASE, seaSurfaceYAt: () => 1 }).length, 0);
    // A shore that stands above the water still grows cover.
    assert.ok(placeGroundCover({ ...BASE, groundYAt: () => 2, seaSurfaceYAt: () => 1 }).length > 0);
  });

  it('keeps every blade out of the Root Sight opening only while it is open', () => {
    const open = { ...BASE, cavityOpen: true, cavityRadiusM: 20 };
    assert.equal(placeGroundCover(open).length, 0);
    assert.ok(placeGroundCover({ ...open, cavityOpen: false }).length > 0);
  });

  it('rejects steep ground', () => {
    assert.equal(placeGroundCover({ ...BASE, slopeAt: () => 1.2 }).length, 0);
  });

  it('honours a lower budget', () => {
    const spots = placeGroundCover({ ...BASE, maxInstances: 23 });
    assert.ok(spots.length <= 23, `${spots.length} blades exceed the 23 budget`);
    assert.ok(spots.length > 0);
  });

  it('keeps height variation inside the configured share', () => {
    const spots = placeGroundCover(BASE);
    for (const spot of spots) {
      assert.ok(spot.heightM >= BASE.heightM * 0.5 - 1e-9, `height ${spot.heightM} too short`);
      assert.ok(spot.heightM <= BASE.heightM * 1.5 + 1e-9, `height ${spot.heightM} too tall`);
      assert.ok(spot.tint >= 0 && spot.tint <= 1);
      assert.ok(spot.phase >= 0 && spot.phase < Math.PI * 2);
    }
  });

  it('rejects a point inside the cavity with the shell overreach applied', () => {
    assert.equal(insideRootSightCavity(1, 0, 0, 0, 2), true);
    assert.equal(insideRootSightCavity(2.05, 0, 0, 0, 2), false);
  });

  it('widens the cell instead of cropping the field when the budget shrinks', () => {
    const roomy = budgetedCellSize(10, 1, 0.3, 10000);
    const tight = budgetedCellSize(10, 1, 0.3, 100);
    assert.ok(tight > roomy, `tight ${tight} did not widen past roomy ${roomy}`);
  });
});
