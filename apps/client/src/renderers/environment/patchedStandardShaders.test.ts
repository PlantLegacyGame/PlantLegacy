/**
 * The three `onBeforeCompile` patches, compiled as three really builds them.
 *
 * Ground, the cavity bowl and the standard-atmosphere patch do not own a shader:
 * they splice GLSL into three's `standard` program. `assembleThreeProgram` runs
 * three's own `WebGLProgram` against a stub context that records
 * `shaderSource`, so the strings here include three's prefix, the resolved
 * `#include` chunks, the light defines and the GLSL 3 conversion - not a
 * reimplementation that could drift.
 *
 * Two honest limits, both visible below:
 *
 * - the prefix bakes the *scene*: light counts are passed in as the game's rig
 *   (one sun, one hemisphere) because a Node test has no scene to count;
 * - glslang cannot parse the identifier `average` at all - a three-line ES 3.00
 *   shader with `float average(...)` fails as a redeclaration, which no driver
 *   does, and three's prefix defines exactly that helper. Renaming it is the one
 *   change made to three's text, and the count is asserted so it stays the only
 *   one.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.ts';
import { createCavityBowl } from './cavity/bowlMesh.ts';
import { applyConfigPalette, glslErrors, undefinedTokens, varyings } from './glslCompile.ts';
import { createGround } from './ground.ts';
import { createGroundCover } from './groundCover.ts';
import { createRootSightUniforms } from './rootSightUniforms.ts';
import { applyAtmosphereToStandardMaterial } from './standardAtmosphere.ts';
import { assembleThreeProgram } from './threeProgram.ts';

applyConfigPalette();

/** glslang's one blind spot: see the note above. */
function forGlslang(source: string): string {
  return source.replace(/\baverage\b/g, 'threeAverage');
}

const groundConfig = {
  planetRadiusM: 0,
  terrainRadius: 100,
  terrainMeshSubdivisions: 4,
  soilGrainStrength: 1,
  soilMineralStrength: 1,
} as unknown as RenderConfig;

const groundCoverConfig = {
  groundCoverEnabled: true,
  groundCoverMaxInstances: 8,
  groundCoverWidthRatio: 0.08,
  groundCoverWindStrength: 0.2,
  groundCoverWindSpeed: 1.5,
  groundCoverRadiusM: 10,
  groundCoverFadeStart: 0.7,
} as unknown as RenderConfig;

const atmosphereMaterial = new THREE.MeshStandardMaterial();
applyAtmosphereToStandardMaterial(atmosphereMaterial);

/** Each patch, and one uniform only its GLSL declares, to prove it was applied. */
const PATCHED = [
  {
    name: 'ground',
    uniform: 'uRootSightProgress',
    material: createGround(new THREE.Scene(), groundConfig, createRootSightUniforms()).material,
  },
  {
    name: 'bowlMesh',
    uniform: 'uBowlEye',
    material: createCavityBowl(new THREE.Color('#5a4a32'), new THREE.Color('#3c3020'))
      .material as THREE.MeshStandardMaterial,
  },
  { name: 'standardAtmosphere', uniform: 'uAtmoExtinction', material: atmosphereMaterial },
  {
    name: 'groundCover',
    uniform: 'uCoverTime',
    material: createGroundCover(new THREE.Scene(), groundCoverConfig, false).mesh
      .material as THREE.MeshLambertMaterial,
    // The layer is only ever drawn from an InstancedMesh with per-instance
    // tints; the shader's attribute declarations depend on both defines.
    options: { instancing: true, instancingColor: true },
  },
].map((patch) => ({
  ...patch,
  program: assembleThreeProgram(patch.material, 'options' in patch ? patch.options : {}),
}));

for (const { name, uniform: patchUniform, program } of PATCHED) {
  test(`${name} compiles as three assembles it`, async () => {
    assert.deepEqual(await glslErrors(forGlslang(program.vertex), 'vertex', `${name}.vertex`), []);
    assert.deepEqual(
      await glslErrors(forGlslang(program.fragment), 'fragment', `${name}.fragment`),
      [],
    );
  });

  test(`${name} carries no undefined token`, () => {
    assert.deepEqual(undefinedTokens(program.vertex), [], `${name}.vertex`);
    assert.deepEqual(undefinedTokens(program.fragment), [], `${name}.fragment`);
  });

  test(`${name} is three's own program with this patch inside it`, () => {
    for (const source of [program.vertex, program.fragment]) {
      assert.match(source, /^#version 300 es/, `${name}: not the GLSL 3 program three builds`);
      assert.match(source, /#define SHADER_NAME/, `${name}: no three prefix`);
    }
    assert.ok(
      program.vertex.includes(patchUniform) || program.fragment.includes(patchUniform),
      `${name}: the patch never reached the program (no ${patchUniform})`,
    );
  });

  test(`${name} writes every varying its fragment reads`, () => {
    // One direction only, unlike the hand-written materials: three's vertex stage
    // declares the whole UV set (`vDisplacementMapUv` and friends) and the
    // fragment declares only what it samples, and an output nobody reads is legal
    // - the link only fails on a fragment input the vertex never writes.
    const vertex = varyings(program.vertex);
    assert.ok(vertex.length > 0, `${name}: no varyings, so the match is empty`);
    const written = new Set(vertex);
    assert.deepEqual(
      varyings(program.fragment).filter((varying) => !written.has(varying)),
      [],
    );
  });
}

test('the undefined guard finds what broke the harness once', () => {
  // The real shape: a parameter three never received, printed into a define.
  const broken = '#version 300 es\n#if undefined > 0\n#endif\n';
  assert.deepEqual(undefinedTokens(broken), ['2: #if undefined > 0']);
  assert.deepEqual(undefinedTokens('#version 300 es\n#define NUM_DIR_LIGHTS 1\n'), []);
});

test('the only change to three text is the identifier glslang cannot parse', () => {
  // If a future glslang accepts `average`, this fails and the rename can go.
  const program = PATCHED.find((patch) => patch.name === 'standardAtmosphere')?.program;
  assert.ok(program);
  const renames = (source: string) => source.match(/\baverage\b/g)?.length ?? 0;
  const replacements = (source: string) => source.match(/\bthreeAverage\b/g)?.length ?? 0;
  for (const source of [program.vertex, program.fragment]) {
    assert.equal(renames(forGlslang(source)), 0);
    assert.equal(replacements(forGlslang(source)), renames(source));
  }
});
