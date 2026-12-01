/**
 * Tests for the parity checker itself.
 *
 * The point of a validator is that it can fail. These tests build a small disc
 * with the shipped builder and then prove three things: the sampler reproduces
 * the vertex it is standing on, the checker reports a hole instead of a pass,
 * and a deliberately wrong field is caught. Without the last one, a green
 * `terrain:check` would only prove that a script ran.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  createPlayDisk,
  patchLocalSurfaceY,
  TERRAIN_SKIN_M,
} from '../../apps/client/src/renderers/environment/planetSurface.ts';
import { terrainFieldFromConfig } from '../../apps/client/src/renderers/terrain/terrainState.ts';
import {
  buildTriangleIndex,
  CONTACT_BUDGET_M,
  drawnHeightAt,
  fieldLattice,
  latticeHeightAt,
  measureParity,
  measureVertices,
  passingCell,
  samplePoints,
  VERTEX_BUDGET_OF_CELL,
} from './lib.mjs';

const RADIUS = 100_000;
const PLAY_RADIUS = 40;

/** The field under test, built the way the client builds it. */
const FIELD = terrainFieldFromConfig(
  {
    seed: 1337,
    surfaceAmplitudeM: 26,
    surfaceBaseFrequency: 0.02,
    surfaceOctaves: 4,
    surfaceLacunarity: 2,
    surfaceGain: 0.5,
    ridgeStrength: 0.6,
    patchRadiusM: 620,
    rimFadeFraction: 0.28,
    maxDepthM: 12,
    riverEnabled: false,
    riverCenterZM: 0,
    riverWidthM: 12,
    riverDepthM: 2.8,
    riverPathCellM: 2,
    riverBankSlope: 0.9,
    riverBankApronM: 12,
    riverWaterDepthM: 0.9,
    riverFlowSpeedMps: 2.4,
    riverLengthM: 320,
  },
  1.6,
);

function disc(field = FIELD, cellSizeM) {
  return createPlayDisk({
    radiusM: RADIUS,
    field,
    material: new THREE.MeshBasicMaterial(),
    playRadiusM: PLAY_RADIUS,
    ...(cellSizeM === undefined ? {} : { cellSizeM }),
  });
}

describe('terrain parity checker', () => {
  it('reproduces the height stored at a vertex, which is the field', () => {
    const mesh = disc();
    const index = buildTriangleIndex(mesh.geometry);
    const positions = mesh.geometry.getAttribute('position');
    // Vertex 0 is the centre; a ring vertex is a corner shared by six triangles,
    // so it is the strongest test of the barycentric path.
    const rings = mesh.userData.playDiskRings;
    const segments = mesh.userData.playDiskSegments;
    const ringVertex = 1 + Math.floor(rings / 2) * segments + 3;
    for (const vertex of [0, ringVertex]) {
      const x = positions.getX(vertex);
      const z = positions.getZ(vertex);
      const drawn = drawnHeightAt(index, x, z);
      assert.notEqual(drawn, null, `no triangle under vertex ${vertex}`);
      const stored = positions.getY(vertex);
      assert.ok(
        Math.abs(drawn - stored) < 1e-4,
        `vertex ${vertex}: drawn ${drawn} != stored ${stored}`,
      );
      const truth = patchLocalSurfaceY(RADIUS, x, z, FIELD, TERRAIN_SKIN_M);
      assert.ok(Math.abs(stored - truth) < 1e-3, `vertex ${vertex} left the field`);
    }
  });

  it('decodes the disc and the field as the same surface', () => {
    const mesh = disc();
    const index = buildTriangleIndex(mesh.geometry);
    const measure = measureParity({
      drawnAt: (x, z) => drawnHeightAt(index, x, z),
      truthAt: (x, z) => patchLocalSurfaceY(RADIUS, x, z, FIELD, TERRAIN_SKIN_M),
      points: samplePoints(PLAY_RADIUS, { random: 120, grid: 16 }),
    });
    assert.equal(measure.uncovered, 0, 'the disc has a hole inside its own radius');
    assert.ok(measure.samples > 200, `only ${measure.samples} samples were taken`);
    // A 40 m fixture is *coarser than the shipped disc*, not equal to it: ring
    // and segment counts both come from the disc's outer radius, so this little
    // disc keeps 2 m spacing in both directions, while the 620 m disc is already
    // 0.6 m tangentially at 182 m. The fixture therefore gets its own bound, and
    // TOLERANCE_M is enforced against the real geometry by `check.mjs`.
    const FIXTURE_BOUND_M = 0.6;
    assert.ok(
      measure.maxErrorM <= FIXTURE_BOUND_M,
      `a 2 m disc over 40 m measured ${measure.maxErrorM} m, above the fixture bound ` +
        `${FIXTURE_BOUND_M} m`,
    );
    // The contact budget is a model constant, so the patch leg is meaningful even
    // on a fixture: 75 mm from a seed's drawn radius, not from this measurement.
    assert.equal(CONTACT_BUDGET_M, 0.075);
    const rms = measure.rmsErrorM;
    assert.ok(rms < measure.maxErrorM, 'the RMS is not below the maximum, so nothing varied');
  });

  it('catches a drawn surface that does not match the field', () => {
    const mesh = disc();
    const index = buildTriangleIndex(mesh.geometry);
    // Same seed and shape, 20 % more relief: the mesh is now the wrong ground.
    const wrongField = { ...FIELD, amplitudeM: FIELD.amplitudeM * 1.2 };
    const measure = measureParity({
      drawnAt: (x, z) => drawnHeightAt(index, x, z),
      truthAt: (x, z) => patchLocalSurfaceY(RADIUS, x, z, wrongField, TERRAIN_SKIN_M),
      points: samplePoints(PLAY_RADIUS, { random: 120, grid: 16 }),
    });
    assert.ok(
      measure.maxErrorM > CONTACT_BUDGET_M,
      `a 20 % amplitude error measured only ${measure.maxErrorM} m and passed`,
    );
    assert.ok(measure.worst !== null && Number.isFinite(measure.worst.x), 'no worst point named');
  });

  it('reports a hole as uncovered instead of passing it', () => {
    const mesh = disc();
    const index = buildTriangleIndex(mesh.geometry);
    const measure = measureParity({
      drawnAt: (x, z) => drawnHeightAt(index, x, z),
      truthAt: () => 0,
      points: [{ x: PLAY_RADIUS * 2, z: 0 }],
    });
    assert.equal(measure.samples, 0);
    assert.equal(measure.uncovered, 1);
  });

  it('names the largest cell that passes, and the builder clamps below 1 m', () => {
    // A coarse grid must be reported as failing and a finer one as passing, or
    // the ladder would recommend a cell that buys nothing.
    const coarse = disc(FIELD, 2);
    const coarseIndex = buildTriangleIndex(coarse.geometry);
    const points = samplePoints(PLAY_RADIUS, { random: 0, grid: 14 });
    const coarseResult = measureParity({
      drawnAt: (x, z) => drawnHeightAt(coarseIndex, x, z),
      truthAt: (x, z) => patchLocalSurfaceY(RADIUS, x, z, FIELD, TERRAIN_SKIN_M),
      points,
    });
    const fine = disc(FIELD, 0.5);
    // The shipped builder floors the cell at 1 m; the ladder must say so rather
    // than reporting a 0.5 m grid it never built.
    assert.equal(fine.userData.playDiskCellM, 1);

    const passing = passingCell([{ cellM: 2, maxErrorM: 0.5 }], 0.3);
    assert.equal(passing, null, 'a rung over the budget was accepted');
    const fitting = passingCell(
      [
        { cellM: 2, maxErrorM: 0.5 },
        { cellM: 1, maxErrorM: 0.2 },
      ],
      0.3,
    );
    assert.ok(fitting && fitting.cellM === 1, 'the coarsest fitting rung was not named');
    assert.ok(coarseResult.samples > 0);
  });

  it('catches a vertex that is not the field, which the interior error cannot show', () => {
    // This is the leg that catches an ordinary regression: a vertex is sampled,
    // not interpolated, so a 4 mm shift is already a failure while the interior
    // error of a 2 m cell stays around half a metre either way.
    const mesh = disc();
    const truthAt = (x, z) => patchLocalSurfaceY(RADIUS, x, z, FIELD, TERRAIN_SKIN_M);
    const withinM = PLAY_RADIUS - 0.001;
    const budget = 2 * VERTEX_BUDGET_OF_CELL;
    const eachOf = (geometry, limitM) => (visit) => {
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 1) {
        const x = position.getX(i);
        const z = position.getZ(i);
        if (Math.hypot(x, z) <= limitM) visit(x, z, position.getY(i));
      }
    };
    const built = measureVertices({ each: eachOf(mesh.geometry, withinM), truthAt });
    assert.ok(
      built.maxErrorM <= budget,
      `the shipped builder put a vertex ${built.maxErrorM} m off the field`,
    );
    assert.ok(built.vertices > 1000, `only ${built.vertices} vertices were measured`);

    const shifted = mesh.geometry.clone();
    const position = shifted.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) position.setY(i, position.getY(i) + 0.004);
    const bad = measureVertices({ each: eachOf(shifted, withinM), truthAt });
    assert.ok(bad.maxErrorM > budget, `a 4 mm shift hid inside a ${budget} m budget`);
  });

  it('builds its reference lattice from the field, and interpolates it linearly', () => {
    // A plane is reproduced exactly by bilinear interpolation, and a lattice
    // corner is the field its author sampled: both properties are what make the
    // reference a fair stand-in for an ideal grid.
    const plane = (x, z) => 0.25 * x - 0.75 * z + 3;
    const lattice = fieldLattice({ truthAt: plane, radiusM: 4, cellM: 1 });
    for (const [x, z] of [
      [0, 0],
      [1.5, -2.25],
      [-4, -4],
      [4, 4],
    ]) {
      assert.ok(Math.abs(latticeHeightAt(lattice, x, z) - plane(x, z)) < 1e-9, `${x},${z}`);
    }
    assert.equal(latticeHeightAt(lattice, 5, 0), null, 'a point outside the lattice');
  });

  it('seeds its point sampler, so a failure names the same point twice', () => {
    const a = samplePoints(20, { random: 8, grid: 2, seed: 7 });
    const b = samplePoints(20, { random: 8, grid: 2, seed: 7 });
    assert.deepEqual(a, b);
    const other = samplePoints(20, { random: 8, grid: 2, seed: 8 });
    assert.notDeepEqual(a, other, 'the seed does not reach the sampler');
  });
});
