import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import { type PlanetReliefParams, planetReliefAt, planetSeaBedAt } from './planetRelief.ts';

const RADIUS = 100_000;
// planetSeaBedAt only reads the terrain field when there is no relief field; the
// tests below always pass PARAMS, so the shape is all that matters.
const NO_FIELD = {} as Parameters<typeof planetSeaBedAt>[2];
const PARAMS: PlanetReliefParams = {
  amplitudeM: 160,
  seed: 1234,
  surfaceRadiusM: RADIUS,
  holdoffM: 6_200,
  rampM: 1_800,
};

/** A direction at `arcM` metres of arc from the pole (about +Y). */
function directionAtArc(arcM: number, azimuth = 0): THREE.Vector3 {
  const angle = arcM / RADIUS;
  return new THREE.Vector3(
    Math.sin(angle) * Math.cos(azimuth),
    Math.cos(angle),
    Math.sin(angle) * Math.sin(azimuth),
  );
}

describe('planet relief', () => {
  it('is exactly zero inside the authored patches and continuous out of them', () => {
    for (const arc of [0, 500, 3_000, 6_199.9]) {
      assert.equal(planetReliefAt(directionAtArc(arc), PARAMS), 0);
    }
    // At the end of the ramp it is fully grown, and it reached zero smoothly.
    const atHoldoff = planetReliefAt(directionAtArc(PARAMS.holdoffM), PARAMS);
    const justPast = planetReliefAt(directionAtArc(PARAMS.holdoffM + 1), PARAMS);
    assert.equal(atHoldoff, 0);
    assert.ok(Math.abs(justPast) < PARAMS.amplitudeM * 0.01);
  });

  it('has relief everywhere beyond the play area, not one flat ball', () => {
    const samples: number[] = [];
    for (let azimuth = 0; azimuth < Math.PI * 2; azimuth += 0.4) {
      for (const arc of [20_000, 60_000, 140_000, 250_000]) {
        samples.push(planetReliefAt(directionAtArc(arc, azimuth), PARAMS));
      }
    }
    const min = Math.min(...samples);
    const max = Math.max(...samples);
    assert.ok(max - min > PARAMS.amplitudeM * 0.4, `relief span ${max - min}`);
    assert.ok(max <= PARAMS.amplitudeM * (1 - 0.55) + 1e-6);
    assert.ok(min >= -PARAMS.amplitudeM * 0.55 - 1e-6);
  });

  it('beds the sea on the whole field, lifted to the dry floor at the play area', () => {
    // The mask's waterline, the sea's vertices and the per-fragment water test all
    // read this one function. It has to keep the dry floor: without it the authored
    // dip around the pole tests as sea and the disc paints water over the ground
    // the player stands on.
    assert.equal(planetSeaBedAt(directionAtArc(0), PARAMS, NO_FIELD, 0, 0), 8);
    const held = planetSeaBedAt(directionAtArc(2_000), PARAMS, NO_FIELD, 0, 0);
    assert.ok(held >= 8, `bed ${held}`);
    // Past the floor's fade it is the relief itself, at full detail: a filtered
    // field collapses towards its mean (sea level), which is how the mask came to
    // paint a third of the world as ocean.
    const far = directionAtArc(120_000);
    assert.equal(
      planetSeaBedAt(far, PARAMS, NO_FIELD, 5_000_000, 5_000_000),
      planetReliefAt(far, PARAMS),
    );
  });

  it('is seamless at the antimeridian and around the poles', () => {
    const a = directionAtArc(80_000, 0);
    const b = directionAtArc(80_000, Math.PI * 2 - 1e-9);
    // A seam would be metres of step; a millimetre is float noise amplified by
    // the field's finest octave (160 m wavelength, so the gradient is steep).
    assert.ok(Math.abs(planetReliefAt(a, PARAMS) - planetReliefAt(b, PARAMS)) < 0.002);
    for (const azimuth of [0, 1.1, 2.4, 4.9]) {
      const pole = new THREE.Vector3(0, -1, 0);
      assert.ok(Number.isFinite(planetReliefAt(pole, PARAMS)));
      assert.ok(Number.isFinite(planetReliefAt(directionAtArc(314_000, azimuth), PARAMS)));
    }
  });
});
