/**
 * The plant pass's cavity test and the soil shader must agree on the cut.
 *
 * WGSL is compiled in the browser and cannot import a TypeScript number, so the
 * values that describe the opening are written twice: once in
 * `environment/cavity/profile.ts` for the soil shader and the bowl, and once as
 * `const` in `common.wgsl` for `pitSoilOccludes`. When they disagreed the plant
 * pass used a band of its own (`aperture * 1.45`), which reached past the soil
 * the shader actually draws and hid fragments standing in the open.
 *
 * This is not a WGSL parser. It reads the constants and fails when one of them
 * is not the same number on both sides, or when the test stops using them.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { CAVITY_CUT_OVERREACH, CAVITY_LIP_MIN_RADIUS_M } from '../../environment/cavity/profile.ts';

const DIR = dirname(fileURLToPath(import.meta.url));
const COMMON = readFileSync(join(DIR, 'common.wgsl'), 'utf8');

function wgslConstant(name: string): number {
  const match = COMMON.match(new RegExp(`const ${name}: f32 = ([0-9.]+);`));
  assert.ok(match, `common.wgsl does not declare ${name}`);
  return Number(match[1]);
}

test('the plant pass cavity test uses the soil shader constants', () => {
  assert.equal(wgslConstant('LIP_MIN_RADIUS_M'), CAVITY_LIP_MIN_RADIUS_M);
  assert.equal(wgslConstant('CUT_OVERREACH'), CAVITY_CUT_OVERREACH);
});

test('the cavity test reads those constants instead of numbers of its own', () => {
  const start = COMMON.indexOf('fn pitSoilOccludes');
  assert.ok(start > 0, 'common.wgsl must declare pitSoilOccludes');
  const body = COMMON.slice(start);
  // Up to the next function: the file uses CRLF, so a closing-brace search is
  // not enough and the next declaration is the reliable end marker.
  const fn = body.slice(0, body.indexOf('fn soilOccludes'));
  assert.ok(fn.length > 100, 'pitSoilOccludes must come before soilOccludes');
  assert.match(fn, /LIP_MIN_RADIUS_M/, 'the opening floor must be the shared one');
  assert.match(fn, /CUT_OVERREACH/, 'the hole width must be the shared one');
  assert.doesNotMatch(fn, /\* 1\.\d+/, 'no bare scale factor in the cavity test');
  assert.match(fn, /rootSightApertureBottomY/, 'the cut floor must bound the soil volume');
  assert.match(fn, /rootSightApertureTopY/, 'the cut ceiling must bound the soil volume');
});
