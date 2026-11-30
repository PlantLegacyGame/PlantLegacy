/**
 * The client's one ground surface, base field plus what has been done to it.
 *
 * Before this, the drawn disc, the physics heightfield and every ground query
 * each sampled `planetTerrainY` directly: the server could carve a crater and the
 * client would still stand, place drops and aim the camera on the old ground. The
 * bowl mesh and the shader discard were a second representation that agreed with
 * none of them.
 *
 * This module is the seam: crater records in, one drop out. The disc's
 * `heightOffsetAt`, the collider's heights and every ground query all come
 * through `craterDropAt`, so they cannot describe different ground.
 */
import { craterHeightAt } from '@plant-legacy/shared/damage';
import type { CraterRecord } from '../renderers/environment/craterField.ts';

/**
 * How far the surface has been lowered at a pole-local point, metres.
 *
 * Every crater is applied and the total is stopped at the crust floor, which is
 * what the server's carve does per cell. Two overlapping craters cannot dig
 * through the body just because they overlap. This is the per-vertex path of the
 * disc rebuild and of every ground query, so it builds no intermediate array.
 */
export function craterDropAt(
  craters: readonly CraterRecord[],
  x: number,
  z: number,
  maxDepthM: number,
): number {
  let drop = 0;
  for (const crater of craters) {
    drop += Math.abs(craterHeightAt(crater, Math.hypot(x - crater.x, z - crater.z)));
  }
  return Math.min(Math.max(0, maxDepthM), drop);
}

/**
 * The world height of a server node.
 *
 * Node heights arrive in the fixed frame the simulation settles them in: when a
 * crater lowers the ground the server moves the plants standing on it down by
 * the same drop. Adding the drop here as well would sink them twice, so node
 * conversion takes the base field and leaves the deformation to the ground.
 */
export function nodeWorldY(baseY: number, nodeY: number): number {
  return baseY + nodeY;
}
