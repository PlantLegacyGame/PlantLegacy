/**
 * The mutation state the HUD reads, and the one rule behind a shed control.
 *
 * T04's mutation list used to live on a bottom-left panel that was later retired
 * into the Inspect panel, and the panel - with the only `MUTATION_SHED` button in
 * the client - went with it while staying in the tree unmounted. So the server
 * charged upkeep for a mutation (E6: an unpaid bill stalls the plant) and nothing
 * on screen could stop it. The list lives in Inspect now; this module keeps the
 * wire payload to the fields the client reads and decides the shed control, so
 * that decision is testable without a browser.
 */

/**
 * The first wire version that carries both authoritative upkeep totals.
 *
 * v5 is the floor; the client no longer rebuilds either half from the rows.
 * The handshake already refuses a different version, so this constant exists to
 * make the contract explicit and to keep a future version from quietly
 * dropping one of the totals.
 */
export const MUTATION_BILL_PROTOCOL_FLOOR = 5;

/** The `MUTATION_STATE` fields the client reads. */
export interface MutationStateView {
  plantId?: string;
  mutations: Array<{
    id?: string;
    name: string;
    kind?: string;
    energyPerSecond: number;
    biomassPerSecond: number;
    /** T60: effect-key-derived tags, never a new effect. */
    effectTags?: string[];
    level?: number;
    maxLevel?: number;
    levelCostEnergy?: number;
    levelCostBiomass?: number;
    levelBlocked?: string;
  }>;
  /** Authoritative billed energy total, required since protocol v5. */
  totalUpkeepEnergyPerSecond: number;
  /** Authoritative billed biomass total, required since protocol v5. */
  totalUpkeepBiomassPerSecond: number;
  pressure?: Record<string, number>;
  shedCooldownRemainingS?: number;
  levelOffer?: {
    mutationId: string;
    level: number;
    targetLevel?: number;
    cards: Array<{
      id: string;
      label: string;
      step: number;
      preview?: {
        key: string;
        before: number;
        after: number;
        capped: boolean;
        upkeepBeforeEnergyPerSecond: number;
        upkeepAfterEnergyPerSecond: number;
        upkeepBeforeBiomassPerSecond: number;
        upkeepAfterBiomassPerSecond: number;
      };
    }>;
  } | null;
}

/**
 * The server's cooldown snapshot, counted down locally.
 *
 * `shedCooldownRemainingS` arrives with `MUTATION_STATE`, and the server sends
 * that only when the mutation set changes (a shed, a level, a growth). Held as a
 * snapshot, the number froze: the button stayed disabled after the cooldown had
 * run out, with the title still naming the seconds it started with. The weather
 * chip solves the same thing the same way - keep the arrival time and subtract.
 * The server still owns the refusal; this only keeps the control honest between
 * packets.
 */
export function cooldownRemainingS(snapshotS: number, elapsedS: number): number {
  if (!Number.isFinite(snapshotS) || snapshotS <= 0) return 0;
  if (!Number.isFinite(elapsedS) || elapsedS <= 0) return snapshotS;
  return Math.max(0, snapshotS - elapsedS);
}

export interface MutationShedControl {
  /** The id a click must send: the one the rule just validated. */
  id: string;
  disabled: boolean;
  title: string;
}

/**
 * The shed button for one held mutation, or `null` when there is nothing to name.
 *
 * A row with no id gets no button rather than a button that would send
 * `mutationId: undefined` and be refused. The cooldown is the server's, in
 * seconds: while it runs the button is drawn but cannot be pressed, and its
 * title says how long is left.
 */
export function mutationShedControl(
  mutationId: string | undefined,
  cooldownRemainingS: number,
): MutationShedControl | null {
  const id = mutationId?.trim() ?? '';
  if (id.length === 0) return null;
  const cooling = Number.isFinite(cooldownRemainingS) && cooldownRemainingS > 0;
  if (cooling) {
    return { id, disabled: true, title: `Cooling down ${Math.ceil(cooldownRemainingS)}s` };
  }
  return { id, disabled: false, title: 'Shed it: stop paying its upkeep' };
}
