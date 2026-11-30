/**
 * Every hand-written shader material compiles, in both stages, on `pnpm verify`.
 *
 * `glslCompile.ts` is the harness the orbital shell test uses; this is the same
 * pass over the rest of the client's own shader programs, so a reserved word, a
 * typo in a uniform or a varying that one stage declares and the other does not
 * fails in Node instead of as a link error in the browser.
 *
 * Not covered, and why: `PlantRenderer` builds its SDF material per plant, so it
 * needs a plant and a scene update, and `PostPipeline` needs a real
 * `WebGLRenderer`. The three `onBeforeCompile` patches (`ground`,
 * `cavity/bowlMesh`, `standardAtmosphere`) have no shader of their own; they are
 * compiled through three's assembled program in `patchedStandardShaders.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.ts';
import { createAtmosphereShell } from './atmosphereShell.ts';
import { createCloudShell } from './cloudShell.ts';
import { applyConfigPalette, shaderErrors, varyings } from './glslCompile.ts';
import { createRainSystem } from './rainSystem.ts';
import { createSkyDome } from './skyDome.ts';
import { createWaterMaterial } from './waterMaterial.ts';

// The water material and the rain resolve palette roles while they are built, so
// the palette has to be in place first - the same order `main.ts` uses.
applyConfigPalette();

const renderConfig = {
  terrainRadius: 1000,
  rainParticleCount: 8,
  rainBoxHeight: 50,
  rainBoxWidth: 50,
} as unknown as RenderConfig;

const sunDir = new THREE.Vector3(0, 1, 0);
const moonDir = new THREE.Vector3(0, -1, 0);

const MATERIALS: Array<[string, THREE.ShaderMaterial]> = [
  [
    'atmosphereShell',
    createAtmosphereShell({ radiusM: 100_000 }).mesh.material as THREE.ShaderMaterial,
  ],
  ['cloudShell', createCloudShell({ radiusM: 100_000 }).mesh.material as THREE.ShaderMaterial],
  ['waterMaterial', createWaterMaterial().material],
  [
    'skyDome',
    createSkyDome(new THREE.Scene(), new THREE.PerspectiveCamera(), renderConfig, sunDir, moonDir)
      .material as THREE.ShaderMaterial,
  ],
  ['rainSystem', createRainSystem(new THREE.Scene(), renderConfig, true).material],
];

test('the rain tier budget reduces the dropped instances', () => {
  const rain = createRainSystem(new THREE.Scene(), renderConfig, true);
  const geometry = rain.mesh.geometry as THREE.InstancedBufferGeometry;
  assert.equal(geometry.instanceCount, 8);
  rain.setDensityScale(0.25);
  assert.equal(geometry.instanceCount, 2);
  rain.setDensityScale(1);
  assert.equal(geometry.instanceCount, 8);
});

for (const [name, material] of MATERIALS) {
  test(`${name} compiles in both stages`, async () => {
    assert.deepEqual(await shaderErrors(material.vertexShader, 'vertex'), []);
    assert.deepEqual(await shaderErrors(material.fragmentShader, 'fragment'), []);
  });

  test(`${name} writes exactly the varyings its fragment reads`, () => {
    const vertex = varyings(material.vertexShader);
    assert.ok(vertex.length > 0, `${name} declares no varyings, so the match is empty`);
    assert.deepEqual(vertex, varyings(material.fragmentShader));
  });
}
