/**
 * The mutation bill, as one shape.
 *
 * The server bills each held mutation, sums the rows for `MUTATION_STATE`, and
 * the client draws both the rows and the total. They used to be two independent
 * sums in two languages; a rounding difference, a missing row or a total that
 * was never updated left the panel saying one number and the HUD another. This
 * is the one row shape, the one sum, and the one drift check.
 */

export interface MutationBill {
  energyPerSecond: number;
  biomassPerSecond: number;
}

/** A row only has to carry the two bill fields; display fields are ignored. */
export interface MutationBillRow {
  energyPerSecond?: number;
  biomassPerSecond?: number;
}

/** Floating-point smoke, not a tuning value: a real drift is far larger. */
export const MUTATION_BILL_TOLERANCE = 1e-6;

function finite(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** The row sum the server and the client both mean by "the bill". */
export function sumMutationBill(rows: readonly MutationBillRow[]): MutationBill {
  let energyPerSecond = 0;
  let biomassPerSecond = 0;
  for (const row of rows) {
    energyPerSecond += finite(row.energyPerSecond);
    biomassPerSecond += finite(row.biomassPerSecond);
  }
  return { energyPerSecond, biomassPerSecond };
}

export interface MutationBillDrift {
  /** Signed difference: authoritative total minus the row sum. */
  energyPerSecond: number;
  biomassPerSecond: number;
}

/**
 * How far the authoritative total is from the rows it claims to bill.
 *
 * `null` means they agree within `tolerance`. A drift is a contract failure,
 * not a display choice: the caller should report it rather than silently draw
 * the total over rows that say something else.
 */
export function mutationBillDrift(
  total: MutationBill,
  rows: readonly MutationBillRow[],
  tolerance = MUTATION_BILL_TOLERANCE,
): MutationBillDrift | null {
  const summed = sumMutationBill(rows);
  const energyPerSecond = finite(total.energyPerSecond) - summed.energyPerSecond;
  const biomassPerSecond = finite(total.biomassPerSecond) - summed.biomassPerSecond;
  const limit = Math.max(0, tolerance);
  if (Math.abs(energyPerSecond) <= limit && Math.abs(biomassPerSecond) <= limit) return null;
  return { energyPerSecond, biomassPerSecond };
}
