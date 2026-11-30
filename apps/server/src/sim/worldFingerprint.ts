/**
 * A stable fingerprint of what the simulation decided.
 *
 * Ids are deliberately not part of it. Plant ids are random UUIDs and node ids
 * come from a process-wide counter, so a fingerprint built from them would differ
 * between two runs of the same seed and prove nothing. Structure is identified by
 * where it is and what it is instead: a node's type, its position and its mass.
 *
 * Positions are rounded to six decimals. Every arithmetic operation in the
 * simulation is IEEE double, so the same engine gives the same bits; the rounding
 * is there so a trig or power call that differs in the last place between engine
 * builds cannot fail an otherwise identical replay, and so a stored hash stays
 * readable in a diff.
 */
import type { Plant } from '@plant-legacy/shared/growth';

const DECIMALS = 6;
const SCALE = 10 ** DECIMALS;

/** Six-decimal rounding that never produces `-0`. */
export function stableNumber(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round(value * SCALE) / SCALE;
  return rounded === 0 ? 0 : rounded;
}

/** One plant: its shape and its stores, with no ids in the text. */
export function plantFingerprint(plant: Plant): string {
  const nodes = Array.from(plant.nodes.values(), (node) =>
    [
      node.type,
      stableNumber(node.x),
      stableNumber(node.y),
      stableNumber(node.z),
      stableNumber(node.biomass ?? 0),
      stableNumber(node.growthProgress ?? 0),
    ].join(','),
  ).sort();

  const mutations = (plant.mutations ?? [])
    .map((mutation) => `${mutation.id}:${mutation.level ?? 1}`)
    .sort();

  return [
    stableNumber(plant.totalBiomass),
    stableNumber(plant.totalEnergy ?? 0),
    stableNumber(plant.storedWater ?? 0),
    stableNumber(plant.storedMinerals ?? 0),
    mutations.join('+'),
    nodes.join('|'),
  ].join(';');
}

/**
 * Every plant in a world, in an order that does not depend on insertion history.
 *
 * Two worlds that grew the same plants still hold them in different map orders
 * when their owners joined in a different order, which is not a difference in the
 * world. Sorting the per-plant fingerprint removes that.
 */
export function worldFingerprint(plants: readonly Plant[]): string {
  return plants.map(plantFingerprint).sort().join('\n');
}
