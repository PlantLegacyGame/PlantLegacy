/**
 * Where the ground cover stands, decided without a renderer.
 *
 * The cover is visual only: this module places blades and nothing else. It
 * rejects water, the Root Sight opening, steep ground and the frame budget's
 * cap, so the mesh builder can stay a thin instancing layer.
 *
 * Placement is world-anchored on a cell grid. The grid is re-hashed when the
 * player walks `ground_cover_rebuild_m`, rather than sliding with the camera;
 * each cell keeps its own smear of blades across rebuilds.
 */
import { CAVITY_CUT_OVERREACH } from './cavity/profile.ts';

export interface GroundCoverSpot {
  x: number;
  y: number;
  z: number;
  heightM: number;
  /** 0 = shade, 1 = lit; the mesh maps this through the foliage palette. */
  tint: number;
  /** Per-blade wind phase, radians. */
  phase: number;
}

export interface GroundCoverPlacementOptions {
  /** Hard cap on returned spots. */
  maxInstances: number;
  /** Share of the full cover budget this tier may draw, 0..1. */
  density: number;
  radiusM: number;
  cellSizeM: number;
  heightM: number;
  heightVariation: number;
  slopeLimitRad: number;
  waterMarginM: number;
  /** World-space centre: the player's feet, not the camera. */
  centerX: number;
  centerZ: number;
  groundYAt(x: number, z: number): number;
  slopeAt(x: number, z: number): number;
  waterDepthAt(x: number, z: number): number;
  /** Sea surface height at this column, or null/NaN when there is no sea. */
  seaSurfaceYAt?(x: number, z: number): number | null;
  cavityOpen: boolean;
  cavityCenterX: number;
  cavityCenterZ: number;
  cavityRadiusM: number;
}

/** Deterministic [0,1) from a grid cell and a salt. */
export function groundCoverHash(cellX: number, cellZ: number, salt: number): number {
  let h = Math.imul(cellX | 0, 374761393) + Math.imul(cellZ | 0, 668265263);
  h = Math.imul(h ^ (salt | 0), 1274126177);
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Is this point inside the hole Root Sight has opened?
 *
 * The soil cut is a plan circle at the aperture, widened by the same overreach
 * the cavity shell uses so a blade cannot stand in the lip's last centimetres.
 */
export function insideRootSightCavity(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  radiusM: number,
): boolean {
  if (!(radiusM > 0)) return false;
  const radius = radiusM * CAVITY_CUT_OVERREACH;
  return Math.hypot(x - centerX, z - centerZ) < radius;
}

/**
 * The world grid cell size that keeps the expected blade count inside budget.
 *
 * A cell may grow one or two blades, so the expected count per cell is
 * `density + density²`. The requested cell is a floor: a stricter budget widens
 * it rather than cropping the field into a wedge.
 */
export function budgetedCellSize(
  radiusM: number,
  density: number,
  cellSizeM: number,
  maxInstances: number,
): number {
  if (!(maxInstances > 0) || !(radiusM > 0)) return Math.max(0.1, cellSizeM);
  const d = Math.max(0, Math.min(1, density));
  const expectedPerCell = d + d * d;
  if (expectedPerCell <= 0) return Math.max(0.1, cellSizeM);
  const areaM2 = Math.PI * radiusM * radiusM;
  // 80% of the cap, not 100%: the count is random, and a field that expects to
  // exactly fill its budget can hit the cap before it has walked the whole
  // circle, leaving a wedge of bare ground on the far side.
  const budgetCell = Math.sqrt((areaM2 * expectedPerCell) / (maxInstances * 0.8));
  return Math.max(0.1, cellSizeM, budgetCell);
}

export function placeGroundCover(options: GroundCoverPlacementOptions): GroundCoverSpot[] {
  const density = Math.max(0, Math.min(1, options.density));
  const maxInstances = Math.max(0, Math.floor(options.maxInstances));
  if (!(density > 0) || maxInstances === 0) return [];

  const radiusM = Math.max(0.01, options.radiusM);
  const cellM = budgetedCellSize(radiusM, density, Math.max(0.1, options.cellSizeM), maxInstances);
  const baseCellX = Math.floor(options.centerX / cellM);
  const baseCellZ = Math.floor(options.centerZ / cellM);
  const reach = Math.ceil(radiusM / cellM) + 1;
  const spots: GroundCoverSpot[] = [];

  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const cellX = baseCellX + dx;
      const cellZ = baseCellZ + dz;
      const first = groundCoverHash(cellX, cellZ, 11);
      if (first >= density) continue;

      const blades = groundCoverHash(cellX, cellZ, 29) < density ? 2 : 1;
      for (let blade = 0; blade < blades; blade += 1) {
        const salt = blade === 0 ? 41 : 73;
        const x = (cellX + 0.15 + groundCoverHash(cellX, cellZ, salt) * 0.7) * cellM;
        const z = (cellZ + 0.15 + groundCoverHash(cellX, cellZ, salt + 1) * 0.7) * cellM;
        if (Math.hypot(x - options.centerX, z - options.centerZ) > radiusM) continue;

        if (
          options.cavityOpen &&
          insideRootSightCavity(
            x,
            z,
            options.cavityCenterX,
            options.cavityCenterZ,
            options.cavityRadiusM,
          )
        ) {
          continue;
        }

        const waterDepth = options.waterDepthAt(x, z);
        if (!Number.isFinite(waterDepth) || waterDepth > 0.001) continue;
        const groundY = options.groundYAt(x, z);
        if (!Number.isFinite(groundY)) continue;
        const seaY = options.seaSurfaceYAt?.(x, z);
        if (typeof seaY === 'number' && Number.isFinite(seaY)) {
          if (groundY <= seaY + Math.max(0, options.waterMarginM)) continue;
        }
        if (!(options.slopeAt(x, z) <= options.slopeLimitRad)) continue;

        const heightNoise = groundCoverHash(cellX, cellZ, salt + 2);
        const heightM = Math.max(
          0.02,
          options.heightM *
            (1 + (heightNoise - 0.5) * 2 * Math.max(0, Math.min(1, options.heightVariation))),
        );
        spots.push({
          x,
          y: groundY,
          z,
          heightM,
          tint: groundCoverHash(cellX, cellZ, salt + 3),
          phase: groundCoverHash(cellX, cellZ, salt + 4) * Math.PI * 2,
        });
        if (spots.length >= maxInstances) return spots;
      }
    }
  }

  return spots;
}
