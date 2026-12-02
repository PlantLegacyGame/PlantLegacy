import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import {
  createOrbitalShell,
  ORBITAL_SHELL_FADE_END_M,
  ORBITAL_SHELL_FADE_START_M,
  ORBITAL_SHELL_OFFSET_M,
  orbitalShellFadeForAltitude,
  orbitalShoreLandCoverage,
} from './orbitalShell.ts';

test('the orbital face is hidden while the ground is still readable', () => {
  assert.equal(orbitalShellFadeForAltitude(0), 0);
  assert.equal(orbitalShellFadeForAltitude(1_400), 0);
  assert.equal(orbitalShellFadeForAltitude(ORBITAL_SHELL_FADE_START_M), 0);
});

test('the orbital face owns the planet once the patch is subpixel', () => {
  assert.equal(orbitalShellFadeForAltitude(ORBITAL_SHELL_FADE_END_M), 1);
  assert.equal(orbitalShellFadeForAltitude(ORBITAL_SHELL_FADE_END_M + 50_000), 1);
  assert.equal(orbitalShellFadeForAltitude(Number.POSITIVE_INFINITY), 0);
});

test('the fade rises smoothly and the halfway altitude is half way', () => {
  const mid = (ORBITAL_SHELL_FADE_START_M + ORBITAL_SHELL_FADE_END_M) / 2;
  assert.ok(Math.abs(orbitalShellFadeForAltitude(mid) - 0.5) < 1e-9);
  let previous = 0;
  for (let alt = ORBITAL_SHELL_FADE_START_M; alt <= ORBITAL_SHELL_FADE_END_M; alt += 500) {
    const fade = orbitalShellFadeForAltitude(alt);
    assert.ok(fade >= previous, 'the fade never goes backwards while climbing');
    previous = fade;
  }
});

test('the fade band lies inside the sky the camera can actually reach', () => {
  // The band was written as 1,000-1,500 km while the camera reaches 250 km from
  // the surface (`PLANET_ZOOM_OUT_DISTANCE_M`), so it never started: every orbit
  // read uFade 0 at 140 km and at 200 km, and the painted face was never drawn.
  //
  // The older tests could not see it because every assertion was written with the
  // constants themselves - `fade(START) === 0` and `fade(END) === 1` hold at any
  // value, including an unreachable one. These bounds are absolute.
  const REACHABLE_ALTITUDE_M = 250_000;
  assert.ok(
    ORBITAL_SHELL_FADE_START_M < ORBITAL_SHELL_FADE_END_M,
    `band ${ORBITAL_SHELL_FADE_START_M}-${ORBITAL_SHELL_FADE_END_M} m is empty`,
  );
  assert.ok(
    ORBITAL_SHELL_FADE_END_M <= REACHABLE_ALTITUDE_M,
    `band ends at ${ORBITAL_SHELL_FADE_END_M} m, above the ${REACHABLE_ALTITUDE_M} m the eye can reach`,
  );
  // A real orbit - the default planet-view distance is three radii from the
  // centre, 200 km above the surface - has the shell fully on.
  assert.equal(orbitalShellFadeForAltitude(200_000), 1);
  // And the ground is still the crust, not the shell.
  assert.equal(orbitalShellFadeForAltitude(1_000), 0);
  // The descent band the players actually see: half-faded somewhere between the
  // two, with both faces drawing.
  const half = orbitalShellFadeForAltitude(
    (ORBITAL_SHELL_FADE_START_M + ORBITAL_SHELL_FADE_END_M) / 2,
  );
  assert.ok(half > 0.4 && half < 0.6, `halfway altitude gives ${half}`);
});

test('the shell sits just above the body and hides at zero fade', () => {
  const radius = 100_000;
  const palette = {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  };
  const shell = createOrbitalShell(radius, palette);
  assert.equal(shell.mesh.name, 'planet-orbital-shell');
  assert.equal(shell.mesh.visible, false);
  assert.equal(shell.mesh.position.y, -radius);
  const geometry = shell.mesh.geometry as THREE.SphereGeometry;
  assert.equal(geometry.parameters.radius, radius + ORBITAL_SHELL_OFFSET_M);
  shell.setFade(1);
  assert.equal(shell.mesh.visible, true);
  const material = shell.mesh.material as THREE.ShaderMaterial;
  assert.equal(material.uniforms.uFade.value, 1);
  shell.setFade(-3);
  assert.equal(shell.mesh.visible, false);
  assert.equal(material.uniforms.uFade.value, 0);
});

/**
 * The shell is a coat while it blends, and a body once it owns the face.
 *
 * It used to stay transparent with `depthWrite: false` at every altitude. That is
 * the right pass for the 25-60 km climb, where it really is a coat over the
 * crust, and the wrong one at 200 km, where it covers the whole disc: a
 * transparent pass is sorted against every other transparent object and blended
 * over whatever is behind it, so the body could be tinted by, or draw under, the
 * layers it is supposed to cover. The finished shell is opaque and writes depth;
 * the climb still blends, or the whole planet would pop in at 60 km.
 */
test('the finished shell is opaque and writes depth; the fading one blends', () => {
  const shell = createOrbitalShell(100_000, {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  });
  const material = shell.mesh.material as THREE.ShaderMaterial;
  shell.setFade(1);
  assert.equal(material.transparent, false, 'a finished shell must not blend');
  assert.equal(material.depthWrite, true, 'a finished shell must write depth');
  // Mid-climb it is a coat over the crust, not a solid: the fade has to blend.
  shell.setFade(0.5);
  assert.equal(material.transparent, true, 'a fading shell must blend');
  assert.equal(material.depthWrite, false, 'a blending shell must not write depth');
  // And it goes solid again when the climb completes.
  shell.setFade(0.999);
  assert.equal(material.transparent, false);
  assert.equal(material.depthWrite, true);
});

test('a far relief mask paints the sea over the whole face', () => {
  const shell = createOrbitalShell(100_000, {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  });
  const material = shell.mesh.material as THREE.ShaderMaterial;
  assert.equal(material.uniforms.uFarSeaFlag.value, 0);
  const mask = new THREE.Texture();
  shell.setFarLandMask(mask, { extentM: 100_000, minM: -15, spanM: 40, seaLevelM: 6 });
  assert.equal(material.uniforms.uFarLandMask.value, mask);
  assert.equal(material.uniforms.uFarSeaFlag.value, 1);
  const params = material.uniforms.uFarSeaParams.value as THREE.Vector4;
  // The lookup is equirectangular now, so the first channel is unused: the map
  // covers the whole planet, not one planar cap of it.
  assert.deepEqual([params.x, params.y, params.z, params.w], [0, -15, 40, 6]);
  // A mask with no height range cannot place a coast; it must not switch the
  // far sea on and paint the whole planet from an unset texture.
  shell.setFarLandMask(mask, { extentM: 0, minM: 0, spanM: 0, seaLevelM: 6 });
  // A refused mask changes nothing: the earlier one is still in place.
  assert.equal(material.uniforms.uFarSeaFlag.value, 1);
  assert.equal(material.uniforms.uFarSeaParams.value.z, 40);
});

/**
 * The hairline meridian, again: the mask is equirectangular, so `atan()` makes
 * u jump a whole turn across one pixel at the branch cut. The hardware reads that
 * as 512 texels per pixel there, samples the coarsest mip, and the shore tone of
 * that column no longer matches its neighbours. The direction has no seam, so its
 * own derivative is the honest footprint; every mask fetch has to take the bias
 * derived from it, or the meridian comes back.
 */
test('every mask fetch takes the seam mip bias', () => {
  const shell = createOrbitalShell(100_000, {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  });
  const material = shell.mesh.material as THREE.ShaderMaterial;
  assert.equal(material.uniforms.uMaskSeamBias.value, 1, 'the correction is on by default');
  assert.match(material.fragmentShader, /seamBias = log2\(/, 'the bias is derived per fragment');
  assert.match(
    material.fragmentShader,
    /length\(fwidth\(fixedDir\)\)/,
    'from the seamless direction',
  );
  // The helper, the east/north slope taps and the pole blend all sample the mask.
  assert.ok(
    material.fragmentShader.includes('texture2D(uFarLandMask, uv, bias)'),
    'the shore helper must sample with the bias',
  );
  for (const needle of [
    'uv + vec2(-footprint.x, -footprint.y), bias',
    'vec2(0.5, poleV), seamBias',
  ]) {
    assert.ok(material.fragmentShader.includes(needle), `mask fetch without the bias: ${needle}`);
  }
});

test('the shell shader leaves the texture built-in alone', () => {
  const shell = createOrbitalShell(100_000, {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  });
  const material = shell.mesh.material as THREE.ShaderMaterial;
  // three's WebGL2 path rewrites texture2D() calls to texture(), so a local
  // named `texture` shadows the built-in and the fragment fails to link. The
  // whole shell stayed invisible ("useProgram: program not valid") - the planet
  // from orbit was the bare body, brown, with no sea at all.
  assert.doesNotMatch(material.fragmentShader, /\bfloat\s+texture\b/);
  assert.match(material.fragmentShader, /\bfloat\s+grain\b/);
  assert.match(material.fragmentShader, /uFarLandMask/);
});

test('a one-texel ridge is a fraction of land, not a dashed line of squares', () => {
  // The S57 pose: a checkerboard of 12 m crests and 0 m troughs a texel apart,
  // sea at 6 m, so every fragment centre is 6 m from the waterline and the old
  // centre sample read 1 - 0 - 1 - 0 along the row (pale squares, then sea).
  const SEA_M = 6;
  const CREST_M = 12;
  const TROUGH_M = 0;
  const BAND_M = 6;
  const row: number[] = [];
  for (let fragment = 0; fragment < 8; fragment += 1) {
    // Two taps fall on this fragment's texel and two on its neighbour, so each
    // footprint holds one crest and one trough whatever the fragment sits on.
    const aboveSeaAt = (x: number, y: number) =>
      (fragment + Math.round(x) + Math.round(y)) % 2 === 0 ? CREST_M - SEA_M : TROUGH_M - SEA_M;
    row.push(
      orbitalShoreLandCoverage(
        aboveSeaAt,
        (fragment % 2 === 0 ? CREST_M : TROUGH_M) - SEA_M,
        BAND_M,
      ),
    );
  }
  for (const coverage of row) {
    assert.ok(
      coverage > 0.1 && coverage < 0.9,
      `a fragment came out ${coverage}: land or sea, not in between`,
    );
  }
  assert.equal(new Set(row).size, 1, `the row still flips: ${row.join(', ')}`);
  // The point sample that drew the line, for contrast: full land, full sea.
  assert.deepEqual(
    row.map((_, fragment) => ((fragment % 2 === 0 ? CREST_M : TROUGH_M) - SEA_M >= 0 ? 1 : 0)),
    [1, 0, 1, 0, 1, 0, 1, 0],
  );
});

test('a shore without a sub-pixel ridge keeps the band it had', () => {
  // Every tap agrees, so the footprint has no say and the shore blends over the
  // band the A/B measured: 4 m above the sea inside an 8 m band is mostly land,
  // 4 m below is mostly sea, and clear of the band it is exactly land or sea.
  const land = orbitalShoreLandCoverage(() => 4, 4, 8);
  const sea = orbitalShoreLandCoverage(() => -4, -4, 8);
  assert.ok(land > 0.75 && land < 1, `4 m up in an 8 m band gave ${land}`);
  assert.ok(sea > 0 && sea < 0.25, `4 m down in an 8 m band gave ${sea}`);
  assert.equal(
    orbitalShoreLandCoverage(() => 20, 20, 8),
    1,
  );
  assert.equal(
    orbitalShoreLandCoverage(() => -20, -20, 8),
    0,
  );
});

test('the shell decides the waterline over the fragment footprint', () => {
  const shell = createOrbitalShell(100_000, {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  });
  const fragment = (shell.mesh.material as THREE.ShaderMaterial).fragmentShader;
  // The sea test has to go through the footprint helper, and that helper has to
  // measure the pixel; a shader that dropped either would compile and look like
  // the old one.
  assert.match(fragment, /float land = farShoreLand\(seaUV, aboveSea, coastBand, seamBias\);/);
  assert.match(fragment, /float sea = uFarSeaFlag \* \(1\.0 - land\);/);
  assert.match(fragment, /fwidth\(uv\)/);
});

test('clear weather draws no cloud veil, and the cover is clamped', () => {
  const shell = createOrbitalShell(100_000, {
    soilLow: new THREE.Color('#3a2a1d'),
    soilHigh: new THREE.Color('#a08a6a'),
    vegetation: new THREE.Color('#3f5a34'),
    haze: new THREE.Color('#9fc4d8'),
    seaDeep: new THREE.Color('#20404a'),
    seaShallow: new THREE.Color('#6fa3a8'),
  });
  const material = shell.mesh.material as THREE.ShaderMaterial;
  // A fresh shell is a clear day: the veil must not paint a white mottle over a
  // world nobody has seen it rain on.
  assert.equal(material.uniforms.uCloudCover.value, 0);
  shell.setCloudCover(0.4);
  assert.equal(material.uniforms.uCloudCover.value, 0.4);
  shell.setCloudCover(-2);
  assert.equal(material.uniforms.uCloudCover.value, 0);
  shell.setCloudCover(7);
  assert.equal(material.uniforms.uCloudCover.value, 1);
  shell.setCloudCover(Number.NaN);
  assert.equal(material.uniforms.uCloudCover.value, 0);
});
