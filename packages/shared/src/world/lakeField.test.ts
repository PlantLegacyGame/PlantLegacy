/** The lake survey has to agree with what a bowl, a slope and a spillway do. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLakeField } from './lakeField.ts';

const flat = (): number => 0;
const bowl = (x: number, z: number): number => (x * x + z * z < 100 ? -1 : 0.5);
const slope = (x: number): number => x * 0.1;

test('a closed basin fills to its spill level', () => {
  const field = buildLakeField(bowl, { radiusM: 20, cellM: 1, maxDepthM: 4 });
  assert.ok(field.depthAt(0, 0) > 1, `the basin holds water (got ${field.depthAt(0, 0)})`);
  assert.ok(Math.abs(field.surfaceAt(0, 0) - 0.5) < 0.05, 'the surface sits at the rim');
  assert.ok(field.depthAt(15, 15) === 0, 'outside the bowl is dry');
  assert.ok(field.volumeM3 > 0);
  assert.ok(field.waterAreaM2 > 0);
  assert.equal(field.lakeCount, 1);
});

test('a slope drains instead of becoming one long lake', () => {
  const field = buildLakeField(slope, { radiusM: 20, cellM: 1 });
  assert.equal(field.depthAt(0, 0), 0);
  assert.equal(field.waterAreaM2, 0);
  assert.equal(field.lakeCount, 0);
});

test('two hollows divided by a saddle are two bodies', () => {
  const twin = (x: number, z: number): number => {
    if (Math.abs(z) > 6) return 0;
    if (Math.abs(x) < 3) return 2;
    if (Math.abs(x) < 9) return -1;
    return 0;
  };
  const field = buildLakeField(twin, { radiusM: 20, cellM: 1, maxDepthM: 4 });
  assert.equal(field.lakeCount, 2);
  assert.ok(field.depthAt(-6, 0) > 0);
  assert.ok(field.depthAt(6, 0) > 0);
  assert.equal(field.depthAt(0, 0), 0, 'the saddle stays dry');
});

test('a pan shallower than the lake threshold stays dry', () => {
  const pan = (x: number, z: number): number => (x * x + z * z < 64 ? -0.1 : 0);
  const field = buildLakeField(pan, { radiusM: 16, cellM: 1, minDepthM: 0.3 });
  assert.equal(field.lakeCount, 0);
  assert.equal(field.waterAreaM2, 0);
  assert.equal(field.depthAt(0, 0), 0);
});

test('the query is zero outside the surveyed square', () => {
  const field = buildLakeField(flat, { radiusM: 10, cellM: 1 });
  assert.equal(field.depthAt(11, 0), 0);
  assert.equal(field.depthAt(0, -11), 0);
  assert.ok(Number.isNaN(field.surfaceAt(0, 0)));
});

test('the depth cap keeps a bad spill from becoming an ocean', () => {
  const pit = (x: number, z: number): number => (x * x + z * z < 64 ? -20 : 0);
  const field = buildLakeField(pit, { radiusM: 16, cellM: 1, maxDepthM: 2 });
  assert.ok(field.depthAt(0, 0) <= 2.0001);
});
