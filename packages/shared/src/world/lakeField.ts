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

export const DEFAULT_LAKE_FIELD: Required<LakeFieldOptions> = {
  radiusM: 620,
  cellM: 4,
  minDepthM: 0.3,
  maxDepthM: 8,
};

export interface LakeField {
  /** Survey samples per side. */
  readonly cells: number;
  /** Survey step, metres. */
  readonly cellM: number;
  /** Half the side of the surveyed square, metres. */
  readonly radiusM: number;
  /** Connected bodies at least `minDepthM` deep. */
  readonly lakeCount: number;
  /** Wet area, square metres. */
  readonly waterAreaM2: number;
  /** Water held by the surveyed basins, cubic metres. */
  readonly volumeM3: number;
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
 * Priority-Flood visits cells from the lowest boundary inward. Every cell is
 * raised to the lowest ridge it can escape over, which is exactly the level a
 * lake would stand at. Sorting the boundary once and pushing neighbours into a
 * binary heap keeps the whole survey at O(n log n) for a few hundred thousand
 * cells - fast enough to be built once when the world starts.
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

  const filled = new Float32Array(count);
  const visited = new Uint8Array(count);
  // A binary heap of cell indices keyed by filled height. Flat arrays avoid an
  // allocation per push in a loop that runs once per cell.
  const heapCells: number[] = [];
  const heapKeys: number[] = [];
  const push = (cell: number, key: number): void => {
    heapCells.push(cell);
    heapKeys.push(key);
    let child = heapCells.length - 1;
    while (child > 0) {
      const parent = (child - 1) >> 1;
      if (heapKeys[parent] <= heapKeys[child]) break;
      [heapKeys[parent], heapKeys[child]] = [heapKeys[child], heapKeys[parent]];
      [heapCells[parent], heapCells[child]] = [heapCells[child], heapCells[parent]];
      child = parent;
    }
  };
  const pop = (): number => {
    const top = heapCells[0];
    const lastCell = heapCells.pop() as number;
    const lastKey = heapKeys.pop() as number;
    if (heapCells.length > 0) {
      heapCells[0] = lastCell;
      heapKeys[0] = lastKey;
      let parent = 0;
      for (;;) {
        const left = parent * 2 + 1;
        const right = left + 1;
        let smallest = parent;
        if (left < heapCells.length && heapKeys[left] < heapKeys[smallest]) smallest = left;
        if (right < heapCells.length && heapKeys[right] < heapKeys[smallest]) smallest = right;
        if (smallest === parent) break;
        [heapKeys[parent], heapKeys[smallest]] = [heapKeys[smallest], heapKeys[parent]];
        [heapCells[parent], heapCells[smallest]] = [heapCells[smallest], heapCells[parent]];
        parent = smallest;
      }
    }
    return top;
  };

  for (let z = 0; z < cells; z += 1) {
    for (let x = 0; x < cells; x += 1) {
      if (x > 0 && z > 0 && x < cells - 1 && z < cells - 1) continue;
      const i = z * cells + x;
      visited[i] = 1;
      filled[i] = heights[i] ?? 0;
      push(i, filled[i] ?? 0);
    }
  }

  const neighbourX = [-1, 0, 1, -1, 1, -1, 0, 1];
  const neighbourZ = [-1, -1, -1, 0, 0, 1, 1, 1];
  while (heapCells.length > 0) {
    const current = pop();
    const x = current % cells;
    const z = Math.floor(current / cells);
    const level = filled[current] ?? 0;
    for (let n = 0; n < 8; n += 1) {
      const nx = x + neighbourX[n];
      const nz = z + neighbourZ[n];
      if (nx < 0 || nz < 0 || nx >= cells || nz >= cells) continue;
      const next = nz * cells + nx;
      if (visited[next]) continue;
      visited[next] = 1;
      const ground = heights[next] ?? 0;
      // Water spills over the lowest ridge on the way back to the boundary, so
      // a cell can never stand below the cell that drained it.
      filled[next] = Math.max(ground, level);
      push(next, filled[next] ?? ground);
    }
  }

  const water = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const depth = clampNumber((filled[i] ?? 0) - (heights[i] ?? 0), 0, opts.maxDepthM);
    water[i] = depth > 1e-4 ? depth : 0;
  }

  // A basin is kept or dropped as a body, not cell by cell. Thresholding depth
  // per cell would leave a step at the shore; dropping a whole shallow pan just
  // leaves dry ground where the weather would have made a film anyway.
  const label = new Int32Array(count).fill(-1);
  const componentMax: number[] = [];
  const queue = new Int32Array(count);
  // Four-neighbour water: eight would merge two lakes that only touch at a
  // corner, which is not a channel.
  for (let start = 0; start < count; start += 1) {
    if (label[start] >= 0 || (water[start] ?? 0) <= 0) continue;
    const id = componentMax.length;
    let deepest = 0;
    let head = 0;
    let tail = 0;
    queue[tail] = start;
    tail += 1;
    label[start] = id;
    while (head < tail) {
      const i = queue[head];
      head += 1;
      deepest = Math.max(deepest, water[i] ?? 0);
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
    componentMax.push(deepest);
  }

  let lakeCount = 0;
  let wetCells = 0;
  for (const deepest of componentMax) if (deepest >= opts.minDepthM) lakeCount += 1;
  for (let i = 0; i < count; i += 1) {
    const id = label[i];
    if (id < 0 || (componentMax[id] ?? 0) < opts.minDepthM) {
      water[i] = 0;
      continue;
    }
    wetCells += 1;
  }
  let volumeM3 = 0;
  for (let i = 0; i < count; i += 1) volumeM3 += (water[i] ?? 0) * cellM * cellM;

  const waterAt = (worldX: number, worldZ: number): number => {
    const fx = (worldX - origin) / cellM - 0.5;
    const fz = (worldZ - origin) / cellM - 0.5;
    if (fx < 0 || fz < 0 || fx > cells - 1 || fz > cells - 1) return 0;
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(cells - 1, x0 + 1);
    const z1 = Math.min(cells - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;
    const d00 = water[z0 * cells + x0] ?? 0;
    const d10 = water[z0 * cells + x1] ?? 0;
    const d01 = water[z1 * cells + x0] ?? 0;
    const d11 = water[z1 * cells + x1] ?? 0;
    return (d00 * (1 - tx) + d10 * tx) * (1 - tz) + (d01 * (1 - tx) + d11 * tx) * tz;
  };

  return {
    cells,
    cellM,
    radiusM,
    lakeCount,
    waterAreaM2: wetCells * cellM * cellM,
    volumeM3,
    depthAt: waterAt,
    surfaceAt(worldX, worldZ) {
      const depth = waterAt(worldX, worldZ);
      if (!(depth > 0)) return Number.NaN;
      return sampleHeight(worldX, worldZ) + depth;
    },
  };
}
