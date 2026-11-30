/**
 * Lakes, from the terrain's own closed basins.
 *
 * The river survey already runs a priority flood: a noise field is full of
 * hollows, and routing a river through one would end in the first puddle, so
 * every hollow is filled to the level it spills at. That filled surface is the
 * answer to a second question the survey never asked: where does water stand
 * when it is not raining? A cell whose filled height is above its ground is a
 * lake, and the difference is its depth.
 *
 * The result is a field, not a mesh. The standing-water renderer samples it
 * beside the rain it already solves, so a basin has a shore even when the
 * weather has been clear for an hour. Nothing here draws or simulates: it is a
 * deterministic query on the shared height function, and water still samples
 * the terrain rather than the terrain sampling water.
 */
import { priorityFlood } from './priorityFlood.ts';

export interface LakeFieldOptions {
  /** Half the side of the surveyed square, metres. */
  radiusM?: number;
  /** Survey grid step, metres. */
  cellM?: number;
  /** Shallowest basin kept, metres: a film is weather, not a lake. */
  minDepthM?: number;
  /** Deepest water retained, metres. Keeps a bad spill from becoming an ocean. */
  maxDepthM?: number;
}

const DEFAULT_LAKE_FIELD: Required<LakeFieldOptions> = {
  radiusM: 620,
  cellM: 4,
  minDepthM: 0.3,
  maxDepthM: 8,
};

export interface LakeField {
  /** Water depth at a world XZ, metres; 0 outside the survey or on dry ground. */
  depthAt(worldX: number, worldZ: number): number;
  /** Water surface height at a world XZ, or NaN where there is no water. */
  surfaceAt(worldX: number, worldZ: number): number;
}

const clampNumber = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * Survey the closed basins of `sampleHeight`.
 *
 * Priority-Flood raises every cell to the lowest ridge it can escape over, which
 * is exactly the level a lake would stand at. This is the same helper the river
 * uses for its drainage tree; here the filled surface is the lake itself.
 */
export function buildLakeField(
  sampleHeight: (x: number, z: number) => number,
  options: LakeFieldOptions = {},
): LakeField {
  const opts = { ...DEFAULT_LAKE_FIELD, ...options };
  const radiusM = Math.max(8, opts.radiusM);
  const cells = Math.max(8, Math.round((radiusM * 2) / Math.max(0.5, opts.cellM)));
  const cellM = (radiusM * 2) / cells;
  const origin = -radiusM;
  const count = cells * cells;

  const heights = new Float32Array(count);
  for (let z = 0; z < cells; z += 1) {
    const wz = origin + (z + 0.5) * cellM;
    for (let x = 0; x < cells; x += 1) {
      heights[z * cells + x] = sampleHeight(origin + (x + 0.5) * cellM, wz);
    }
  }

  const { filled } = priorityFlood(heights, cells, cells);
  const water = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const depth = clampNumber((filled[i] ?? 0) - (heights[i] ?? 0), 0, opts.maxDepthM);
    water[i] = depth > 1e-4 ? depth : 0;
  }

  // A basin is kept or dropped as a body, not cell by cell. Thresholding depth
  // per cell would leave a step at the shore; dropping a whole shallow pan just
  // leaves dry ground where the weather would have made a film anyway.
  const label = new Int32Array(count).fill(-1);
  const deepest: number[] = [];
  const queue = new Int32Array(count);
  for (let start = 0; start < count; start += 1) {
    if (label[start] >= 0 || (water[start] ?? 0) <= 0) continue;
    const id = deepest.length;
    let head = 0;
    let tail = 0;
    let maxDepth = 0;
    queue[tail] = start;
    tail += 1;
    label[start] = id;
    while (head < tail) {
      const i = queue[head];
      head += 1;
      maxDepth = Math.max(maxDepth, water[i] ?? 0);
      const x = i % cells;
      const z = Math.floor(i / cells);
      for (const [dx, dz] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ] as const) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= cells || nz >= cells) continue;
        const next = nz * cells + nx;
        if (label[next] >= 0 || (water[next] ?? 0) <= 0) continue;
        label[next] = id;
        queue[tail] = next;
        tail += 1;
      }
    }
    deepest.push(maxDepth);
  }

  for (let i = 0; i < count; i += 1) {
    if ((deepest[label[i]] ?? 0) < opts.minDepthM) water[i] = 0;
  }

  const gridAt = (grid: Float32Array, worldX: number, worldZ: number): number => {
    const fx = (worldX - origin) / cellM - 0.5;
    const fz = (worldZ - origin) / cellM - 0.5;
    if (fx < 0 || fz < 0 || fx > cells - 1 || fz > cells - 1) return 0;
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(cells - 1, x0 + 1);
    const z1 = Math.min(cells - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const v00 = grid[z0 * cells + x0] ?? 0;
    const v10 = grid[z0 * cells + x1] ?? 0;
    const v01 = grid[z1 * cells + x0] ?? 0;
    const v11 = grid[z1 * cells + x1] ?? 0;
    return (v00 * (1 - tx) + v10 * tx) * (1 - tz) + (v01 * (1 - tx) + v11 * tx) * tz;
  };

  const depthAt = (worldX: number, worldZ: number): number => gridAt(water, worldX, worldZ);

  return {
    depthAt,
    surfaceAt(worldX, worldZ) {
      const depth = depthAt(worldX, worldZ);
      if (!(depth > 0)) return Number.NaN;
      // Height and depth are both bilinear, so their sum is the bilinear filled
      // surface: a lake stays level where a channel cuts its bed.
      return gridAt(heights, worldX, worldZ) + depth;
    },
  };
}
