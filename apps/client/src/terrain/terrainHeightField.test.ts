import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyTerrainHeightField,
  createTerrainHeightDeltas,
  parseTerrainHeightField,
  type TerrainHeightField,
  terrainHeightDeltaAt,
} from './terrainHeightField.ts';

function encode(values: readonly number[], count = values.length): string {
  const bytes = Buffer.alloc(count * 4);
  for (let index = 0; index < values.length; index += 1) {
    bytes.writeFloatLE(values[index] as number, index * 4);
  }
  return bytes.toString('base64');
}

function close(actual: number | null, expected: number): void {
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-5, `${actual} != ${expected}`);
}

function field(
  values: readonly number[],
  options: { originX?: number; originZ?: number; cols?: number; rows?: number } = {},
): TerrainHeightField {
  const cols = options.cols ?? 4;
  const rows = options.rows ?? 4;
  const heights = new Float32Array(cols * rows);
  values.forEach((value, index) => {
    heights[index] = value;
  });
  return {
    originX: options.originX ?? 0,
    originZ: options.originZ ?? 0,
    cellSizeM: 0.5,
    cols,
    rows,
    heights,
  };
}

describe('terrain height field (T25 client soil deltas)', () => {
  it('parses the little-endian heights a TERRAIN_REGION reply carries', () => {
    const parsed = parseTerrainHeightField({
      originX: -16,
      originZ: 16,
      cellSizeM: 0.5,
      cols: 32,
      rows: 32,
      heightsBase64: encode([-0.4, 0.25], 32 * 32),
    });
    assert.ok(parsed);
    assert.equal(parsed.originX, -16);
    assert.equal(parsed.originZ, 16);
    assert.equal(parsed.heights.length, 32 * 32);
    close(parsed.heights[0] as number, -0.4);
    close(parsed.heights[1] as number, 0.25);
  });

  it('rejects a payload whose base64 does not match its grid', () => {
    assert.equal(
      parseTerrainHeightField({
        originX: 0,
        originZ: 0,
        cellSizeM: 0.5,
        cols: 4,
        rows: 4,
        heightsBase64: encode([1, 2]),
      }),
      null,
    );
    assert.equal(
      parseTerrainHeightField({
        originX: 0,
        originZ: 0,
        cellSizeM: 0.5,
        cols: 0,
        rows: 4,
        heightsBase64: encode([]),
      }),
      null,
    );
    assert.equal(
      parseTerrainHeightField({
        originX: 0,
        originZ: 0,
        cellSizeM: 0.5,
        cols: 4,
        rows: 4,
        heightsBase64: 'not base64!',
      }),
      null,
    );
  });

  it('samples the cell the server would, including negative coordinates', () => {
    const store = createTerrainHeightDeltas();
    assert.equal(terrainHeightDeltaAt(store, 0, 0), null);
    assert.equal(
      applyTerrainHeightField(store, field([-0.4], { originX: -16, originZ: 16 })),
      true,
    );
    // The origin cell spans [-16, -15.5) x [16, 16.5).
    close(terrainHeightDeltaAt(store, -15.9, 16.1), -0.4);
    close(terrainHeightDeltaAt(store, -16, 16), -0.4);
    assert.equal(terrainHeightDeltaAt(store, -15.4, 16.1), null);
    assert.equal(terrainHeightDeltaAt(store, -16.1, 16.1), null);
  });

  it('reports no change for a replay and clears a cell the server zeroed', () => {
    const store = createTerrainHeightDeltas();
    const sink = field([-0.4]);
    assert.equal(applyTerrainHeightField(store, sink), true);
    assert.equal(applyTerrainHeightField(store, sink), false);

    // A later region for the same cell says the ground is back at base level.
    assert.equal(applyTerrainHeightField(store, field([0])), true);
    assert.equal(terrainHeightDeltaAt(store, 0.1, 0.1), null);
    assert.equal(store.cells.size, 0);
  });

  it('keeps values outside a newer, smaller region', () => {
    const store = createTerrainHeightDeltas();
    applyTerrainHeightField(store, field([-0.4, 0.2, 0, 0], { cols: 2, rows: 2 }));
    // A second reply covers only the first cell; the other edit must survive.
    applyTerrainHeightField(store, field([-0.1], { cols: 1, rows: 1 }));
    close(terrainHeightDeltaAt(store, 0.1, 0.1), -0.1);
    close(terrainHeightDeltaAt(store, 0.6, 0.1), 0.2);
  });
});
