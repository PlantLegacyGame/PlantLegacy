/**
 * A fine ground patch for soil edits that the 2 m play disc cannot resolve.
 *
 * Tunnel cells are 0.5 m across, but the play disc is built at 2 m and the
 * player heightfield at about 2.4 m. A sink in one 0.5 m cell either misses the
 * heightfield entirely or lands on one coarse vertex and is drawn as a
 * multi-metre crater. The patch keeps the edit at its own scale: its vertices
 * are 0.25 m apart, so every 0.5 m server cell has samples inside it, and the
 * same grid is used for the drawn mesh and the Rapier
 * heightfield. The coarse disc and collider are lowered beneath the patch, so
 * neither can hide the fine pit or lift the player above it.
 *
 * The patch is a plain Cartesian grid because both consumers need the same
 * samples: a mesh and a Rapier heightfield.
 */

/** Half-width of the local patch, metres. The server region is 60 m around it. */
export const DETAIL_PATCH_HALF_M = 64;
/**
 * The patch's vertex spacing. The server's tunnel cell is 0.5 m; half that
 * puts a vertex inside every cell, so a cell can never fall between samples.
 */
export const DETAIL_PATCH_CELL_M = 0.25;
/**
 * A small lift over the coarse disc. It keeps the patch from z-fighting with
 * the coarse sheet at the shared edge; the collider uses the same heights, so
 * the player and the visible surface stay together.
 */
export const DETAIL_PATCH_SKIN_M = 0.03;
/**
 * How far the coarse disc and collider are pushed under the patch. The server
 * clamps a cell's sink at 2 m; three metres leaves room for the largest pit and
 * for the raised ring without the coarse sheet poking through.
 */
export const DETAIL_PATCH_HIDE_M = 3;

export interface TerrainDetailGrid {
  centerX: number;
  centerZ: number;
  halfSizeM: number;
  widthM: number;
  cellSizeM: number;
  /** Cells per side; the height matrix has `cells + 1` corners per side. */
  cells: number;
  /** Row-major corner heights, in world metres, `(cells + 1)²` values. */
  heights: Float32Array;
}

export interface TerrainDetailGeometry {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/**
 * Sample the fine grid over a square around `centerX, centerZ`.
 *
 * `heightAt` is the complete drawn surface for the point: base field, tunnel
 * deltas and the patch skin. The grid keeps the values once so the mesh and the
 * collider cannot take different samples later.
 */
export function createTerrainDetailGrid(
  centerX: number,
  centerZ: number,
  halfSizeM: number,
  cellSizeM: number,
  heightAt: (x: number, z: number) => number,
): TerrainDetailGrid {
  const half = Math.max(0.5, halfSizeM);
  const width = half * 2;
  const cells = Math.max(1, Math.round(width / Math.max(0.05, cellSizeM)));
  const actualCell = width / cells;
  const side = cells + 1;
  const heights = new Float32Array(side * side);
  for (let row = 0; row < side; row += 1) {
    const z = centerZ - half + row * actualCell;
    for (let col = 0; col < side; col += 1) {
      const x = centerX - half + col * actualCell;
      heights[row * side + col] = heightAt(x, z);
    }
  }
  return {
    centerX,
    centerZ,
    halfSizeM: half,
    widthM: width,
    cellSizeM: actualCell,
    cells,
    heights,
  };
}

/** True when a world XZ is inside the patch, with an optional inset margin. */
export function detailGridContains(
  grid: TerrainDetailGrid,
  x: number,
  z: number,
  marginM = 0,
): boolean {
  const limit = Math.max(0, grid.halfSizeM - marginM);
  return Math.abs(x - grid.centerX) <= limit && Math.abs(z - grid.centerZ) <= limit;
}

/**
 * The patch's heights in the order Rapier's heightfield expects.
 *
 * Rapier takes a column-major matrix whose rows advance along Z and whose
 * columns advance along X. The grid is stored row-major for the mesh, so it
 * must be transposed once before it becomes a collider; passing the mesh layout
 * directly makes the collider a mirror of the visible ground.
 */
export function detailGridColliderHeights(grid: TerrainDetailGrid): Float32Array {
  const side = grid.cells + 1;
  const heights = new Float32Array(grid.heights.length);
  for (let row = 0; row < side; row += 1) {
    for (let col = 0; col < side; col += 1) {
      heights[col * side + row] = grid.heights[row * side + col] as number;
    }
  }
  return heights;
}

/**
 * Bilinear height from the same corners the collider and mesh use.
 *
 * Rapier's heightfield uses the p00-p11 diagonal for a cell, and the mesh is
 * triangulated the same way. Interpolating on that diagonal (not bilinearly)
 * is what makes a ground query return the exact plane drawn and collided with
 * inside a cell, where bilinear and the mesh diverge at a sharp pit edge.
 */
export function detailGridHeightAt(grid: TerrainDetailGrid, x: number, z: number): number | null {
  if (!detailGridContains(grid, x, z)) return null;
  const side = grid.cells + 1;
  const localX = (x - (grid.centerX - grid.halfSizeM)) / grid.cellSizeM;
  const localZ = (z - (grid.centerZ - grid.halfSizeM)) / grid.cellSizeM;
  const col = Math.min(grid.cells - 1, Math.max(0, Math.floor(localX)));
  const row = Math.min(grid.cells - 1, Math.max(0, Math.floor(localZ)));
  const tx = Math.min(1, Math.max(0, localX - col));
  const tz = Math.min(1, Math.max(0, localZ - row));
  const at = (c: number, r: number): number => grid.heights[r * side + c] as number;
  const p00 = at(col, row);
  const p10 = at(col + 1, row);
  const p01 = at(col, row + 1);
  const p11 = at(col + 1, row + 1);
  if (tz <= tx) {
    // Triangle p00, p10, p11.
    return p00 + tx * (p10 - p00) + tz * (p11 - p10);
  }
  // Triangle p00, p11, p01.
  return p00 + tz * (p01 - p00) + tx * (p11 - p01);
}

/**
 * Build the patch mesh arrays from the same corner heights.
 *
 * Normals are central differences of the grid. The cells use the p00-p11
 * diagonal, the same one Parry's heightfield uses. They are wound upward
 * (`a, d, b` then `a, c, d`) because the ground material is double-sided but
 * its lighting still expects the top face.
 */
export function buildTerrainDetailGeometry(grid: TerrainDetailGrid): TerrainDetailGeometry {
  const side = grid.cells + 1;
  const vertexCount = side * side;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(grid.cells * grid.cells * 6);
  const half = grid.halfSizeM;
  const height = (col: number, row: number): number =>
    grid.heights[
      Math.min(grid.cells, Math.max(0, row)) * side + Math.min(grid.cells, Math.max(0, col))
    ] as number;

  for (let row = 0; row < side; row += 1) {
    const z = grid.centerZ - half + row * grid.cellSizeM;
    for (let col = 0; col < side; col += 1) {
      const x = grid.centerX - half + col * grid.cellSizeM;
      const index = row * side + col;
      positions[index * 3] = x;
      positions[index * 3 + 1] = height(col, row);
      positions[index * 3 + 2] = z;

      const dx = (height(col + 1, row) - height(col - 1, row)) / (2 * grid.cellSizeM);
      const dz = (height(col, row + 1) - height(col, row - 1)) / (2 * grid.cellSizeM);
      const inverse = 1 / Math.hypot(dx, 1, dz);
      normals[index * 3] = -dx * inverse;
      normals[index * 3 + 1] = inverse;
      normals[index * 3 + 2] = -dz * inverse;

      uvs[index * 2] = (x - (grid.centerX - half)) / grid.widthM;
      uvs[index * 2 + 1] = (z - (grid.centerZ - half)) / grid.widthM;
    }
  }

  let cursor = 0;
  for (let row = 0; row < grid.cells; row += 1) {
    for (let col = 0; col < grid.cells; col += 1) {
      const a = row * side + col;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices[cursor] = a;
      indices[cursor + 1] = d;
      indices[cursor + 2] = b;
      indices[cursor + 3] = a;
      indices[cursor + 4] = c;
      indices[cursor + 5] = d;
      cursor += 6;
    }
  }

  return { positions, normals, uvs, indices };
}
