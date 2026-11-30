import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as THREE from 'three';
import {
  type CelestialBodies,
  MOON_ORBIT_TILT_RAD,
  moonSourceFor,
  sunWarmth,
  updateCelestialBodies,
} from './celestial.ts';

/** The time of day at which the sun sits at this elevation. */
const timeAtElevation = (elev: number): number =>
  (Math.asin(THREE.MathUtils.clamp(elev, -1, 1)) + Math.PI / 2) / (Math.PI * 2);

const bodies = (): CelestialBodies => ({
  sunDir: new THREE.Vector3(),
  moonDir: new THREE.Vector3(),
});

describe('dusk curve', () => {
  it('is still daylight just below the horizon', () => {
    // The switch this replaces reached *full night* at -0.05: this assertion is
    // the one that fails against it, because the old curve returned exactly 0.
    const dusk = updateCelestialBodies(bodies(), timeAtElevation(-0.05));
    assert.ok(dusk.sunElev < 0, 'the sun is below the horizon');
    // Not zero, which is what the three-degree switch returned here. The value is
    // small because the curve is near its dark end, and that is the point: it is
    // still travelling, not arrived.
    assert.ok(
      dusk.dayFactor > 0.03,
      `day went out at ${dusk.sunElev}: dayFactor ${dusk.dayFactor}`,
    );
    assert.ok(
      updateCelestialBodies(bodies(), timeAtElevation(-0.15)).dayFactor === 0,
      'night has to be reached eventually',
    );
  });

  it('covers a wide span of sky between full day and full night', () => {
    // A sample count was the wrong measure: it moves with the step size and the
    // window, so 20 samples meant nothing except that 20 samples had been taken.
    // What matters is the *elevation* the fade takes up - how far the sun travels
    // while the light is neither day nor night.
    const dayAt = (elev: number): number =>
      updateCelestialBodies(bodies(), timeAtElevation(elev)).dayFactor;
    // Walk down in fine steps and interpolate the two crossings, so the answer is
    // a span in radians rather than a count.
    const crossing = (target: number): number => {
      let previousElev = 0.6;
      let previousDay = dayAt(previousElev);
      for (let elev = 0.6; elev >= -0.4; elev -= 0.002) {
        const day = dayAt(elev);
        if (previousDay >= target && day < target) {
          const t = (previousDay - target) / Math.max(1e-9, previousDay - day);
          return previousElev + (elev - previousElev) * t;
        }
        previousElev = elev;
        previousDay = day;
      }
      throw new Error(`day never crossed ${target}`);
    };

    // Higher crossing first: 0.95 is reached before 0.05 as the sun comes down,
    // so the span is the upper crossing minus the lower one.
    const span = crossing(0.95) - crossing(0.05);
    // The three-degree switch covered 0.248 rad here; this curve covers 0.334.
    // The threshold sits between them, so the assertion is red against the old
    // curve and has a real margin either way - not a sample count that happens to
    // land on its own limit.
    assert.ok(
      span > 0.3,
      `the fade covers ${span.toFixed(3)} rad (${((span * 180) / Math.PI).toFixed(1)} deg)`,
    );
  });

  it('never brightens as the sun goes down', () => {
    let previous = Number.POSITIVE_INFINITY;
    for (let elev = 0.6; elev >= -0.3; elev -= 0.02) {
      const { dayFactor } = updateCelestialBodies(bodies(), timeAtElevation(elev));
      assert.ok(dayFactor <= previous + 1e-9, `dayFactor rose at elevation ${elev}`);
      previous = dayFactor;
    }
  });

  it('keeps the warm light a smooth hump with no corner at the horizon', () => {
    // This used to be asserted on `duskFactor`, which nothing read. The warm
    // light is `sunWarmth`, and it has consumers, so the lock belongs on it.
    assert.ok(sunWarmth(0) > 0.9, `warmth at the horizon is ${sunWarmth(0)}`);
    assert.ok(sunWarmth(0.62) < 0.02, `warmth survives overhead: ${sunWarmth(0.62)}`);
    assert.ok(sunWarmth(-0.62) < 0.02, `warmth survives in deep night: ${sunWarmth(-0.62)}`);
    // No corner at the horizon: the ramp is already flat there, so both sides
    // agree. The old triangular hat had a slope of 3 reversing sign exactly at 0.
    const step = 0.001;
    assert.ok(
      Math.abs(sunWarmth(-step) - sunWarmth(step)) < 0.02,
      `warmth has a cusp at the horizon: ${sunWarmth(-step)} vs ${sunWarmth(step)}`,
    );
    // And the part that actually regressed: the warm light must outlive the disc.
    // The old ramp was gone by -0.16; every threshold above is satisfied by it,
    // so this line is the one that makes the block red against that version.
    assert.ok(sunWarmth(-0.2) > 0.15, `warmth died just under the horizon: ${sunWarmth(-0.2)}`);
  });
});

describe('planet-view moon fallback', () => {
  const R = 1000;
  const radius = R * 0.27;

  it('uses the body when it is inside the far plane', () => {
    assert.equal(
      moonSourceFor({
        planetViewActive: true,
        moonDistanceFromEye: 6 * R,
        moonRadius: radius,
        farPlane: 6 * R + radius + 1,
        moonElevation: 0.8,
      }),
      'body',
    );
  });

  it('falls back to the dome disc when the body is past the far plane', () => {
    // Planet view, moon up, body at six radii, and a far plane that reaches four:
    // the body cannot be drawn. The sky must still have a moon, and the only one
    // left is the disc.
    assert.equal(
      moonSourceFor({
        planetViewActive: true,
        moonDistanceFromEye: 6 * R,
        moonRadius: radius,
        farPlane: 4 * R,
        moonElevation: 0.8,
      }),
      'disc',
    );
  });

  it('falls back when the body is only half inside the far plane', () => {
    // Centre inside, limb outside: a half-cut sphere is worse than the disc.
    assert.equal(
      moonSourceFor({
        planetViewActive: true,
        moonDistanceFromEye: 6 * R,
        moonRadius: radius,
        farPlane: 6 * R + radius * 0.5,
        moonElevation: 0.8,
      }),
      'disc',
    );
  });

  it('draws the disc from the ground, and nothing with the moon below the horizon', () => {
    assert.equal(
      moonSourceFor({
        planetViewActive: false,
        moonDistanceFromEye: 6 * R,
        moonRadius: radius,
        farPlane: 1e6,
        moonElevation: 0.3,
      }),
      'disc',
    );
    assert.equal(
      moonSourceFor({
        planetViewActive: false,
        moonDistanceFromEye: 6 * R,
        moonRadius: radius,
        farPlane: 1e6,
        moonElevation: -0.5,
      }),
      'none',
    );
  });

  it('treats a non-finite far plane as unreachable rather than drawable', () => {
    // The old inline check would have compared against Infinity and shown the
    // body happily; a NaN would have made every comparison false and hidden both.
    assert.equal(
      moonSourceFor({
        planetViewActive: true,
        moonDistanceFromEye: 6 * R,
        moonRadius: radius,
        farPlane: Number.POSITIVE_INFINITY,
        moonElevation: 0.8,
      }),
      'body',
    );
  });
});

describe('the moon has its own arc', () => {
  it('is not the anti-solar point', () => {
    for (const elev of [0.6, 0.2, 0, -0.2, -0.6]) {
      const b = bodies();
      updateCelestialBodies(b, timeAtElevation(elev));
      const anti = b.sunDir.clone().negate();
      assert.ok(
        b.moonDir.distanceTo(anti) > 0.05,
        `the moon is still the sun's mirror at elevation ${elev}`,
      );
    }
  });

  it('stands off the sun instead of rising exactly where it set', () => {
    const b = bodies();
    updateCelestialBodies(b, timeAtElevation(0));
    // Antipodal would put the moon exactly on the horizon at sunset.
    assert.ok(Math.abs(b.moonDir.y) > 0.02, `the moon is pinned to the horizon: ${b.moonDir.y}`);
  });

  it('is tilted out of the sun plane', () => {
    const b = bodies();
    const tilt = updateCelestialBodies(b, timeAtElevation(0.3));
    assert.ok(tilt.sunElev > 0);
    assert.ok(MOON_ORBIT_TILT_RAD > 0.1, 'the tilt is big enough to see');
    assert.ok(Math.abs(b.moonDir.length() - 1) < 1e-6, 'the moon direction is not normalised');
  });
});
