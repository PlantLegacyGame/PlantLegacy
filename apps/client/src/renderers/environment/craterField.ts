/**
 * The craters the client keeps (D2).
 *
 * A season-end impact arrives as a `TERRAIN_EDITS` record of kind `crater`. It is
 * not a Root Sight air bubble — the rim is hundreds of metres wide and the bowl
 * is soil, not a void — so the record is kept here and handed to the one surface
 * function (`terrain/deformedSurface.ts`), which lowers the play disc, the
 * collider and every ground query.
 */

export interface CraterRecord {
  /** Edit id, so a re-sent edit replaces its own bowl instead of adding one. */
  id: number;
  /** Pole-local centre, metres. */
  x: number;
  z: number;
  rimDiameterM: number;
  depthM: number;
}

/** How many records the client keeps; older craters stop lowering the ground. */
export const MAX_DRAWN_CRATERS = 8;

/**
 * Add a crater, newest last. A record that is not a crater (zero or negative rim
 * or depth) leaves the list untouched, and the list is bounded so a long session
 * cannot grow the shader's work without limit.
 */
export function addCrater(
  craters: readonly CraterRecord[],
  record: CraterRecord,
): readonly CraterRecord[] {
  if (!(record.rimDiameterM > 0) || !(record.depthM > 0)) return craters;
  const kept = craters.filter((crater) => crater.id !== record.id);
  kept.push(record);
  return kept.slice(-MAX_DRAWN_CRATERS);
}

/** Whether a pole-local ground point is inside any drawn rim. */
export function isUnderCrater(craters: readonly CraterRecord[], x: number, z: number): boolean {
  return craters.some((crater) => Math.hypot(x - crater.x, z - crater.z) < crater.rimDiameterM / 2);
}
