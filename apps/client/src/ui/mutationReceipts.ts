import { type LegibilityConfig, upkeepBand } from '@plant-legacy/shared/legibility';
import { addedMutations, type MutationBaseline, mutationReceiptLine } from './legibility.ts';
import type { MutationStateView } from './mutationState.ts';
import type { UIShell } from './UIShell.ts';

export type ReceiptShell = Pick<UIShell, 'announceToast'>;

/**
 * Move the mutation baseline forward and announce every newly added mutation.
 *
 * The baseline moves even when receipts are disabled or the shell is absent, so
 * turning receipts back on cannot replay mutations the player already has.
 */
export function trackMutationAcquisitions(
  shell: ReceiptShell | null,
  previous: MutationBaseline | null,
  next: { plantId?: string; mutations: MutationStateView['mutations'] },
  config: LegibilityConfig,
): MutationBaseline {
  const added = addedMutations(previous, next);
  if (shell && config.acquisitionReceiptEnabled) {
    for (const id of added) {
      const mutation = next.mutations.find((entry) => entry.id === id);
      if (!mutation) continue;
      shell.announceToast({
        message: mutationReceiptLine(
          {
            name: mutation.name,
            level: mutation.level,
            maxLevel: mutation.maxLevel,
            traitTags: mutation.effectTags,
            upkeepBand: upkeepBand(mutation.energyPerSecond ?? 0, config),
            energyPerSecond: mutation.energyPerSecond,
            biomassPerSecond: mutation.biomassPerSecond,
          },
          config,
        ),
        kind: 'info',
        durationMs: config.acquisitionReceiptMs,
      });
    }
  }
  return {
    plantId: next.plantId,
    ids: next.mutations.flatMap((mutation) => (mutation.id ? [mutation.id] : [])),
  };
}
