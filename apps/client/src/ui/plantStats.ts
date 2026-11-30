/**
 * Shared plant statistics wording for the inspect panel and the death screen.
 * Pure data in, display strings out; no DOM.
 */

export interface PlantStatsSummary {
  /** Current structural health, 0..1; null when the server has not sent it. */
  healthFraction: number | null;
  biomass: number;
  /** Signed biomass change per second, or null before two samples. */
  biomassRatePerSecond: number | null;
  peakBiomass: number;
  energy: number;
  storedWater: number;
  waterCapacity: number;
  storedMinerals: number;
  mineralCapacity: number;
  nodeCount: number;
  peakNodeCount: number;
  mutationCount: number;
  mutationUpkeepPerSecond: number;
  mutationBiomassUpkeepPerSecond?: number;
  ageSeconds: number;
  dayNumber: number;
  clock: string;
}

export type StatRow = [label: string, value: string];

export interface MutationUpkeepTotals {
  energyPerSecond: number;
  biomassPerSecond: number;
}

/**
 * The server's billed totals win; row sums are only a fallback for a payload
 * that predates the authoritative biomass total.
 */
export function mutationUpkeepTotals(
  view: Pick<PlantStatsSummary, 'mutationUpkeepPerSecond' | 'mutationBiomassUpkeepPerSecond'>,
  rows: readonly { biomassPerSecond?: number }[] = [],
): MutationUpkeepTotals {
  return {
    energyPerSecond: view.mutationUpkeepPerSecond,
    biomassPerSecond:
      view.mutationBiomassUpkeepPerSecond ??
      rows.reduce((sum, row) => sum + (row.biomassPerSecond ?? 0), 0),
  };
}

/** The Inspect panel's mutation summary, using the same authoritative totals. */
export function mutationSummaryLine(
  stats: Pick<
    PlantStatsSummary,
    'biomass' | 'mutationUpkeepPerSecond' | 'mutationBiomassUpkeepPerSecond'
  >,
  rows: readonly { biomassPerSecond?: number }[],
  shedCooldownS = 0,
): string {
  if (rows.length === 0) return 'None held';
  const totals = mutationUpkeepTotals(stats, rows);
  const share = stats.biomass > 0 ? (totals.biomassPerSecond / stats.biomass) * 100 : 0;
  return `${rows.length} held \u00B7 ${totals.energyPerSecond.toFixed(2)} E/s \u00B7 ${totals.biomassPerSecond.toFixed(2)} B/s \u00B7 ${share.toFixed(2)}% biomass/s${
    shedCooldownS > 0 ? ` \u00B7 shed cooldown ${Math.ceil(shedCooldownS)}s` : ''
  }`;
}

/** The HUD's one-line mutation bill, using the same authoritative totals. */
export function mutationUpkeepLine(
  view: Pick<
    PlantStatsSummary,
    'mutationCount' | 'mutationUpkeepPerSecond' | 'mutationBiomassUpkeepPerSecond'
  >,
): string {
  if (view.mutationCount <= 0) return '';
  const totals = mutationUpkeepTotals(view);
  return `${view.mutationCount} mutation${view.mutationCount === 1 ? '' : 's'} \u00B7 ${totals.energyPerSecond.toFixed(2)} E/s \u00B7 ${totals.biomassPerSecond.toFixed(2)} B/s`;
}

export function formatCount(value: number): string {
  return Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '0';
}

export function formatDecimal(value: number, digits = 1): string {
  return Number.isFinite(value) ? value.toFixed(digits) : '0';
}

/**
 * A per-second rate. One decimal was lying about mutation upkeep: a bill of
 * 0.04 B/s that really does kill a small plant over a few minutes printed as
 * "0.0 B/s", so the death screen blamed a cost it showed as nothing. Small
 * nonzero rates keep their significant digits.
 */
export function formatRate(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '0.0';
  return Math.abs(value) < 0.1 ? value.toFixed(3) : value.toFixed(1);
}

/** The same rows in the live inspect panel and on the death screen. */
export function plantStatRows(stats: PlantStatsSummary): StatRow[] {
  const mutationUpkeep = mutationUpkeepTotals(stats);
  return [
    [
      'Health',
      stats.healthFraction === null ? 'Unknown' : `${Math.round(stats.healthFraction * 100)}%`,
    ],
    ['Biomass', formatDecimal(stats.biomass)],
    [
      'Growth rate',
      stats.biomassRatePerSecond === null
        ? 'Unknown'
        : `${stats.biomassRatePerSecond >= 0 ? '+' : ''}${formatDecimal(stats.biomassRatePerSecond)}/s`,
    ],
    ['Peak biomass', formatDecimal(stats.peakBiomass)],
    ['Energy', formatDecimal(stats.energy)],
    ['Water', `${formatDecimal(stats.storedWater)} / ${formatDecimal(stats.waterCapacity, 0)}`],
    [
      'Minerals',
      `${formatDecimal(stats.storedMinerals)} / ${formatDecimal(stats.mineralCapacity, 0)}`,
    ],
    ['Growth nodes', formatCount(stats.nodeCount)],
    ['Peak nodes', formatCount(stats.peakNodeCount)],
    ['Mutations', formatCount(stats.mutationCount)],
    [
      'Mutation upkeep',
      `${formatRate(mutationUpkeep.energyPerSecond)} E/s \u00B7 ${formatRate(mutationUpkeep.biomassPerSecond)} B/s`,
    ],
    ['Age', formatAge(stats.ageSeconds)],
    ['Game day', `${formatCount(stats.dayNumber)} \u00B7 ${stats.clock}`],
  ];
}

export function formatAge(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m ${String(rest).padStart(2, '0')}s`;
  return `${rest}s`;
}

/** What an item's Use button promises, from the server's own definition. */
export interface ItemUseSummary {
  kind: 'resources' | 'unavailable';
  water?: number;
  minerals?: number;
  energy?: number;
  reason?: string;
}

/**
 * One line saying exactly what pressing Use does, in the item's own numbers.
 *
 * The panel used to show a bare Use button and nothing else, and the config
 * descriptions only said things like "boost soil minerals". A player could not
 * tell 50 from 500, or that a gene booster does nothing at all yet.
 */
export function describeItemUse(use: ItemUseSummary | undefined): string {
  if (!use) return 'Use: waiting for the server';
  if (use.kind === 'unavailable') {
    return use.reason ? `Cannot be used: ${use.reason}` : 'Cannot be used yet';
  }
  const parts: string[] = [];
  if ((use.water ?? 0) > 0) parts.push(`+${use.water} water`);
  if ((use.minerals ?? 0) > 0) parts.push(`+${use.minerals} minerals`);
  if ((use.energy ?? 0) > 0) parts.push(`+${use.energy} energy`);
  return parts.length > 0 ? `Use: ${parts.join(', ')}` : 'Use: no effect';
}

/** `starter_dung` -> `Starter Dung`; ids are server data and stay intact. */
export function prettyItemId(itemId: string): string {
  if (!itemId) return 'Empty';
  return itemId
    .split(/[_-]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}
