/**
 * Crater size from an impact, as a pure function.
 *
 * This is the π-group scaling the diggable-planet note leans on
 * (`docs/design/diggable-planet.md` §6): transient crater diameter from the
 * impactor's diameter, speed, density, the target's density, surface gravity and
 * the impact angle, with the final rim taken as 1.25× that.
 *
 * Two limits are stated in the answer rather than hidden:
 *
 * - the law is calibrated for impactors much smaller than the body and craters
 *   far smaller than its radius, so every result carries `inScalingRegime` and a
 *   caller that grants a player-requested event is expected to gate on it;
 * - depth and volume are simple-crater relations (`D / 5`, a paraboloid), not a
 *   measured profile. A complex crater (flat floor, central peak, terraces) needs
 *   an authored shape and is above this law's regime anyway.
 *
 * Pure: no clock, no randomness, no renderer.
 */

/** Newtonian constant of gravitation, m³ kg⁻¹ s⁻². */
export const GRAVITATIONAL_CONSTANT = 6.674e-11;

/** Final rim diameter over transient crater diameter (Collins et al.). */
export const CRATER_RIM_DIAMETER_PER_TRANSIENT = 1.25;

/** Depth as a share of the final rim diameter, for a simple crater. */
export const CRATER_DEPTH_PER_RIM = 0.2;

/**
 * Largest rim, as a share of the body's radius, this law may be trusted with.
 *
 * The scaling is a point-source relation: it assumes the impactor and the crater
 * are both small against the body. A fifth of the radius is already generous;
 * past it the answer is not wrong by a few percent, it is not an answer.
 */
export const CRATER_SCALING_REGIME_MAX_SHARE = 0.2;

export interface PlanetBody {
  radiusM: number;
  /** Mean density. 3,000 kg/m³ is the value the design note assumes for rock. */
  densityKgPerM3: number;
}

export interface CraterInput {
  /** Impactor diameter, metres. */
  impactorDiameterM: number;
  /** Impact speed, metres per second. */
  impactSpeedMPerS: number;
  /** Angle above the horizon, radians. A grazing impact throws a smaller crater. */
  impactAngleRad: number;
  /** Surface gravity of the body, m/s² (`planetSurfaceGravity` answers this). */
  surfaceGravityMPerS2: number;
  /** Body radius, metres. Required: the regime gate needs it. */
  bodyRadiusM: number;
  impactorDensityKgPerM3?: number;
  targetDensityKgPerM3?: number;
  /** Gameplay multiplier on the final rim. Default 1, never hidden. */
  diameterScale?: number;
}

export interface CraterShape {
  /** Final rim-to-rim diameter, metres. */
  rimDiameterM: number;
  /** Depth of the bowl, metres. */
  depthM: number;
  /** Excavated volume, m³, as a paraboloid of that rim and depth. */
  volumeM3: number;
  /** Excavated rock, kg, at the target's density. */
  excavatedMassKg: number;
  /** Rim diameter as a share of the body's radius. */
  bodyRadiusShare: number;
  /** Whether the scaling law may be trusted at this size. */
  inScalingRegime: boolean;
}

/**
 * How far a crater moves the ground at a distance from its centre, metres.
 *
 * Negative in the bowl, zero at and beyond the rim. The profile is the
 * paraboloid the record's own volume is computed from (`π/2 · R² · D`), so a
 * sampled bowl integrates back to `volumeM3` and the shape cannot drift away
 * from the number beside it. It deliberately has no raised rim or ejecta
 * blanket: those are an authored shape, not something this law measures.
 */
export function craterHeightAt(
  crater: Pick<CraterShape, 'rimDiameterM' | 'depthM'>,
  distanceM: number,
): number {
  const rim = crater.rimDiameterM / 2;
  if (!(rim > 0) || !(crater.depthM > 0) || distanceM >= rim) return 0;
  const t = Math.max(0, distanceM) / rim;
  return -crater.depthM * (1 - t * t);
}

function positive(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`craterShape: ${name} must be a positive finite number, got ${value}`);
  }
  return value;
}

/** Surface gravity of a uniform body: g = G·M/R². */
export function planetSurfaceGravity(body: PlanetBody): number {
  const radius = positive(body.radiusM, 'radiusM');
  const density = positive(body.densityKgPerM3, 'densityKgPerM3');
  const mass = (4 / 3) * Math.PI * radius ** 3 * density;
  return (GRAVITATIONAL_CONSTANT * mass) / radius ** 2;
}

/**
 * The crater an impact leaves: rim diameter, depth, excavated volume and mass.
 *
 * Equal densities, a 20 km/s impact at 45° and this body's own gravity reduce to
 * `rim ≈ 173.9 × L^0.78` metres on a 100 km-radius, 3,000 kg/m³ planet — the
 * table in the design note. Throws rather than guessing when a term is not a
 * positive number or the angle is not above the horizon.
 */
export function craterShape(input: CraterInput): CraterShape {
  const diameter = positive(input.impactorDiameterM, 'impactorDiameterM');
  const speed = positive(input.impactSpeedMPerS, 'impactSpeedMPerS');
  const gravity = positive(input.surfaceGravityMPerS2, 'surfaceGravityMPerS2');
  const bodyRadius = positive(input.bodyRadiusM, 'bodyRadiusM');
  const impactorDensity = positive(input.impactorDensityKgPerM3 ?? 3000, 'impactorDensityKgPerM3');
  const targetDensity = positive(input.targetDensityKgPerM3 ?? 3000, 'targetDensityKgPerM3');
  const scale = positive(input.diameterScale ?? 1, 'diameterScale');
  // Elevation above the horizon, up to straight down. Checked on the angle, not
  // on `sin`: sin(π) is 1.2e-16, which would have passed a positivity test.
  if (!(input.impactAngleRad > 0 && input.impactAngleRad <= Math.PI / 2)) {
    throw new Error(
      `craterShape: impactAngleRad must be above the horizon and at most π/2, got ${input.impactAngleRad}`,
    );
  }
  const sinAngle = Math.sin(input.impactAngleRad);

  const transient =
    1.161 *
    Math.cbrt(impactorDensity / targetDensity) *
    diameter ** 0.78 *
    speed ** 0.44 *
    gravity ** -0.22 *
    sinAngle ** (1 / 3);
  const rimDiameterM = transient * CRATER_RIM_DIAMETER_PER_TRANSIENT * scale;
  const depthM = rimDiameterM * CRATER_DEPTH_PER_RIM;
  const volumeM3 = (Math.PI / 2) * (rimDiameterM / 2) ** 2 * depthM;

  return {
    rimDiameterM,
    depthM,
    volumeM3,
    excavatedMassKg: volumeM3 * targetDensity,
    bodyRadiusShare: rimDiameterM / bodyRadius,
    inScalingRegime: rimDiameterM <= CRATER_SCALING_REGIME_MAX_SHARE * bodyRadius,
  };
}
