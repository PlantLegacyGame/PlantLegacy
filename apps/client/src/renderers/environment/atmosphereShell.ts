/**
 * The planet's air, as a shell.
 *
 * The sky dome is a fragment effect around the eye: it can paint the air a
 * player stands in, and it switches to space once the eye is above the
 * atmosphere, but it cannot wrap the body. From orbit the planet therefore had
 * no limb and no haze at all - a bare ball of soil against black.
 *
 * This shell is the missing half, and it is deliberately the honest half: it
 * adds light, never surface colour. It is the same sky palette the dome uses,
 * drawn only where a ray crosses the most air (the limb), so it can deepen the
 * edge of the body without repainting a single rock underneath. The orbital
 * shell that does repaint the ground (provinces, invented sea and green) stays
 * off; this is not a replacement for it.
 *
 * Geometry is a sphere `thicknessM` above the body, drawn back-face only:
 * outside it, the far hemisphere is behind the planet and hidden by depth, so
 * only the ring of air past the silhouette survives; inside it, the camera sees
 * the opposite wall at the horizon, which is the same glow a ground eye reads as
 * haze. One object, both views, no separate ground and space paths.
 */
import * as THREE from 'three';

export interface AtmosphereShellOptions {
  radiusM: number;
  /** Height of the shell above the body; the air the limb is drawn through. */
  thicknessM?: number;
}

export interface AtmosphereShell {
  mesh: THREE.Mesh;
  setColors(horizon: THREE.Color, zenith: THREE.Color): void;
  setLighting(sunDir: THREE.Vector3, sunColor: THREE.Color, sunIntensity: number): void;
  /**
   * 0 hides the shell completely (an eye on the ground already has the dome),
   * 1 is full limb glow. Fading with altitude is what keeps a climbing camera
   * from growing a second horizon band over the dome's own.
   */
  setFade(fade: number): void;
  dispose(): void;
}

const SHELL_VERTEX = /* glsl */ `
  varying vec3 vShellNormal;
  varying vec3 vShellWorld;
  void main() {
    vShellNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vShellWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const SHELL_FRAGMENT = /* glsl */ `
  uniform vec3 uHorizonColor;
  uniform vec3 uZenithColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  uniform float uFade;
  varying vec3 vShellNormal;
  varying vec3 vShellWorld;

  void main() {
    vec3 n = normalize(vShellNormal);
    vec3 view = normalize(cameraPosition - vShellWorld);
    // A ray straight through the shell crosses its thickness once; a ray at the
    // limb grazes it for tens of kilometres. That difference is the whole look
    // of an atmosphere, and it is also what keeps the ground below untinted:
    // looking down, this term is zero.
    float grazing = 1.0 - abs(dot(n, view));
    // The shell's silhouette is a hard circle, and pow(grazing, 3.6) peaked
    // exactly on it: the limb ended in a cut rim, like a coloured ring lying on
    // the planet. The peak now sits just inside the silhouette and falls away
    // both inwards and at the edge, so the air ends in a gradient.
    float limb = smoothstep(0.32, 0.86, grazing) * (1.0 - smoothstep(0.86, 0.99, grazing));

    vec3 sun = normalize(uSunDir);
    // Only the lit half scatters sunlight; the night limb is a faint airglow.
    float lit = clamp(dot(n, sun) * 0.5 + 0.5, 0.0, 1.0);
    // One colour for the whole shell made every part of the planet's air look
    // the same, day and terminator alike. The air's own colour is a function of
    // where on the body it is: the sunlit column scatters more of the zenith
    // blue, and near the terminator the same column reddens, the way a sunset
    // is the same air seen through a longer path.
    float lat = abs(n.y);
    vec3 air = mix(uHorizonColor, uZenithColor, mix(0.18, 0.55, smoothstep(0.05, 0.85, lit)));
    // Thin, cold air over the poles.
    air = mix(air, air * vec3(0.86, 0.93, 1.08), smoothstep(0.45, 1.0, lat));
    // Warm scattering along the terminator, strongest over the equator and
    // kept modest: at full strength the mixed orange over blue turned the whole
    // limb lilac, which read as a plastic shell rather than as air.
    air = mix(
      air,
      air * vec3(1.10, 0.96, 0.86),
      smoothstep(0.7, 0.3, lit) * 0.4 * (1.0 - smoothstep(0.25, 0.8, lat))
    );
    // The day side of the limb is the bright one; the night side is airglow.
    // Steep on the lit term so the ring is not one flat band of blue: the air over the
    // subsolar point glows, the same air on the far side of the body only
    // shows its silhouette.
    vec3 color = air * mix(0.08, 0.95, pow(lit, 1.6));
    // Forward scatter where the sun sits behind the limb: the bright edge that
    // makes a planet read as a planet rather than a lit sphere.
    color += uSunColor * uSunIntensity * pow(lit, 8.0) * pow(grazing, 2.0) * 0.12;

    gl_FragColor = vec4(color * limb * uFade, 1.0);
  }
`;

/** Thickness of the drawn atmosphere. A real one is ~1% of the radius. */
export const ATMOSPHERE_SHELL_THICKNESS_M = 7_000;

/** Where the shell starts and finishes fading in as the eye climbs, metres. */
export const ATMOSPHERE_SHELL_FADE_START_M = 900;
export const ATMOSPHERE_SHELL_FADE_END_M = 6_000;

/**
 * How much of the limb glow an eye at `altitudeM` should see.
 *
 * Zero on the ground: the dome already owns the horizon there, and two haze
 * bands would be one too many. Full once the eye is well clear of the play
 * area, which is where the body's edge becomes visible at all.
 */
export function atmosphereShellFadeForAltitude(altitudeM: number): number {
  if (!Number.isFinite(altitudeM)) return 0;
  if (altitudeM <= ATMOSPHERE_SHELL_FADE_START_M) return 0;
  if (altitudeM >= ATMOSPHERE_SHELL_FADE_END_M) return 1;
  const t =
    (altitudeM - ATMOSPHERE_SHELL_FADE_START_M) /
    (ATMOSPHERE_SHELL_FADE_END_M - ATMOSPHERE_SHELL_FADE_START_M);
  return t * t * (3 - 2 * t);
}

export function createAtmosphereShell(options: AtmosphereShellOptions): AtmosphereShell {
  const radius = Math.max(1, options.radiusM);
  const thickness = Math.max(1, options.thicknessM ?? ATMOSPHERE_SHELL_THICKNESS_M);
  // One segment every couple of degrees is plenty: the shader's limb term is
  // smooth, so the silhouette is the only thing the tessellation could facet.
  const geometry = new THREE.SphereGeometry(radius + thickness, 128, 64);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uHorizonColor: { value: new THREE.Color('#BBD2E2') },
      uZenithColor: { value: new THREE.Color('#3E6E9C') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color('#FFF7E8') },
      uSunIntensity: { value: 1 },
      uFade: { value: 0 },
    },
    vertexShader: SHELL_VERTEX,
    fragmentShader: SHELL_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(geometry, material);
  // Same placement as the body: the shell's centre is the planet's centre.
  mesh.position.y = -radius;
  mesh.name = 'planet-atmosphere-shell';
  mesh.renderOrder = 20;
  mesh.visible = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    setColors(horizon, zenith) {
      (material.uniforms.uHorizonColor.value as THREE.Color).copy(horizon);
      (material.uniforms.uZenithColor.value as THREE.Color).copy(zenith);
    },
    setLighting(sunDir, sunColor, sunIntensity) {
      (material.uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
      (material.uniforms.uSunColor.value as THREE.Color).copy(sunColor);
      material.uniforms.uSunIntensity.value = Math.max(0, sunIntensity);
    },
    setFade(fade) {
      const value = Math.min(1, Math.max(0, fade));
      material.uniforms.uFade.value = value;
      mesh.visible = value > 0.001;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
