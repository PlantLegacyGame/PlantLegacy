/**
 * The season-end calamity: one placed event with a threat level.
 *
 * A season used to end with `killPlant(..., 'calamity')` for every plant in the
 * world, which made the season clock a reset button and made a plant's life
 * exactly one season long. ADR-078 replaced that: a calamity is a natural event
 * with a size, it is survivable, and what it kills it kills through the damage
 * pipeline. This module is the arithmetic half of that — where the event landed,
 * how much exposure a plant had to it, and how much tissue that costs — so the
 * scenarios can be tested without a world.
 *
 * Only the season-end slice is built: the catalogue, forecasts, zone shapes and
 * aftermath fields in `docs/calamities.md` are still design. The slice keeps the
 * part that matters here: different threat levels, a placement, and survival.
 */
import type { ConfigFile } from '@plant-legacy/shared/config';
import { type CraterShape, craterShape, planetSurfaceGravity } from '@plant-legacy/shared/damage';
import type { TerrainEdit, TerrainService } from './terrain.ts';

export const CALAMITY_THREATS = ['minor', 'moderate', 'severe', 'catastrophic'] as const;

export type CalamityThreat = (typeof CALAMITY_THREATS)[number];

/** One threat level's numbers, as the config file stores them. */
export interface CalamityThreatSpec {
  /** Share of the roll. Relative, not a percentage; zero removes the level. */
  weight: number;
  /** The threat's damage footprint. Not a crater: `crater` is. */
  radiusM: number;
  /** Biomass taken at the centre, before exposure and the survival cap. */
  damage: number;
  /** The impactor this class stands for, if it lands as an impact. */
  impactorDiameterM: number;
  impactSpeedMPerS: number;
  /** Elevation above the horizon, degrees. */
  impactAngleDeg: number;
}

export interface CalamityConfig {
  threats: Record<CalamityThreat, CalamityThreatSpec>;
  /** Exposure below this is not billed at all. */
  minExposure: number;
  /** Ceiling on one calamity's bite as a share of the plant's biomass. */
  maxBiomassShare: number;
}

/** One season-end event, placed and sized. */
export interface SeasonCalamity {
  threat: CalamityThreat;
  centre: { x: number; z: number };
  radiusM: number;
  damage: number;
  /** The bowl this class would leave if it landed as an impact (see §6). */
  crater: CraterShape;
}

/**
 * Rock the crater law assumes for the body: 3,000 kg/m³, the design note's
 * figure. A change here changes every crater, so it is one constant, not a
 * literal at each call site.
 */
export const IMPACT_TARGET_DENSITY_KG_PER_M3 = 3000;

/**
 * What each class is if it lands as an impact: diameter, speed, angle. The rim
 * follows from these and the body's own gravity (`craterForThreat`), so a class
 * has one size, not a damage radius and a separate crater number to drift.
 */
const DEFAULT_THREATS: Record<CalamityThreat, CalamityThreatSpec> = {
  minor: {
    weight: 45,
    radiusM: 140,
    damage: 6,
    impactorDiameterM: 10,
    impactSpeedMPerS: 20_000,
    impactAngleDeg: 45,
  },
  moderate: {
    weight: 33,
    radiusM: 95,
    damage: 18,
    impactorDiameterM: 100,
    impactSpeedMPerS: 20_000,
    impactAngleDeg: 45,
  },
  severe: {
    weight: 17,
    radiusM: 65,
    damage: 40,
    impactorDiameterM: 300,
    impactSpeedMPerS: 20_000,
    impactAngleDeg: 45,
  },
  catastrophic: {
    weight: 5,
    radiusM: 45,
    damage: 80,
    impactorDiameterM: 1_000,
    impactSpeedMPerS: 20_000,
    impactAngleDeg: 45,
  },
};

/**
 * The table above as a config, for callers that have no file (tests, tools).
 *
 * Each level is copied, not shared: a caller that turns a level's weight to zero
 * on the returned config (the tests do, to check the roll skips it) must not
 * reach back into the defaults and change every later roll in the process.
 */
export function defaultCalamityConfig(): CalamityConfig {
  const threats = Object.fromEntries(
    CALAMITY_THREATS.map((threat) => [threat, { ...DEFAULT_THREATS[threat] }]),
  ) as Record<CalamityThreat, CalamityThreatSpec>;
  return { threats, minExposure: 0.12, maxBiomassShare: 0.5 };
}

/** A finite number at or above `min`, else the fallback. */
function readNumber(value: unknown, fallback: number, min: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min ? value : fallback;
}

/**
 * One level of the table.
 *
 * The core three fields decide the damage and are all-or-nothing; the impactor
 * fields each fall back on their own, so a file written before impacts existed
 * still rolls the same calamity it always did.
 */
function readThreatSpec(raw: unknown, fallback: CalamityThreatSpec): CalamityThreatSpec | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const weight = value.weight;
  const radiusM = value.radius_m;
  const damage = value.damage;
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight < 0) return null;
  if (typeof radiusM !== 'number' || !Number.isFinite(radiusM) || radiusM <= 0) return null;
  if (typeof damage !== 'number' || !Number.isFinite(damage) || damage < 0) return null;
  return {
    weight,
    radiusM,
    damage,
    impactorDiameterM: readNumber(value.impactor_diameter_m, fallback.impactorDiameterM, 0.01),
    impactSpeedMPerS: readNumber(value.impact_speed_mps, fallback.impactSpeedMPerS, 1),
    // An impact has to have an angle above the horizon for the law to answer.
    impactAngleDeg: Math.min(90, readNumber(value.impact_angle_deg, fallback.impactAngleDeg, 0.01)),
  };
}

/**
 * Read `config/calamities.json`.
 *
 * A malformed level falls back to its default rather than removing it: a
 * calamity roll with an empty table would silently mean "no calamity ever",
 * which is the reset button again, one broken edit away.
 */
export function loadCalamityConfig(configs: Map<string, ConfigFile>): CalamityConfig {
  const values = configs.get('calamities')?.values;
  const rawThreats = values?.season_end_threats?.value as Record<string, unknown> | undefined;
  const threats = { ...DEFAULT_THREATS };
  if (rawThreats && typeof rawThreats === 'object') {
    for (const threat of CALAMITY_THREATS) {
      const spec = readThreatSpec(rawThreats[threat], DEFAULT_THREATS[threat]);
      if (spec) threats[threat] = spec;
    }
  }
  const minExposure = values?.season_end_min_exposure?.value;
  const maxBiomassShare = values?.season_end_max_biomass_share?.value;
  return {
    threats,
    minExposure:
      typeof minExposure === 'number' && Number.isFinite(minExposure)
        ? Math.min(1, Math.max(0, minExposure))
        : 0.12,
    maxBiomassShare:
      typeof maxBiomassShare === 'number' && Number.isFinite(maxBiomassShare)
        ? Math.min(1, Math.max(0.05, maxBiomassShare))
        : 0.5,
  };
}

/**
 * The crater a class leaves if it lands as an impact.
 *
 * This is the only place a class becomes a crater size: the impactor fields come
 * from `config/calamities.json`, the body's gravity is derived from its radius at
 * the density the crater law assumes, and `craterShape` does the rest. There is
 * no second table of crater sizes to drift.
 */
export function craterForThreat(spec: CalamityThreatSpec, planetRadiusM: number): CraterShape {
  return craterShape({
    impactorDiameterM: spec.impactorDiameterM,
    impactSpeedMPerS: spec.impactSpeedMPerS,
    impactAngleRad: (spec.impactAngleDeg * Math.PI) / 180,
    surfaceGravityMPerS2: planetSurfaceGravity({
      radiusM: planetRadiusM,
      densityKgPerM3: IMPACT_TARGET_DENSITY_KG_PER_M3,
    }),
    bodyRadiusM: planetRadiusM,
  });
}

/**
 * Put the rolled event into the ground.
 *
 * A calamity is a record, so the world's share is one call: carve the bowl into
 * the stored cells and hand back the edit clients refetch by revision. Kept out
 * of `endSeason` so the season path's ground change can be tested without a
 * World, a socket or a database - the caller that has those is one line.
 */
export function carveSeasonCalamity(
  terrain: TerrainService,
  event: SeasonCalamity,
  tick: number,
): TerrainEdit | null {
  return terrain.applyCrater(event.crater, event.centre.x, event.centre.z, tick);
}

/**
 * Move plants down with the ground the carve removed.
 *
 * `points` are the plants' root positions and `groundBefore` the surface under
 * each before the carve. A plant whose ground fell by more than a millimetre is
 * handed to `settle` with that drop; the return is how many actually moved.
 * Kept here, not inline in `endSeason`, so the season path's settling can be
 * tested without a World, a socket or a database.
 */
export function settlePlantsAfterCalamity(
  terrain: TerrainService,
  points: ReadonlyArray<{ id: string; x: number; z: number }>,
  groundBefore: ReadonlyMap<string, number>,
  settle: (plantId: string, dropM: number) => number,
): number {
  let settled = 0;
  for (const point of points) {
    const before = groundBefore.get(point.id);
    if (before === undefined) continue;
    const drop = before - terrain.heightAt(point.x, point.z);
    if (drop > 1e-3 && settle(point.id, drop) > 0) settled += 1;
  }
  return settled;
}

/**
 * Pick a threat level and place the event.
 *
 * The centre is given by the caller (the world picks a plant's neighbourhood, so
 * the event has somewhere to have happened); this only decides the level, its
 * radius and its magnitude, from one number in [0, 1). The roll is keyed by the
 * season, so the same seed and season replay the same calamity.
 */
export function rollSeasonCalamity(input: {
  config: CalamityConfig;
  random: () => number;
  centre: { x: number; z: number };
  /** Body radius, so the rolled class's crater is sized for this world. */
  planetRadiusM: number;
}): SeasonCalamity {
  const levels = CALAMITY_THREATS.map((threat) => ({
    threat,
    spec: input.config.threats[threat],
  })).filter((entry) => entry.spec.weight > 0);
  if (levels.length === 0) {
    const spec = DEFAULT_THREATS.minor;
    return {
      threat: 'minor',
      centre: input.centre,
      radiusM: spec.radiusM,
      damage: spec.damage,
      crater: craterForThreat(spec, input.planetRadiusM),
    };
  }
  const total = levels.reduce((sum, entry) => sum + entry.spec.weight, 0);
  let roll = input.random() * total;
  for (const entry of levels) {
    roll -= entry.spec.weight;
    if (roll <= 0) {
      return {
        threat: entry.threat,
        centre: input.centre,
        radiusM: entry.spec.radiusM,
        damage: entry.spec.damage,
        crater: craterForThreat(entry.spec, input.planetRadiusM),
      };
    }
  }
  const last = levels[levels.length - 1] as { threat: CalamityThreat; spec: CalamityThreatSpec };
  return {
    threat: last.threat,
    centre: input.centre,
    radiusM: last.spec.radiusM,
    damage: last.spec.damage,
    crater: craterForThreat(last.spec, input.planetRadiusM),
  };
}

/**
 * How much of the event a point felt, 0..1.
 *
 * Linear falloff to the rim: a plant at the centre is fully exposed, one at the
 * radius is untouched. Below the configured floor the exposure is rounded to
 * nothing, so a distant graze is not a wound.
 */
export function calamityExposure(
  event: SeasonCalamity,
  x: number,
  z: number,
  minExposure = 0,
): number {
  const distance = Math.hypot(x - event.centre.x, z - event.centre.z);
  if (!Number.isFinite(distance) || distance >= event.radiusM) return 0;
  const exposure = 1 - distance / event.radiusM;
  return exposure >= minExposure ? exposure : 0;
}

/**
 * The biomass one plant loses to the event.
 *
 * Capped by the plant's own biomass share, because the season-end calamity is
 * meant to be survived: a one-biomass seed under a catastrophic roll would
 * otherwise die every time the calendar turned, and a plant that cannot reach a
 * second season cannot grow a second ring.
 */
export function calamityDamageAt(
  event: SeasonCalamity,
  config: CalamityConfig,
  plant: { x: number; z: number; biomass: number },
): number {
  const exposure = calamityExposure(event, plant.x, plant.z, config.minExposure);
  if (exposure <= 0) return 0;
  const raw = event.damage * exposure;
  const cap = Math.max(0, plant.biomass) * config.maxBiomassShare;
  return Math.min(raw, cap);
}
