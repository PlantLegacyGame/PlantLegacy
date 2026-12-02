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

test('the globe keeps a twilight band and a lit deck', () => {
  // "1 side of the planet is completely pitch black and has no transitional
  // terminator except the clouds globally are all the same colour" (2026-12-01).
  // Each half of that is a term in this shader, and every one of them can be
  // deleted or flattened without breaking a compile, so pin them.
  const fragment = material.fragmentShader;
  // A band on the geometric terminator, not on the relief-tilted normal.
  assert.match(fragment, /float geoDot = dot\(normal, uSunDir\);/);
  assert.match(fragment, /float twilight = smoothstep\(-0\.34, 0\.0, geoDot\)/);
  assert.match(fragment, /colour \+= twilightTint \* twilight \* 0\.20 \* shade;/);
  // The night side keeps a floor rather than going to black.
  assert.match(fragment, /vec3 colour = surface \* \(0\.035 \+ 0\.965 \* lit\) \* shade;/);
  // The deck is lit by the same sun as the body under it.
  assert.match(
    fragment,
    /vec3 dayCloud = cloudTone \* \(0\.30 \+ 0\.80 \* clamp\(sunDot, 0\.0, 1\.0\)\);/,
  );
  assert.match(fragment, /vec3 nightCloud = mix\(uHaze \* 0\.16,/);
  assert.match(fragment, /vec3 deckTone = mix\(nightCloud, dayCloud, lit\);/);
});
