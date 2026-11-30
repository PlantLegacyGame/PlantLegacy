import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCrustChunkMesh,
  crustChunkCells,
  crustChunkCoordsAround,
  crustChunkKey,
  crustChunkSizeM,
  crustStreamRadiusM,
  crustTopDepthM,
} from './crustChunks.ts';
import { DEFAULT_TERRAIN_VOLUME } from './terrainVolume.ts';

const PARAMS = {
  ...DEFAULT_TERRAIN_VOLUME,
  crustCellM: 0.6,
  crustExtentM: 30,
  crustDepthM: 6,
  crustSkinM: 0.35,
  marginM: 1.2,
  strataBandM: 0.45,
};

/** Flat ground: the slab's top and floor are planes, so a seam is a plane too. */
const flat = (): number => 4;

describe('crust chunks', () => {
  it('tiles the streamed square into chunks with no gap round the eye', () => {
    const span = crustChunkSizeM(PARAMS);
    const coords = crustChunkCoordsAround(0, 0, PARAMS);
    assert.ok(coords.length > 1, 'streaming produced one chunk, so nothing was tiled');
    const keys = new Set(coords.map((c) => crustChunkKey(c.x, c.z)));
    assert.equal(keys.size, coords.length, 'a chunk was listed twice');
    const radius = crustStreamRadiusM(PARAMS);
    for (const { x, z } of coords) {
      const left = x * span;
      const bottom = z * span;
      const nx = Math.min(Math.max(0, left), left + span);
      const nz = Math.min(Math.max(0, bottom), bottom + span);
      assert.ok(Math.hypot(nx, nz) <= radius + 1e-9, `chunk ${x}:${z} is outside the radius`);
    }
    // Any point inside the radius is in exactly one listed chunk.
    for (const [x, z] of [
      [0, 0],
      [radius * 0.7, 0],
      [0, -radius * 0.7],
    ] as const) {
      const hits = coords.filter(
        (c) => x >= c.x * span && x < (c.x + 1) * span && z >= c.z * span && z < (c.z + 1) * span,
      );
      assert.equal(hits.length, 1, `point ${x},${z} is in ${hits.length} chunks`);
    }
  });

  it('meshes a non-empty slab per chunk', () => {
    const mesh = buildCrustChunkMesh(flat, PARAMS, 0, 0);
    assert.ok(mesh);
    assert.ok(mesh.vertices > 0 && mesh.indices.length > 0, 'the flat slab meshed empty');
    assert.ok(mesh.strata.length === mesh.vertices, 'every vertex needs a bed fraction');
  });

  it('welds the border: neighbouring chunks share their seam vertices', () => {
    const span = crustChunkSizeM(PARAMS);
    const left = buildCrustChunkMesh(flat, PARAMS, 0, 0);
    const right = buildCrustChunkMesh(flat, PARAMS, 1, 0);
    assert.ok(left && right);

    // Border vertices those chunks drew, keyed by quantised world position.
    const nearSeam = (mesh: NonNullable<typeof left>, low: number, high: number): Set<string> => {
      const out = new Set<string>();
      for (let v = 0; v < mesh.vertices; v += 1) {
        const x = mesh.positions[v * 3] as number;
        const y = mesh.positions[v * 3 + 1] as number;
        const z = mesh.positions[v * 3 + 2] as number;
        if (x < low || x > high) continue;
        out.add(`${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`);
      }
      return out;
    };

    // A vertex can sit half a cell either side of the seam and still belong to a
    // triangle the chunk owns; the opposite chunk carves the same cells.
    const leftSeam = nearSeam(left, span - 0.7, span + 0.7);
    const rightSeam = nearSeam(right, span - 0.7, span + 0.7);
    assert.ok(leftSeam.size > 0 && rightSeam.size > 0, 'no vertices were sampled near the seam');
    let shared = 0;
    for (const key of leftSeam) if (rightSeam.has(key)) shared += 1;
    assert.ok(shared > 0, 'the two chunks share no border vertex, so the seam is open');
    // Every vertex the left chunk draws at the border must exist on the right.
    for (const key of leftSeam) {
      assert.ok(rightSeam.has(key), `left border vertex ${key} is missing on the right`);
    }
  });

  it('welds a border on a slope, where the chunks start at different floors', () => {
    // Each chunk floors its Y grid on its own lowest ground. Unless that grid is
    // a world lattice, two sides of a border interpolate at different heights.
    const slope = (x: number, z: number) => 4 + x * 0.37 + z * 0.11;
    const span = crustChunkSizeM(PARAMS);
    const left = buildCrustChunkMesh(slope, PARAMS, 0, 0);
    const right = buildCrustChunkMesh(slope, PARAMS, 1, 0);
    assert.ok(left && right);
    const border = (mesh: NonNullable<typeof left>): Set<string> => {
      const out = new Set<string>();
      for (let v = 0; v < mesh.vertices; v += 1) {
        const x = mesh.positions[v * 3] as number;
        if (Math.abs(x - span) > 0.31) continue;
        const y = mesh.positions[v * 3 + 1] as number;
        const z = mesh.positions[v * 3 + 2] as number;
        out.add(`${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`);
      }
      return out;
    };
    const leftSeam = border(left);
    const rightSeam = border(right);
    assert.ok(leftSeam.size > 0 && rightSeam.size > 0);
    for (const key of leftSeam) {
      assert.ok(rightSeam.has(key), `sloped border vertex ${key} is missing on the right`);
    }
  });

  it('stays under the drawn sheet and samples the ground once per column', () => {
    let calls = 0;
    const counted = () => {
      calls += 1;
      return flat();
    };
    const mesh = buildCrustChunkMesh(counted, PARAMS, 0, 0);
    assert.ok(mesh);

    // No vertex may reach the opaque sheet, or the body paints rock on grass.
    const sheet = 4;
    const top = sheet - crustTopDepthM(PARAMS);
    for (let v = 0; v < mesh.vertices; v += 1) {
      const y = mesh.positions[v * 3 + 1] as number;
      assert.ok(y <= top + 1e-6, `vertex ${v} is ${y} m up, through the sheet`);
    }

    // One ground call per column of the halo grid, not per 3D sample.
    const samples = crustChunkCells(PARAMS) + 3;
    assert.equal(calls, samples * samples, 'the column cache was bypassed');
  });

  it('is deterministic and disabled with the crust switch', () => {
    assert.deepEqual(
      buildCrustChunkMesh(flat, PARAMS, 2, -1),
      buildCrustChunkMesh(flat, PARAMS, 2, -1),
    );
    assert.equal(buildCrustChunkMesh(flat, { ...PARAMS, crustEnabled: false }, 0, 0), null);
  });
});
