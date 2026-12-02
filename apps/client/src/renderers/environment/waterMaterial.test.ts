import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const SOURCE = readFileSync(new URL('./waterMaterial.ts', import.meta.url), 'utf8');

describe('the sea is lit by the sun over it', () => {
  it('darkens the open sea on the night side of the body', () => {
    // Every reflection in this shader is sampled from the sky's own colours,
    // which are the colours of the hour at the play area (the pole). At the
    // pole's noon each ocean on the night hemisphere mirrored a bright horizon
    // and read as luminous cyan patches against a black planet - the water half
    // of "one side of the planet is pitch black" (2026-12-01).
    assert.match(
      SOURCE,
      /if \(uPlanetSeaCentre\.w > 0\.5 \|\| uOceanMode > 0\.5\) \{\s*\n\s*float seaDay = smoothstep\(-0\.18, 0\.35, dot\(localUp, sunDirN\)\);/,
      'the open sea must be shaded by the sun over it',
    );
    assert.match(SOURCE, /color \*= mix\(0\.10, 1\.0, seaDay\);/);
  });
});

describe('water alpha fades', () => {
  it('only fades over a range that has a width', () => {
    // "No fade" is a pair of equal numbers, and smoothstep(edge, edge, x) divides
    // by (edge - edge). ANGLE/D3D answers 1 for it, which zeroed the alpha and
    // discarded the entire surface: the planet-wide sea was invisible from every
    // camera outside the play area's dome, and the standing-water sheet set the
    // same pair and never drew its own top. Both fades are now guarded by their
    // own width, so an empty range means "no fade" on every driver instead of
    // whatever the division happens to produce.
    assert.match(
      SOURCE,
      /if \(uFadeRange\.y > uFadeRange\.x\) \{\s*\n\s*alpha \*= 1\.0 - smoothstep\(uFadeRange\.x/,
      'the distance fade must be wrapped in its own range test',
    );
    assert.match(
      SOURCE,
      /if \(uAltitudeFade\.y > uAltitudeFade\.x\) \{\s*\n\s*alpha \*= 1\.0 - smoothstep\(uAltitudeFade\.x/,
      'the altitude handover must be wrapped in its own range test',
    );
  });

  it('keeps an undefined sheet edge off the alpha', () => {
    assert.match(SOURCE, /if \(uSheetFade\.y > 0\.0\) \{/);
  });

  it('gives a sheet a shallow shelf at its rim, not one pixel of fade', () => {
    // One screen pixel of fade made every puddle a flat plate ending on the
    // contour mesh's own polygon edge, which read as two straight blue shapes
    // lying on the slope. The standing-water ramp now fades in over a world-space
    // column, so its rim is wet ground and a film of a couple of centimetres is a
    // sheen over the soil.
    assert.match(
      SOURCE,
      /max\(max\(fwidth\(vWaterDepth\) \* 1\.5, uMinVisibleDepth \* 0\.5\), uShoreFadeM\)/,
      'the sheet rim must fade over the shore shelf, not only the derivative',
    );
    assert.match(SOURCE, /uniform float uShoreFadeM;/, 'the shader must declare uShoreFadeM');
    assert.match(SOURCE, /uShoreFadeM: \{ value: 0\.1 \}/, 'the shelf needs a non-zero default');
  });

  it('makes the sea swell noise, not a train of cosines', () => {
    // Two long trains were a corduroy of parallel stripes across the whole disc
    // at thirty kilometres, and a crossing pair was a woven checkerboard: any
    // cosine on the surface has a wavelength, and the eye finds it. The swell
    // is a value-noise field on the surface point now, sampled on all three
    // axes, so there is no direction and no period to lock on to.
    assert.match(SOURCE, /float seaNoise\(vec3 x\)/);
    assert.match(SOURCE, /float seaSwell\(vec3 p\)/);
    assert.match(SOURCE, /sum \+= \(seaNoise\(q\) - 0\.5\) \* amp \* aa;/);
    assert.match(SOURCE, /float lift = 0\.5 \+ [0-9.]+ \* seaSwell\(swellPoint\);/);
    assert.doesNotMatch(
      SOURCE,
      /kSwellA/,
      'a periodic swell train is back; it will band at altitude',
    );
  });

  it('does not gain the sky mirror before the reflection has structure', () => {
    // The gain was added to imitate LOWLIGHT's glare and removed after a
    // screenshot: a reflection with no gradient and no wave, multiplied, is a
    // flat uniform pale-cyan plate. Pinned so it is not re-added blind.
    assert.doesNotMatch(SOURCE, /reflected \*= 1\.0 \+ [0-9.]+ \* fresnel;/);
    assert.match(
      SOURCE,
      /vec3 reflected = mix\(skyReflection/,
      'the sky mirror must still come first',
    );
  });

  it('has light playing at the shoreline', () => {
    // The waterline was only the sheet's alpha ramp, which is the wet-ground
    // read. The shimmer is a thin band of column that moves with the ripples.
    assert.match(SOURCE, /float shoreBand =/);
    assert.match(SOURCE, /smoothstep\(0\.0, 0\.04, vWaterDepth\)/);
    assert.match(SOURCE, /uTime \* 2\.6/, 'the band must ride the water clock');
  });

  it('retires each swell octave on its own screen footprint', () => {
    // An octave finer than a pixel contributes a moire, not detail. Each one is
    // faded by fwidth of its own scaled coordinate, so the field settles to its
    // mean at exactly the scale the screen can no longer draw.
    assert.match(
      SOURCE,
      /float foot = max\(max\(fwidth\(q\.x\), fwidth\(q\.y\)\), fwidth\(q\.z\)\);/,
    );
    assert.match(SOURCE, /float aa = 1\.0 - smoothstep\(0\.30, 0\.75, foot\);/);
  });
});
