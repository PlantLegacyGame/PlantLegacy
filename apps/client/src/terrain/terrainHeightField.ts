/**
 * The server's sparse soil height deltas, as the client reads them.
 *
 * A `TERRAIN_REGION` reply carries every cell's height offset from the shared
 * base field: negative where a tunnel or a collapse lowered the ground, positive
 * where displaced soil was pushed into a ring. The client used to read only the
 * region's revision, so those edits were visible in Root Sight's cavity but not
 * in the daylit ground.
 *
 * The store is keyed by global 0.5 m cell rather than by region rectangle. Two
 * overlapping replies then agree about the cells they share without a list of
 * snapshots, and a reply only has to rewrite the cells whose value changed.
 */

export interface TerrainHeightField {
  originX: number;
  originZ: number;
  cellSizeM: number;
  cols: number;
  rows: number;
  /** Metres added to the base surface, row-major, little-endian on the wire. */
  heights: Float32Array;
}

export interface TerrainHeightDeltas {
  /** 0 until the first valid region arrives. */
  cellSizeM: number;
  /** Non-zero height deltas only; an absent key means the base surface. */
  cells: Map<string, number>;
}

const EPSILON_M = 1e-6;

export function createTerrainHeightDeltas(): TerrainHeightDeltas {
  return { cellSizeM: 0, cells: new Map() };
}

function cellKey(i: number, j: number): string {
  return `${i}:${j}`;
}

/** Decode the region's little-endian Float32 heights without trusting its shape. */
function decodeHeights(value: unknown, count: number): Float32Array | null {
  if (typeof value !== 'string' || value.length === 0) return null;
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    return null;
  }
  if (binary.length !== count * 4) return null;
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const heights = new Float32Array(count);
  for (let i = 0; i < count; i += 1) heights[i] = view.getFloat32(i * 4, true);
  return heights;
}

/** Read one `TERRAIN_REGION` payload, or null when its grid is unusable. */
export function parseTerrainHeightField(payload: unknown): TerrainHeightField | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const source = payload as Record<string, unknown>;
  const originX = Number(source.originX);
  const originZ = Number(source.originZ);
  const cellSizeM = Number(source.cellSizeM);
  const cols = Number(source.cols);
  const rows = Number(source.rows);
  if (
    !Number.isFinite(originX) ||
    !Number.isFinite(originZ) ||
    !Number.isFinite(cellSizeM) ||
    cellSizeM <= 0 ||
    !Number.isInteger(cols) ||
    !Number.isInteger(rows) ||
    cols <= 0 ||
    rows <= 0
  ) {
    return null;
  }
  const heights = decodeHeights(source.heightsBase64, cols * rows);
  if (!heights) return null;
  return { originX, originZ, cellSizeM, cols, rows, heights };
}

/**
 * Fold a region into the sparse store and report whether the drawn surface moved.
 *
 * Cells absent from the reply are zero on the server, so a value that disappears
 * is deleted rather than left behind. The caller rebuilds the disc, colliders and
 * water guard only when this returns true.
 */
export function applyTerrainHeightField(
  store: TerrainHeightDeltas,
  field: TerrainHeightField,
): boolean {
  let changed = false;
  if (store.cellSizeM !== field.cellSizeM) {
    // A different cell size means the old keys no longer describe this grid.
    changed = store.cells.size > 0;
    store.cells.clear();
    store.cellSizeM = field.cellSizeM;
  }
  const baseI = Math.round(field.originX / field.cellSizeM);
  const baseJ = Math.round(field.originZ / field.cellSizeM);
  for (let j = 0; j < field.rows; j += 1) {
    for (let i = 0; i < field.cols; i += 1) {
      const value = field.heights[j * field.cols + i] as number;
      if (!Number.isFinite(value)) continue;
      const key = cellKey(baseI + i, baseJ + j);
      const previous = store.cells.get(key) ?? 0;
      if (Math.abs(previous - value) <= EPSILON_M) continue;
      changed = true;
      if (Math.abs(value) <= EPSILON_M) store.cells.delete(key);
      else store.cells.set(key, value);
    }
  }
  return changed;
}

/**
 * The server's height delta at a pole-local point, or null where no region has
 * covered it. Sampling is nearest-cell, exactly as `TerrainService.heightAt`
 * samples its chunks: a smoothed client would stand on ground the server does
 * not have.
 */
export function terrainHeightDeltaAt(
  store: TerrainHeightDeltas,
  x: number,
  z: number,
): number | null {
  if (!(store.cellSizeM > 0) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  const i = Math.floor(x / store.cellSizeM);
  const j = Math.floor(z / store.cellSizeM);
  return store.cells.get(cellKey(i, j)) ?? null;
}
