import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { shaderErrors, varyings } from './glslCompile.ts';
import { createOrbitalShell } from './orbitalShell.ts';

const PALETTE = {
  soilLow: new THREE.Color('#3a2a1d'),
  soilHigh: new THREE.Color('#a08a6a'),
  vegetation: new THREE.Color('#3f5a34'),
  haze: new THREE.Color('#9fc4d8'),
  seaDeep: new THREE.Color('#20404a'),
  seaShallow: new THREE.Color('#6fa3a8'),
};

const material = createOrbitalShell(100_000, PALETTE).mesh.material as THREE.ShaderMaterial;

test('the orbital vertex shader compiles', async () => {
  assert.deepEqual(await shaderErrors(material.vertexShader, 'vertex'), []);
});

test('the orbital fragment shader compiles', async () => {
  assert.deepEqual(await shaderErrors(material.fragmentShader, 'fragment'), []);
});

test('the vertex outputs are exactly the fragment inputs', () => {
  // Compiling each stage separately cannot see this: three links them, and a
  // varying the fragment declares but the vertex never writes is a link error in
  // the browser alone. The shell is one ShaderMaterial, so the lists are the
  // contract between the two stages.
  const vertex = varyings(material.vertexShader);
  const fragment = varyings(material.fragmentShader);
  assert.ok(vertex.length > 0, 'the vertex stage declares no varyings');
  assert.deepEqual(vertex, fragment);
});
