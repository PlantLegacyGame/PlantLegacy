import assert from 'node:assert/strict';
import test from 'node:test';
import { ORBITAL_SHELL_FADE_END_M, ORBITAL_SHELL_FADE_START_M } from '../orbitalShell.ts';
import { applySoilFragmentShader, applySoilVertexShader } from './shaderOverrides.ts';

const STOCK_FRAGMENT = [
  '#include <common>',
  '#include <fog_pars_fragment>',
  'void main() {',
  '  #include <colorspace_fragment>',
  '}',
].join('\n');

const stockVertex = [
  '#include <common>',
  'void main() {',
  '  #include <begin_vertex>',
  '  #include <beginnormal_vertex>',
  '}',
].join('\n');

const fragment = applySoilFragmentShader(STOCK_FRAGMENT, {
  prelude: '// atmosphere prelude',
  apply: '// atmosphere apply',
});
const vertex = applySoilVertexShader(stockVertex);

test('the injected soil GLSL has no trailing comma in a call', () => {
  // `f(a, b,)` is a syntax error in GLSL, and it survives the TypeScript
  // compiler and the linter because the shader is a string. The whole soil
  // program then fails to link and the ground silently stops drawing - the
  // terrain was invisible for exactly this reason once. Guard the string.
  assert.doesNotMatch(fragment, /,\s*\)/);
  assert.doesNotMatch(vertex, /,\s*\)/);
});

test('the soil shader declares the aperture volume it cuts', () => {
  for (const uniform of [
    'uRootSightApertureCenter',
    'uRootSightApertureRadius',
    'uRootSightApertureTopY',
    'uRootSightApertureBottomY',
  ]) {
    assert.match(fragment, new RegExp(`uniform[^;]*${uniform}`), `${uniform} is declared`);
    assert.ok(fragment.includes(uniform), `${uniform} is read`);
  }
});

test('the opening is a coverage edge one pixel wide, not a band in metres', () => {
  // A band sized in metres ate a seedling's pit and still left a big one
  // stair-stepped. The ramp is measured in derivatives, so it is exactly as
  // soft as the sampling grid needs, and alpha-to-coverage resolves it.
  assert.match(fragment, /float edge = max\(fwidth\(apertureDist\), 1e-5\);/);
  assert.match(fragment, /gl_FragColor\.a = min\(gl_FragColor\.a, 1\.0 - cavityMask\);/);
});

test('the cut is bounded by the aperture volume, not an unbounded XZ disc', () => {
  // The rim and the cut both have to consult the vertical bounds; an XZ-only
  // test bored a core through hillsides and cut the far side of the planet.
  assert.match(fragment, /vSoilWorldPos\.y <= uRootSightApertureTopY/);
  assert.match(fragment, /vSoilWorldPos\.y >= uRootSightApertureBottomY/);
});

test('the cut reaches just past the bowl lip, which is a polygon', () => {
  // The lip's chords dip inside the exact circle, and a sloped surface between
  // two rim vertices stands above the chord: a cut at the lip lets it poke
  // through intact soil as a dotted ring, and a cut short of it opens a hairline
  // of sky. Cutting a hair wider puts the whole ring inside the opening, behind
  // the seam collar that lines the soil's edge.
  assert.match(fragment, /ROOT_SIGHT_CUT_OVERREACH = 1\.02/);
  assert.match(fragment, /uRootSightApertureRadius\) \* ROOT_SIGHT_CUT_OVERREACH/);
});

test('the vertex stage hands the fragment stage the surface-cut flag', () => {
  assert.match(vertex, /attribute float aSurfaceCut;/);
  assert.match(vertex, /vSurfaceCut = aSurfaceCut;/);
  assert.match(fragment, /varying float vSurfaceCut;/);
});

test('the coarse globe is cut out under the transition ring', () => {
  // A 1.5 km far-relief triangle can bridge the whole 620 m play cap and draw
  // a brown ceiling over the eye. The fine ring covers the polar cap, so the
  // globe carries a per-vertex flag and the shader removes only its fragments
  // inside the ring's arc. Planet view sets the radius to zero for the full
  // globe, and the arc test keeps the cut off the south pole.
  assert.match(vertex, /attribute float aFarRelief;/);
  assert.match(vertex, /vFarRelief = aFarRelief;/);
  assert.match(fragment, /varying float vFarRelief;/);
  assert.match(fragment, /uniform float uFarReliefCutRadius;/);
  assert.match(fragment, /farPolar \* uPlanetRadius < uFarReliefCutRadius/);
});

test('the soil cut is the authored cavity, not a primitive cave shaft', () => {
  // A shaft made of rings and cones cannot open the heightfield honestly: the
  // only cut it could make was a flat plan-view disc. That was removed with the
  // primitives. The surface opening now has to come from the Root Sight volume,
  // which has real walls and a floor.
  assert.doesNotMatch(fragment, /uCaveMouth/);
  assert.match(fragment, /uRootSightApertureRadius/);
  assert.match(fragment, /discard;/);
});

test('a chunk skirt keeps the surface normal and does not darken', () => {
  // Skirts are walls under an LOD seam, not ground. Counting them as back
  // faces drew a thin dark grid line across the whole planet in orbit.
  assert.match(vertex, /attribute float aSkirt;/);
  assert.match(vertex, /vSoilSkirt = aSkirt;/);
  assert.match(fragment, /varying float vSoilSkirt;/);
  assert.match(fragment, /!gl_FrontFacing && vSoilSkirt < 0\.5/);
});

test('the soil drops only the pit-facing cap of the bubble around a buried eye', () => {
  // An eye inside the earth is surrounded by dirt: the sheet's back faces, the
  // slab's walls and underside. Without a cut around the eye the pit is a brown
  // wall a stride away. The bubble is the camera's own air, and it must be
  // conditional on the eye being under the ground.
  assert.match(
    fragment,
    /eyeIsUnder && uRootSightEyeInPit < 0\.5\s*&&\s*uRootSightProgress > 0\.01\)\s*\{/,
    'the soil no longer cuts a bubble around a buried eye outside the pit',
  );
  // ...and only while there is a cavity to see through it. With Root Sight shut
  // the same ball is a hole in the ground with the sky behind it: an eye just
  // under the surface looks along the sheet, the sheet crosses the ball over a
  // large solid angle, and the ground ahead disappears into a dark band with a
  // faceted edge (2026-11-28).
  assert.ok(
    fragment.includes('uRootSightProgress > 0.01'),
    'the near cut runs with the cavity shut, so it punches sky into the ground',
  );
  // The pit's own wall is a stride from any eye standing in the opening: a
  // bubble there would punch a hole in ground the player is beside.
  assert.ok(
    fragment.includes('uRootSightEyeInPit < 0.5'),
    'the near cut is no longer exempt in the opening column',
  );
  // The cut is the pit-facing cap, not the whole sphere. A sphere also deleted
  // the dirt beside and behind the eye - the ground the camera is merely near,
  // which is not between the eye and anything - and that read as a bowl bitten
  // out of the hill (2026-11-26).
  assert.match(fragment, /vec3 fromEye = vSoilWorldPos - uRootSightCamera;/);
  assert.match(fragment, /vec3 toPit = uRootSightApertureCenter - uRootSightCamera;/);
  assert.match(fragment, /facing > -0\.2/);
  // Both halves are needed: the radius bounds the cut and the facing test keeps
  // the far side of the wall.
  assert.match(fragment, /nearLen < 0\.450 && facing > -0\.2/);
  // And it must still not be the old half-space: a bare plane through the eye
  // deleted whole hillsides from the surface view.
  assert.doesNotMatch(fragment, /distance\(vSoilWorldPos, uRootSightCamera\) < [0-9.]+ \|\|/);
});

test('the soil night fill fades out in the orbital face\u2019s own band', () => {
  // The fill is what stops the player's own ground going black at night, and it
  // is also what turned the whole night hemisphere brown when seen from orbit.
  // It used to be suppressed from 60 km to 160 km while the orbital face fades
  // in from 25 km to 60 km, so for the whole handover the half-drawn shell sat
  // over a night hemisphere at full fill: at 40 km the body was uniformly lit
  // brown, at 200 km it was dark (2026-12-01). One band, or the two faces drift
  // apart again.
  const band = new RegExp(
    `float orbitalView = smoothstep\\(\\s*${ORBITAL_SHELL_FADE_START_M}\\.0,\\s*${ORBITAL_SHELL_FADE_END_M}\\.0,\\s*eyeAltitude\\s*\\)`,
  );
  assert.match(fragment, band);
  // And the quantity has to be the eye's altitude above the body - the same one
  // the shell's fade takes - not the eye-to-fragment distance, which varies
  // across the disc under a shell of uniform opacity.
  assert.match(
    fragment,
    /float eyeAltitude =\s*uPlanetEnabled > 0\.5\s*\? max\(0\.0, length\(cameraPosition - uPlanetCenter\) - uPlanetRadius\)/,
  );
  // And the soil's own night floor has to leave with it: a constant 0.35 keeps
  // the night hemisphere at a third of its albedo however dark the fill gets.
  assert.match(fragment, /mix\(0\.35, 0\.0, orbitalView\)/);
});
