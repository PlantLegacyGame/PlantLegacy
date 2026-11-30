/** Standing water has to behave like water, not like a drawn shape. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createSurfaceWaterField } from './surfaceWaterField.ts';

const STEP = 1 / 20;

/** A bowl four metres across, with the rim a half metre higher. */
const bowl = (x: number, z: number): number => (x * x + z * z < 9 ? -0.2 : 0.3);

test('rain runs off the bank and pools in the hollow', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.addRain(0.02);
  for (let i = 0; i < 200; i += 1) field.update(STEP, 0, 0, 0);
  const depth = field.depthAt(0.5, 0.5);
  const bank = field.depthAt(11, 11);
  assert.ok(depth > 0.001, `the hollow holds water (got ${depth})`);
  assert.ok(depth > bank, `the hollow holds more than the bank (${depth} vs ${bank})`);
  assert.ok(field.coverage() > 0 && field.coverage() <= 1);
});

test('a lowered bed deepens the water it holds instead of draining it', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.addRain(0.02);
  for (let i = 0; i < 200; i += 1) field.update(STEP, 0, 0, 0);
  const before = field.depthAt(0.5, 0.5);
  const dryBefore = field.depthAt(11, 11);
  assert.ok(before > 0.01, `the hollow starts wet (got ${before})`);

  // A crater drops the bowl's bed half a metre; the surface stays put, so the
  // column gets half a metre deeper and water outside the bowl keeps its level.
  field.setTerrainSampler((x, z) => (x * x + z * z < 9 ? -0.7 : 0.3));
  const after = field.depthAt(0.5, 0.5);
  assert.ok(
    Math.abs(after - (before + 0.5)) < 1e-4,
    `the column deepens by the drop (${before} -> ${after})`,
  );
  assert.ok(
    Math.abs(field.depthAt(11, 11) - dryBefore) < 1e-6,
    'water outside the bowl is not deepened by the re-sample',
  );
});

test('a lowered bed carries the cave river with the surface', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.addRain(0.02);
  for (let i = 0; i < 200; i += 1) field.update(STEP, 0, 0, 0);
  const cave = field.underground;
  assert.ok(cave, 'the cave river is solved by default');
  const before = cave.depthAt(0.5, 0.5);
  assert.ok(before > 0, `the cave holds water (got ${before})`);

  field.setTerrainSampler((x, z) => (x * x + z * z < 9 ? -0.7 : 0.3));
  const after = cave.depthAt(0.5, 0.5);
  assert.ok(
    Math.abs(after - (before + 0.5)) < 1e-4,
    `the cave column deepens by the drop (${before} -> ${after})`,
  );
});

test('the texture carries the water surface above the ground it covers', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.addRain(0.02);
  for (let i = 0; i < 200; i += 1) field.update(STEP, 0, 0, 0);
  const data = field.texture.image.data as Float32Array;
  // Cell (12, 12) covers world (0.5, 0.5): the middle of the bowl.
  const index = (12 * field.cells + 12) * 4;
  const surface = data[index] ?? 0;
  const depth = data[index + 2] ?? 0;
  assert.ok(Math.abs(surface - (bowl(0.5, 0.5) + depth)) < 1e-5);
  assert.ok(depth > 0.001);
  // Every wet cell is also damp, which is what draws the shoreline.
  assert.ok((data[index + 1] ?? 0) > 0);
});

test('a lake the terrain already holds is drawn and does not drain away', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.setLakeSurfaceSampler((x, z) => (x * x + z * z < 9 ? 0.2 : Number.NaN));
  field.update(STEP, 0, 0, 0);
  const depth = field.depthAt(0.5, 0.5);
  assert.ok(Math.abs(depth - 0.4) < 1e-4, `the basin starts full (got ${depth})`);
  assert.ok(field.volumeM3() > 0);

  const data = field.texture.image.data as Float32Array;
  const index = (12 * field.cells + 12) * 4;
  assert.ok(Math.abs((data[index] ?? 0) - 0.2) < 1e-5);
  assert.ok((data[index + 2] ?? 0) > 0.3);

  for (let i = 0; i < 400; i += 1) field.update(STEP, 0, 0, 0);
  assert.ok(Math.abs(field.depthAt(0.5, 0.5) - 0.4) < 1e-4, 'clear weather does not empty a lake');
});

test('a lake holds one level across a carved channel', () => {
  // The bed is a basin with a deep strip cut through it. The lake surface is a
  // fixed level, as the basin survey supplies it; if the field stored a depth
  // per cell instead, the surface would follow the cut down and the lake would
  // have a trench in it.
  const bed = (x: number, z: number): number =>
    (x * x + z * z < 36 ? -1 : 0.5) - (Math.abs(x) < 1 ? 1.5 : 0);
  const lakeLevel = (x: number, z: number): number => (x * x + z * z < 36 ? 0.5 : Number.NaN);
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bed);
  field.setLakeSurfaceSampler(lakeLevel);
  field.update(STEP, 0, 0, 0);

  const data = field.texture.image.data as Float32Array;
  const cell = (worldX: number, worldZ: number): number =>
    (Math.floor((worldZ - field.originZ) / field.cellSizeM) * field.cells +
      Math.floor((worldX - field.originX) / field.cellSizeM)) *
    4;
  const channel = cell(0.5, 0.5);
  const bank = cell(4.5, 0.5);
  assert.ok(
    Math.abs((data[channel] ?? 0) - 0.5) < 1e-5,
    'the channel surface stays at the lake level',
  );
  assert.ok(Math.abs((data[bank] ?? 0) - 0.5) < 1e-5, 'the bank surface is the same level');
  assert.ok((data[channel + 2] ?? 0) > (data[bank + 2] ?? 0), 'the channel is deeper');
});

test('snow settles where it falls instead of running downhill', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.setMode('snow');
  for (let i = 0; i < 400; i += 1) field.update(STEP, 0, 0, 1);
  const hollow = field.depthAt(0.5, 0.5);
  const bank = field.depthAt(9, 9);
  assert.ok(hollow > 0.0005, `the drift builds (got ${hollow})`);
  // A drift is as deep on the bank as in the dip: no flow, so no pooling.
  assert.ok(Math.abs(hollow - bank) < 0.004, `flat cover (${hollow} vs ${bank})`);
  assert.equal(field.mode(), 'snow');
});

test('a short walk does not drag the grid, and the pool stays where it is', () => {
  // The recentre test measured the anchor against the origin instead of the
  // centre. The origin is `anchor - extent`, so that distance is extent * sqrt(2)
  // on every update: the field recentred continuously and the water slid with
  // the camera. Both halves are pinned here - the origin must not move for a walk
  // inside the middle half, and the water must still be at the same world point
  // afterwards.
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.addRain(0.02);
  for (let i = 0; i < 200; i += 1) field.update(STEP, 0, 0, 0);
  const before = field.depthAt(0.5, 0.5);
  assert.ok(before > 0.001, `the hollow pooled first (got ${before})`);
  const originX = field.originX;
  const originZ = field.originZ;
  for (let i = 0; i < 20; i += 1) field.update(STEP, (i + 1) * 0.1, 0, 0);
  assert.equal(field.originX, originX, 'a two-metre walk must not move the grid');
  assert.equal(field.originZ, originZ);
  const after = field.depthAt(0.5, 0.5);
  assert.ok(
    Math.abs(after - before) < before * 0.25 + 1e-4,
    `the pool stays put (${before} -> ${after})`,
  );
});

test('disposing the field releases both the surface and cave textures', () => {
  const field = createSurfaceWaterField({
    cells: 16,
    extentM: 8,
    dampHaloCells: 0,
    underground: true,
  });
  const cave = field.underground;
  assert.ok(cave);
  let surfaceDisposed = 0;
  let caveDisposed = 0;
  field.texture.addEventListener('dispose', () => {
    surfaceDisposed += 1;
  });
  cave.texture.addEventListener('dispose', () => {
    caveDisposed += 1;
  });
  field.dispose();
  assert.equal(surfaceDisposed, 1);
  assert.equal(caveDisposed, 1, 'the cave texture leaked');
});

test('the field follows the player without draining what it carries', () => {
  const field = createSurfaceWaterField({ cells: 24, extentM: 12, dampHaloCells: 0 });
  field.setTerrainSampler(bowl);
  field.update(STEP, 0, 0, 1);
  field.addRain(0.02);
  for (let i = 0; i < 100; i += 1) field.update(STEP, 0, 0, 0);
  const before = field.volumeM3();
  assert.ok(before > 0);
  // A step of a few metres re-centres the grid; the water it still covers
  // comes with it instead of being thrown away under the player's feet.
  field.update(STEP, 6, 0, 0);
  assert.ok(Math.abs(field.volumeM3() - before) <= before * 0.25);
  assert.ok(field.originX < 0);
});
