#!/usr/bin/env node
/**
 * Proves the drawn ground equals the ground we simulate, and says what to do
 * when it does not.
 *
 * The authority is the shared field (`terrainHeightAt` through
 * `patchLocalSurfaceY`). The renderer samples that field at grid corners and
 * draws flat triangles between them; this check rebuilds the shipped geometry
 * with the shipped builders, reads it back as a mesh, and compares it with the
 * field.
 *
 * Two things are gated, because they are the two ways to be wrong that someone
 * can act on:
 *
 *   1. the detail patch (0.25 m cells) is the ground a plant stands on - the
 *      client's ground queries and its collider read `detailGridHeightAt`, and
 *      `DrawnGround` raycasts this mesh. It must stay inside the drawn radius of
 *      a seed, or a plant placed at the field height floats off the ground it is
 *      drawn on.
 *   2. every drawn vertex must equal the field it samples, within a thousandth of
 *      its cell. A vertex has no interpolation in it, so this is the leg that
 *      catches an ordinary regression in the builder.
 *
 * One thing is measured and reported, because nothing can be done about it from
 * here: the play disc's interior error, read against an ideal grid of the same
 * cell. No query reads the disc's heights (`DrawnGround` and `MeshPlantRenderer`
 * are given the patch, the Rapier colliders skip `planet-play-disk` by name and
 * walk heightfields instead, the horizon ring reads only its `userData` radii),
 * and a 2 m cell on this ground cannot do better than its cell allows - so its
 * number is context, and the ladder says what a finer cell would buy.
 *
 * Exit 0 when both gates pass and every sampled point has ground under it.
 *
 * Usage: node tools/terrain-parity/check.mjs [--points N]
 */
import * as THREE from 'three';
import {
  createPlayDisk,
  PLAY_DISK_CELL_M,
  PLAY_DISK_RADIUS_M,
  patchLocalSurfaceY,
  TERRAIN_SKIN_M,
} from '../../apps/client/src/renderers/environment/planetSurface.ts';
import { terrainFieldFromConfig } from '../../apps/client/src/renderers/terrain/terrainState.ts';
import {
  createTerrainDetailGrid,
  DETAIL_PATCH_CELL_M,
  DETAIL_PATCH_HALF_M,
  DETAIL_PATCH_SKIN_M,
  detailGridHeightAt,
} from '../../apps/client/src/terrain/terrainDetailPatch.ts';
import {
  buildTriangleIndex,
  CONTACT_BUDGET_M,
  drawnHeightAt,
  fieldLattice,
  LADDER_CELLS_M,
  latticeHeightAt,
  loadConfig,
  measureParity,
  measureVertices,
  passingCell,
  samplePoints,
  VERTEX_BUDGET_OF_CELL,
} from './lib.mjs';

const root = process.cwd();
const args = process.argv.slice(2);
const pointFlag = args.indexOf('--points');
const randomPoints = pointFlag >= 0 ? Math.max(50, Number(args[pointFlag + 1]) || 900) : 900;

const mm = (metres) => `${(metres * 1000).toFixed(1)} mm`;
const seconds = (ms) => `${(ms / 1000).toFixed(1)} s`;
const share = (part, whole) => (whole > 0 ? `${(part / whole).toFixed(2)}x` : 'n/a');

const { terrain, render } = loadConfig(root);
const field = terrainFieldFromConfig(terrain, render.soilDepthM);
const radiusM = render.planetRadiusM;
const playRadiusM = render.terrainRadius ?? PLAY_DISK_RADIUS_M;
const truthAt = (x, z) => patchLocalSurfaceY(radiusM, x, z, field, TERRAIN_SKIN_M);
const failures = [];

console.log('terrain parity — drawn ground vs the shared field');
console.log(
  `  field      seed ${field.seed}, ${field.octaves} octaves at ${field.baseFrequency} /m, ` +
    `amplitude ${field.amplitudeM} m, ridge ${field.ridgeStrength}`,
);
console.log(
  `  river      ${field.riverEnabled ? `on, ${field.riverLengthM} m corridor` : 'off'}` +
    `; radius ${radiusM} m; play disc ${playRadiusM} m at ${PLAY_DISK_CELL_M} m cells`,
);
console.log(
  `  contact    ${mm(CONTACT_BUDGET_M)} on the ground a plant stands on — the drawn ` +
    'radius of a seed (`nodeRenderRadius`)',
);
console.log(
  `  vertices   ${mm(PLAY_DISK_CELL_M * VERTEX_BUDGET_OF_CELL)} at 2 m cells and ` +
    `${mm(DETAIL_PATCH_CELL_M * VERTEX_BUDGET_OF_CELL)} at 0.25 m — a thousandth of a cell, ` +
    'where a vertex should be exact',
);
console.log('  disc       reported, not gated: nothing reads it (see the header)\n');

// 1 — the play disc, built by the renderer's own builder.
const discStarted = performance.now();
const disc = createPlayDisk({
  radiusM,
  field,
  material: new THREE.MeshBasicMaterial(),
  playRadiusM,
  cellSizeM: PLAY_DISK_CELL_M,
});
const discBuiltMs = performance.now() - discStarted;
const index = buildTriangleIndex(disc.geometry);
const discVertices = measureVertices({
  truthAt,
  each: (visit) => {
    const position = disc.geometry.getAttribute('position');
    // The rim wall hangs four metres below the surface: it is the disc's edge, not
    // its ground, so it is skipped rather than measured against the field.
    const withinM = playRadiusM - 0.001;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const z = position.getZ(i);
      if (Math.hypot(x, z) <= withinM) visit(x, z, position.getY(i));
    }
  },
});
const discVertexBudget = PLAY_DISK_CELL_M * VERTEX_BUDGET_OF_CELL;
const discPoints = samplePoints(playRadiusM, { random: randomPoints, grid: 44 });
const discMeasure = measureParity({
  drawnAt: (x, z) => drawnHeightAt(index, x, z),
  truthAt,
  points: discPoints,
});
// The scale the disc's cost is read against: what a grid of the same cell would
// cost on this field if it were built perfectly.
const lattice = fieldLattice({ truthAt, radiusM: playRadiusM, cellM: PLAY_DISK_CELL_M });
const ideal = measureParity({
  drawnAt: (x, z) => latticeHeightAt(lattice, x, z),
  truthAt,
  points: discPoints,
});

console.log('play disc');
console.log(
  `  geometry   ${index.triangles.toLocaleString()} triangles ` +
    `(${index.skipped.toLocaleString()} rim-wall slivers skipped), built in ${seconds(discBuiltMs)}`,
);
console.log(
  `  vertices   max ${mm(discVertices.maxErrorM)} from the field over ` +
    `${discVertices.vertices.toLocaleString()} of them (budget ${mm(discVertexBudget)})` +
    // A worst point is only worth naming when it is above the last printed digit;
    // otherwise it is float32 noise and reads as a finding.
    (discVertices.maxErrorM >= 5e-5 && discVertices.worst
      ? `; worst at (${discVertices.worst.x.toFixed(2)}, ${discVertices.worst.z.toFixed(2)})`
      : ''),
);
console.log(
  `  sample     ${discMeasure.samples.toLocaleString()} points, ` +
    `${discMeasure.uncovered} with no triangle under them`,
);
console.log(
  `  cost       max ${mm(discMeasure.maxErrorM)} ` +
    `(${share(discMeasure.maxErrorM, ideal.maxErrorM)} an ideal ` +
    `${PLAY_DISK_CELL_M} m grid at ${mm(ideal.maxErrorM)}), rms ${mm(discMeasure.rmsErrorM)}` +
    (discMeasure.worst
      ? `; worst at (${discMeasure.worst.x.toFixed(2)}, ${discMeasure.worst.z.toFixed(2)}): ` +
        `drawn ${discMeasure.worst.drawn.toFixed(3)} m, field ${discMeasure.worst.truth.toFixed(3)} m`
      : ''),
);
if (discMeasure.uncovered > 0) {
  failures.push(
    `${discMeasure.uncovered} sampled hole(s): a point inside the play radius has no ` +
      'triangle under it, so the ground is missing there',
  );
}
if (discVertices.maxErrorM > discVertexBudget) {
  failures.push(
    `a disc vertex is ${mm(discVertices.maxErrorM)} from the field at ` +
      `(${discVertices.worst.x.toFixed(2)}, ${discVertices.worst.z.toFixed(2)}), past the ` +
      `${mm(discVertexBudget)} vertex budget. Vertices are sampled, not interpolated, so this ` +
      'is the builder sampling somewhere else — an offset cell, a stale field, a skin counted twice.',
  );
}

// 2 — the fine patch: the ground a plant stands on, and the one interior gate.
const patchStarted = performance.now();
const patchTruthAt = (x, z) => truthAt(x, z) + DETAIL_PATCH_SKIN_M;
const grid = createTerrainDetailGrid(0, 0, DETAIL_PATCH_HALF_M, DETAIL_PATCH_CELL_M, patchTruthAt);
const patchBuiltMs = performance.now() - patchStarted;
const patchVertices = measureVertices({
  truthAt: patchTruthAt,
  each: (visit) => {
    const side = grid.cells + 1;
    for (let row = 0; row < side; row += 1) {
      const z = grid.centerZ - grid.halfSizeM + row * grid.cellSizeM;
      for (let col = 0; col < side; col += 1) {
        const x = grid.centerX - grid.halfSizeM + col * grid.cellSizeM;
        visit(x, z, grid.heights[row * side + col] ?? 0);
      }
    }
  },
});
const patchVertexBudget = DETAIL_PATCH_CELL_M * VERTEX_BUDGET_OF_CELL;
const patchPoints = samplePoints(DETAIL_PATCH_HALF_M * Math.SQRT2, {
  random: Math.max(100, Math.round(randomPoints / 3)),
  grid: 30,
}).filter(
  (point) => Math.abs(point.x) <= DETAIL_PATCH_HALF_M && Math.abs(point.z) <= DETAIL_PATCH_HALF_M,
);
const patchMeasure = measureParity({
  drawnAt: (x, z) => detailGridHeightAt(grid, x, z),
  truthAt: patchTruthAt,
  points: patchPoints,
});

console.log('\ndetail patch (the ground under the player)');
console.log(
  `  geometry   ${grid.cells} cells of ${grid.cellSizeM} m, ${(grid.cells + 1) ** 2} corners, ` +
    `built in ${seconds(patchBuiltMs)}`,
);
console.log(
  `  vertices   max ${mm(patchVertices.maxErrorM)} from the field (budget ${mm(patchVertexBudget)})`,
);
console.log(
  `  sample     ${patchMeasure.samples.toLocaleString()} points, ` +
    `${patchMeasure.uncovered} outside the grid`,
);
console.log(
  `  error      max ${mm(patchMeasure.maxErrorM)} ` +
    `(${share(patchMeasure.maxErrorM, CONTACT_BUDGET_M)} the ${mm(CONTACT_BUDGET_M)} budget), ` +
    `rms ${mm(patchMeasure.rmsErrorM)}` +
    (patchMeasure.worst
      ? `; worst at (${patchMeasure.worst.x.toFixed(2)}, ${patchMeasure.worst.z.toFixed(2)})`
      : ''),
);
if (patchMeasure.uncovered > 0) {
  failures.push(`the detail patch did not answer ${patchMeasure.uncovered} sample(s) inside it`);
}
if (patchVertices.maxErrorM > patchVertexBudget) {
  failures.push(
    `a patch vertex is ${mm(patchVertices.maxErrorM)} from the field it samples, past the ` +
      `${mm(patchVertexBudget)} vertex budget — the patch is not built from the surface it claims.`,
  );
}
if (patchMeasure.maxErrorM > CONTACT_BUDGET_M) {
  failures.push(
    `the detail patch is ${mm(patchMeasure.maxErrorM)} from the field at ` +
      `(${patchMeasure.worst.x.toFixed(2)}, ${patchMeasure.worst.z.toFixed(2)}), past the ` +
      `${mm(CONTACT_BUDGET_M)} contact budget — a seed planted there would float that far ` +
      'above the ground it is drawn on.',
  );
}

// 3 — the ladder. One question: could the disc ever carry contact? It is the
// answer to "why is the patch there", and it is measured against the contact
// budget because that is the only budget in the tool.
const ladderRadius = Math.min(playRadiusM, 128);
const ladderPoints = samplePoints(ladderRadius, { random: 260, grid: 26 });
const rungs = [];
const seen = new Set();
console.log(`\nfallback ladder (${ladderRadius} m sub-disc, same field and builder)`);
for (const requestedM of LADDER_CELLS_M) {
  const started = performance.now();
  const sub = createPlayDisk({
    radiusM,
    field,
    material: new THREE.MeshBasicMaterial(),
    playRadiusM: ladderRadius,
    cellSizeM: requestedM,
  });
  const builtMs = performance.now() - started;
  // The builder clamps its cell. Report what it actually built, and never let a
  // clamped request look like a finer grid than it is.
  const cellM = sub.userData.playDiskCellM ?? requestedM;
  if (seen.has(cellM)) {
    console.log(
      `  ${requestedM} m requested, ${cellM} m built (clamped) — same grid as the row above, skipped`,
    );
    continue;
  }
  seen.add(cellM);
  const subIndex = buildTriangleIndex(sub.geometry);
  const result = measureParity({
    drawnAt: (x, z) => drawnHeightAt(subIndex, x, z),
    truthAt,
    points: ladderPoints,
  });
  rungs.push({ cellM, maxErrorM: result.maxErrorM, builtMs });
  const verdict = result.maxErrorM <= CONTACT_BUDGET_M ? 'meets contact' : 'over contact';
  console.log(
    `  ${cellM} m cells  max ${mm(result.maxErrorM)}  ${verdict} by ` +
      `${share(result.maxErrorM, CONTACT_BUDGET_M)}  ` +
      `(${subIndex.triangles.toLocaleString()} tris, ${seconds(builtMs)})`,
  );
}
const passing = passingCell(rungs, CONTACT_BUDGET_M);
if (passing) {
  console.log(
    `  fallback   ${passing.cellM} m cells would carry contact (max ${mm(passing.maxErrorM)} on ` +
      'this sub-disc).',
  );
} else {
  // Read the finest rung rather than repeating its numbers as prose: this branch
  // is the documented reason contact lives on the patch, so it must not go stale.
  const finest = rungs[rungs.length - 1];
  const fullVertices =
    Math.ceil(playRadiusM / finest.cellM) * Math.ceil((2 * Math.PI * playRadiusM) / finest.cellM);
  console.log(
    `  fallback   no buildable cell reaches contact: at ${finest.cellM} m the same sub-disc`,
  );
  console.log(
    `             still costs ${mm(finest.maxErrorM)} (${share(finest.maxErrorM, CONTACT_BUDGET_M)} ` +
      `the seed radius) for ${(fullVertices / 1e6).toFixed(1)} M vertices over the full disc.`,
  );
  console.log(
    '             That is why the 0.25 m detail patch carries contact and the disc stays a',
  );
  console.log('             backdrop; if a consumer ever needs the disc, that is the cost.');
}

console.log('');
if (failures.length > 0) {
  console.error('terrain parity FAILED');
  for (const failure of failures) console.error(`  - ${failure}`);
  console.error('\n  next, in order:');
  console.error(
    '    1. run `pnpm bake:config`. The client draws from the baked copy of these configs,\n' +
      '       so a stale bake means the ground measured here is not the ground on screen.',
  );
  console.error(
    '    2. if a vertex is off, the builder is sampling the wrong surface or the wrong\n' +
      '       point: compare the `patchLocalSurfaceY`/`rawTerrainY` call and the skin it adds\n' +
      '       in renderers/environment/planetSurface.ts and terrain/terrainDetailPatch.ts.',
  );
  console.error(
    '    3. if the patch is over its contact budget, the ground got sharper than 0.25 m can\n' +
      '       follow (seed, surface_amplitude_m, surface_base_frequency, surface_octaves,\n' +
      '       ridge_strength or the river_* keys in config/terrain.json): lower\n' +
      '       DETAIL_PATCH_CELL_M in terrain/terrainDetailPatch.ts, and expect the vertex\n' +
      '       count to quadruple.',
  );
  console.error(
    '    4. the budgets are derived: contact is nodeRenderRadius("seed", 1) and a vertex is a\n' +
      '       thousandth of its cell. They move when the model moves. Editing them to turn this\n' +
      '       green means the drift they exist to catch has already happened.',
  );
  process.exit(1);
}
console.log(
  `terrain parity OK — patch at ${share(patchMeasure.maxErrorM, CONTACT_BUDGET_M)} the ` +
    `contact budget, every vertex within a thousandth of its cell, disc at ` +
    `${share(discMeasure.maxErrorM, ideal.maxErrorM)} an ideal ${PLAY_DISK_CELL_M} m grid ` +
    `(reported), on ${(discMeasure.samples + patchMeasure.samples).toLocaleString()} sampled points`,
);
