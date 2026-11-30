/**
 * C03 celestial motion: where the sun and moon are, and what that does to the
 * directional light, the ambient light and the sky's celestial uniforms.
 *
 * Time of day is a single normalised number; everything here is a pure
 * derivation from it plus `render.json`, so the sky, the ground lighting and the
 * plant's sun uniforms always agree.
 */
import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.js';

// Scratch colour reused for the graded sun tint, so the per-frame update does
// not allocate two THREE.Color objects every tick. The value is copied into the
// light and the sky uniform before the next call, so sharing it is safe.
const scratchSunColor = new THREE.Color();
/** Scratch colour for the dusk end of the grade, reused per frame. */
const scratchDusk = new THREE.Color();

/** Live directions, updated in place so shader uniforms keep their reference. */
export interface CelestialBodies {
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
}

export interface CelestialElevation {
  /** Sine of the sun's elevation, -1 (nadir) to 1 (zenith). */
  sunElev: number;
  /** 0 at night, 1 in full day. */
  dayFactor: number;
  // No `duskFactor`: it was computed here, covered by tests, and read by nobody.
  // The two things it was meant to express already have owners - `dayFactor`
  // carries the day/night curve (localBrightness, the ambient step) and
  // `sunWarmth` carries the warm light (the sky's uSunWarmth, the fibre shaders,
  // the exposure grade). A third curve describing the same hour was a number to
  // keep in sync by hand, so it is gone rather than wired to a new consumer.
  /** Peaks at the horizon and fades by mid-morning. */
}

/**
 * How far the moon orbits, in planet radii.
 *
 * The real Moon is sixty Earth radii out, which puts it past any far plane a
 * planet view can afford. Six radii keeps it a body with a disc rather than a
 * point, and it fits inside the orbit view's own far plane.
 */
export const MOON_ORBIT_RADII = 6;
/**
 * How far the moon's arc is tilted out of the plane the sun travels in, in
 * radians. A real moon is about five degrees off the ecliptic; this one is a
 * little over ten, because five degrees is a braid nobody can see at a glance
 * and the point of the moon having its own arc is that it reads as one.
 */
export const MOON_ORBIT_TILT_RAD = 0.18;
/**
 * How far the moon lags the anti-solar point along its own arc, in radians.
 * Half a degree of lag is enough that the moon is not exactly opposite the sun
 * at midnight: it keeps a full moon from being pinned to one spot all night.
 */
export const MOON_ORBIT_LAG_RAD = 0.22;
const ORBIT_TILT_AXIS = new THREE.Vector3(1, 0, 0);
const scratchMoon = new THREE.Vector3();
/** The Moon's radius as a fraction of Earth's, i.e. its real proportion. */
export const MOON_RADIUS_RATIO = 0.27;

export interface MoonBody {
  mesh: THREE.Mesh;
}

/**
 * A moon with a body, not just a disc in the sky dome.
 *
 * The dome's lunar disc is what a surface eye sees, and it is real: it rises,
 * it is lit from the sun and it has maria. From planet view the same body has
 * to be an object in space, or the planet is a ball with a sun and nothing
 * else. It is a plain lit sphere - the directional light already points at the
 * sun (and at the moon after dark), so its phase comes from the same fact the
 * ground's lighting does.
 */
/**
 * The moon's own face: maria and craters, drawn once into a canvas.
 *
 * A plain sphere is not a moon; at six planet radii it read as a second, duller
 * world, and the whole point of putting it in the sky is that the eye can tell
 * it is not one. Craters are cheap and unmistakable: a dark rim with a bright
 * floor, plus a few broad maria, is the shape the dome's disc already draws and
 * the body in space should agree with it.
 *
 * Null where there is no DOM (a unit test): the body still builds, untextured.
 */
function moonAlbedoTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  let state = 0x9e3779b9;
  const random = (): number => {
    state = (Math.imul(state ^ (state >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    return ((state >>> 8) & 0xffffff) / 0x1000000;
  };
  ctx.fillStyle = '#efece4';
  ctx.fillRect(0, 0, width, height);
  // Each feature is drawn three times, at x - width, x and x + width. A sphere's
  // UVs run 0..1 around the azimuth and meet at a meridian, so the texture's
  // left and right edges are the same line of the body: painted once, a sea that
  // crossed the edge was cut there and the seam drew a straight dark line down
  // the middle of the moon. Painting past both edges and letting the repeat wrap
  // makes the field continuous across that meridian.
  const wrapped = (draw: (offsetX: number) => void): void => {
    draw(0);
    draw(-width);
    draw(width);
  };
  // Maria: a handful of soft dark seas, kept away from the poles so the sphere's
  // UV pinch does not stretch them into streaks.
  for (let i = 0; i < 7; i += 1) {
    const x = random() * width;
    const y = height * (0.22 + random() * 0.56);
    const rx = 26 + random() * 54;
    const ry = rx * (0.5 + random() * 0.5);
    const rotation = random() * Math.PI;
    wrapped((offsetX) => {
      const gradient = ctx.createRadialGradient(
        x + offsetX,
        y,
        0,
        x + offsetX,
        y,
        Math.max(rx, ry),
      );
      gradient.addColorStop(0, 'rgba(150, 148, 143, 0.85)');
      gradient.addColorStop(1, 'rgba(150, 148, 143, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.ellipse(x + offsetX, y, rx, ry, rotation, 0, Math.PI * 2);
      ctx.fill();
    });
  }
  // Craters: the rim is the shadowed wall, the floor is lit by the same sun.
  for (let i = 0; i < 90; i += 1) {
    const x = random() * width;
    const y = height * (0.06 + random() * 0.88);
    const r = 1.6 + random() ** 2.4 * 12;
    const shade = 0.18 + random() * 0.3;
    wrapped((offsetX) => {
      ctx.beginPath();
      ctx.arc(x + offsetX, y, r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(120, 118, 114, ${shade})`;
      ctx.fill();
      ctx.lineWidth = Math.max(0.6, r * 0.22);
      ctx.strokeStyle = 'rgba(255, 253, 246, 0.45)';
      ctx.stroke();
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  return texture;
}

export function createMoonBody(planetRadiusM: number, surfaceColor: THREE.Color): MoonBody {
  const radius = Math.max(1, Math.max(1, planetRadiusM) * MOON_RADIUS_RATIO);
  const geometry = new THREE.SphereGeometry(radius, 48, 24);
  const material = new THREE.MeshStandardMaterial({
    // The soil's own warmth, paled almost to white: a moon is not a brown body.
    color: surfaceColor.clone().lerp(new THREE.Color(0xffffff), 0.74),
    map: moonAlbedoTexture(),
    roughness: 0.95,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'planet-moon';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  return { mesh };
}

/**
 * Put the moon on its orbit around the planet's centre.
 *
 * It rides the anti-solar direction the sky dome draws its lunar disc from: a
 * full moon at midnight, a new moon at noon. It used to be stepped ~47 degrees
 * sideways so it cleared the planet's limb, which put the body in a different
 * place from the disc overhead - from orbit the two moons disagreed. On the line
 * it disappears behind the planet at full moon, which is what a full moon does.
 */
/** Which moon the sky draws: the body out at six radii, the dome's disc, or none. */
export type MoonSource = 'body' | 'disc' | 'none';

/**
 * The moon the sky is wearing this frame.
 *
 * Two moons exist and only one may be drawn: the sphere parked at
 * `MOON_ORBIT_RADII` and the disc the dome paints. Choosing between them used to
 * be `planetViewActive ? body : disc`, which assumed the sphere is always inside
 * the frustum. It is not: `camera.far` is recomputed from eye altitude every
 * frame, so a body six planet radii away can sit past it and be invisible while
 * the disc stays suppressed - a night sky with no moon in it, the one failure
 * nobody notices until they look up.
 *
 * Deciding here rather than inline in the renderer is what makes the fallback
 * testable: the inputs are the two numbers and two flags, and the answer is one
 * of three states.
 */
export function moonSourceFor(params: {
  planetViewActive: boolean;
  moonDistanceFromEye: number;
  moonRadius: number;
  farPlane: number;
  /** `moonDir.y`: the disc is only painted above the horizon. */
  moonElevation: number;
}): MoonSource {
  const { planetViewActive, moonDistanceFromEye, moonRadius, farPlane, moonElevation } = params;
  // The body's far side, not its centre: a sphere whose centre is inside the
  // plane but whose limb is past it is half-cut, which is worse than a disc.
  // An infinite far plane sees everything, so it is a *reachable* body, not an
  // unreachable one: `Number.isFinite(farPlane)` would have thrown the good case
  // away with the bad. Only NaN - which makes every comparison false and would
  // silently hide both moons - is treated as unreachable.
  const farReaches = !Number.isNaN(farPlane);
  const bodyInReach =
    Number.isFinite(moonDistanceFromEye) &&
    farReaches &&
    moonDistanceFromEye + Math.max(0, moonRadius) < farPlane;
  if (planetViewActive && bodyInReach) return 'body';
  // The disc is the fallback, and it needs the moon to be up at all.
  if (moonElevation > -0.1) return 'disc';
  return 'none';
}

export function placeMoonBody(
  body: MoonBody,
  planetCentre: THREE.Vector3,
  moonDir: THREE.Vector3,
  planetRadiusM: number,
): void {
  const distance = Math.max(1, planetRadiusM) * MOON_ORBIT_RADII;
  body.mesh.position.copy(planetCentre).addScaledVector(moonDir, distance);
}

/** Move the sun and moon to their position for `timeOfDay` (0..1). */
export function updateCelestialBodies(
  bodies: CelestialBodies,
  timeOfDay: number,
): CelestialElevation {
  const sunAngle = timeOfDay * Math.PI * 2 - Math.PI / 2;
  const sunElev = Math.sin(sunAngle);

  bodies.sunDir.set(Math.cos(sunAngle) * 0.8, sunElev, Math.sin(sunAngle) * 0.4).normalize();

  // The moon has an arc of its own, not the sun's negative.
  //
  // `-sunDir` is the anti-solar point, and that is what the moon used to be: a
  // mirror on the far side of the planet. It costs one line and gets the moon
  // exactly where it belongs geometrically - and gives a sky in which the moon
  // rises where the sun set, crosses the zenith the sun crossed, and sets where
  // the sun rose. No moon looks like that. This one is tilted out of the sun's
  // plane and slightly lagging it, so the two arcs cross instead of tracing each
  // other: the moon is high when the sun is low and vice versa, and at some
  // hours it stands off to the side of the anti-solar point entirely.
  const moonAngle = sunAngle + Math.PI + MOON_ORBIT_LAG_RAD;
  scratchMoon
    .set(Math.cos(moonAngle) * 0.8, Math.sin(moonAngle), Math.sin(moonAngle) * 0.4)
    .applyAxisAngle(ORBIT_TILT_AXIS, MOON_ORBIT_TILT_RAD);
  bodies.moonDir.copy(scratchMoon).normalize();

  // The band from day to night is the sun's whole setting, not a switch at the
  // horizon. It used to reach *full night* at sunElev -0.05, three degrees below
  // the horizon: the sun touched the line and the world went dark in the same
  // handful of frames. Night now arrives over the sun's last sixty miles of sky,
  // from 0.42 above the horizon down to 0.12 below it - about half a radian of
  // travel, which is a dusk you can watch.
  const dayFactor = THREE.MathUtils.smoothstep(sunElev, -0.12, 0.42);
  return { sunElev, dayFactor };
}

export interface CelestialLightingTargets {
  config: RenderConfig;
  sunLight: THREE.DirectionalLight;
  ambientLight: THREE.AmbientLight;
  skyMaterial: THREE.ShaderMaterial;
  bodies: CelestialBodies;
  elevation: CelestialElevation;
  /** Orbit radius that puts the directional light on the visual sun. */
  sunOrbitalDistance: number;
  /**
   * The eye is in orbit, so the body is lit by the sun rather than by the
   * ground's day/night beam. See the early return in `applyCelestialLighting`.
   */
  planetView?: boolean;
  /**
   * Where the body is centred in orbit view. A directional light aims from its
   * position toward its target, so lighting a planet that sits a radius below the
   * world origin needs that centre, not the origin.
   */
  planetCentre?: THREE.Vector3;
  /**
   * Ambient intensity for this frame: the smoothed baseline plus the lightning
   * flash. Composed by `stepAmbientLighting`, never accumulated into the value
   * the next frame smooths from.
   */
  ambientIntensity: number;
  /**
   * The weather's light multiplier (`clear_light_multiplier` and friends). The
   * broadcast's `sunIntensity` already carries it, so this is what grades the
   * parts that number does not reach: the direct beam and its sky disk.
   */
  lightMultiplier: number;
}

/**
 * How warm the direct light is, from 0 (noon white) to 1 (full sunset orange).
 *
 * The old code switched colour at `duskFactor > 0.2`, so the light jumped from
 * noon-white to sunset-orange in one frame. Golden hour is the best-looking part
 * of a day cycle, and it needs a ramp: the sun only turns warm once it is low,
 * and it keeps warming until it is on the horizon.
 */
export function sunWarmth(sunElev: number): number {
  // Warm as the sun drops to the horizon, and back to nothing once it is under
  // it: at night the light is moonlight, not a very late sunset. Without the
  // second ramp, warmth was 1 all night, which put golden-hour mist in, and a
  // warm backlight on, every dark hour.
  const low = 1 - THREE.MathUtils.smoothstep(sunElev, 0.02, 0.45);
  // The warm light outlives the disc.
  //
  // This ramp used to be gone by sunElev -0.16 - about nine degrees - so the sky
  // turned from orange to grey in the same breath as the sun touching the line,
  // while `dayFactor` still said it was evening. The air does not stop being lit
  // because the disc has slipped behind the ground: it keeps the last of the
  // sunset until the sun is roughly twenty degrees under. -0.34 is that number,
  // and the upper edge moved with it so the warm end still arrives gradually
  // rather than at a step.
  // Upper edge stays at 0.02: the exposure grade reads warmth at the horizon and
  // expects exactly 1 there, and moving that edge up made golden hour itself
  // slightly cool. Only the far end widened.
  const above = THREE.MathUtils.smoothstep(sunElev, -0.34, 0.02);
  return THREE.MathUtils.clamp(low * above, 0, 1);
}

/** Grades the direct beam between the configured day and dusk colours. */
export function gradeSunColor(
  sunElev: number,
  cfg: Pick<RenderConfig, 'sunColorDay' | 'sunColorDusk'>,
  out: THREE.Color,
): THREE.Color {
  const warmth = sunWarmth(sunElev);
  return out.set(cfg.sunColorDay).lerp(scratchDusk.set(cfg.sunColorDusk), warmth);
}

/**
 * Moonlight strength for this frame.
 *
 * It used to be a constant `sun_intensity_night` the moment the sun crossed the
 * horizon, so the world was as moonlit at moonrise as at midnight. Scaling by the
 * moon's own elevation gives the slow build people actually notice.
 */
export function moonStrength(sunElev: number): number {
  // The moon is opposite the sun, so its elevation is the negated sine.
  return THREE.MathUtils.clamp(-sunElev, 0, 1) ** 0.6;
}

export function moonIntensity(
  sunElev: number,
  cfg: Pick<RenderConfig, 'sunIntensityNight'>,
  weatherLight: number,
): number {
  return Math.max(0.02, cfg.sunIntensityNight * moonStrength(sunElev) * weatherLight);
}

/**
 * Renderer exposure for the hour: a slight lift at golden hour and a slight crush
 * at night. Exposure cannot tint, but it is what makes a dusk `sunset` read as
 * brighter *air* and a night as actual darkness rather than flat grey.
 */
export function gradeExposure(
  sunElev: number,
  cfg: Pick<RenderConfig, 'exposureDay' | 'exposureHorizon' | 'exposureNight'>,
): number {
  const warmth = sunWarmth(sunElev);
  const night = THREE.MathUtils.clamp(-sunElev, 0, 1);
  // Warmth first (dawn/dusk lift), then the night crush, so the two never fight
  // over the same hour: they are disjoint at the horizon.
  const day = THREE.MathUtils.lerp(cfg.exposureDay, cfg.exposureHorizon, warmth);
  return THREE.MathUtils.lerp(day, cfg.exposureNight, night);
}

/** The ambient fields `stepAmbientLighting` needs from `render.json`. */
export type AmbientLightingConfig = Pick<
  RenderConfig,
  'ambientIntensityDay' | 'ambientIntensityNight' | 'lightningIntensityBoost' | 'ambientFadeTauS'
>;

export interface AmbientLightingStep {
  /** Smoothed ambient level without any lightning. */
  baseline: number;
  /** Extra intensity for this frame's strike, already boosted by config. */
  flash: number;
  /** Value to assign to the AmbientLight this frame. */
  intensity: number;
}

/**
 * One frame of ambient lighting: smooth the day/night baseline, then add the
 * storm's flash on top.
 *
 * The flash used to be added straight into the light's intensity, which is also
 * the value `applyCelestialLighting` lerps toward the day/night target. A strike
 * therefore re-entered the smoother every frame: the lerp only removes 30% of
 * it per frame, so a 120 ms flash was drawn several times brighter than the
 * weather machine asked for and lingered after it ended. Keeping the baseline
 * in its own number makes the flash a pure per-frame contribution.
 */
export function stepAmbientLighting(params: {
  currentBaseline: number;
  config: AmbientLightingConfig;
  elevation: CelestialElevation;
  sunIntensity: number;
  lightningIntensity: number;
  /** How much of the distance to the day/night target to close this frame. */
  alpha: number;
}): AmbientLightingStep {
  // Blend, do not switch. The target used to flip at `dayFactor > 0.1` from the
  // night value to `ambient_intensity_day x sunIntensity`, which at first light
  // is about 0.02 - darker than the night value it replaced, so dawn began with
  // a dip. Blending by `dayFactor` is continuous and reaches both ends exactly.
  const dayTarget = params.config.ambientIntensityDay * params.sunIntensity;
  const target = THREE.MathUtils.lerp(
    params.config.ambientIntensityNight,
    dayTarget,
    THREE.MathUtils.clamp(params.elevation.dayFactor, 0, 1),
  );
  const alpha = Math.min(1, Math.max(0, params.alpha));
  const baseline = THREE.MathUtils.lerp(params.currentBaseline, Math.max(0.1, target), alpha);
  // `lightning_intensity_boost` is a peak multiplier on the ambient level, so
  // only the part above 1 is the flash. `lightning_max_intensity` normalises the
  // machine's strike to 0..1 as it fades.
  const boost = Math.max(1, params.config.lightningIntensityBoost);
  const lightning = Math.max(0, params.lightningIntensity);
  const flash = baseline * (boost - 1) * lightning;
  return { baseline, flash, intensity: baseline + flash };
}

/**
 * Point the directional light at the sun (or the moon at night) and grade the
 * sky's celestial uniforms.
 */
export function applyCelestialLighting(targets: CelestialLightingTargets): void {
  const { config: cfg, sunLight, skyMaterial, bodies, elevation } = targets;
  const orbit = targets.sunOrbitalDistance;
  // Orbit view moves the beam's aim onto the planet's centre; the ground's light
  // is aimed at the world origin it stands on, so put that back when we leave.
  if (!targets.planetView && sunLight.target.position.lengthSq() > 0) {
    sunLight.target.position.set(0, 0, 0);
    sunLight.target.updateMatrixWorld();
  }
  const { sunDir, moonDir } = bodies;
  const { sunElev } = elevation;
  // A storm dims the ambient, the fog and the sky colours; without this it left
  // the direct beam and its disk at clear-sky brightness, so the world was
  // grey-blue around a full-strength sun.
  const weatherLight = Math.min(1, Math.max(0, targets.lightMultiplier));
  if (targets.planetView) {
    // Seen from orbit, the body is lit by the sun itself. The day/night switch
    // below is about the *ground's* beam: handing the one directional light to
    // the moon at night put the light on the anti-solar side, so the planet's
    // night hemisphere was lit while its sunlit hemisphere went dark - day and
    // night disagreed with where the sun and moon actually were in the sky.
    // The beam is aimed at the body it lights, not at the world origin.
    //
    // The planet is centred at planetCentre - a whole radius below the origin -
    // while the light's target sat at the origin: the source went to sunDir x
    // orbit from the origin and the beam ran toward the origin, which put the
    // source inside the body's own bulk and lit the geometric night hemisphere
    // from underneath. From orbit the disc had no terminator anywhere.
    const centre = targets.planetCentre;
    if (centre) {
      sunLight.position.copy(centre).addScaledVector(sunDir, orbit);
      sunLight.target.position.copy(centre);
      sunLight.target.updateMatrixWorld();
    } else {
      sunLight.position.copy(sunDir).multiplyScalar(orbit);
    }
    const spaceColor = gradeSunColor(sunElev, cfg, scratchSunColor);
    sunLight.color.copy(spaceColor);
    sunLight.intensity = Math.max(0.05, cfg.sunIntensityDay * weatherLight);
    skyMaterial.uniforms.uSunDir.value.copy(sunDir);
    skyMaterial.uniforms.uSunColor.value.copy(spaceColor);
    skyMaterial.uniforms.uSunIntensity.value = sunLight.intensity;
    skyMaterial.uniforms.uSunWarmth.value = sunWarmth(sunElev) * weatherLight;
    skyMaterial.uniforms.uMoonDir.value.copy(moonDir);
    skyMaterial.uniforms.uMoonIntensity.value = moonStrength(sunElev) * weatherLight;
    // There is no air out here to fill the shadow: a trace of ambient keeps the
    // night side from being a pure black hole, and no more than that.
    targets.ambientLight.intensity = Math.min(0.06, targets.ambientIntensity);
    return;
  }
  if (sunElev >= -0.1) {
    // A DirectionalLight shines from its position toward its target (the
    // origin), so the position must sit on the same side as the visual sun.
    sunLight.position.set(sunDir.x * orbit, Math.max(8, sunDir.y * orbit), sunDir.z * orbit);
    // Warm, continuous grade: white at noon, orange as the sun approaches the
    // horizon. Not a threshold switch, so dusk actually fades.
    const sunBaseColor = gradeSunColor(sunElev, cfg, scratchSunColor);
    sunLight.color.copy(sunBaseColor);
    sunLight.intensity = Math.max(
      0.05,
      cfg.sunIntensityDay * Math.max(0.2, sunElev) * weatherLight,
    );
    skyMaterial.uniforms.uSunDir.value.copy(sunDir);
    skyMaterial.uniforms.uSunColor.value.copy(sunBaseColor);
    skyMaterial.uniforms.uSunIntensity.value = sunLight.intensity;
    // The sky's warm scattering follows the same ramp as the beam's colour.
    skyMaterial.uniforms.uSunWarmth.value = sunWarmth(sunElev) * weatherLight;
    // The moon is not drawn by the day's own uniforms: blanking the direction
    // keeps its disc out of a daylit sky without faking a second light.
    skyMaterial.uniforms.uMoonDir.value.set(0, -1, 0);
    skyMaterial.uniforms.uMoonIntensity.value = 0;
  } else {
    sunLight.position.set(moonDir.x * orbit, Math.max(12, moonDir.y * orbit), moonDir.z * orbit);
    sunLight.color.set(cfg.sunColorNight);
    sunLight.intensity = moonIntensity(sunElev, cfg, weatherLight);
    skyMaterial.uniforms.uSunDir.value.set(0, -1, 0);
    skyMaterial.uniforms.uMoonDir.value.copy(moonDir);
    // The halo follows the same ramp as the light it casts.
    skyMaterial.uniforms.uMoonIntensity.value = moonStrength(sunElev) * weatherLight;
    skyMaterial.uniforms.uSunColor.value.set(cfg.sunColorNight);
    skyMaterial.uniforms.uSunIntensity.value = sunLight.intensity;
  }

  targets.ambientLight.intensity = targets.ambientIntensity;
}
