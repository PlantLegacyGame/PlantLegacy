/**
 * The cloud field, as one procedural function of world direction.
 *
 * It used to be a 512-square baked texture read through a cube projection. That
 * could not serve both views: the projection's faces disagreed at their seams
 * (straight lines across the disc), its floored divisor flattened the UV into
 * plateaus (cells with straight edges), and from the ground the whole sky was a
 * handful of texels, so every cloud was continent-sized. A lattice of lines is
 * exactly what that combination draws.
 *
 * This is a pure function of direction instead: five octaves of quintic value
 * noise with a rotation before every octave, a domain warp at the base scale, a
 * broad octave for the weather systems, and per-octave anti-aliasing. Direction
 * in, coverage out - so the dome, the deck shell, the orbital veil and the
 * ground's cloud shadows all read the same cloud for the same direction, and it
 * has real detail at every magnification.
 */

/**
 * The cloud mask, computed once for every surface that draws cloud: the dome
 * from below, the deck shell from above, the orbital veil and the ground's
 * shadow from orbit and from the ground itself. It is a pure function of world
 * direction, so a direction is one cloud no matter where the eye is.
 */
export const CLOUD_NOISE_GLSL = /* glsl */ `
float cloudHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

// Quintic interpolation, not cubic: the field is read at a different
// magnification from the ground than from orbit, and cubic value noise shows its
// cube lattice as soon as it is magnified - a grid of straight lines drawn over
// the sky. The quintic fade flattens the isolines through the cell faces.
float cloudNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(
      mix(cloudHash(i), cloudHash(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(cloudHash(i + vec3(0.0, 1.0, 0.0)), cloudHash(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(cloudHash(i + vec3(0.0, 0.0, 1.0)), cloudHash(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(cloudHash(i + vec3(0.0, 1.0, 1.0)), cloudHash(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

// Every octave is rotated before it is scaled, so no two octaves share an axis.
// Without this the lattice of every octave lines up with every other and the
// result is a quilt; with it the same noise reads as cloud.
const mat3 CLOUD_ROT = mat3(
   0.00, 0.80, 0.60,
  -0.80, 0.36, -0.48,
  -0.60, -0.48, 0.64
);

// Five octaves of value noise, faded out octave by octave as its cells drop
// below a pixel - the standard fBm anti-aliasing, and what keeps the disc from
// sparkling where one pixel covers several cloud cells.
float cloudFbm(vec3 p, float pixel) {
  float sum = 0.0;
  float norm = 0.0;
  float amp = 0.55;
  float cell = 1.0;
  for (int i = 0; i < 5; i += 1) {
    float weight = amp * (1.0 - smoothstep(0.35, 0.95, pixel * cell));
    sum += cloudNoise(p) * weight;
    norm += weight;
    p = CLOUD_ROT * p * 2.03 + vec3(31.4, 7.1, 19.3);
    amp *= 0.46;
    cell *= 2.03;
  }
  return norm > 0.0001 ? sum / norm : 0.5;
}
`;

export const CLOUD_MASK_GLSL = /* glsl */ `
// Threshold 0.86..0.46 is the callers' coverage scale; the field's own mean is
// 0.5, so it is mapped onto a cut the fBm can actually be compared with.
float cloudFieldCoverage(vec3 dir, vec2 drift, float cells, float threshold) {
  float coverage = clamp((0.86 - threshold) / 0.40, 0.0, 1.0);
  float cut = mix(0.60, 0.38, coverage);
  // Weather cells. One cut for the whole sky makes every cloud in view the same
  // size on the same spacing - a pattern rather than weather. A slow field lifts
  // and lowers the cut over a few kilometres, so one part of the sky carries deep
  // towers while the next holds thin scraps. One noise read, shared by the dome,
  // the deck, the veil and the ground shadow, so they all see the same change.
  cut += (cloudNoise(dir * 3.1 + vec3(41.0, 7.0, 23.0)) - 0.5) * 0.10;

  vec3 p = dir * cells + vec3(drift.x, drift.y * 0.35, drift.y) * cells;
  float pixel = length(fwidth(p));

  // Domain warp by a coarser field: unwarped fBm puffs are round and all the
  // same size, and a sky of them reads as a pattern. This is what gives banks,
  // wisps and ragged edges at the base scale.
  vec3 warp = vec3(
    cloudNoise(p * 0.55 + vec3(19.1, 3.7, 8.3)),
    cloudNoise(p * 0.55 + vec3(4.3, 27.2, 11.9)),
    cloudNoise(p * 0.55 + vec3(13.7, 9.4, 2.1))
  ) - 0.5;

  // Two size classes, because a real deck has both: systems a hundred cells
  // across that decide where it is cloudy at all, and the cells themselves.
  // Without the broad octave every cloud was the same size and the disc read as
  // speckle, which is a pattern as surely as a lattice is.
  float broad = cloudFbm(p * 0.14 + vec3(61.0, 12.0, 5.0), pixel * 0.14);
  float density = broad * 0.52 + cloudFbm(p + warp * 1.15, pixel) * 0.48;

  // Weather is patchy: clear air over one ocean, broken cloud over the next. A
  // single global threshold makes the whole planet equally cloudy, which is what
  // made the disc look printed.
  float regime = cloudNoise(p * 0.09 + vec3(7.0)) * 0.55 + cloudNoise(p * 0.27 + vec3(2.0)) * 0.45;
  float local = cut + (0.5 - regime) * 0.20;

  float deck = smoothstep(local, local + 0.14, density);
  float cirrus = smoothstep(0.60, 0.84, cloudFbm(p * 0.24 + vec3(51.0, 3.0, 17.0), pixel)) * 0.45;
  return max(deck, cirrus);
}
`;

export const CLOUD_MASK_LITE_GLSL = /* glsl */ `
// A cheaper read of the same field, for the ground's shadow.
//
// The ground is the largest surface on screen, so the full field - twenty noise
// evaluations, a domain warp and a separate cirrus octave - is the most
// expensive thing in the soil shader. A shadow is soft, its edge runs a few
// metres of ground and it is never seen at cloud scale, so three octaves of the
// same noise at the same scale, the same drift and the same cut read the same
// weather pattern for a fraction of the price. The sky, the deck and the veil
// still use the full field; only the shadow takes this read.
float cloudFbmLite(vec3 p, float pixel) {
  float sum = 0.0;
  float norm = 0.0;
  float amp = 0.55;
  float cell = 1.0;
  for (int i = 0; i < 3; i += 1) {
    float weight = amp * (1.0 - smoothstep(0.35, 0.95, pixel * cell));
    sum += cloudNoise(p) * weight;
    norm += weight;
    p = CLOUD_ROT * p * 2.03 + vec3(31.4, 7.1, 19.3);
    amp *= 0.46;
    cell *= 2.03;
  }
  return norm > 0.0001 ? sum / norm : 0.5;
}

float cloudFieldCoverageLite(vec3 dir, vec2 drift, float cells, float threshold) {
  float coverage = clamp((0.86 - threshold) / 0.40, 0.0, 1.0);
  float cut = mix(0.60, 0.38, coverage);
  // Weather cells. One cut for the whole sky makes every cloud in view the same
  // size on the same spacing - a pattern rather than weather. A slow field lifts
  // and lowers the cut over a few kilometres, so one part of the sky carries deep
  // towers while the next holds thin scraps. One noise read, shared by the dome,
  // the deck, the veil and the ground shadow, so they all see the same change.
  cut += (cloudNoise(dir * 3.1 + vec3(41.0, 7.0, 23.0)) - 0.5) * 0.10;
  vec3 p = dir * cells + vec3(drift.x, drift.y * 0.35, drift.y) * cells;
  float density = cloudFbmLite(p, length(fwidth(p)));
  return smoothstep(cut - 0.04, cut + 0.12, density);
}
`;

/**
 * Cloud cells across the whole sky, at the broad shape's scale.
 *
 * The shaders multiply this by their own factor (2.2 gives the deck's cell
 * scale), so the effective count around the sky is `CLOUD_FIELD_SCALE * 2.2`:
 * about 48 cells, which is roughly two kilometres each at the deck. At 22 the
 * ground's whole sky was a fraction of one cell and overhead was a single
 * continent of cloud; the sizes here put ten to twenty cumulus across a normal
 * view instead.
 */
export const CLOUD_FIELD_SCALE = 22.0;

/**
 * How fast the cloud field drifts, in field cells per real second.
 *
 * The world runs one in-game day per real hour, so a real second is 24 in-game
 * seconds. A believable cumulus deck moves at about 10 m/s in game time, which
 * at this field's cell - roughly 2.1 km at the deck - crosses one cell in 212
 * in-game seconds, or 8.8 real seconds. That is 0.114 cells per real second, so
 * with the 48.4 cells the shaders use the constant is 0.114 / 48.4.
 *
 * The old value was 0.0045 per second: 0.218 cells per second, i.e. 19 m/s at
 * the same scale - a gale compressed into a 24× time-lapse, which read as clouds
 * tearing across the sky. The y/x ratio (0.4) is kept, so the wind still blows on
 * the same bearing.
 */
export const CLOUD_DRIFT = { x: 0.00234, y: 0.000937 };

/** The world runs one in-game day per real hour. */
export const GAME_SECONDS_PER_REAL_SECOND = 86_400 / 3_600;

/**
 * How much finer the ground shadow's field is than the cloud's own - now not at
 * all: the shadow reads the deck's own cells.
 *
 * It used to sample at three times the frequency so that several shadows fitted
 * in one ground-level view. That bought variety at the cost of the one thing a
 * shadow is: the shade on the soil belonged to a different, finer, three-octave
 * field than the clouds overhead, so the dark patch under a player was not under
 * any cloud they could see - and magnified over a few hundred metres of soil,
 * three octaves of quintic value noise with no domain warp read as a repeated
 * lattice, the tiling the eye picks up as "the same shadow again".
 *
 * At 1 the shade is the same cloud the deck and the dome draw, sampled along the
 * sun's ray (`CLOUD_MASK_LITE_GLSL` is still the cheaper read). The trade is
 * honest: the deck's cells are kilometres wide, so a frame a few hundred metres
 * across can sit inside one cloud's shadow and dim evenly, which is what being
 * under one cloud looks like. The drift needs no correction either way - ground
 * speed is drift times the deck radius and does not depend on the cell count.
 */
export const CLOUD_SHADOW_CELL_SCALE = 1;

/**
 * The field's drift as ground speed at the deck, in metres per **real** second.
 *
 * There is no cell count in here, and that is the point: a cell is
 * `deckRadiusM / cells` metres of arc and the field advances `driftX * cells`
 * cells every real second, so the two cancel exactly. The same drift constant
 * therefore moves any frequency of the field - the sky's, the deck's, or the
 * shadow's three-times-finer one - at the same metres per second.
 */
export function cloudDriftGroundSpeed(deckRadiusM: number, driftX: number = CLOUD_DRIFT.x): number {
  return driftX * deckRadiusM;
}

/** The same drift as the player experiences it, in metres per in-game second. */
export function cloudDriftGameSpeed(deckRadiusM: number, driftX: number = CLOUD_DRIFT.x): number {
  return cloudDriftGroundSpeed(deckRadiusM, driftX) / GAME_SECONDS_PER_REAL_SECOND;
}
