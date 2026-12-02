/**
 * The planet as a world, seen from above rather than from the soil.
 *
 * The ground is one soil shader on a 100 km sphere. Its detail is authored at
 * plot scale - a metre of clod, a wet patch, a footprint - so from 50 km every
 * square metre aliases into the same brown and the body reads as a painted ball.
 * That is the honest result of asking a plot shader about a planet, and it was
 * the visible gap once the camera could leave the ground: an orbital view with
 * no land cover, no terminator and no air.
 *
 * This shell is the same sphere, two metres above it, drawn only when the eye is
 * high enough that the play patch is subpixel. It paints what a world has at
 * that size: soil provinces, vegetation and bare rock, polar frost, a soft
 * day/night line from the sun, a cloud veil with its shadow on the ground, and
 * the bright band of air at the limb. It is scenery: the simulation never reads
 * it, and the shell is invisible at every altitude where a plant is on screen.
 *
 * Colours come from the caller, which reads them from the palette like the
 * ground does: the orbital world is the same world at another scale, not a
 * second art direction. Taking them as arguments keeps this module free of the
 * boot-time palette and testable without one.
 *
 * Two rules keep it the same world rather than a cousin of it. The vegetation is
 * mixed at the strength the ground's own land cover uses (a lichen wash over
 * soil, not a forest), because the play area is desert with pale growth on it
 * and the first version of this shell painted green continents that no plant in
 * the game grows on. And the cloud veil follows the *weather* the player is
 * standing in: clear air means a bare planet, and only an overcast or a storm
 * puts cloud on the disc. A permanent white mottle over a world that never
 * rained was the other thing that made orbit look like a different planet.
 */
import * as THREE from 'three';

import { CLOUD_DRIFT, CLOUD_FIELD_SCALE, CLOUD_MASK_GLSL, CLOUD_NOISE_GLSL } from './cloudField.ts';

/**
 * Where the orbital face takes over.
 *
 * The shell used to start at 1,000 km, which left the whole planet-view range
 * (300 km from the centre, 200 km of altitude) on the far-relief globe. That
 * globe is shaded by its own unlit path - every scene light at zero leaves it
 * exactly as bright - so from planet view there was no terminator at all: the
 * disc read as daylight at midnight, whatever the sun did. The shell is the one
 * face that is lit by the sun, so it now owns the range the player actually
 * orbits at, and below ~120 km the relief globe is still the ground you see.
 */
//
// These are metres, and the reachable sky is 300 km from the centre: a band
// written as 1,000-1,500 km could never start, so the shell's fade was 0 at
// every altitude the camera can reach - 140 km and 200 km both measured 0 - and
// the painted orbital face was never drawn at all. The planet from orbit was
// therefore the bare crust, which keeps a night-brightness floor.
export const ORBITAL_SHELL_FADE_START_M = 25_000;

/**
 * The narrowest the shore's land/water blend may be, in metres of height.
 *
 * The mask stores one height per texel in 8 bits over a 300 m relief span, so
 * one stored step is 1.18 m and the sea level falls *between* two stored values.
 * The old band was 0.6 m - half a stored step - which is narrower than the
 * smallest height change the mask can represent: a texel at sea level could not
 * be drawn as part water at all, it went from full land to full sea with nothing
 * in between, and the coast was a staircase of single texels (2026-11-29).
 *
 * Eight metres is 6.8 stored steps: wide enough that a texel on the waterline is
 * a blend of land and sea rather than a switch, and measured to cost nothing - a
 * whole-frame A/B (same frame, same sun, only this number changed) moves 135 of
 * the disc's 52,918 land pixels, 0.26%, and softens the coast instead of
 * eroding it.
 *
 * It is deliberately *not* wide enough to reach the dashed line of orange squares
 * seen across open water from orbit. That line is real relief - the crest of a
 * ridge 20 to 60 m above the 6 m sea, sampled at about one mask texel per screen
 * pixel - and the same A/B shows the band has to reach 40 m before it starts to
 * blend those crests (31 dashes at 0.6 m, 29 at 8 m, 8 at 40 m) and 60 m before
 * it mostly clears them (4), while swallowing 15% and 29% of the disc's land on
 * the way. A shore band is the wrong tool for that line; see S57.
 */
export const ORBITAL_SHORE_BAND_MIN_M = 8;

/**
 * The four corner taps of a fragment's own footprint, in halves of that footprint.
 *
 * The sea test used to be one smoothstep on the height at the fragment's centre.
 * A ridge 20 to 60 m above the sea and about one mask texel wide lands on crest
 * and trough in turn at 220 km, so consecutive pixels flipped land/sea/land and
 * the crest drew a dashed line of pale squares out at sea (S57).
 */
export const ORBITAL_SHORE_TAPS: ReadonlyArray<readonly [number, number]> = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [-0.5, 0.5],
  [0.5, 0.5],
];

/**
 * The share of a fragment's footprint that is land, 0..1 - the shader's
 * `farShoreLand` in TypeScript, so the answer can be checked without a GPU.
 *
 * `heightAboveSeaAt` is called once per tap with offsets in units of the
 * footprint; `centreAboveSeaM` and `bandM` are the same centre sample and shore
 * band the shader has. Where the taps disagree the average is the answer - that
 * is the dashed line: half a footprint of crest is half land, not a full pale
 * square. Where they agree the footprint is not the story (a shore, a cliff,
 * open water) and the band's smoothstep decides, exactly as it did before.
 */
export function orbitalShoreLandCoverage(
  heightAboveSeaAt: (offsetX: number, offsetY: number) => number,
  centreAboveSeaM: number,
  bandM: number,
): number {
  const band = Math.max(bandM, 1e-3);
  // GLSL smoothstep, so the CPU answer and the shader's are the same maths.
  const t = Math.min(1, Math.max(0, (centreAboveSeaM + band) / (2 * band)));
  const bandValue = t * t * (3 - 2 * t);
  let land = 0;
  for (const [x, y] of ORBITAL_SHORE_TAPS) {
    if (heightAboveSeaAt(x, y) >= 0) land += 1;
  }
  const taps = land / ORBITAL_SHORE_TAPS.length;
  return taps > 0 && taps < 1 ? taps : bandValue;
}

/** Above this altitude the patch is subpixel and the shell is fully opaque. */
export const ORBITAL_SHELL_FADE_END_M = 60_000;

/**
 * How much of the orbital face to show at an eye altitude, 0..1.
 *
 * A smoothstep rather than a cut: a hard switch would pop the whole planet's
 * colour in one frame while climbing. The band is wide enough (25-60 km) that a
 * normal climb crosses it over several seconds, and low enough that the play
 * patch is already smaller than a pixel when the shell takes over.
 */
export function orbitalShellFadeForAltitude(altitudeM: number): number {
  if (!Number.isFinite(altitudeM)) return 0;
  if (altitudeM <= ORBITAL_SHELL_FADE_START_M) return 0;
  if (altitudeM >= ORBITAL_SHELL_FADE_END_M) return 1;
  const t =
    (altitudeM - ORBITAL_SHELL_FADE_START_M) /
    (ORBITAL_SHELL_FADE_END_M - ORBITAL_SHELL_FADE_START_M);
  return t * t * (3 - 2 * t);
}

/** The five colours the orbital face is painted with, all palette roles. */
export interface OrbitalShellPalette {
  soilLow: THREE.Color;
  soilHigh: THREE.Color;
  vegetation: THREE.Color;
  haze: THREE.Color;
  /** The planet-wide sea, deep water and the pale shelf at its shore. */
  seaDeep: THREE.Color;
  seaShallow: THREE.Color;
}

export interface OrbitalShell {
  readonly mesh: THREE.Mesh;
  /** 0 hides the shell entirely; 1 is the fully painted world. */
  setFade(fade: number): void;
  setSunDir(dir: THREE.Vector3): void;
  /** Seconds, so the cloud veil drifts instead of sitting on the ground. */
  setTime(seconds: number): void;
  /**
   * How much cloud the weather has put in the air over the play area, 0..1.
   *
   * The same overcast the sky dome thickens with. At 0 the veil is not drawn at
   * all, which is what a clear day looks like from orbit.
   */
  setCloudCover(cover: number): void;
  /**
   * Precipitation over the play area: 0 none, 1 fully falling, and its kind.
   *
   * The orbital face cannot draw falling snow at 400 km, so it shows the deck
   * the weather has thickened, whiter for snow and greyer for rain. This is the
   * cheap half of the choice in S50: no new geometry, no second particle field.
   */
  setPrecipitation(amount: number, snow: boolean): void;
  /**
   * The sea over the whole face: one relief field, square-root warped so the
   * island cluster at the pole keeps its coast, and read at the same sea level
   * the ocean uses. Above the fade the shell stands in front of the sea, so this
   * is the only water it draws - one field, so the coast cannot seam where a
   * second, differently framed mask met it.
   */
  /** Metres of the body's surface per mask texel, for the relief shading. */
  setReliefTexelArc(metres: number): void;
  setFarLandMask(
    texture: THREE.Texture,
    options: {
      /** Retained for the caller's own frame; the lookup is equirectangular. */
      extentM: number;
      minM: number;
      spanM: number;
      seaLevelM: number;
    },
  ): void;
  /**
   * Turn the painted sea on or off. The mask still carries land relief when the
   * sea is off; only the water colour, the coastal foam and the height test are
   * dropped, so a dry world reads as land all the way to the limb.
   */
  setSeaEnabled(enabled: boolean): void;
}

const VERTEX = `
varying vec3 vDir;
varying vec3 vNormalW;
varying vec3 vWorldPosition;
varying mat3 vToWorld;
// The mesh's own frame. The planet turns on its axis, so the baked land and sea
// have to be looked up in the frame they were baked in - by world position the
// coasts stayed still while the provinces turned under them.
varying vec3 vPlanetFixed;
void main() {
  vDir = normalize(position);
  vPlanetFixed = position;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  // The fragment stage needs the body's rotation to turn the mask's planet-fixed
  // axes into world space, and modelMatrix does not exist there: reading it in
  // the fragment shader failed to compile, so the whole orbital face - clouds,
  // veil and all - has never been drawn. Pass the rotation instead.
  vToWorld = mat3(modelMatrix);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPosition = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

// Value noise on the planet-fixed direction. The sphere is smooth, so the noise
// is the only thing that gives the surface provinces: without it the shell is
// the same flat disc the soil shader drew.
const FRAGMENT = `
uniform vec3 uSunDir;
uniform float uFade;
uniform float uTime;
uniform float uCloudCover;
// Weather falling on the play area: 0 none, 1 full, and whether it is snow.
uniform float uPrecipitation;
uniform float uSnow;
uniform vec3 uSoilLow;
uniform vec3 uSoilHigh;
uniform vec3 uVegetation;
uniform vec3 uHaze;
uniform vec3 uSeaDeep;
uniform vec3 uSeaShallow;
  ${CLOUD_NOISE_GLSL}
  ${CLOUD_MASK_GLSL}
uniform sampler2D uFarLandMask;
/** x unused, y minimum relief, z relief span, w sea-level relief; all metres. */
uniform vec4 uFarSeaParams;
// How much the mask's height gradient is allowed to tilt the lit normal. 0 turns
// the relief shading off entirely; the renderer's own default lives below.
uniform float uReliefShading;
// The narrowest the shore's blend can be, in metres of height. See coastBand.
uniform float uShoreBandM;
// 1 applies the seam LOD correction; 0 turns it off, so one frame can be compared
// with and without it at the same sun (see seamBias in main).
uniform float uMaskSeamBias;
uniform float uFarSeaFlag;
varying vec3 vPlanetFixed;
varying vec3 vDir;
varying vec3 vNormalW;
varying vec3 vWorldPosition;
varying mat3 vToWorld;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}

float fbm(vec3 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amplitude * noise(p);
    p *= 2.03;
    amplitude *= 0.5;
  }
  return value;
}

// Height above the sea at a mask UV, in metres: the same reading main() makes
// from uFarSeaParams, so a tap and the centre sample agree.
//
// The bias argument is the seam correction from main(): the mask is equirectangular, so its
// u comes from atan(), and at the branch cut one pixel's footprint spans the
// whole map. The hardware reads that as 512 texels per pixel for that one column
// and samples the coarsest mip in the chain, so the seam's height, land test and
// shore tone all differ from their neighbours and the meridian draws as a
// hairline. The direction has no seam, so its derivative is the honest footprint
// and the bias takes back the mip jump the atan cut invents. It is 0 everywhere
// else, so the limb keeps the mip chain the coast needs.
float farHeightAboveSea(vec2 uv, float bias) {
  return uFarSeaParams.y + texture2D(uFarLandMask, uv, bias).r * uFarSeaParams.z - uFarSeaParams.w;
}

// The share of the fragment's own footprint that is land, 0..1.
//
// The sea used to be one smoothstep on the height at the fragment's centre. A
// ridge 20 to 60 m above the sea and about one mask texel wide lands on crests
// and troughs in turn at 220 km, so consecutive pixels flipped land/sea/land and
// the crest drew a dashed line of pale squares out at sea (S57). Averaging the
// land test over four taps on the corners of the footprint (ORBITAL_SHORE_TAPS,
// the same maths as orbitalShoreLandCoverage) leaves one fraction per fragment.
//
// Where the taps agree the footprint is not the story - a shore, a cliff, open
// water - so the band's own smoothstep decides, exactly as it did before.
//
// The mask's mip chain cannot do this instead. A mip averages only once the
// footprint reaches two texels per pixel; the disc is magnified (~0.85 texel per
// pixel at 220 km), so the sampler sits on mip 0 and bilinear filtering returns
// the crest's own value at the crest's centre. See S57.
float farShoreLand(vec2 uv, float centre, float band, float bias) {
  // Not named smooth: that is a reserved word in GLSL ES 3.00, and the shader
  // would fail to compile.
  float bandValue = smoothstep(-band, band, centre);
  // Clear of the band the smoothstep is already exactly 0 or 1, so the taps
  // cannot add a fraction: skip four fetches over open sea and inland.
  if (abs(centre) >= band) return bandValue;
  // One pixel of UV, in half-footprint halves. Clamped because seaUV.x runs
  // through atan() and jumps a whole turn at the seam, where the derivative is
  // the map rather than the footprint: without the clamp the four taps would sit
  // most of a map apart. The *sample*'s own mip level is corrected separately, by
  // the bias argument (see farHeightAboveSea) - this clamp only keeps the offsets
  // sane, it does not fix the seam on its own.
  vec2 footprint = min(fwidth(uv), vec2(0.004)) * 0.5;
  float taps =
    step(0.0, farHeightAboveSea(uv + vec2(-footprint.x, -footprint.y), bias)) +
    step(0.0, farHeightAboveSea(uv + vec2(footprint.x, -footprint.y), bias)) +
    step(0.0, farHeightAboveSea(uv + vec2(-footprint.x, footprint.y), bias)) +
    step(0.0, farHeightAboveSea(uv + vec2(footprint.x, footprint.y), bias));
  taps *= 0.25;
  return taps > 0.0 && taps < 1.0 ? taps : bandValue;
}

void main() {
  vec3 dir = normalize(vDir);
  vec3 normal = normalize(vNormalW);
  // The province colour is built after the mask is read (see region and grain
  // below): it is the world's own height and slope, not a second noise field.
  // fbm(dir) used to paint the provinces here, with no relation to the ground the
  // player stands on or the water they see - a quarter of the disc was pale
  // mottling that no surface in the game has.
  // The sea. One height field covers the whole face: every height is metres
  // above the body, so the sea level is one number and no curvature term is
  // needed. The mask is equirectangular - longitude and latitude of the
  // planet-fixed direction - because the body is a sphere and a planar map can
  // only ever show one cap of it. A planar mask left everything past six
  // kilometres at relief zero, i.e. under water, which is what painted the
  // globe one flat blue-grey.
  vec3 fixedDir = normalize(vPlanetFixed);
  vec2 seaUV = vec2(
    atan(fixedDir.z, fixedDir.x) * 0.15915494309189535 + 0.5,
    0.5 - asin(clamp(fixedDir.y, -1.0, 1.0)) * 0.3183098861837907
  );
  // The mask's mip level, taken back from the atan seam. See farHeightAboveSea:
  // fwidth(seaUV.x) is a whole turn at the branch cut, so the sampler reads the
  // coarsest mip for one column and the meridian draws as a hairline. The length
  // of the direction's own derivative is the true angular footprint of the pixel,
  // in turns, and it has no seam. The bias is 0 wherever the UV footprint is the
  // honest one, so the limb keeps its mip chain.
  float seamBias = 0.0;
  {
    float angularStep = length(fwidth(fixedDir)) * 0.15915494309189535;
    float uvStep = max(fwidth(seaUV.x), 1e-6);
    seamBias = log2(clamp(angularStep, 1e-6, uvStep) / uvStep) * uMaskSeamBias;
  }
  // The mask's polar rows are one texel wide, and a fragment's longitude is
  // meaningless within a degree of the pole: atan turns a full circle there, so
  // the top row was smeared around the disc as a starburst - the "crater with
  // radial lines" an eye at 200 km saw over the play area. The world is a small
  // place on a 100 km body, so near the pole the honest sample is the one the
  // authoring put there: a single point at the play area's own longitude.
  // The mask is a kilometre to a texel and 8-bit, so every boundary of it is a
  // stair, and the disc read as blocks tiled together (2026-11-29). The stair is
  // filtered out of the stored heights once, when the mask is baked (see
  // ensureOrbitalFarMask), so the read here is one fetch - averaging nine texels
  // per fragment instead measured 19 ms a frame from orbit.
  float maskHeightSmooth = texture2D(uFarLandMask, seaUV, seamBias).r;
  float polar = smoothstep(0.995, 0.9998, abs(fixedDir.y));
  if (polar > 0.0) {
    float poleV = fixedDir.y > 0.0 ? 0.002 : 0.998;
    float poleHeight = texture2D(uFarLandMask, vec2(0.5, poleV), seamBias).r;
    maskHeightSmooth = mix(maskHeightSmooth, poleHeight, polar);
  }
  // The stored height is quantised to 1/255 of the relief span, which bands the
  // broad flanks; a fraction of a texel of jitter breaks the bands into grain.
  // It is added after the pole blend and it stays out of the waterline test:
  // +/-0.003 of the span is about a metre, wider than the sub-texel band the sea
  // edge is antialiased over, so a height that sat on the waterline flipped texel
  // by texel across it and a shallow ridge drew a dashed line of pale squares out
  // at sea (2026-11-29). Land tone keeps the grain; the shore is decided on the
  // height the jitter never touches.
  float maskHeight = maskHeightSmooth + (hash(vec3(seaUV * 917.0, 3.0)) - 0.5) * 0.006;
  float aboveSea = uFarSeaParams.y + maskHeightSmooth * uFarSeaParams.z - uFarSeaParams.w;
  // Provinces from the world's own field.
  //
  // region is the height the mask stores - the same bed the sea stands on - so
  // a pale province is high ground and a dark one is a basin, everywhere the
  // player could stand. grain is the local slope, read one texel east: real
  // relief, so rock appears on flanks and not in an invented pattern.
  float region = clamp(maskHeightSmooth, 0.0, 1.0);
  // Within a few degrees of the pole the mask's columns are a fraction of a texel
  // apart, so neighbouring fragments read heights from kilometres away in the
  // world and the tone swept into a fan of rays off the play area. There is no
  // terrain in that fan: the ground there is the same dry soil all the way to the
  // play area. Flattening the tone towards the mid step for those degrees removes
  // the rays and invents nothing - it is one flat tone, which is what the mask
  // cannot resolve there.
  float poleCalm = 1.0 - smoothstep(0.93, 0.997, abs(fixedDir.y));
  float tone = mix(0.5, region, poleCalm);
  // One texel east, kept: the relief shading below reads the same texel, and a
  // second fetch of it was a whole-disc duplicate.
  float maskEast = texture2D(uFarLandMask, seaUV + vec2(0.00390625, 0.0), seamBias).r;
  // A texel of the mask is a kilometre, and a flank steps a handful of the
  // stored 8-bit units across one: at 6x the whole disc measured below the 0.45
  // the rock term needs, so rock never drew. 25x puts a real flank in the band.
  float grain = clamp(abs(maskEast - maskHeightSmooth) * 25.0 * poleCalm, 0.0, 1.0);
  // The dirt the player stands on is the *middle* of the soil ramp, not its ends:
  // soil_mid under the sun reads as the warm orange-brown of the play area. The
  // base is the mid step, and the provinces only lean it towards the ends.
  vec3 dirt = mix(uSoilLow, uSoilHigh, 0.52);
  vec3 province = mix(uSoilLow, uSoilHigh, smoothstep(0.30, 0.70, tone));
  vec3 surface = mix(dirt, province, 0.6);
  // One broad tone swing over the whole province, so the disc has light and
  // dark country at the scale a globe is read from.
  surface *= 0.86 + 0.28 * tone;
  // Pale dust on the high ground. The world has no plant cover yet, so no green
  // is mixed here; this is bare rock, and it follows the height field.
  float paleRock = smoothstep(0.60, 0.86, tone) * (1.0 - grain * 0.4);
  surface = mix(surface, uSoilHigh, paleRock * 0.16);
  // Bare rock on a flank: the pale step of the soil ramp where the gradient is
  // steep, which is where a slope actually shows through soil.
  float rock = smoothstep(0.45, 0.85, grain) * smoothstep(0.25, 0.65, tone);
  surface = mix(surface, uSoilHigh, rock * 0.12);
  // The mask's own height is the land's large form: pale dust on the high
  // ground and a cooler, darker soil in the basins give the disc its scale of
  // province colour, all of it the world's own elevation.
  float highland = smoothstep(0.58, 0.90, maskHeight);
  float basinFloor = 1.0 - smoothstep(0.10, 0.38, maskHeight);
  surface = mix(surface, uSoilHigh, highland * 0.16);
  surface = mix(surface, uSoilLow * 0.72, basinFloor * 0.20);
  // The palette has a vegetation role; the first shell declared it and never
  // read it, so the far face had one fewer earth family than the near ground.
  // A trace in sheltered lowlands keeps it from becoming a green planet: this
  // is the colour of distant plant cover, not a second biome.
  float sheltered = (1.0 - highland) * (1.0 - basinFloor * 0.4);
  float vegetation = smoothstep(0.52, 0.78, tone + grain * 0.08) * sheltered * 0.07;
  surface = mix(surface, uVegetation, vegetation);
  // Below sea level is water; the ramp is the shoreline's own width, so a
  // shelving coast draws a shallow band and a cliff does not.
  // Crisp, because it has to be: the mask is a kilometre per texel, so a shore
  // band authored a metre deep was narrower than one texel and bilinear
  // filtering smeared it into a wide white crust around every continent. A
  // sharp step is one antialiased texel, and the colour inside the sea comes
  // from the depth below instead (see the shelf ramp).
  // Sea and its depth are decided after the mask's own slope is known: the
  // shoreline is antialiased over one texel of that slope (see coastBand below).
  // Relief shading. The mask is the same height field the ground is built from,
  // so its gradient is the world's own slope: without it the disc was a flat
  // painted map with a bright fringe, and the planet's largest features - the
  // basins, the ridges, the shelf around the play area - had no form at all.
  // The tilt is measured across one texel of the mask, so it costs two samples.
  vec3 upAxis = normalize(fixedDir);
  vec3 eastAxis = normalize(cross(vec3(0.0, 1.0, 0.0), upAxis) + vec3(1e-5, 0.0, 0.0));
  vec3 northAxis = cross(upAxis, eastAxis);
  // Measured over two texels, so the gradient is a continent's flank rather
  // than the quantisation of one stored height, and converted to a real slope
  // through the texel's arc on the body.
  float texelArc = uFarSeaParams.x > 0.1 ? uFarSeaParams.x : 1227.0;
  float spanM = max(1.0, uFarSeaParams.z);
  // Two texels away, both already smoothed in the bake: a continent's flank
  // rather than the quantisation of one stored height.
  float maskNorth = texture2D(uFarLandMask, seaUV + vec2(0.0, 0.0078125), seamBias).r;
  float slopeEast = (maskEast - maskHeight) * spanM / (texelArc * 2.0);
  float slopeNorth = (maskNorth - maskHeight) * spanM / (texelArc * 2.0);
  // A continent's flank is flattened by the mask's kilometre-per-texel grid, so
  // its true slope is a few degrees and reads as nothing. Six is the smallest
  // exaggeration that makes the disc's largest forms - the basins, the ridges,
  // the shelf around the play area - catch the light from 200 km.
  // A slope has a sane bound. One texel of the mask that disagrees with its
  // neighbours - a lake or a spike a kilometre wide - is a cliff in the gradient,
  // and six times a cliff is the bright single-texel square that showed on the
  // continents from orbit. Capping the gradient costs nothing on a real flank.
  float slopeLimit = 0.35;
  slopeEast = clamp(slopeEast, -slopeLimit, slopeLimit);
  slopeNorth = clamp(slopeNorth, -slopeLimit, slopeLimit);
  // The mask is read in the planet-fixed frame, so its axes are planet-fixed.
  // The tilt has to be turned into the frame the *sun* is in before it can be
  // lit: the up/east/north axes are planet-fixed, uSunDir is world space, and
  // the body turns between them. Using the fixed normal against the world sun put
  // the terminator a whole spin away from the sun - the lit face could be the
  // one facing away from it, and the side facing the sun dark.
  mat3 toWorld = vToWorld;
  vec3 upWorld = normalize(vNormalW);
  vec3 eastWorld = normalize(toWorld * eastAxis);
  vec3 northWorld = normalize(toWorld * northAxis);
  vec3 reliefNormal = normalize(
    upWorld - eastWorld * slopeEast * uReliefShading - northWorld * slopeNorth * uReliefShading
  );
  // Two texels of coast, not one colour per texel.
  //
  // The sea was a hard step at the sea level, and the mask is a kilometre to a
  // texel: every texel is entirely sea or entirely land, so the coast came out
  // as a staircase of single texels and every borderline texel inside a
  // continent showed as a bright square - the "rhombuses" scattered over the
  // land from orbit. The band is the height the ground falls across the texels
  // the gradient above is measured over, so a shelving shore fades over that
  // width and a cliff still cuts clean.
  //
  // The floor is the fix for the waterline itself (2026-11-29). The stored mask
  // is 8-bit over the relief span, so one step is 1.18 m, and the old floor was
  // 0.6 m - half a step, narrower than any change the mask can carry. A texel on
  // the waterline therefore had no land/water blend available to it and flipped
  // from full land to full sea, one texel wide: the staircase coast. A floor of
  // several steps (see ORBITAL_SHORE_BAND_MIN_M) gives that texel a real fraction
  // between the two. It does not reach the crests that stand tens of metres above
  // the sea; the measurement in that constant's comment says why a band cannot.
  // The uniform is the floor in metres, and exists so one frame can be compared
  // at the old and the new width without a rebuild.
  float coastBand = max(uShoreBandM, max(abs(slopeEast), abs(slopeNorth)) * texelArc * 1.8);
  // The waterline is decided over the fragment's own footprint (see
  // farShoreLand): a crest that flips texel by texel across a row of pixels
  // becomes one fraction per fragment instead of a dashed line (S57).
  float land = farShoreLand(seaUV, aboveSea, coastBand, seamBias);
  float sea = uFarSeaFlag * (1.0 - land);
  float depthBelow = max(0.0, -aboveSea);
  // Open water from orbit is never one tone. Without a slow variation the whole
  // face is a single flat colour at 300 km - the ocean read as a painted sphere
  // rather than as water. This is a basin/deep-water modulation a shade either
  // side of the mean, so the shore ramp and the palette stay the ones below.
  float basin = fbm(dir * 2.3 + 11.0);
  float varied = depthBelow * (0.70 + 0.60 * basin);
  // Two metres of shelf, not six: at a kilometre per texel a six-metre shelf is
  // half a dozen texels wide, and around the play area's island it drew a pale
  // bullseye ring that read as an artefact rather than a coast.
  // Whether land is within a texel. A ridge that stops short of the surface
  // crosses the waterline without ever reaching land, and the shelf tint below is
  // brightest exactly at zero depth - so without this the crest of a drowned ridge
  // was a pale line across open water (2026-11-29).
  float crestWithinTexel = aboveSea + max(abs(slopeEast), abs(slopeNorth)) * texelArc;
  float shoreNear = step(coastBand, crestWithinTexel);
  vec3 seaColour = mix(
    uSeaDeep,
    uSeaShallow,
    (1.0 - smoothstep(0.5, 2.2, varied)) * shoreNear
  );
  float foam = sea * (1.0 - smoothstep(0.0, coastBand * 0.8, abs(aboveSea)));
  // Foam belongs to a shore, where land is one texel away - not to any height
  // contour that happens to sit at sea level. A ridge that stops a metre short of
  // the surface crosses the waterline twice, and its crest drew a dashed line of
  // pale squares straight across open water: the band below is under a metre wide,
  // so the height dither flipped texel after texel across it (2026-11-29, seen as
  // "stippling"). Adding the rise across one texel is what tells a shelving shore,
  // which reaches land within a texel, from a crest, which reaches nothing.
  // The margin is one whole band, not zero: the height jitter above is +/-0.003 of
  // the span (about a metre), wider than a band of less than a metre, so a crest
  // that only just reaches the surface was dashed texel by texel. Requiring the
  // land to stand a band clear of the water within the texel leaves foam only
  // where a shore really cuts the surface.
  foam *= shoreNear;
  surface = mix(surface, seaColour, sea * 0.94);
  surface += uSeaShallow * foam * 0.10;
  // No latitude here on purpose. The play area is the planet's pole, so any
  // "polar frost" band put the whole visible hemisphere under ice: the first
  // version of this shell was a white ball from orbit. Land cover has to come
  // from the noise, which is the same everywhere the camera can look.
  // Cloud veil, drifting very slowly. Its shadow is the same pattern offset
  // towards the sun, so the ground under a cloud is darker than the ground beside
  // it - cloud shadows were the second thing missing from the ball.
  // The deck's own field, read exactly as the cloud shell reads it: same
  // texture, same mapping, same drift in the same seconds, same threshold from
  // the same coverage. This veil used to be its own fbm on its own clock, so the
  // clouds on the disc were not the clouds over the player - they drifted at a
  // different rate, in different shapes, and ended where the deck's clear sky
  // began, which is the disconnected look from orbit.
  vec3 worldDir = normalize(vNormalW);
  vec2 cloudDrift = vec2(uTime * ${CLOUD_DRIFT.x}, uTime * ${CLOUD_DRIFT.y});
  // The dome's and the shell's own mask, from the same function: from orbit the
  // veil over the disc is the deck the ground sees overhead.
  float cloudThreshold = mix(0.86, 0.46, clamp(uCloudCover, 0.0, 1.0));
  float cloudMask =
    cloudFieldCoverage(worldDir, cloudDrift, ${(CLOUD_FIELD_SCALE * 2.2).toFixed(1)}, cloudThreshold);
  float cloud = cloudMask * uCloudCover;
  // The shadow is the same field a little later in its own drift: a shade of the
  // deck that is on the ground under it, rather than a second noise.
  // A shower is not resolvable from orbit, so the honest mark of one is the deck
  // over the region it is falling on: a whiter, denser veil where the cloud
  // already is. Without this the orbital face of a snowing world was the face of
  // a clear one (S50).
  // Only the dense cores of the deck carry the mark: a veil on every wisp lifted
  // half the disc by a few levels, which read as a haze on the planet rather than
  // as weather falling on one region of it.
  float precipVeil =
    clamp(uPrecipitation, 0.0, 1.0) * uCloudCover * smoothstep(0.74, 0.97, cloudMask);
  float cloudShadow =
    cloudFieldCoverage(
      worldDir,
      cloudDrift - vec2(0.006, 0.002),
      ${(CLOUD_FIELD_SCALE * 2.2).toFixed(1)},
      cloudThreshold
    ) * uCloudCover;
  surface *= 1.0 - cloudShadow * 0.20;
  // Water stays a sphere: its own glint below is the shape of the surface. Land
  // is lit by the relief the mask describes, which is what gives the continents
  // their hills from orbit.
  vec3 litNormal = normalize(mix(reliefNormal, normal, sea));
  vec3 twilightTint = mix(uHaze, vec3(1.0, 0.60, 0.38), 0.45);
  float sunDot = dot(litNormal, uSunDir);
  // A soft terminator: the lit face, the line, and the night side that keeps a
  // little of its own colour instead of going black.
  float lit = smoothstep(-0.18, 0.35, sunDot);
  // The terminator term saturates: on the fully lit face every normal above
  // 0.28 gives the same 1.0, so tilting the normal there changed nothing at all
  // - which is why the relief shading was invisible however hard it was
  // exaggerated. A lambert term on the tilted normal carries the shape across
  // the lit face, and it is faded out over water, whose shape is its own glint.
  float reliefOn = step(0.001, uReliefShading) * (1.0 - sea);
  // A hill's flank should catch the light, not fall into a black basin. The old
  // floor (0.45) let one large south-facing slope shade a third of the disc.
  float shade = mix(1.0, 0.72 + 0.28 * clamp(sunDot, 0.0, 1.0), reliefOn);
  // A night side is dark, but it is not a cut-out. The floor was 0.10 - a fifth
  // of the day face by the time ambient was added, so the planet read as dusk at
  // midnight - and then 0.012, which was below the grade's own last stop: the
  // unlit half had no shape at all, and the terminator had nothing to fade into.
  // 0.035 keeps the silhouette readable at midnight without the dusk.
  vec3 colour = surface * (0.035 + 0.965 * lit) * shade;
  // The band the terminator was missing.
  //
  // The body steps from lit to shadow at the geometric line, and with nothing
  // drawn in that band the night half read as a pitch-black cut with the day
  // half beside it: "1 side of the planet is completely pitch black and has no
  // transitional terminator" (2026-12-01). Air in front of a body is lit from
  // the side exactly there, which is the warm line every planet photograph has
  // between its day and its night. The twilight term peaks on the line and falls to
  // zero about 20 degrees either side of it; it is added as light, not as
  // surface, so it cannot brighten the ground under a player's feet.
  // On the geometric normal, not the relief-tilted one: the terminator is a
  // property of the body's shape, and a band drawn from the relief dot wobbled with
  // every hill and marched across the disc as the eye moved.
  float geoDot = dot(normal, uSunDir);
  float twilight = smoothstep(-0.34, 0.0, geoDot) * (1.0 - smoothstep(0.0, 0.34, geoDot));
  colour += twilightTint * twilight * 0.20 * shade;
  // The deck takes its tone from the air it hangs in, not a constant: a white
  // constant made every cloud the same chalk whatever the sky was doing, so the
  // disc had no time of day in it (2026-11-29).
  vec3 cloudTone = mix(vec3(0.95, 0.96, 0.98), uHaze, 0.30);
  // The deck is lit by the same sun as the body under it: chalk on the day
  // face, warm along the terminator, a dark silhouette at night. One constant
  // tone painted the same pale blobs across both halves of the planet, which is
  // exactly "the clouds are globally all the same colour" - the deck had no
  // time of day of its own.
  vec3 dayCloud = cloudTone * (0.30 + 0.80 * clamp(sunDot, 0.0, 1.0));
  vec3 nightCloud = mix(uHaze * 0.16, vec3(0.045, 0.05, 0.065), 0.5);
  vec3 deckTone = mix(nightCloud, dayCloud, lit);
  deckTone = mix(deckTone, twilightTint * 0.85, twilight * 0.55);
  colour = mix(colour, deckTone, cloud * mix(0.30, 0.52, lit));
  // Air at the limb: brightest where the sphere turns away from the eye, warm
  // where the sun hits it. This is the band the sky dome cannot paint, because
  // the planet's own body covers that direction. The exponent is high on
  // purpose: a low one lit the whole disc instead of edging it, which turned
  // the planet into a white ball the moment the camera reached orbit.
  // cameraPosition is three's own uniform, so this cannot go stale. The first
  // version took the eye from a uniform of its own that nothing wrote: it stayed
  // at the world origin - which is the pole, the ground under the play area -
  // so every fragment 'faced away' and the whole planet lit up as one limb.
  vec3 viewDir = normalize(cameraPosition - vWorldPosition);
  // A water surface catches the sun: the sea is the only thing on the disc that
  // glints, which is what tells an eye at orbit that it is looking at an ocean
  // and not a blue province.
  // At orbital range the disc is smooth, so a broad lobe lit the whole sea and
  // the shine read as a pale wash instead of the sun's path. The exponent is
  // the width of that path on a water body seen from far away.
  float glint = pow(max(dot(reflect(-uSunDir, normal), viewDir), 0.0), 220.0);
  surface += uSeaShallow * sea * glint * 0.45;
  float rim = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 26.0);
  // Air is blue where it is thin, and the body's edge is the thinnest air there
  // is. The haze kept a neutral white, which read as a fog shell around a brown
  // ball; a little of the sky's own blue at the limb is what makes it a planet.
  vec3 air = mix(vec3(0.42, 0.62, 0.86), uHaze, 0.52);
  colour += air * rim * (0.15 + 0.85 * lit) * 0.75;
  colour = mix(colour, air, rim * 0.10 * lit);
  // Rain greys the veil, snow whitens it; the tint is the only difference the
  // eye can read at this range. Kept close to the deck's own tone and mixed
  // lightly: at 0.6 with a white tint the whole disc went to the colour of a
  // snowball, veil and deck together washing out the continents underneath.
  vec3 precipTint = mix(vec3(0.56, 0.60, 0.64), vec3(0.90, 0.93, 0.96), clamp(uSnow, 0.0, 1.0));
  colour = mix(colour, precipTint, precipVeil * 0.24);
  gl_FragColor = vec4(colour, uFade);
  // The palette's hexes arrive as linear-light, like every other material's,
  // so the shell has to leave through the same grade and transfer as the
  // ground: without these the orbital face is a full stop darker than the soil
  // it covers.
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * How far above the body the shell sits, in metres.
 *
 * It has to clear the depth buffer, not the terrain. At the camera's high
 * altitude the eye is up to 250 km out and the near plane is derived from it,
 * so one depth step there is around twelve metres: a shell two metres up
 * z-fought the body and came out as white speckle across the whole disc. Fifty
 * metres is four steps' worth at the worst altitude and still rounds the
 * silhouette by a thousandth of a percent.
 */
export const ORBITAL_SHELL_OFFSET_M = 50;

/**
 * The mask's radial warp, in TypeScript, mirroring `warpAxis` in the shader.
 *
 * The bake and the lookup have to spend their texels the same way. They once did
 * not: the bake placed a height at `u² · extent` (a parabola) while the shader
 * read it at `sqrt(u) · extent`, so every fragment sampled a different place
 * than the one its height was written to. The pole - the only land for a hundred
 * kilometres - was read from open water, and the whole disc came out one flat
 * pale sea. Any change to one of these two functions is a change to both.
 */
export function orbitalMaskWarp(value: number): number {
  const eps = 0.0025;
  const ramp = 0.5 / Math.sqrt(eps);
  const a = Math.min(Math.abs(value), 1);
  const w = a < eps ? a * ramp : Math.sqrt(a) - Math.sqrt(eps) + eps * ramp;
  return (Math.sign(value) * w) / (1 - eps * ramp * 0.5);
}

/**
 * Build the orbital face. `radiusM` is the body's radius; the shell sits just
 * above it (see `ORBITAL_SHELL_OFFSET_M`), close enough that its silhouette is
 * the planet's.
 */
export function createOrbitalShell(
  radiusM: number,
  palette: OrbitalShellPalette,
  altitudeOffsetM = ORBITAL_SHELL_OFFSET_M,
): OrbitalShell {
  const radius = Math.max(1, radiusM + Math.max(0, altitudeOffsetM));
  const geometry = new THREE.SphereGeometry(radius, 192, 96);
  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uFade: { value: 0 },
    uTime: { value: 0 },
    uCloudCover: { value: 0 },
    uPrecipitation: { value: 0 },
    uSnow: { value: 0 },
    // The deck's texture, so the veil on the disc is the cloud the shell draws.
    uSoilLow: { value: palette.soilLow.clone() },
    uSoilHigh: { value: palette.soilHigh.clone() },
    uVegetation: { value: palette.vegetation.clone() },
    uHaze: { value: palette.haze.clone() },
    uSeaDeep: { value: palette.seaDeep.clone() },
    uSeaShallow: { value: palette.seaShallow.clone() },
    uFarSeaFlag: { value: 0 },
    uFarSeaParams: { value: new THREE.Vector4(1, -15, 40, 6) },
    uReliefShading: { value: 2.4 },
    uShoreBandM: { value: ORBITAL_SHORE_BAND_MIN_M },
    uMaskSeamBias: { value: 1 },
    uFarLandMask: { value: null as THREE.Texture | null },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    // A solid body, not a coat, once the fade is done: opaque, writing depth.
    // The shell used to stay transparent with `depthWrite: false` at every
    // altitude, which is the right pass for the climb (it blends over the crust)
    // but the wrong one for the face the player orbits: a transparent pass is
    // sorted against every other transparent object and blended over whatever is
    // behind it, so the body could be tinted by, or blended with, the layers it
    // is supposed to cover. The finished shell is opaque and writes depth; the
    // climb still blends, because at 25-60 km it really is a coat (see setFade).
    transparent: false,
    depthWrite: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'planet-orbital-shell';
  mesh.position.y = -radiusM;
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  let seaEnabled = true;
  let maskReady = false;
  return {
    mesh,
    setFade(fade: number) {
      const value = THREE.MathUtils.clamp(Number.isFinite(fade) ? fade : 0, 0, 1);
      uniforms.uFade.value = value;
      mesh.visible = value > 0.001;
      // The body is solid once the shell owns the face. Below that it is a coat
      // blending over the crust, and an opaque half-faded shell would pop the
      // whole planet into view at 60 km; so the pass is transparent only while
      // the fade is actually blending, and opaque with depth writes at the top.
      // Both are render state, not program state: no recompile is needed (and
      // `needsUpdate` here would rebuild the shader for an unused #define).
      const opaque = value >= 0.999;
      material.transparent = !opaque;
      material.depthWrite = opaque;
    },
    setSunDir(dir: THREE.Vector3) {
      uniforms.uSunDir.value.copy(dir);
    },
    setTime(seconds: number) {
      uniforms.uTime.value = Number.isFinite(seconds) ? seconds : 0;
    },
    setCloudCover(cover: number) {
      uniforms.uCloudCover.value = THREE.MathUtils.clamp(Number.isFinite(cover) ? cover : 0, 0, 1);
    },
    setPrecipitation(amount: number, snow: boolean) {
      uniforms.uPrecipitation.value = THREE.MathUtils.clamp(
        Number.isFinite(amount) ? amount : 0,
        0,
        1,
      );
      uniforms.uSnow.value = snow ? 1 : 0;
    },
    /** Metres of the body's surface per mask texel: the slope the mask implies. */
    setReliefTexelArc(metres: number) {
      uniforms.uFarSeaParams.value.x = Math.max(1, metres);
    },
    setFarLandMask(texture, mask) {
      // The mask is equirectangular now, so its extent is the planet's own and
      // the only thing that has to be sane is the height range it packs.
      if (!texture || !(mask.spanM > 0)) return;
      uniforms.uFarLandMask.value = texture;
      uniforms.uFarSeaParams.value.set(0, mask.minM, mask.spanM, mask.seaLevelM);
      maskReady = true;
      uniforms.uFarSeaFlag.value = seaEnabled ? 1 : 0;
    },
    setSeaEnabled(enabled: boolean) {
      seaEnabled = enabled;
      uniforms.uFarSeaFlag.value = enabled && maskReady ? 1 : 0;
    },
  };
}
