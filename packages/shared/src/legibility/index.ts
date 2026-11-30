/**
 * T60: qualitative legibility over the existing mutation set.
 *
 * This module is presentation vocabulary only. It does not acquire, price or
 * shed a mutation, and it does not change a growth rule. The classifier turns
 * the readings the client already has into one state and a short cause list;
 * the latches are what keep a boundary from flickering.
 */

export * from './mutationBill.ts';

export type ConditionAxis = 'water' | 'light' | 'minerals' | 'health';

export type ConditionState = 'thriving' | 'holding' | 'strained' | 'wilting';

export type UpkeepBand = 'light' | 'steady' | 'heavy';

export type EnvelopeWidth = 'narrow' | 'medium' | 'wide';

/** One sample of the four axes the state is allowed to describe. */
export interface ConditionReading {
  /** Stored water divided by water capacity. */
  waterFraction: number;
  /** Stored minerals divided by mineral capacity. */
  mineralFraction: number;
  /** Tile light, in the same 0..100 units the HUD already shows. */
  light: number;
  /** Structural health, 0..1. */
  healthFraction: number;
}

/** Per-axis hysteresis latches, carried from one sample to the next. */
export interface ConditionLatch {
  water: boolean;
  light: boolean;
  minerals: boolean;
  health: boolean;
}

/**
 * The thresholds and display bands this task owns.
 *
 * Recovery is always above stress, and the validator below is what keeps a
 * config from shipping a latch that can never clear.
 */
export interface LegibilityConfig {
  waterStressFraction: number;
  waterRecoverFraction: number;
  mineralStressFraction: number;
  mineralRecoverFraction: number;
  lightStress: number;
  lightRecover: number;
  healthWiltFraction: number;
  healthRecoverFraction: number;
  causeLimit: number;
  traitTagLimit: number;
  upkeepLightMaxEnergyPerS: number;
  upkeepHeavyMinEnergyPerS: number;
  envelopeNarrowMaxSpanDeg: number;
  envelopeWideMinSpanDeg: number;
  acquisitionReceiptEnabled: boolean;
  acquisitionReceiptMs: number;
  acquisitionReceiptTraitLimit: number;
  acquisitionReceiptUpkeepDecimals: number;
  cardPreviewDecimals: number;
  cardPreviewUpkeepDecimals: number;
}

/** Fallbacks only: the shipped values live in `config/genetic_legibility.json`. */
export const DEFAULT_LEGIBILITY_CONFIG: LegibilityConfig = {
  waterStressFraction: 0.25,
  waterRecoverFraction: 0.35,
  mineralStressFraction: 0.2,
  mineralRecoverFraction: 0.3,
  lightStress: 30,
  lightRecover: 40,
  healthWiltFraction: 0.35,
  healthRecoverFraction: 0.45,
  causeLimit: 2,
  traitTagLimit: 3,
  upkeepLightMaxEnergyPerS: 0.05,
  upkeepHeavyMinEnergyPerS: 0.15,
  envelopeNarrowMaxSpanDeg: 45,
  envelopeWideMinSpanDeg: 100,
  acquisitionReceiptEnabled: true,
  acquisitionReceiptMs: 4500,
  acquisitionReceiptTraitLimit: 3,
  acquisitionReceiptUpkeepDecimals: 2,
  cardPreviewDecimals: 2,
  cardPreviewUpkeepDecimals: 3,
};

export interface ConditionResult {
  state: ConditionState;
  /** Only the axes below recovery, in water, light, minerals, health order. */
  causes: ConditionAxis[];
  /** Carry this into the next sample. */
  latch: ConditionLatch;
}

function finite(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function latched(value: number, stress: number, recover: number, previous: boolean): boolean {
  return previous ? value < recover : value < stress;
}

/**
 * One display sample, with hysteresis carried in `previous`.
 *
 * The nine boundary cases in DESIGN T60 are the intended reading:
 * - a value between stress and recovery is `holding` if it was never stressed;
 * - the same value stays `strained` after a stress until it reaches recovery;
 * - health below wilt is `wilting` and outranks any resource shortage.
 */
export function classifyCondition(
  reading: ConditionReading,
  previous: ConditionLatch | undefined,
  config: LegibilityConfig = DEFAULT_LEGIBILITY_CONFIG,
): ConditionResult {
  const water = finite(reading.waterFraction, 0);
  const minerals = finite(reading.mineralFraction, 0);
  const light = finite(reading.light, 0);
  const health = finite(reading.healthFraction, 0);
  const was = previous ?? { water: false, light: false, minerals: false, health: false };

  const latch: ConditionLatch = {
    water: latched(water, config.waterStressFraction, config.waterRecoverFraction, was.water),
    light: latched(light, config.lightStress, config.lightRecover, was.light),
    minerals: latched(
      minerals,
      config.mineralStressFraction,
      config.mineralRecoverFraction,
      was.minerals,
    ),
    health: latched(health, config.healthWiltFraction, config.healthRecoverFraction, was.health),
  };

  const causes: ConditionAxis[] = [];
  if (water < config.waterRecoverFraction) causes.push('water');
  if (light < config.lightRecover) causes.push('light');
  if (minerals < config.mineralRecoverFraction) causes.push('minerals');
  if (health < config.healthRecoverFraction) causes.push('health');
  const limited = causes.slice(0, Math.max(0, Math.floor(config.causeLimit)));

  let state: ConditionState;
  if (latch.health) state = 'wilting';
  else if (latch.water || latch.light || latch.minerals) state = 'strained';
  else if (causes.length > 0) state = 'holding';
  else state = 'thriving';

  return { state, causes: limited, latch: { ...latch } };
}

/** A mutation's band, read from its already-billed energy per second. */
export function upkeepBand(
  billedEnergyPerSecond: number,
  config: LegibilityConfig = DEFAULT_LEGIBILITY_CONFIG,
): UpkeepBand {
  const energy = finite(billedEnergyPerSecond, 0);
  if (energy <= config.upkeepLightMaxEnergyPerS) return 'light';
  if (energy >= config.upkeepHeavyMinEnergyPerS) return 'heavy';
  return 'steady';
}

/** The qualitative width of an allowed arc, from its span in degrees. */
export function envelopeWidth(
  spanDeg: number,
  config: LegibilityConfig = DEFAULT_LEGIBILITY_CONFIG,
): EnvelopeWidth {
  const span = finite(spanDeg, 0);
  if (span <= config.envelopeNarrowMaxSpanDeg) return 'narrow';
  if (span >= config.envelopeWideMinSpanDeg) return 'wide';
  return 'medium';
}

/**
 * Checks the pairs that make the latches and bands meaningful.
 *
 * The generic config validator checks that each default sits in its own range;
 * it cannot know that a recovery threshold must clear a stress threshold. This
 * is the cross-field rule, kept pure so the client loader can fail closed to
 * defaults and the test can pin it.
 */
export function validateLegibilityConfig(config: LegibilityConfig): string[] {
  const issues: string[] = [];
  const requireAbove = (name: string, recover: number, stress: number): void => {
    if (!(recover > stress)) {
      issues.push(`${name}: recovery (${recover}) must be above stress (${stress})`);
    }
  };
  requireAbove('water', config.waterRecoverFraction, config.waterStressFraction);
  requireAbove('minerals', config.mineralRecoverFraction, config.mineralStressFraction);
  requireAbove('light', config.lightRecover, config.lightStress);
  requireAbove('health', config.healthRecoverFraction, config.healthWiltFraction);
  if (!(config.upkeepHeavyMinEnergyPerS > config.upkeepLightMaxEnergyPerS)) {
    issues.push('upkeep: heavy edge must be above light edge');
  }
  if (!(config.envelopeWideMinSpanDeg > config.envelopeNarrowMaxSpanDeg)) {
    issues.push('envelope: wide edge must be above narrow edge');
  }
  const integerInRange = (name: string, value: number, min: number, max: number): void => {
    if (!Number.isInteger(value) || value < min || value > max) {
      issues.push(`${name}: must be an integer in ${min}..${max}`);
    }
  };
  integerInRange('acquisition receipt: duration', config.acquisitionReceiptMs, 1000, 10000);
  integerInRange('acquisition receipt: trait limit', config.acquisitionReceiptTraitLimit, 0, 6);
  integerInRange(
    'acquisition receipt: upkeep decimals',
    config.acquisitionReceiptUpkeepDecimals,
    0,
    3,
  );
  integerInRange('card preview: decimals', config.cardPreviewDecimals, 0, 3);
  integerInRange('card preview: upkeep decimals', config.cardPreviewUpkeepDecimals, 0, 3);
  return issues;
}
