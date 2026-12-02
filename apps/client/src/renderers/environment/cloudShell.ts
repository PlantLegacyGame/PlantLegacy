/**
 * The planet's cloud deck, as a shell.
 *
 * The sky dome's clouds are painted in the dome, a few hundred metres of
 * fragment work around the eye, so they exist only while the eye is under them.
 * From altitude the body was bare: the one thing every planet photograph has,
 * a deck lying on the ground, was missing between the top of the atmosphere and
 * the orbital shell's fade at a thousand kilometres.
 *
 * This is the deck in its own right. It samples the *same* baked cloud field the
 * dome uses, so its shapes belong to the same weather system as the sky the
 * player is standing under, and it is lit by the sun rather than tinted to a
 * picture: the night half goes dark, the terminator crosses it, and a storm
 * thickens it. It carries no terrain colour and cannot repaint the ground.
 *
 * It is drawn front-face only. From below (the eye inside the shell) every face
 * points away and is culled, which is exactly right: the dome already owns the
 * clouds a player on the ground sees. From above the near hemisphere draws over
 * the terrain, which is the view that was empty.
 */
import * as THREE from 'three';

import { CLOUD_DRIFT, CLOUD_FIELD_SCALE, CLOUD_MASK_GLSL, CLOUD_NOISE_GLSL } from './cloudField.ts';

export interface CloudShellOptions {
  radiusM: number;
  /** Height of the deck above the body, metres. */
  altitudeM?: number;
}

export interface CloudShell {
  mesh: THREE.Mesh;
  setLighting(sunDir: THREE.Vector3, sunColor: THREE.Color, sunIntensity: number): void;
  /** The live horizon air, so the deck's shadow side belongs to this sky. */
  setHorizon(horizon: THREE.Color): void;
  /** Whether a shower is falling on the region: 0 none, 1 full, and its kind. */
  setPrecipitation(amount: number, snow: boolean): void;
  /** 0 clear .. 1 overcast; the same number that drives the dome's overcast. */
  setCoverage(coverage: number): void;
  /** Seconds since the world was entered: the deck drifts on the dome's clock. */
  setTime(seconds: number): void;
  dispose(): void;
}

const CLOUD_SHELL_VERTEX = /* glsl */ `
  uniform vec3 uCloudCentre;
  varying vec3 vCloudNormal;
  varying vec3 vCloudWorld;
  // The point's direction **in world space**, measured from the body's centre.
  //
  // It used to be the mesh-local direction, so the field was fixed to the body.
  // The dome reads the sky in world directions, and the body turns to face the
  // sun, so the two were reading different points of the same field: the cloud
  // over the player's head from the ground was clear sky from orbit. Reading the
  // deck from the world centre puts both on one frame - the deck is wind, it is
  // allowed to slide over the ground - and the cloud overhead is the cloud
  // overhead from above as well.
  varying vec3 vCloudDir;
  void main() {
    vCloudNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vCloudWorld = world.xyz;
    vCloudDir = normalize(world.xyz - uCloudCentre);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const CLOUD_SHELL_FRAGMENT = /* glsl */ `
  ${CLOUD_NOISE_GLSL}
  ${CLOUD_MASK_GLSL}
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uHorizonColor;
  uniform float uSunIntensity;
  uniform float uCoverage;
  uniform float uCloudTime;
  uniform float uPrecipitation;
  uniform float uSnow;
  varying vec3 vCloudNormal;
  varying vec3 vCloudWorld;
  varying vec3 vCloudDir;

  void main() {
    vec3 n = normalize(vCloudNormal);
    vec3 dir = normalize(vCloudDir);
    // The same plane projection, scales and drift the sky dome uses for the
    // clouds a player standing underneath is looking up at. A triplanar fetch
    // here was a different field read in a different frame: its shapes were not
    // the deck's shapes, and with no clock in it, they never moved.
    vec2 drift = vec2(uCloudTime * ${CLOUD_DRIFT.x}, uCloudTime * ${CLOUD_DRIFT.y});
    // One low-frequency region field, so the deck is not the same everywhere:
    // thick over one ocean and broken over the next. It colours the deck and it
    // thins its edges; it must not scale the density the threshold is applied to,
    // because the sky paints the same field without that factor and the two then
    // disagreed across the threshold - cloudy overhead from the ground, clear
    // from above the same spot.
    float region = cloudNoise(dir * ${(CLOUD_FIELD_SCALE * 0.6).toFixed(1)} + vec3(drift, 0.0));
    // The field's mean sits near 0.55, so a threshold below that veiled the whole
    // disc in white. Clear air keeps only the dense cores (a third of the sky at
    // most, as the dome does), and a storm pulls the threshold down to overcast.
    float threshold = mix(0.86, 0.46, clamp(uCoverage, 0.0, 1.0));
    // The sky's own mask, cumulus and cirrus both: the deck is what the ground
    // sees overhead, drawn from the same function at the same threshold.
    // Optical depth with a soft width in the field's own units.
    //
    // A fixed 0.06 smoothstep was a step at the resolution the field is read, so
    // from 300 km - where a texel is kilometres of planet - every boundary came
    // out as a straight cut and the deck read as white slabs. The exponential is
    // the falloff from a cloud's core to its edge, which is continuous at any
    // scale. Anti-aliasing this with fwidth, though, made the alpha depend on the
    // pixel footprint: a few kilometres up, one pixel covers a large part of the
    // field, the derivative swamps the ramp, and the whole sheet faded to a haze
    // - the deck vanished at mid altitude and came back from orbit. A fixed
    // width plus mip filtering does not.
    float lowCover =
      cloudFieldCoverage(dir, drift, ${(CLOUD_FIELD_SCALE * 2.2).toFixed(1)}, threshold);
    // One deck. A second, finer sheet out of the same field (it drifted 1.45x and
    // sat half a cell off) was composited on top, and the two edges of one cloud
    // landing a few pixels apart is what made the disc look out of focus - a
    // blurred double of every shape rather than two layers of weather.
    float alpha = lowCover * 0.86;
    alpha *= mix(0.55, 1.0, smoothstep(0.28, 0.78, region));
    // A deck is faint in the dark: only its silhouette, and only where the eye
    // is high enough to see it against the ground.
    alpha *= 0.55;
    if (alpha <= 0.002) discard;

    vec3 sun = normalize(uSunDir);
    // Whether this part of the deck is in daylight is the sun's own elevation,
    // not the sun colour: at night the directional light is the moon, and mixing
    // its blue into the tops painted pale blue continents over the land.
    //
    // And it is the *fragment's* angle to the sun, never the eye's. This used to
    // gate the whole deck on sun.y - the sun's elevation over the play area,
    // which is the pole - so at the play area's night every cloud on the planet
    // went to one flat tone, the day hemisphere included: "the clouds are
    // globally all the same colour". The deck above the eye is only ever drawn
    // from above it, so its own normal is the honest answer here.
    // The same window as the orbital face's body band (orbitalShell.ts), so a
    // brightly lit cloud top never sits over ground that has already gone dark
    // at the line: one terminator, seen from above the deck and from orbit.
    float day = smoothstep(-0.18, 0.35, dot(n, sun));
    vec3 shade = uHorizonColor * 0.30;
    vec3 lit = mix(
      uSunColor * (0.60 + 0.65 * clamp(uSunIntensity, 0.0, 1.0)),
      uHorizonColor * 1.18,
      0.35
    );
    // Night cloud is a dark silhouette, never a pale one.
    vec3 color = mix(uHorizonColor * 0.32, lit, day);
    color = mix(color, shade, (1.0 - day) * 0.5);
    // A deck is not one white: thinner, high cover over a dry region reads
    // warmer and dimmer than the deep marine cloud in the next region.
    color *= mix(0.86, 1.06, region) * vec3(mix(0.97, 1.03, region), 1.0, mix(1.03, 0.97, region));
    // Cloud tops near the terminator keep a little of the day side's light on
    // their edges instead of ending at a hard line.
    color += uSunColor * pow(clamp(dot(n, sun), 0.0, 1.0), 4.0) * 0.16;

    // The veil above lays its shadow on the deck below it. Without that the two
    // layers read as one flat white mass no matter how they move.
    // From above, a deck's thickness shows along its own edges: lit on top,
    // grey where the side falls away toward the ground. That grazing term is the
    // side of the cloud, and without it the low deck is a flat white cut-out.
    vec3 toEye = normalize(cameraPosition - vCloudWorld);
    float grazing = clamp(1.0 - abs(dot(n, toEye)), 0.0, 1.0);
    color *= mix(1.0, 0.55, grazing * clamp(lowCover, 0.0, 1.0));
    // Weather on the deck. Between the top of the flake field (about 3 km) and the
    // orbital face's fade at 25 km this is the only thing the eye has to tell a
    // shower from cloud, so the deck itself carries the mark - on its dense cores
    // only, the same rule the orbital veil uses.
    // Rain darkens the deck and snow brightens it, both strongly: the first pass
    // mixed a grey in at 0.45 on the densest cores only and the 10 km frame with
    // the mark on and off differed by a shade of temperature, which is not a
    // mark anyone can read. A shower above the flakes has to change the tone.
    // Rain darkens, snow brightens - and a brightening on a deck that is already
    // near white is worth a few luma levels, which is no mark at all. Snow gets a
    // cool white and the deck under it is lifted past its own tone, so the two
    // weathers differ in colour and in level rather than only in level.
    vec3 precipTint = mix(vec3(0.42, 0.46, 0.50), vec3(0.86, 0.92, 1.0), clamp(uSnow, 0.0, 1.0));
    // Snow covers the deck, rain sits in its dense cores: the snow mark takes a
    // lower cut so it covers the sheet the way snow does, instead of brightening
    // a few cores that are already white.
    float snowAmount = clamp(uSnow, 0.0, 1.0);
    float markCut = mix(0.42, 0.22, snowAmount);
    float mark = clamp(uPrecipitation, 0.0, 1.0) * smoothstep(markCut, markCut + 0.40, lowCover);
    color = mix(color, precipTint, mark * mix(0.72, 0.90, clamp(uSnow, 0.0, 1.0)));
    color += vec3(0.10, 0.13, 0.18) * mark * clamp(uSnow, 0.0, 1.0);

    gl_FragColor = vec4(color, alpha * 0.94);
  }
`;

/** Height of the deck. Low enough to sit over the hills, high enough to clear them. */
export const CLOUD_SHELL_ALTITUDE_M = 2_400;

export function createCloudShell(options: CloudShellOptions): CloudShell {
  const radius = Math.max(1, options.radiusM);
  const altitude = Math.max(100, options.altitudeM ?? CLOUD_SHELL_ALTITUDE_M);
  // 192 x 96 keeps the sphere round at the limb; the detail is in the texture.
  const geometry = new THREE.SphereGeometry(radius + altitude, 192, 96);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color('#FFF7E8') },
      uHorizonColor: { value: new THREE.Color('#BBD2E2') },
      uSunIntensity: { value: 1 },
      uCoverage: { value: 0.35 },
      uCloudTime: { value: 0 },
      uPrecipitation: { value: 0 },
      uSnow: { value: 0 },
      // The body's centre, in world space: the direction the field is read from.
      uCloudCentre: { value: new THREE.Vector3(0, -radius, 0) },
    },
    vertexShader: CLOUD_SHELL_VERTEX,
    fragmentShader: CLOUD_SHELL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    // No depth test. The deck is a translucent sheet over the whole body and it
    // is always the nearest thing to an eye above it; testing it against the
    // ground only let the ground win where the two are within metres of each
    // other, which at mid altitude blanked the layer completely. It is only
    // drawn when the eye is above it (see EnvironmentRenderer), which is what
    // keeps it from painting over nearer terrain.
    depthTest: false,
    // Seen from outside only. This shell is 2.4 km up while the ground camera's
    // far plane is about 2.6 km, so from underneath it is clipped away everywhere
    // but straight overhead: it cannot be the ground's sky, and drawing its back
    // faces only produced a ceiling-shaped patch with no horizon follow-through.
    // Below the deck the sky's clouds are the dome's picture; above it this shell
    // is the layer the eye looks down on. Both read one field (see
    // `cloudField.ts`) and one coverage number, so the changeover keeps its shape.
    side: THREE.FrontSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = -radius;
  mesh.name = 'planet-cloud-shell';
  mesh.renderOrder = 12;
  // Always drawn from above; the body is 100 km and the far plane is set by the
  // altitude, so a bounding-sphere cull against the camera's frustum is safe.
  mesh.frustumCulled = false;

  return {
    mesh,
    setLighting(sunDir, sunColor, sunIntensity) {
      (material.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
      (material.uniforms.uSunColor.value as THREE.Color).copy(sunColor);
      material.uniforms.uSunIntensity.value = Math.max(0, sunIntensity);
    },
    setHorizon(horizon) {
      (material.uniforms.uHorizonColor.value as THREE.Color).copy(horizon);
    },
    setCoverage(coverage) {
      material.uniforms.uCoverage.value = Math.min(1, Math.max(0, coverage));
    },
    setTime(seconds) {
      material.uniforms.uCloudTime.value = seconds;
    },
    setPrecipitation(amount, snow) {
      material.uniforms.uPrecipitation.value = Math.min(1, Math.max(0, amount));
      material.uniforms.uSnow.value = snow ? 1 : 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
