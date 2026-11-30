/**
 * C03 sky dome: zenith/horizon gradient, stars, cloud bands and the sun/moon
 * discs, all in one camera-centred sphere.
 *
 * The dome is centred on the camera and drawn first (renderOrder -100), so it
 * behaves like an infinite sky that never warps as the camera pans.
 */
import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.js';
import {
  CLOUD_DRIFT,
  CLOUD_FIELD_SCALE,
  CLOUD_MASK_GLSL,
  CLOUD_MASK_LITE_GLSL,
  CLOUD_NOISE_GLSL,
} from './cloudField.ts';

export interface SkyDome {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  zenithColor: THREE.Color;
  horizonColor: THREE.Color;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    // The dome is camera-centred, so the local position is the view direction.
    // Using the local vector keeps the sky perfectly stable while the camera
    // pans, orbits, zooms, or looks around.
    vDirection = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  ${CLOUD_NOISE_GLSL}
  ${CLOUD_MASK_GLSL}
  // The lite read is used for the sun-ray shadow through the deck: cheap enough
  // to spend twice per pixel, unlike the full field.
  ${CLOUD_MASK_LITE_GLSL}
  varying vec3 vDirection;
  uniform vec3 uZenithColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform float uSunIntensity;
  // 0 with the sun overhead, 1 with it on the horizon: the warm scattering that
  // makes golden hour look like light in the air rather than a tinted sky.
  uniform float uSunWarmth;
  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  // 0 at moonrise, 1 with the moon overhead: the halo grows instead of the moon
  // appearing at full brightness the instant the sun sets.
  uniform float uMoonIntensity;
  // Buried eyes see the earth in every direction except up through the opening.
  // Without this the dome paints sky downwards too, and that reads as a pale
  // floor under the ground instead of the inside of the earth.
  uniform float uEyeUnderGround;
  // 1 while the eye stands in the Root Sight opening's own column: under the
  // ground sheet, but with the mouth open on to the real sky above it.
  uniform float uEyeInPit;
  uniform vec3 uEarthColor;
  // Seconds since the world was entered: cloud bands drift, so the sky is not a
  // painted backdrop with a fixed picture on it.
  uniform float uCloudTime;
  // 0 in clear air, 1 in a full storm: overcast thickens and darkens the cloud
  // layer instead of the sky only changing colour.
  uniform float uStorm;
  // The one cloud coverage the whole system reads: the same number the deck
  // shell, the orbital veil, the soil's cloud shadow and the rain gate use.
  // The dome must not derive its own - it did, from the storm number alone, and
  // the renderer's law is mostly the light multiplier and a rain term: at a clear
  // sky the two disagreed by 0.3, which is a dome full of cloud over an empty deck.
  uniform float uCloudCoverage;
  // How much of the air column is still overhead: 1 at the soil, 0 in space.
  // The sky IS that column glowing, so it dims to space as the eye climbs into
  // thinner air; the fog on the ground reads the same number.
  uniform float uAirDensity;
  // 1 while the eye is in orbit rather than under the sky. Out here there is no
  // air below the eye to paint: the body is drawn as geometry, and a ground
  // wash from this dome is a dark slab across the frame whose edge follows the
  // sphere's own triangulation.
  uniform float uInSpace;
  // 1 while the body drawn at six radii is itself the moon this frame. The disc
  // below is the fallback for when that body is not on screen - behind the far
  // plane, or not yet placed - so the sky always has a moon in it.
  uniform float uMoonBodyDrawn;
  // Dev: the sun the moon's face is lit by, and whether to use it instead of the
  // real one. The moon's orbit keeps it gibbous whenever it is up, so the
  // terminator path cannot be looked at without moving the light that draws it.
  uniform vec3 uMoonPhaseSun;
  uniform float uMoonPhaseOverride;
  // 0 below the cloud deck, 1 above it. The deck is a layer in the air, not a
  // picture on the sky, so it is not between the eye and the sky once crossed.
  uniform float uCloudAbove;
  /**
   * How far the eye is above the deck, 0..1, for the hand-over to the shell.
   *
   * The dome stops painting cloud where its ray misses the deck - there is no
   * cloud in that sky - but it cannot cut on the deck's own top: the shell only
   * appears at 3 km, and a hard cut at 2.4 km left a cloudless band for the eye
   * climbing through it. The cut fades over the band instead, so one picture is
   * always on.
   */
  uniform float uDeckAbove;
  // Where the eye is relative to the body's centre, and the radius of the deck
  // shell. The view ray is intersected with that shell, and the direction from
  // the centre to the hit is the coordinate the deck samples its field at - so
  // the cloud in the sky is the cloud over that piece of ground.
  uniform vec3 uCloudEye;
  uniform float uCloudDeckRadius;
  // Where the planet's own edge is in the dome, as a direction y: from the eye
  // the last air is seen along a tangent that dips below the astronomical
  // horizon by the curvature of the planet, and that is where the limb glows.
  uniform float uLimbY;
  // Baked cumulus (R), cirrus (G) and erosion (B): see cloudField.ts. The sky
  // reads it two or three times at different scales instead of evaluating three
  // octaves of noise per pixel.

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  // One star field for the whole dome. A direction-space lattice keeps every
  // star round and stable as the camera turns; the cell is larger than the
  // first pass so the stars survive the narrow band of sky above a normal
  // orbit. Called from both halves of the sky: space does not stop at the
  // astronomical horizon, and a planet seen from outside sits *in* the stars.
  vec3 starField(vec3 dir) {
    // 140 cells per radian: a star every 0.4 degrees, which at a phone's field
    // of view is one every few dozen pixels. The old 105 left the half of the
    // sky below the horizon so empty that the fix read as "still no stars".
    vec3 starSpace = dir * 140.0;
    vec3 cell = floor(starSpace);
    vec3 local = fract(starSpace) - 0.5;
    float present = smoothstep(0.962, 0.992, hash31(cell));
    vec3 jitter = vec3(
      hash31(cell + 1.7),
      hash31(cell + 9.1),
      hash31(cell + 17.3)
    ) - 0.5;
    // A star used to be a fixed 0.05 cells wide, which at 140 cells per radian
    // is a third of a pixel: as the camera turns, each one lands on and off
    // pixel centres and the whole sky twinkles at the frame rate instead of
    // shining. The core now has a one-pixel floor measured from the derivative
    // of the lattice - smooth across cell edges, unlike a derivative of the
    // fract - and the light it gains in area is taken back in brightness, so a
    // star too small to resolve is steady rather than a blob.
    float cellPixels = max(length(fwidth(starSpace)), 1e-5);
    float core = max(0.05, cellPixels * 0.8);
    float point = 1.0 - smoothstep(core, core * 2.8, length(local - jitter * 0.55));
    float starEnergy = (0.05 * 0.05) / (core * core);
    float twinkle = 0.65 + 0.35 * sin(hash31(cell + 3.0) * 80.0);
    vec3 starTint = mix(vec3(0.62, 0.75, 1.0), vec3(1.0, 0.9, 0.72), hash31(cell + 5.3));
    return starTint * present * point * starEnergy * twinkle * 1.6;
  }

  float valueNoise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // One mare: a broad, slightly irregular dark basin on the disc's own face.
  // The wobble turns and squashes it, so seven basins do not read as seven
  // circles, and the coastline wanders with the angle instead of sitting on a
  // rim.
  float mareMask(vec2 uv, vec2 centre, float radius, float wob) {
    vec2 d = uv - centre;
    float cs = cos(wob * 6.2831);
    float sn = sin(wob * 6.2831);
    d = vec2(d.x * cs + d.y * sn, d.y * cs - d.x * sn);
    d.x *= 1.0 + 0.30 * wob;
    // The pixel exactly at a basin's centre is d = 0, and atan(0, 0) is
    // undefined: the angle would be NaN, the coastline NaN, and the disc's
    // albedo with it. Nudging the centre off zero keeps the winding finite for
    // the one pixel that lands there.
    vec2 safeD = d + vec2(1e-5, 1e-5);
    float angle = atan(safeD.y, safeD.x);
    float edge = 1.0 + 0.16 * sin(angle * 3.0 + wob * 9.0);
    return 1.0 - smoothstep(0.45, 1.0, length(d) / (radius * edge));
  }

  // One crater as a pair: a bright rim in x and a shadowed floor in y.
  vec2 craterFace(vec2 uv, vec2 centre, float radius) {
    float d = length(uv - centre) / radius;
    float rim = smoothstep(0.70, 0.90, d) * (1.0 - smoothstep(0.90, 1.10, d));
    float floorShade = 1.0 - smoothstep(0.0, 0.78, d);
    return vec2(rim, floorShade);
  }

  /**
   * The air's own colour for a direction, with no cloud, star or body in it.
   *
   * Both halves of the sky are this one function, so they cannot disagree on the
   * line between them. The upper half adds clouds and stars on top; the lower
   * half is the same air with a longer path through it. h is clamped at the
   * horizon rather than mirrored, so at dir.y = 0 the answer is the horizon's
   * own colour - including the sunset tint and the sun-side lobe, which the old
   * below-horizon branch had none of. That missing tint is why a straight slice
   * showed through the clouds at dusk (two 8-bit steps meeting), and why the
   * half under the horizon was a flat pale plate instead of sky.
   */
  vec3 airSky(vec3 d, float nightF, float airF, vec3 spaceCol) {
    float h = clamp(d.y, 0.0, 1.0);
    float grad = pow(1.0 - h, 3.2);
    vec3 s = mix(uZenithColor, uHorizonColor, grad);
    s = mix(s, uHorizonColor, (1.0 - smoothstep(0.0, 0.14, h)) * 0.28);
    float sunPath = 1.0 / max(uSunDir.y + 0.06, 0.05);
    vec3 sunTrans = exp(-sunPath * vec3(0.010, 0.022, 0.052));
    sunTrans /= max(max(sunTrans.r, sunTrans.g), sunTrans.b);
    s *= mix(vec3(1.0), sunTrans, clamp(uSunWarmth, 0.0, 1.0) * airF * grad);
    vec3 sunDir3 = normalize(uSunDir);
    float wide = max(0.0, dot(normalize(d), sunDir3));
    float lowBand = pow(1.0 - smoothstep(0.0, 0.42, h), 2.0);
    s += uSunColor * wide * lowBand * 0.05 * airF * (0.4 + 0.6 * uSunWarmth);
    // The golden-hour term, which used to live after the split and so existed on
    // one side of the horizon only.
    if (uSunWarmth > 0.01 && uSunDir.y > -0.25) {
      float lobe = pow(wide, 6.0) * 0.11;
      float band = pow(1.0 - smoothstep(0.0, 0.34, h), 3.0) * 0.07;
      s += uSunColor * (lobe + band) * uSunWarmth * airF;
    }
    float spaceMask = smoothstep(0.02, 0.52, h) * nightF;
    s = mix(s, vec3(0.0), spaceMask * 0.97);
    return mix(spaceCol, s, airF);
  }

  void main() {
    vec3 dir = normalize(vDirection);
    // The dome paints NO earth. A buried eye gets sky here, in every direction.
    //
    // It used to fill every direction below dir.y 0.35 with uEarthColor, on the
    // reasoning that a buried eye is inside soil. What that actually draws is a
    // flat unlit brown field with a hard elliptical edge where the fill stops -
    // the band, which the player reports at some heights and angles and which
    // vanishes as soon as the eye rises above the surface. Widening it to every
    // direction made the band the whole screen (2026-11-28). A solid colour can
    // never read as soil; the earth has to be geometry, and this dome is what
    // shows through wherever that geometry does not cover. The uniform stays
    // because the renderer still sets it and other passes may want it.
    //
    // uEarthColor is still used by the opening's own floor below (uEyeInPit):
    // that eye is not inside earth, it is standing in the pit, and the pale air
    // under its horizon reads as a sheet of sky lying along the bottom of the
    // frame. That is a different case from this one and is not the band.
    // The eye in the opening is under the sheet too, and its sky overhead is
    // real: the mouth is open, so the cone above it must stay sky (R23). Its
    // half below the horizon is not - there is no air under the soil to paint -
    // and the dome's below-horizon air is a pale wash that reads as a sheet of
    // sky lying along the bottom of the frame with the ground along the top.
    // So this eye keeps the sky it can see up through the mouth and gets earth
    // everywhere its view is under the water table of the world.
    if (uEyeInPit > 0.5 && dir.y < 0.0) {
      gl_FragColor = vec4(uEarthColor, 1.0);
      #include <colorspace_fragment>
      return;
    }
    // Nothing below the horizon is sky. Either the ground covers it or the eye is
    // under it, and painting space down there is what put a black band across the
    // world whenever the eye sat below the surface or looked through a cut: the
    // band was this dome's lower half, proven by tagging its shader magenta and
    // watching exactly that region change.
    float air = clamp(uAirDensity, 0.0, 1.0);
    // One share for both halves of the dome. Above and below the horizon had
    // different arithmetic (the half below kept a third of its haze at any
    // altitude while the half above it went to space), so the two met in a line
    // across the sky. Everything below reads the same number now.
    // No floor. A 3% sliver of a dawn horizon is still a visible pink wash over
    // the whole of space, which is what the sky looked like from orbit: a lit
    // haze where the planet should be alone with the stars.
    float airShare = smoothstep(0.0, 0.25, air);
    // From altitude the eye looks over the planet's own edge into space. The
    // edge is not the astronomical horizon: the planet's curvature drops it by
    // the dip, and the air along that tangent is the bright rim of a planet seen
    // from outside.
    float limbY = -clamp(uLimbY, 0.0, 0.95);
    // A rim needs air to glow. The 0.35 floor drew one in vacuum too - a wide
    // band of horizon colour in the half of the sky the planet is not in - so a
    // planet seen from outside sat inside a coloured circle. The thin halo that
    // should survive out here is a few percent, and the orbital shell paints the
    // body's own bright edge at the disc.
    // A rim needs air to glow, and nothing else in space does. The old floor put
    // six percent of the horizon colour into the vacuum at every altitude, which
    // is what made the sky above the planet-view disc read as violet rather than
    // black; a planet's edge from outside is a thin bright line, not a wash.
    float limb = exp(-abs(dir.y - limbY) * 16.0) * air;
    // Vacuum is black. The 0.003/0.005/0.012 "space" this used to mix to was a
    // navy that the tonemapper pushed to violet once the sun's glare was added on
    // top of it (see the glare term below): space from orbit looked like a lit
    // room, not a void.
    vec3 space = uHorizonColor * limb * 0.85;
    // Declared before the hemisphere split: the below-horizon branch needs the
    // same night factor to decide how many stars survive under the body.
    float night = 1.0 - smoothstep(-0.15, 0.20, uSunDir.y);
    // Stars have their own, steeper gate.
    //
    // They used the cloud's night factor, which is still about 0.6 when the sun is
    // two degrees up - so a bright peach dawn sky had the whole field showing. A
    // star is not a cloud: it is visible exactly when the sky is dark, and the sky
    // stops being dark within a couple of degrees of sunrise. This reaches zero by
    // the time the disc is 3 degrees up, and comes back on the way down.
    float starNight = 1.0 - smoothstep(-0.10, 0.05, uSunDir.y);
    vec3 sky;
    // The split sits a couple of degrees under the geometric horizon so the
    // cloud layer, which lives in the upper branch, is drawn a little past the
    // line and can fade across it instead of ending on it.
    if (dir.y < -0.10) {
      // Below the horizon is the planet: its air, then the ground it lies on.
      // How much air is left decides which one the eye sees, and keyed to
      // 1 - air it was the wrong way round - a climb to 10 km painted three
      // quarters of the ground's place black before any body covered it, which
      // is the "bottom half is random colours" seen from a cloud deck.
      float below = clamp(-dir.y, 0.0, 1.0);
      // No ground share in vacuum. The share used to come from the air column
      // alone, and in orbit it still painted the lower half of the sky a flat
      // slate - the polygon that covered the frame at 400 km. Space gets the
      // stars and the body's own geometry, nothing else.
      float groundShare = uInSpace > 0.5 ? 0.0 : airShare;
      // The same air the sky above is made of, at the value it has on the line,
      // thickening as the eye looks further down: a longer path through the same
      // stuff. This branch used to paint a flat uHorizonColor wash with no
      // gradient and no sunset tint, which is the plain colour that sat under
      // the pretty sky whenever the eye was high.
      sky = airSky(dir, night, airShare, space) * mix(1.0, 0.62, below * groundShare);
      // From altitude the lower half of the frame is still sky before a body
      // covers it. The old early return made it opaque ground at every height,
      // so half the stars vanished the moment the eye left the soil. Only the
      // share that has actually become air hides them; the planet mesh (drawn
      // in front of the dome) hides the rest.
      // Thin air is the one place stars survive daylight, because there is nothing
      // left up there to scatter the sun into them - but even then only a hint.
      float lowStarSky = max(starNight, (1.0 - smoothstep(0.02, 0.35, air)) * 0.6);
      sky += starField(dir) * lowStarSky * (1.0 - groundShare);
      // This branch used to return here, before the solar and lunar discs. In
      // planet view the eye looks *down* at the body, so every ray that can see
      // a sun or moon beyond its limb has dir.y < 0 - and the bodies were
      // skipped in exactly the view that wanted them. Fall through to the
      // discs now; the ground has already been mixed in above.
    } else {
    float h = clamp(dir.y, 0.0, 1.0);
    // 2.2 kept the horizon colour over most of a standing player's view: at 15
    // degrees up the mix was still three quarters haze, so the sky read as a
    // beige wall instead of blue. 3.2 puts the zenith's blue at eye level and
    // higher while leaving a thin band of air at the horizon.
    float grad = pow(1.0 - h, 3.2);
    sky = mix(uZenithColor, uHorizonColor, grad);

    // Soft haze right at the horizon.
    sky = mix(sky, uHorizonColor, (1.0 - smoothstep(0.0, 0.14, h)) * 0.28);

    // Air is an optical path, not a gradient. LOWLIGHT integrates single
    // scattering along every ray; the part of that which decides a sky's colour
    // is per-channel extinction - the blue of sunlight is scattered out over a
    // long path, so light arriving through a horizon-bound ray keeps only its
    // warm end. Ours was a hand-picked sunset tint on the sun's side alone, which
    // left the opposite horizon blue at an hour when the whole sky is being lit
    // through the same air. One exponential per channel, driven by the sun's
    // elevation, gives that shape for the price of three exponentials instead of
    // LOWLIGHT's raymarch.
    float sunPath = 1.0 / max(uSunDir.y + 0.06, 0.05);
    vec3 sunTrans = exp(-sunPath * vec3(0.010, 0.022, 0.052));
    // Normalised to its own brightest channel: this is a hue. How bright the sky
    // ends up is still the palette's business, not the scattering's.
    sunTrans /= max(max(sunTrans.r, sunTrans.g), sunTrans.b);
    // At noon and in vacuum the tint is unity, so the daytime sky is untouched.
    sky *= mix(vec3(1.0), sunTrans, clamp(uSunWarmth, 0.0, 1.0) * airShare * grad);

    // The sky has a sun side. One horizon hue all the way round made noon read as
    // a printed backdrop: the air toward the sun scatters warmer and brighter
    // than the air away from it, and that difference is what says where the light
    // is when the disc itself is behind you or out of frame. Scattering only - it
    // fades out in vacuum and it never touches the below-horizon branch.
    // The lit side is three-dimensional, because the air is.
    //
    // Both vectors used to be flattened onto the viewer's horizon - the sun's
    // bearing and the ray's - so the warm crescent sat at the eye's azimuth
    // rather than where the sun actually lights the sky. Turning the camera
    // swung it around; from altitude it ringed the whole horizon equally, which
    // is the opposite of a lit face and a dark one. The angle between the ray
    // and the sun is the scattering angle, and it needs no plane: with the sun
    // low, the sky toward it is warm and the sky opposite is not, from any
    // direction the eye turns. The height term below still keeps the warmth at
    // the horizon instead of spreading it up the dome.
    vec3 sunDir3 = normalize(uSunDir);
    float towardSun = max(0.0, dot(normalize(dir), sunDir3));
    float lowBand = pow(1.0 - smoothstep(0.0, 0.42, h), 2.0);
    sky += uSunColor * towardSun * lowBand * 0.05 * airShare * (0.4 + 0.6 * uSunWarmth);

    // Space above the atmosphere. During the day the sky colour still fills
    // the view; at night the high sky becomes the near-black of space while the
    // horizon retains a little airglow, so the planet reads as a body inside
    // space rather than a flat painted dome.
    float spaceMask = smoothstep(0.02, 0.52, h) * night;
    sky = mix(sky, vec3(0.0), spaceMask * 0.97);
    // The same air, seen from above it. At the soil nothing changes; past a
    // few scale heights the gradient is the last of the air at the limb and
    // the rest of the dome is space, whatever the sun is doing.
    // No floor on the sky's share. A 1% sliver of the horizon colour left above
    // the air was enough to draw a straight seam right across the sky at the
    // astronomical horizon - the eye saw two 8-bit steps meeting, not a sky.
    sky = mix(space, sky, airShare);
    // The planet's edge itself is below this branch (see the horizon test): the
    // rim of the atmosphere is painted where the eye looks over the planet's
    // curve, not around the sky above it.

    // Stars are what the sky is when the air is not lit. From the soil that
    // only happens at night; the higher the eye climbs the more of the sky is
    // the black they shine in, so above most of the shell they hold at noon.
    // They are sampled in a 3D direction lattice: the old 2D atan/asin grid
    // collapsed near the celestial poles and stretched into large sideways
    // discs, while a direction-space lattice keeps every star round and stable
    // as the camera turns. Star points are deliberately sub-pixel-small.
    float starSky = max(starNight, (1.0 - smoothstep(0.02, 0.35, air)) * 0.6);
    if (starSky > 0.01) sky += starField(dir) * starSky;

    // Light, procedural cloud bands projected on a virtual plane. The plane
    // drifts with time and the bands are layered at two scales, so it reads as
    // moving air rather than a still pattern; a storm raises the coverage and
    // lowers the ceiling into an overcast instead of only tinting the sky.
    if (dir.y > -0.10) {
      float storm = clamp(uStorm, 0.0, 1.0);
      // The deck's own sample coordinate: where this view ray crosses the deck
      // shell, as a direction from the body's centre. It used to be a plane
      // projection of the ray's own direction, which is a different field
      // entirely from the one the shell draws - cloudy overhead from the ground,
      // clear from above the same spot - and its scale was not the shell's
      // either.
      vec3 cloudDir = dir;
      float rayB = dot(uCloudEye, dir);
      float rayC = dot(uCloudEye, uCloudEye) - uCloudDeckRadius * uCloudDeckRadius;
      float rayDisc = rayB * rayB - rayC;
      bool deckHit = false;
      if (rayDisc > 0.0) {
        float rayT = -rayB - sqrt(rayDisc);
        if (rayT > 0.0) {
          cloudDir = normalize(uCloudEye + dir * rayT);
          deckHit = true;
        }
      }
      // Above the deck the cloud is a sheet under the eye, and a ray that misses
      // it is looking at empty sky. The dome painted cloud there anyway, which is
      // why a climb to a few kilometres still showed sky full of cloud above the
      // layer the eye was above - cloud where there was no deck to make it.
      float deckGate = (rayC > 0.0 && !deckHit) ? (1.0 - clamp(uDeckAbove, 0.0, 1.0)) : 1.0;
      vec2 drift = vec2(uCloudTime * ${CLOUD_DRIFT.x}, uCloudTime * ${CLOUD_DRIFT.y});
      // The very mask the deck shell draws, from the same function: same field,
      // same scale, same drift, same threshold. The sky used to paint cumulus on
      // a threshold of its own and add a cirrus layer the shell did not have, so
      // the sky could be full of cloud while the deck over that same ground was
      // empty - clouds overhead from below, clear water from above it.
      float deckCoverage = clamp(uCloudCoverage, 0.0, 1.0);
      float deckThreshold = mix(0.86, 0.46, deckCoverage);
      float density = deckGate * cloudFieldCoverage(
        cloudDir,
        drift,
        ${(CLOUD_FIELD_SCALE * 2.2).toFixed(1)},
        deckThreshold
      );
      // Starts under the line, not on it: a cloud whose geometry crosses the
      // horizon thins out across a couple of degrees instead of being cut.
      float cloudFade = smoothstep(-0.10, mix(0.30, 0.12, storm), dir.y);

      // Clouds are lit, not tinted. The sunward side of a puff catches the
      // light while its shadow side keeps the sky's fill, and the thin lit edge
      // gets a silver rim - the cheap, in-shader part of what the bloom pass
      // then makes glow.
      // The sun's real angle, not its shadow on the ground. Flattening both
      // vectors onto the horizon is what made a view of the zenith flat: overhead
      // every direction has the same horizontal bearing, the lighting term stops
      // varying across the frame, and a whole cloud sheet reads as one pale wash.
      // Measured against the true direction, the sky on the sun's side is lit and
      // the sky opposite it is not, and that gradient is what gives a field of
      // clouds its depth.
      vec3 sunFlat = normalize(uSunDir);
      float toSun = clamp(dot(dir, sunFlat), 0.0, 1.0);
      vec3 cloudShade =
        mix(uHorizonColor * 0.50, uHorizonColor * 0.80, toSun) *
        (0.60 + 0.40 * clamp(uSunIntensity, 0.0, 1.0));
      // How much cloud is in the way of the sun. LOWLIGHT marches into a volume,
      // where a step toward the sun climbs through the cloud and the optical
      // depth is real; our deck is a sheet, so a step toward the sun slides along
      // it and lands in the next puff over. That is still the right quantity for
      // a variegated top - it is the company a cloud keeps, not the cloud above
      // it - but it must stay a variation and never reach zero, or each sample
      // tears a hole in the puff it was meant to shade.
      // Only where there is a cloud to shade. Most of a clear sky is empty, and
      // two field evaluations spent on it are two wasted - the branch skips them
      // for every fragment that has no cloud within the mask.
      float sunReach = 1.0;
      if (density > 0.05) {
        vec3 sunUp = normalize(uSunDir);
        float ahead =
          cloudFieldCoverageLite(cloudDir + sunUp * 0.0026, drift, ${(CLOUD_FIELD_SCALE * 2.2).toFixed(1)}, deckThreshold) +
          1.6 * cloudFieldCoverageLite(cloudDir + sunUp * 0.0072, drift, ${(CLOUD_FIELD_SCALE * 2.2).toFixed(1)}, deckThreshold);
        sunReach = mix(0.46, 1.0, exp(-ahead * 0.8));
      }
      // Which face of the puff is toward the eye. Looking into the sun you see the
      // side the light does not reach; looking away from it you see the lit side.
      // Lighting by the sun's colour alone made every cloud warm at once, which
      // painted the whole dawn sky peach; the diffuse term has to follow the view.
      float litFace = 0.45 + 0.55 * (1.0 - toSun);
      vec3 cloudLit =
        cloudShade +
        uSunColor * (0.45 + 0.25 * clamp(uSunIntensity, 0.0, 1.0)) * sunReach * litFace;
      // Forward scattering, not a rim light: water droplets throw light onward, so
      // a thin edge between the eye and the sun is far brighter than its thickness
      // explains. LOWLIGHT's sixth power is what makes it read as silver rather
      // than as a halo, and it only exists where the sun is actually getting
      // through.
      float lining = pow(toSun, 6.0) * pow(1.0 - density, 1.6) * (0.28 + 0.85 * sunReach);
      vec3 cloudColor = mix(cloudShade, cloudLit, density) + uSunColor * lining;
      // A cloud has a top and a base. Density reads as thickness: the thin rim of
      // a puff catches the light while the body behind it sits in its own shade,
      // so a bank gains a lit crown and a heavy underside. That single gradient is
      // most of what makes a cloud look like it occupies space rather than being a
      // flat shape with a silver edge drawn around it.
      // From underneath a cloud is the other way round: its thin edges are the
      // light coming through it, and its thick core is the grey of a body with
      // almost no light behind it. Brightening the thick part turned every puff
      // into a flat white shape, which is why the sky read as cut paper.
      cloudColor *= mix(1.08, 0.66, smoothstep(0.08, 0.75, density));
      cloudColor *= 1.0 - storm * 0.42;
      // Clouds are air. Above the shell there is none, and a deck drawn on the
      // dome over a planet seen from orbit is a white veil across the disc.
      // Clear air still carries a real deck: at 0.34 the mask never reached
      // full opacity and the clouds read as a thin veil over a gradient. 0.62
      // gives them a body without turning a clear day overcast.
      float coverage = 0.86 * (1.0 - night * 0.62) * airShare;
      // Once the eye is over the deck there is no cloud between it and the sky:
      // the bands belong to the air below, not to the dome.
      float cloudMask = density * cloudFade * coverage;
      sky = mix(sky, cloudColor, clamp(cloudMask, 0.0, 1.0) * (1.0 - uCloudAbove));
    }

    // Golden-hour scattering: a wide warm lobe around the sun plus a band lying
    // along the horizon. The disc's own halo is tight; this is the air itself.
    if (uSunWarmth > 0.01 && uSunDir.y > -0.25) {
      float wide = max(0.0, dot(dir, normalize(uSunDir)));
      float lobe = pow(wide, 6.0) * 0.11;
      float band = pow(1.0 - smoothstep(0.0, 0.34, h), 3.0) * 0.07;
      // Scattering is an air effect. In vacuum the sun is a disc with a tight
      // corona, not a two-degree smear of warm haze.
      sky += uSunColor * (lobe + band) * uSunWarmth * airShare;
    }
    }

    // The solar disc.
    //
    // It used to be a high power of the dot product: a gaussian blob with no edge,
    // the sun read as a fuzzy ball of light. A body has a limb. This draws a disc
    // of about half a degree with a sharp, anti-aliased edge, darkens it towards
    // that edge (limb darkening, and a warm chromosphere right at it) and keeps
    // the glare in the air *around* the disc where scattering actually puts it.
    // On the ground the sun is gated by the horizon, but not by a step: the old
    // \`uSunDir.y > -0.1\` test switched the disc, its corona and its whole glare
    // off in one frame as the sun crossed a fixed height, and the edge of that
    // switch was a dead-straight horizontal line of light across the sky with
    // nothing above it - the boxy cut-off around the sun. The gate is a fade over
    // the last degrees above the horizon instead, so the light thins out the way
    // air does. In space there is no horizon at all: the sun is a body and it is
    // where it is.
    float sunAbove = uInSpace > 0.5 ? 1.0 : smoothstep(-0.12, 0.05, uSunDir.y);
    if (sunAbove > 0.002) {
      vec3 sunC = normalize(uSunDir);
      float sunAngle = acos(clamp(dot(dir, sunC), -1.0, 1.0));
      // Readable, not true-scale. The real sun is about half a degree across; this
      // one is 0.034 rad in RADIUS, which is a 3.9-degree disc - roughly eight
      // times its true angular size. True scale is a tenth of the width of the HUD
      // text and reads as a smudge, so the disc is drawn large enough to be a body
      // with a limb and small enough not to look like a second moon.
      const float SUN_RADIUS = 0.034;
      float across = clamp(sunAngle / SUN_RADIUS, 0.0, 1.0);
      // One screen pixel of edge, whatever the sun's size on screen: the disc
      // used to end in a fixed fraction of its own radius, which is a smooth
      // edge only while the sun is a fixed number of pixels wide. The dome is
      // camera-centred, so it is - but the pixel derivative is the honest edge
      // and it cannot break when the dome's radius or the FOV changes.
      float edge = max(fwidth(sunAngle), 1e-4);
      float disc = 1.0 - smoothstep(SUN_RADIUS - edge, SUN_RADIUS + edge, sunAngle);
      float mu = sqrt(max(0.0, 1.0 - across * across));
      float limb = 0.42 + 0.58 * pow(mu, 0.6);
      vec3 discColor = mix(uSunColor * vec3(1.0, 0.70, 0.48), uSunColor, limb);
      float intensity = clamp(uSunIntensity, 0.0, 2.0);
      // Glare is scattering, so it fades with the air; the corona is the tight
      // ring that survives in vacuum and keeps the disc from looking pasted on.
      float airGlow = smoothstep(0.0, 0.05, air);
      float glare =
        (exp(-sunAngle * 130.0) * 0.55 + exp(-sunAngle * 16.0) * 0.11) * airGlow;
      float corona = exp(-sunAngle * 900.0) * 1.1;
      // Atmospheric bloom. The glare above is the light in the air within a few
      // degrees of the limb; this is the disc seen through kilometres of it: a
      // tight aureole plus the broad warm wash that makes a low sun feel like a
      // lamp behind the weather rather than a sticker. It is tinted toward the
      // horizon colour as the sun drops, which is what the eye reads as a sun
      // setting *into* air, and it fades with the air column like every other
      // scattering term - all that survives in vacuum is the corona.
      float aureole = exp(-sunAngle * 5.0) * 0.055;
      float wash = exp(-sunAngle * 1.6) * 0.020;
      vec3 bloomTint = mix(uSunColor, uHorizonColor * 1.15, 0.35 + 0.35 * uSunWarmth);
      // Per pixel, not by the sun's centre.
      //
      // sunAbove is one number for the whole disc - it fades everything together
      // as the sun's middle crosses -0.12..0.05. Near sunset that left the limb
      // below dir.y = 0 painted onto the ground branch's colour at full
      // brightness and stopping dead on a straight line. This fades each pixel as
      // it crosses the horizon, which is what air does to a setting sun and what
      // makes the disc sit in the ground's haze instead of being pasted over it.
      // Unity in space, where there is no horizon to cross.
      float limbFade = uInSpace > 0.5 ? 1.0 : smoothstep(-0.02, 0.005, dir.y);
      sky += bloomTint * (aureole + wash) * airGlow * (0.6 + 0.4 * intensity) * sunAbove * limbFade;
      sky += discColor * disc * limb * (2.4 + 0.8 * intensity) * sunAbove * limbFade;
      sky += uSunColor * (glare * (0.55 + 0.45 * intensity) + corona) * sunAbove * limbFade;
    }

    // The lunar disc.
    //
    // Same story as the sun: it was a gaussian, so the moon was a pale smudge.
    // This is a disc with a local frame, maria (broad dark basins) and craters
    // sampled on that frame, so they stay put on the moon instead of swimming as
    // the sky turns; a dusty surface darkens to the limb, and the highlands catch
    // a little more light there than the maria do.
    // The dome's moon is the disc a player standing *under* it looks up at: it is
    // painted at full brightness, because from the ground the moon is behind the
    // planet and therefore full. In orbit that same disc is a second moon - a
    // bright white circle at the anti-solar point that reads as a second sun,
    // while the sun itself is behind the camera. Out here the body drawn at 6R
    // is the moon; this one is air.
    // One moon, and this disc is it from the ground.
    //
    // In planet view the body drawn at six radii is the moon - a real sphere with
    // its own face - so this disc must not also be painted, or the sky carries two
    // moons in the same direction: a small hard one and a large soft one behind
    // it. The two are exclusive by construction: the body is visible exactly while
    // uInSpace is 1 (see EnvironmentRenderer, the moon body's visibility), and
    // this disc is drawn exactly while it is 0.
    if (uMoonDir.y > -0.1 && uMoonBodyDrawn < 0.5) {
      vec3 moonC = normalize(uMoonDir);
      float moonAngle = acos(clamp(dot(dir, moonC), -1.0, 1.0));
      const float MOON_RADIUS = 0.027;
      float moonAcross = clamp(moonAngle / MOON_RADIUS, 0.0, 1.0);
      // One screen pixel of edge, the same rule the sun follows. A fixed fraction
      // of the radius is only smooth at one on-screen size, and this was 7% of the
      // disc - at a two-degree moon that is most of the limb, so the body had a
      // broad soft ring where the sun has a crisp one, on top of the facets.
      float moonEdge = max(fwidth(moonAngle) * 1.5, 1e-4);
      float moonDisc = 1.0 - smoothstep(MOON_RADIUS - moonEdge, MOON_RADIUS + moonEdge, moonAngle);
      // A moon is a body, not a weather light: the night multiplier dims its
      // halo but must not make it vanish under a clear sky at moonrise, which is
      // what "I only see a sun" was. It still builds with its own elevation.
      float moonLevel = clamp(uMoonIntensity, 0.0, 1.0);
      // This was 0.62 + 0.38 * moonLevel: a floor of nearly two thirds, so a moon
      // at moonrise was almost as bright as one overhead and the whole night read
      // as one flat moon. A rising moon should be a body you notice arriving.
      float moonShow = 0.30 + 0.70 * moonLevel;
      // Where the sun is, from the moon's point of view. A moon has a phase: it
      // is a lit sphere, not a painted circle, and the phase follows from the
      // angle between the two bodies - full opposite the sun, new in front of it.
      // The phase light: the real sun, unless a dev has stood a test sun beside
      // the moon to make a crescent that the orbit never produces.
      vec3 sunC = normalize(uMoonPhaseOverride > 0.5 ? uMoonPhaseSun : uSunDir);
      float sunMoon = dot(sunC, moonC);
      float moonPhase = clamp((1.0 - sunMoon) * 0.5, 0.0, 1.0);
      if (moonDisc > 0.002) {
        vec3 pole = abs(moonC.y) > 0.97 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
        vec3 right = normalize(cross(pole, moonC));
        vec3 faceUp = cross(moonC, right);
        // The sun's direction in the disc's own frame: the two in-plane axes are
        // the disc's right and up, and the third is the line back to the
        // observer, so the lit side is a dot product against the surface normal.
        vec2 sunInPlane = vec2(dot(sunC, right), dot(sunC, faceUp));
        vec2 moonUv = vec2(dot(dir, right), dot(dir, faceUp)) / MOON_RADIUS;
        float radius2 = dot(moonUv, moonUv);
        // The face is authored, not sampled noise.
        //
        // Two octaves of value noise read as a mottle: at the thirty pixels the
        // moon covers on screen there was no landmark to see, so the disc was grey
        // and blank with a limb and nothing else. A moon is recognised by its
        // maria - the broad dark basins - and by the bright rims of its craters,
        // and both are large enough to survive that size. Seven maria and eight
        // craters, laid out roughly as the near side is, in the disc's own frame
        // so they stay put on the body while the sky turns.
        float maria = 0.0;
        maria = max(maria, mareMask(moonUv, vec2(-0.35, 0.42), 0.36, 0.30));
        maria = max(maria, mareMask(moonUv, vec2(-0.02, 0.28), 0.24, 0.10));
        maria = max(maria, mareMask(moonUv, vec2(0.20, 0.10), 0.27, 0.60));
        maria = max(maria, mareMask(moonUv, vec2(0.55, 0.20), 0.19, 0.20));
        maria = max(maria, mareMask(moonUv, vec2(-0.62, -0.05), 0.40, 0.80));
        maria = max(maria, mareMask(moonUv, vec2(-0.10, -0.45), 0.26, 0.45));
        maria = max(maria, mareMask(moonUv, vec2(0.35, -0.42), 0.20, 0.70));

        vec2 crater = vec2(0.0);
        crater = max(crater, craterFace(moonUv, vec2(0.02, -0.62), 0.11));
        crater = max(crater, craterFace(moonUv, vec2(-0.22, 0.02), 0.10));
        crater = max(crater, craterFace(moonUv, vec2(-0.54, 0.30), 0.07));
        crater = max(crater, craterFace(moonUv, vec2(0.10, 0.56), 0.09));
        crater = max(crater, craterFace(moonUv, vec2(-0.06, -0.12), 0.08));
        crater = max(crater, craterFace(moonUv, vec2(-0.80, -0.22), 0.07));
        crater = max(crater, craterFace(moonUv, vec2(-0.30, -0.78), 0.09));
        crater = max(crater, craterFace(moonUv, vec2(0.58, -0.10), 0.06));

        // Grain under the landmarks, so the highlands are rock and not paper.
        float grain = valueNoise2(moonUv * 14.0 + 3.0);
        // Near side: highlands near 0.9, maria at 0.44, rims brighter and floors
        // darker. The top of the range plus the limb term stays under the point
        // where the tonemap clips, which is what threw the maria away before.
        float albedo = 0.90 + 0.12 * grain - 0.46 * maria;
        albedo += 0.18 * crater.x - 0.22 * crater.y;
        float dustLimb = 0.55 + 0.45 * sqrt(max(0.0, 1.0 - radius2));
        float highlands = smoothstep(0.55, 1.0, sqrt(min(1.0, radius2))) * 0.28;
        // A moon is grey rock, not blue light: the night colour is a tint on it,
        // not its albedo.
        vec3 moonRock = mix(uMoonColor, vec3(1.0, 0.98, 0.94), 0.55);
        // Gain is kept under the point where the surface clips: at 2.6 the lit
        // face saturated to flat white and the albedo, the limb and the warm
        // terminator underneath it were all thrown away by the clamp.
        // Gain under the clip point. At 1.7 the lit face peaked near 2.4, and the
        // tonemap plus bloom flattened everything above 1.0 into white - which is
        // exactly what the moon looked like on screen: a featureless hole. At 1.0
        // the same surface peaks near 1.45, so the limb, the maria and the warm
        // terminator all survive the curve instead of being cut off by it.
        vec3 moonSurface = moonRock * (albedo * dustLimb + highlands) * 1.0;
        // The sphere's own normal at this texel, in the disc's frame: the third
        // axis points at the observer, so the sunward test is a dot product and
        // the terminator falls out of the geometry instead of being drawn on.
        float normalZ = sqrt(max(0.0, 1.0 - radius2));
        float illumination =
          moonUv.x * sunInPlane.x + moonUv.y * sunInPlane.y - normalZ * sunMoon;
        // A soft terminator: the lighting function on a sphere is continuous, and
        // a five-hundredths threshold drew it as a knife edge once the face had
        // contrast to show.
        float litMask = smoothstep(-0.16, 0.06, illumination);
        // Sunlight grazing the terminator has crossed the longest path of the
        // moon's own dust, so the last few degrees before the shadow read warm.
        float grazing =
          smoothstep(0.0, 0.22, illumination) * (1.0 - smoothstep(0.22, 0.62, illumination));
        moonSurface = mix(moonSurface, moonSurface * vec3(1.22, 0.86, 0.62), grazing * 0.9);
        // Earthshine: the planet's lit face fills the dark side faintly, so a
        // crescent is a body with a dim shape rather than a bite out of the sky.
        vec3 earthshine = moonRock * (0.02 + 0.05 * (1.0 - moonPhase));
        vec3 moonBody = mix(earthshine, moonSurface, litMask);
        sky = mix(sky, moonBody, moonDisc * moonShow);
      }
      // A crescent lights less air than a full disc, so its halo thins with the
      // phase instead of betraying the shape it paints.
      // The tight ring is halved: the bloom pass picks it up and spreads it back
      // over the disc, which is the other half of why the face came out white.
      float moonGlow =
        (exp(-moonAngle * 60.0) * 0.12 + exp(-moonAngle * 11.0) * 0.055) *
        (0.35 + 0.65 * moonPhase);
      sky += uMoonColor * moonGlow * moonShow;
    }

    // A dome is the one surface with a gradient this large and this smooth, so
    // it is where an 8-bit display bands first. One bit of noise, applied
    // before the encode, costs nothing and removes the rings.
    sky += (hash21(gl_FragCoord.xy) - 0.5) / 255.0;
    gl_FragColor = vec4(sky, 1.0);
    // Three.js uniforms are in linear working space; convert back to the
    // renderer's output color space so the sky is not displayed dark.
    #include <colorspace_fragment>
  }
`;

/**
 * Build the dome and add it to the scene.
 *
 * The returned `zenithColor` / `horizonColor` are the live colours the update
 * loop lerps; the shader reads the same instances.
 */
export function createSkyDome(
  scene: THREE.Scene,
  camera: THREE.Camera,
  config: RenderConfig,
  sunDir: THREE.Vector3,
  moonDir: THREE.Vector3,
): SkyDome {
  const radius = Math.max(300, config.terrainRadius * 1.5);
  // 256 x 128, because the sun and the moon are drawn *on* this mesh and a facet
  // is the smallest thing their outlines can resolve to.
  //
  // At 64 x 32 a facet edges 2PI/64 = 0.098 rad, and the sun's disc is 0.034 rad
  // in radius - a diameter of 0.068, smaller than one facet. Interpolated across
  // a single quad, `dot(dir, sunC)` is a bilinear patch, so the disc's iso-contour
  // came out as straight segments meeting at facet corners: a sun cut into pieces
  // at any elevation, and worst where it straddled an edge, because `fwidth`
  // jumps there and the anti-aliased limb was smeared by three times its radius.
  // The comment that used to justify 64 x 32 was about the below-horizon boundary
  // reading as long straight segments - the same trade-off, seen from the ground.
  //
  // 256 x 128 fixed the sun (a facet is 0.0245 rad against a 0.068 rad disc,
  // nearly three across) but left the moon as the smaller body: its disc is 0.054
  // rad across, only 2.2 facets, so it was still drawn as a polygon. 384 x 192
  // puts a facet at 0.0164 rad, three and a bit across the moon and four across
  // the sun, which is where an outline stops reading as segments.
  //
  // The cost is one mesh: 74k vertices and 147k triangles, against a fragment
  // shader whose per-pixel work is unchanged - this buys resolution for the
  // interpolated direction, not more shading.
  const geometry = new THREE.SphereGeometry(radius, 384, 192);

  const zenithColor = new THREE.Color(config.skyZenithDay);
  const horizonColor = new THREE.Color(config.skyHorizonDay);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uZenithColor: { value: zenithColor },
      uHorizonColor: { value: horizonColor },
      // Copies, not the caller's vectors. The renderer blanks these uniforms at
      // night to hide the sun's disc and show the moon; while they aliased
      // `bodies.sunDir` / `bodies.moonDir`, that blanking also overwrote the real
      // sun direction, so every reader after it - the fog, the fill light, the
      // water, the sky's own hour grading - saw a sun pointing straight down
      // instead of the one below the horizon.
      uSunDir: { value: sunDir.clone() },
      uSunColor: { value: new THREE.Color(config.sunColorDay) },
      uSunIntensity: { value: config.sunIntensityDay },
      uSunWarmth: { value: 0 },
      uMoonDir: { value: moonDir.clone() },
      uMoonColor: { value: new THREE.Color(config.sunColorNight) },
      uMoonIntensity: { value: 0 },
      uEyeUnderGround: { value: 0 },
      uEyeInPit: { value: 0 },
      uCloudTime: { value: 0 },
      uStorm: { value: 0 },
      uCloudCoverage: { value: 0.2 },
      // Set every frame from the eye's altitude above the terrain.
      uAirDensity: { value: 1 },
      // 1 in orbit: see the uniform's note. Set from the planet-view state.
      uInSpace: { value: 0 },
      uMoonBodyDrawn: { value: 0 },
      uMoonPhaseSun: { value: new THREE.Vector3(1, 0, 0) },
      uMoonPhaseOverride: { value: 0 },

      uCloudAbove: { value: 0 },
      uDeckAbove: { value: 0 },
      uCloudEye: { value: new THREE.Vector3(0, 0, 0) },
      uCloudDeckRadius: { value: 1 },
      uLimbY: { value: 0 },
      // The earth tone as configured, not quartered. At a quarter it was #0e0a07
      // - black to any eye - and every patch of "ground" painted with it read as
      // a hole in the world.
      uEarthColor: { value: new THREE.Color(config.undergroundViewColor) },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  mesh.position.copy(camera.position);
  scene.add(mesh);

  return { mesh, material, zenithColor, horizonColor };
}
