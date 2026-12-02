import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { heightfieldSample } from './groundCollider.ts';
import {
  buildTerrainDetailGeometry,
  createTerrainDetailGrid,
  DETAIL_PATCH_CELL_M,
  DETAIL_PATCH_SKIN_M,
  detailGridColliderHeights,
  detailGridContains,
  detailGridHeightAt,
} from './terrainDetailPatch.ts';

const BASE = (x: number, z: number): number => 4 + x * 0.01 - z * 0.02;
const SINK_M = -0.0925;
const SERVER_CELL_M = 0.5;

/** One 0.5 m tunnel cell at the patch centre, with the patch skin applied. */
function sunkSurface(x: number, z: number): number {
  const inCell = Math.floor(x / SERVER_CELL_M) === 0 && Math.floor(z / SERVER_CELL_M) === 0;
  return BASE(x, z) + (inCell ? SINK_M : 0) + DETAIL_PATCH_SKIN_M;
}

describe('terrain detail patch (T25 tunnel resolution)', () => {
  it('keeps a 0.5 m sink in the corners and the collider matrix', () => {
    const grid = createTerrainDetailGrid(0, 0, 4, DETAIL_PATCH_CELL_M, sunkSurface);
    const side = grid.cells + 1;
    const centre = grid.cells / 2;
    const index = centre * side + centre;
    const expected = BASE(0, 0) + SINK_M + DETAIL_PATCH_SKIN_M;

    assert.ok(Math.abs((grid.heights[index] as number) - expected) < 1e-5);
    // The collider is a Rapier heightfield over exactly these corners, in the
    // column-major order Rapier reads.
    assert.ok(
      Math.abs(
        heightfieldSample(detailGridColliderHeights(grid), grid.cells, grid.widthM, 0, 0) -
          expected,
      ) < 1e-5,
    );
    // The drawn mesh's centre vertex is the same value, not a smoothed or
    // independently sampled surface.
    const geometry = buildTerrainDetailGeometry(grid);
    assert.ok(Math.abs((geometry.positions[index * 3 + 1] as number) - expected) < 1e-5);

    // The first cell uses Rapier's p00-p11 diagonal, not the opposite one. A
    // mesh on the other diagonal would visibly cross the collider's plane.
    assert.deepEqual(Array.from(geometry.indices.subarray(0, 6)), [
      0,
      side + 1,
      1,
      0,
      side,
      side + 1,
    ]);

    // Every drawn corner is a corner of the collider matrix too. This is the
    // contract that keeps the visible pit and the surface the player stands on
    // from drifting apart along either axis.
    const collider = detailGridColliderHeights(grid);
    for (let row = 0; row < side; row += 1) {
      for (let col = 0; col < side; col += 1) {
        const at = row * side + col;
        const x = grid.centerX - grid.halfSizeM + col * grid.cellSizeM;
        const z = grid.centerZ - grid.halfSizeM + row * grid.cellSizeM;
        assert.ok(
          Math.abs(
            (geometry.positions[at * 3 + 1] as number) -
              heightfieldSample(collider, grid.cells, grid.widthM, x, z),
          ) < 1e-5,
        );
      }
    }
  });

  it('draws the sink at 0.5 m rather than a multi-metre coarse cell', () => {
    // A 0.25 m patch has corners inside the 0.5 m server cell, not only on
    // its boundary, so the centre of the sink is represented.
    const grid = createTerrainDetailGrid(0, 0, 4, DETAIL_PATCH_CELL_M, sunkSurface);
    assert.equal(grid.cellSizeM, DETAIL_PATCH_CELL_M);
    assert.equal(grid.cells, 32);
    assert.ok(detailGridContains(grid, 0.24, 0.24));
    assert.ok(detailGridContains(grid, 0.49, 0.49));

    // A coarse 2 m disc used to put one vertex in the whole pit; this grid has
    // corners inside the 0.5 m server cell and another at the base surface.
    assert.ok(
      Math.abs(
        (detailGridHeightAt(grid, 0.25, 0.25) as number) -
          (BASE(0.25, 0.25) + SINK_M + DETAIL_PATCH_SKIN_M),
      ) < 1e-5,
    );
    assert.ok(
      Math.abs(
        (detailGridHeightAt(grid, 0.75, 0.75) as number) - (BASE(0.75, 0.75) + DETAIL_PATCH_SKIN_M),
      ) < 1e-5,
    );

    // Inside a cell the surface is the same plane Rapier's p00-p11 triangle
    // uses, not a bilinear sheet that would leave the player off the drawn pit
    // edge. At (0.375, 0.3) the cell's lower-left corner is the sunk one.
    const p00 = BASE(0.25, 0.25) + SINK_M + DETAIL_PATCH_SKIN_M;
    const p10 = BASE(0.5, 0.25) + DETAIL_PATCH_SKIN_M;
    const p11 = BASE(0.5, 0.5) + DETAIL_PATCH_SKIN_M;
    const onPlane = p00 + 0.5 * (p10 - p00) + 0.2 * (p11 - p10);
    assert.ok(Math.abs((detailGridHeightAt(grid, 0.375, 0.3) as number) - onPlane) < 1e-5);

    // A transposed matrix would put this point's sink on the other axis. The
    // collider buffer must preserve the mesh's x/z layout, not mirror it.
    assert.ok(
      Math.abs(
        heightfieldSample(detailGridColliderHeights(grid), grid.cells, grid.widthM, 0.25, 0.75) -
          (BASE(0.25, 0.75) + DETAIL_PATCH_SKIN_M),
      ) < 1e-5,
    );
  });

  it('triangulates every patch cell and keeps the patch edge at the base surface', () => {
    const grid = createTerrainDetailGrid(0, 0, 4, DETAIL_PATCH_CELL_M, sunkSurface);
    const geometry = buildTerrainDetailGeometry(grid);
    assert.equal(geometry.indices.length, grid.cells * grid.cells * 6);
    assert.equal(geometry.positions.length, (grid.cells + 1) ** 2 * 3);
    const side = grid.cells + 1;
    const corner = side - 1;
    const edge = geometry.positions[(corner * side + corner) * 3 + 1] as number;
    assert.ok(Math.abs(edge - (BASE(4, 4) + DETAIL_PATCH_SKIN_M)) < 1e-5);
  });
});
