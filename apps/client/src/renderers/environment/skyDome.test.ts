import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.ts';
import { createSkyDome } from './skyDome.ts';

const CONFIG = {
  terrainRadius: 120,
  skyZenithDay: '#4A7A96',
  skyHorizonDay: '#C8D6D4',
  sunColorDay: '#FFFFFF',
  sunColorNight: '#7088A8',
  sunIntensityDay: 1.4,
  undergroundViewColor: '#241d16',
} as unknown as RenderConfig;

describe('createSkyDome', () => {
  it('keeps its sun and moon uniforms clear of the caller vectors', () => {
    // The celestial pass blanks these uniforms at night - the sun is hidden
    // below the horizon and the moon takes its place. While they aliased
    // `bodies.sunDir` / `bodies.moonDir`, that blanking also overwrote the real
    // sun direction for every reader after it, so the sky's hour grade saw a sun
    // straight down instead of one just below the horizon, and a 4 am sky came
    // out warm red.
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const sunDir = new THREE.Vector3(0.3, -0.9, 0.2);
    const moonDir = new THREE.Vector3(-0.3, 0.9, -0.2);
    const dome = createSkyDome(scene, camera, CONFIG, sunDir, moonDir);
    const uniforms = dome.material.uniforms as {
      uSunDir: { value: THREE.Vector3 };
      uMoonDir: { value: THREE.Vector3 };
    };

    assert.notEqual(uniforms.uSunDir.value, sunDir);
    assert.notEqual(uniforms.uMoonDir.value, moonDir);

    uniforms.uSunDir.value.set(0, -1, 0);
    uniforms.uMoonDir.value.set(0, 1, 0);

    assert.deepEqual(sunDir.toArray(), [0.3, -0.9, 0.2]);
    assert.deepEqual(moonDir.toArray(), [-0.3, 0.9, -0.2]);
  });

  it('paints no earth for a buried eye, and keeps the pit floor', () => {
    // A buried eye gets sky from this dome in every direction: a solid colour
    // around it is the band, not soil, and the earth it stands in is geometry.
    // An eye standing in the opening is a different case - it is not inside the
    // earth, it is in the pit, and the pale air under its horizon reads as a
    // sheet of sky lying along the bottom of the frame - so that eye keeps its
    // earth floor and its real sky above the mouth (R23).
    const dome = createSkyDome(
      new THREE.Scene(),
      new THREE.PerspectiveCamera(),
      CONFIG,
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
    );
    const fragment = dome.material.fragmentShader;
    assert.match(fragment, /uniform float uEyeInPit;/);
    // The dome paints no earth at all. Any flat fill of uEarthColor is the band:
    // a hard-edged brown field with the sky above it, which showed at some
    // heights and angles and turned into the whole screen when it was widened to
    // every direction (2026-11-28). A buried eye gets sky here; the earth is
    // geometry.
    assert.doesNotMatch(fragment, /uEyeUnderGround > 0\.5 && dir\.y/);
    assert.doesNotMatch(
      fragment,
      /gl_FragColor = vec4\(uEarthColor, 1\.0\);\s*#include <colorspace_fragment>\s*return;\s*}\s*\/\/ The eye in the opening/,
    );
    assert.match(fragment, /if \(uEyeInPit > 0\.5 && dir\.y < 0\.0\) \{/);
    // One earth paint, and it is the pit floor's.
    const earthPaints = fragment.match(/gl_FragColor = vec4\(uEarthColor, 1\.0\);/g) ?? [];
    assert.equal(earthPaints.length, 1, 'the dome paints earth somewhere other than the pit floor');
    const uniforms = dome.material.uniforms as { uEyeInPit: { value: number } };
    assert.equal(uniforms.uEyeInPit.value, 0, 'a fresh dome is not in a pit');
  });
});
