/**
 * Priority-Flood, shared by the river survey and the lake survey.
 *
 * A noise field is full of closed hollows. Routing water on it directly ends at
 * the first puddle, so both surveys first raise every hollow to the lowest ridge
 * it can escape over. That filled surface answers two different questions: the
 * river needs each cell's downhill neighbour to accumulate flow, and the lake
 * survey needs the filled height so it can subtract the ground and find depth.
 */

export interface PriorityFloodOptions {
  /**
   * Height added per visited cell. The river uses a hair of it so equal spill
   * levels still sort strictly downstream; a lake wants the exact level.
   */
  spillEpsilonM?: number;
}

export interface PriorityFloodResult {
  /** Height of the water surface that just spills out of each hollow. */
  filled: Float32Array;
  /** The cell each cell drains into, or -1 on the grid boundary. */
  downstream: Int32Array;
}

const NEIGHBOUR_X = [-1, 0, 1, -1, 1, -1, 0, 1];
const NEIGHBOUR_Z = [-1, -1, -1, 0, 0, 1, 1, 1];

/**
 * Visit cells from the lowest boundary inward, filling every closed hollow.
 *
 * A cell is never lower than the cell that drained it, so the result is a
 * monotone surface that reaches the grid edge. Eight neighbours let water cross
 * a corner; the binary heap keeps the whole pass at O(n log n).
 */
export function priorityFlood(
  heights: Float32Array,
  nx: number,
  nz: number,
  options: PriorityFloodOptions = {},
): PriorityFloodResult {
  const count = nx * nz;
  const filled = new Float32Array(count);
  const downstream = new Int32Array(count).fill(-1);
  const visited = new Uint8Array(count);
  const epsilon = Math.max(0, options.spillEpsilonM ?? 0);

  // Flat arrays avoid an allocation per push in a loop that runs once per cell.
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

  for (let z = 0; z < nz; z += 1) {
    for (let x = 0; x < nx; x += 1) {
      if (x > 0 && z > 0 && x < nx - 1 && z < nz - 1) continue;
      const i = z * nx + x;
      visited[i] = 1;
      filled[i] = heights[i] ?? 0;
      push(i, filled[i] ?? 0);
    }
  }

  while (heapCells.length > 0) {
    const current = pop();
    const x = current % nx;
    const z = Math.floor(current / nx);
    const level = (filled[current] ?? 0) + epsilon;
    for (let n = 0; n < 8; n += 1) {
      const nextX = x + NEIGHBOUR_X[n];
      const nextZ = z + NEIGHBOUR_Z[n];
      if (nextX < 0 || nextZ < 0 || nextX >= nx || nextZ >= nz) continue;
      const next = nextZ * nx + nextX;
      if (visited[next]) continue;
      visited[next] = 1;
      const ground = heights[next] ?? 0;
      filled[next] = Math.max(ground, level);
      downstream[next] = current;
      push(next, filled[next] ?? ground);
    }
  }

  return { filled, downstream };
}
