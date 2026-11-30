/**
 * T60: the words the Inspect panel uses for the pure legibility model.
 *
 * Labels are client copy; the classifier and the effect tags live in shared and
 * server code so there is no second rule set here.
 */
import {
  type ConditionAxis,
  type ConditionState,
  type LegibilityConfig,
  type UpkeepBand,
  upkeepBand,
} from '@plant-legacy/shared/legibility';
import { refusalCopy } from './refusalCopy.ts';

const CONDITION_LABELS: Record<ConditionState, string> = {
  thriving: 'Thriving',
  holding: 'Holding',
  strained: 'Strained',
  wilting: 'Wilting',
};

const CAUSE_LABELS: Record<ConditionAxis, string> = {
  water: 'dry soil',
  light: 'low light',
  minerals: 'mineral shortage',
  health: 'tissue damage',
};

const EFFECT_TAG_LABELS: Record<string, string> = {
  photosynthesis: 'photosynthesis',
  metabolism: 'metabolism',
  growth_cost: 'construction cost',
  growth_speed: 'growth speed',
  reroot: 'reroot speed',
  size: 'canopy size',
  root_size: 'root size',
  water_storage: 'water storage',
  mineral_storage: 'mineral storage',
  bloom: 'bloom',
  leaf_size: 'leaf size',
  seed_size: 'seed size',
  new_growth: 'new growth',
  shape: 'growth shape',
  resource_sharing: 'stored-resource sharing',
};

const CARD_EFFECT_LABELS: Record<string, string> = {
  photosynthesisMultiplier: 'Photosynthesis',
  energyUpkeepMultiplier: 'Metabolism',
  growthCostMultiplier: 'Construction cost',
  rerootSpeedMultiplier: 'Reroot speed',
  growthSpeedMultiplier: 'Growth speed',
  sizeMultiplier: 'Canopy size',
  rootSizeMultiplier: 'Root size',
  leafScaleMultiplier: 'Leaf size',
  seedScaleMultiplier: 'Seed size',
  waterCapacityMultiplier: 'Water storage',
  mineralCapacityMultiplier: 'Mineral storage',
};

export function conditionStateLabel(state: ConditionState): string {
  return CONDITION_LABELS[state] ?? state;
}

export function conditionCauseLabel(axis: ConditionAxis): string {
  return CAUSE_LABELS[axis] ?? axis;
}

/** One line for the Inspect condition badge. */
export function conditionSummary(state: ConditionState, causes: readonly ConditionAxis[]): string {
  const label = conditionStateLabel(state);
  const named = causes.map(conditionCauseLabel);
  return named.length > 0 ? `${label} \u00B7 ${named.join(' \u00B7 ')}` : label;
}

/** Display copies of effect-tag ids, capped by the config's trait_tag_limit. */
export function traitLabels(tags: readonly string[] | undefined, limit: number): string[] {
  const max = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0;
  if (max === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags ?? []) {
    const label = EFFECT_TAG_LABELS[tag] ?? tag.replace(/_/g, ' ');
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
    if (out.length >= max) break;
  }
  return out;
}

export function upkeepBandLabel(band: UpkeepBand | undefined): string {
  if (band === 'light') return 'light upkeep';
  if (band === 'heavy') return 'heavy upkeep';
  return 'steady upkeep';
}

/** The parts of a held mutation the Inspect row reads. */
export interface InspectMutationRowInput {
  name: string;
  kind?: string;
  level?: number;
  maxLevel?: number;
  traitTags?: readonly string[];
  upkeepBand?: UpkeepBand;
  energyPerSecond?: number;
  biomassPerSecond?: number;
  levelBlocked?: string;
}

export interface InspectMutationRow {
  name: string;
  /** Kind and level, the first line the row shows. */
  kindLine: string;
  bandLine: string;
  traitLine: string;
  /** The exact bill, kept for the row title and the small secondary line. */
  rawLine: string;
  /** Empty when a level is available. */
  blockedLine: string;
  /** This row's share of the plant's total mutation upkeep, 0..1. */
  upkeepShare: number;
}

/**
 * One held mutation, in the order Inspect reads it.
 *
 * The row is built only from what the server sent. There is deliberately no
 * mutation-id branch here: a new definition gets a row from its kind, level,
 * effect tags and bill without the client learning its name.
 */
export function inspectMutationRow(
  mutation: InspectMutationRowInput,
  totalUpkeep: number,
): InspectMutationRow {
  const energy = mutation.energyPerSecond ?? 0;
  const biomass = mutation.biomassPerSecond ?? 0;
  const level = mutation.level ?? 1;
  const maxLevel = mutation.maxLevel ?? 1;
  return {
    name: mutation.name,
    kindLine: `${mutation.kind ?? 'mutation'} \u00B7 Level ${level}/${maxLevel}`,
    bandLine: upkeepBandLabel(mutation.upkeepBand),
    traitLine: (mutation.traitTags ?? []).join(' \u00B7 '),
    rawLine: `${biomass.toFixed(3)} B/s \u00B7 ${energy.toFixed(3)} E/s`,
    blockedLine: mutation.levelBlocked ? refusalCopy(mutation.levelBlocked) : '',
    upkeepShare: totalUpkeep > 0 ? (energy + biomass) / totalUpkeep : 0,
  };
}

export interface MutationReceiptInput {
  name: string;
  level?: number;
  maxLevel?: number;
  traitTags?: readonly string[];
  upkeepBand?: UpkeepBand;
  energyPerSecond?: number;
  biomassPerSecond?: number;
}

/** One quiet line for a mutation that has just joined the set. */
export function mutationReceiptLine(
  mutation: MutationReceiptInput,
  config: LegibilityConfig,
): string {
  const level = mutation.level ?? 1;
  const maxLevel = mutation.maxLevel ?? 1;
  const traits = traitLabels(mutation.traitTags, config.acquisitionReceiptTraitLimit);
  const decimals = config.acquisitionReceiptUpkeepDecimals;
  const energy = Number.isFinite(mutation.energyPerSecond)
    ? (mutation.energyPerSecond as number)
    : 0;
  const biomass = Number.isFinite(mutation.biomassPerSecond)
    ? (mutation.biomassPerSecond as number)
    : 0;
  return [
    `Mutation acquired: ${mutation.name}`,
    maxLevel > 1 ? `level ${level}/${maxLevel}` : '',
    traits.join(' \u00B7 '),
    `${upkeepBandLabel(mutation.upkeepBand)} ${energy.toFixed(decimals)} E/s \u00B7 ${biomass.toFixed(decimals)} B/s`,
  ]
    .filter(Boolean)
    .join(' \u00B7 ');
}

export interface MutationBaseline {
  plantId?: string;
  ids: readonly string[];
}

/** Ids that appeared since the previous state packet; never a first-state read. */
export function addedMutations(
  previous: MutationBaseline | null,
  next: { plantId?: string; mutations: readonly { id?: string }[] },
): string[] {
  if (!previous || previous.plantId !== next.plantId) return [];
  const known = new Set(previous.ids);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const mutation of next.mutations) {
    const id = mutation.id;
    if (!id || known.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export interface MutationCardPreviewInput {
  key: string;
  before: number;
  after: number;
  capped: boolean;
  upkeepBeforeEnergyPerSecond: number;
  upkeepAfterEnergyPerSecond: number;
  upkeepBeforeBiomassPerSecond: number;
  upkeepAfterBiomassPerSecond: number;
}

export interface MutationCardPreviewLines {
  effectLine: string;
  upkeepLine: string;
  disabled: boolean;
  title: string;
}

/** Facts for one level-up card, with no advice about which card to take. */
export function cardPreviewLines(
  preview: MutationCardPreviewInput,
  config: LegibilityConfig,
): MutationCardPreviewLines {
  const effect = (CARD_EFFECT_LABELS[preview.key] ?? preview.key.replace(/([A-Z])/g, ' $1')).trim();
  const effectLine = `${effect} ${preview.before.toFixed(config.cardPreviewDecimals)}\u00D7 \u2192 ${preview.after.toFixed(config.cardPreviewDecimals)}\u00D7${preview.capped ? ' \u00B7 at cap' : ''}`;
  const upkeepDecimals = config.cardPreviewUpkeepDecimals;
  const beforeBand = upkeepBand(preview.upkeepBeforeEnergyPerSecond, config);
  const afterBand = upkeepBand(preview.upkeepAfterEnergyPerSecond, config);
  const band = beforeBand === afterBand ? beforeBand : `${beforeBand} \u2192 ${afterBand}`;
  const upkeepLine = `Mutation upkeep ${preview.upkeepBeforeEnergyPerSecond.toFixed(upkeepDecimals)} \u2192 ${preview.upkeepAfterEnergyPerSecond.toFixed(upkeepDecimals)} E/s \u00B7 ${preview.upkeepBeforeBiomassPerSecond.toFixed(upkeepDecimals)} \u2192 ${preview.upkeepAfterBiomassPerSecond.toFixed(upkeepDecimals)} B/s \u00B7 ${band}`;
  return {
    effectLine,
    upkeepLine,
    disabled: preview.capped,
    title: preview.capped ? "At the body's size ceiling" : '',
  };
}
