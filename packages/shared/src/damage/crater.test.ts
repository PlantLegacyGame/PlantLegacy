import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  CRATER_SCALING_REGIME_MAX_SHARE,
  craterHeightAt,
  craterShape,
  planetSurfaceGravity,
} from './crater.ts';

/** The body this game has: `config/render.json` radius, rock at 3,000 kg/m³. */
const BODY = { radiusM: 100_000, densityKgPerM3: 3_000 };
const GRAVITY = planetSurfaceGravity(BODY);

/** An impact normalised the way the design note's table is written. */
const impact = (impactorDiameterM: number) =>
  craterShape({
    impactorDiameterM,
    impactSpeedMPerS: 20_000,
    impactAngleRad: Math.PI / 4,
    surfaceGravityMPerS2: GRAVITY,
    bodyRadiusM: BODY.radiusM,
  });

describe('craterShape (D1)', () => {
  it("uses this body's own gravity, not Earth's", () => {
    // 4/3πR³ × 3,000 kg/m³ = 1.257 × 10¹⁹ kg; G·M/R² = 0.0839 m/s².
    assert.ok(Math.abs(GRAVITY - 0.0839) < 1e-4, `gravity ${GRAVITY}`);
  });

  it('reproduces the table in docs/design/diggable-planet.md §6', () => {
    // Rim, depth, volume and excavated rock, from the note's own worked rows.
    const rows = [
      { diameter: 10, km: 1.05, depthM: 210, rockKg: 2.7e11 },
      { diameter: 100, km: 6.31, depthM: 1_260, rockKg: 5.9e13 },
      { diameter: 1_000, km: 38.0, depthM: 7_600, rockKg: null },
    ];
    for (const row of rows) {
      const shape = impact(row.diameter);
      const km = shape.rimDiameterM / 1000;
      assert.ok(
        Math.abs(km - row.km) / row.km < 0.01,
        `${row.diameter} m impactor: rim ${km.toFixed(2)} km, table says ${row.km}`,
      );
      assert.ok(
        Math.abs(shape.depthM - row.depthM) / row.depthM < 0.01,
        `${row.diameter} m impactor: depth ${shape.depthM.toFixed(0)} m`,
      );
      if (row.rockKg !== null) {
        assert.ok(
          Math.abs(shape.excavatedMassKg - row.rockKg) / row.rockKg < 0.02,
          `${row.diameter} m impactor: rock ${shape.excavatedMassKg.toExponential(2)} kg`,
        );
      }
    }
  });

  it('refuses the sizes the scaling law cannot answer', () => {
    assert.equal(impact(10).inScalingRegime, true);
    assert.equal(impact(100).inScalingRegime, true);
    const huge = impact(1_000);
    assert.equal(huge.inScalingRegime, false);
    // 38 km of rim on a 100 km body is 38% of the radius, well past the gate.
    assert.ok(Math.abs(huge.bodyRadiusShare - 0.38) < 0.012);
    assert.ok(CRATER_SCALING_REGIME_MAX_SHARE * BODY.radiusM < huge.rimDiameterM);
  });

  it('follows its own exponents', () => {
    const base = impact(100);
    const near = (a: number, b: number) => Math.abs(a / b - 1) < 1e-9;

    // Diameter: L^0.78.
    assert.ok(near(impact(200).rimDiameterM / base.rimDiameterM, 2 ** 0.78));

    // Speed: v^0.44.
    const fast = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 40_000,
      impactAngleRad: Math.PI / 4,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
    });
    assert.ok(near(fast.rimDiameterM / base.rimDiameterM, 2 ** 0.44));

    // Gravity: g^-0.22, so twice the gravity is a smaller crater.
    const heavy = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 4,
      surfaceGravityMPerS2: GRAVITY * 2,
      bodyRadiusM: BODY.radiusM,
    });
    assert.ok(near(heavy.rimDiameterM / base.rimDiameterM, 2 ** -0.22));

    // Angle: (sin θ)^(1/3); a grazing hit is smaller than a vertical one.
    const shallow = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 6,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
    });
    const vertical = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 2,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
    });
    assert.ok(near(vertical.rimDiameterM / shallow.rimDiameterM, 2 ** (1 / 3)));
  });

  it('applies the density ratio as a cube root, and 3,000 kg/m³ by default', () => {
    const base = impact(100);
    const dense = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 4,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
      impactorDensityKgPerM3: 8_000,
      targetDensityKgPerM3: 3_000,
    });
    assert.ok(Math.abs(dense.rimDiameterM / base.rimDiameterM - Math.cbrt(8 / 3)) < 1e-9);

    const equal = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 4,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
      impactorDensityKgPerM3: 3_000,
      targetDensityKgPerM3: 3_000,
    });
    assert.equal(equal.rimDiameterM, base.rimDiameterM);
  });

  it('keeps depth, volume and mass consistent with the rim it reports', () => {
    const shape = impact(100);
    assert.ok(Math.abs(shape.depthM - shape.rimDiameterM / 5) < 1e-9);
    const paraboloid = (Math.PI / 2) * (shape.rimDiameterM / 2) ** 2 * shape.depthM;
    assert.ok(Math.abs(shape.volumeM3 - paraboloid) < 1e-6);
    assert.ok(Math.abs(shape.excavatedMassKg - shape.volumeM3 * 3_000) < 1e-3);
  });

  it('never hides a gameplay multiplier', () => {
    const base = impact(100);
    const doubled = craterShape({
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 4,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
      diameterScale: 2,
    });
    assert.ok(Math.abs(doubled.rimDiameterM - base.rimDiameterM * 2) < 1e-9);
  });

  it('refuses inputs that are not a crater', () => {
    const ok = {
      impactorDiameterM: 100,
      impactSpeedMPerS: 20_000,
      impactAngleRad: Math.PI / 4,
      surfaceGravityMPerS2: GRAVITY,
      bodyRadiusM: BODY.radiusM,
    };
    assert.throws(() => craterShape({ ...ok, impactorDiameterM: 0 }), /impactorDiameterM/);
    assert.throws(() => craterShape({ ...ok, impactSpeedMPerS: -1 }), /impactSpeedMPerS/);
    assert.throws(() => craterShape({ ...ok, surfaceGravityMPerS2: 0 }), /surfaceGravityMPerS2/);
    assert.throws(() => craterShape({ ...ok, bodyRadiusM: Number.NaN }), /bodyRadiusM/);
    assert.throws(() => craterShape({ ...ok, impactAngleRad: 0 }), /impactAngleRad/);
    assert.throws(() => craterShape({ ...ok, impactAngleRad: Math.PI }), /impactAngleRad/);
  });
});

describe('craterHeightAt (D2)', () => {
  it('is the bowl the record reports: deepest at the centre, zero at the rim', () => {
    const crater = impact(100);
    assert.ok(Math.abs(craterHeightAt(crater, 0) + crater.depthM) < 1e-9);
    const quarterDiameter = crater.rimDiameterM / 4;
    assert.ok(Math.abs(craterHeightAt(crater, quarterDiameter) + crater.depthM * 0.75) < 1e-6);
    assert.equal(craterHeightAt(crater, crater.rimDiameterM / 2), 0);
    assert.equal(craterHeightAt(crater, crater.rimDiameterM), 0);

    // π/2 · R² · D is the volume the record carries; integrating the sampled
    // profile has to return it, or the shape and the number beside it drift.
    const rim = crater.rimDiameterM / 2;
    const steps = 2_000;
    let volume = 0;
    for (let i = 0; i < steps; i += 1) {
      const r = ((i + 0.5) / steps) * rim;
      volume += 2 * Math.PI * r * Math.abs(craterHeightAt(crater, r)) * (rim / steps);
    }
    assert.ok(
      Math.abs(volume - crater.volumeM3) / crater.volumeM3 < 0.001,
      `sampled ${volume} against recorded ${crater.volumeM3}`,
    );
  });
});
