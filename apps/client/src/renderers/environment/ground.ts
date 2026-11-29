/**
 * C03 terrain: the ground surface and its soil shader, including the Root Sight
 * cavity that opens the soil towards the camera.
 *
 * The ground is one opaque surface — the whole planet, not a local cap over a
 * body — so there is no seam, no second ground layer and no edge to walk off.
 * Root Sight does not fade it to a translucent sheet: the soil shader shades the
 * cavity inside it, so depth writes stay on and solid terrain behaves like
 * solid terrain.
 */
import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.js';
import { getTerrainParams } from '../terrain/terrainState.ts';
import { worldColour } from '../worldPalette.ts';
import { type AtmosphereParams, DEFAULT_ATMOSPHERE, GLSL_ATMOSPHERE } from './atmosphere.ts';
import { cavityDepthM } from './cavity/profile.ts';
import { applySoilFragmentShader, applySoilVertexShader } from './ground/shaderOverrides.ts';
import { createSoilSlab } from './planetSoilSlab.ts';
import {
  createPlanetBody,
  createPlayDisk,
  SOIL_SLAB_INSET_M,
  SOIL_SLAB_SINK_M,
  TERRAIN_SKIN_M,
} from './planetSurface.ts';
import type { RootSightUniforms } from './rootSightUniforms.js';

/**
 * How thick the earth's body is at minimum, in metres.
 *
 * The configured `soil_depth_m` is the topsoil layer the strata and the roots
 * live in - 1.6 m - and the body used to be exactly that thick, which is a sheet
 * with a lid: a camera a couple of metres down was under the planet, looking at
 * the body's underside from outside with the sky behind it. The free camera has
 * no depth limit, so the crust is thick enough to hold the deepest burrow the
 * config allows (12 m) with headroom under it, and every depth the game can put
 * the eye at is inside earth rather than under it.
 */
export const SOIL_BODY_MIN_DEPTH_M = 20;

export interface Ground {
  mesh: THREE.Mesh | null;
  material: THREE.MeshStandardMaterial;
  /** Near-field LOD patches, exposed so physics collides with the drawn ground. */
  terrainMeshes: THREE.Mesh[];
}

/**
 * AL-04: ground fog is the shared atmosphere model, not `scene.fog`.
 *
 * The shader gets the model's uniforms and helpers, plus a height function:
 * this world is a sphere, so height above the surface is radial distance from
 * the planet centre, not world y.
 */
const ATMOSPHERE_FRAGMENT_PRELUDE = `
uniform vec3 uAtmoExtinction;
uniform float uAtmoScaleHeight;
uniform float uAtmoSunPhaseG;
uniform float uAtmoInScatter;
uniform float uAtmoHorizonBoost;
${GLSL_ATMOSPHERE}
float atmoHeightAboveGround(vec3 p) {
  if (uPlanetEnabled > 0.5) return max(0.0, length(p - uPlanetCenter) - uPlanetRadius);
  return max(0.0, p.y);
}
`;

/** Applied in linear space, just before the colour-space conversion. */
const ATMOSPHERE_APPLY = `
  {
    vec3 atmoDelta = vSoilWorldPos - cameraPosition;
    float atmoDist = length(atmoDelta);
    vec3 atmoView = atmoDist > 1e-4 ? atmoDelta / atmoDist : vec3(0.0, 1.0, 0.0);
    // Both ends of the ray, not just the surface: the air in front of a hill is
    // the air the camera is standing in as well as the air on the hill, and from
    // altitude the first term is what stops the planet washing out.
    gl_FragColor.rgb = atmoApplyRay(
      gl_FragColor.rgb,
      atmoView,
      normalize(uSunDir),
      atmoDist,
      atmoHeightAboveGround(cameraPosition),
      atmoHeightAboveGround(vSoilWorldPos)
    );
  }
`;

/** Uniform bag the soil shader exposes after it compiles. */
export interface GroundShaderUniforms {
  uniforms?: Record<string, { value: unknown }>;
}

/** Read the live shader object three.js built for the ground material. */
export function getGroundShader(
  material: THREE.MeshStandardMaterial,
): GroundShaderUniforms | undefined {
  return material.userData.shader as GroundShaderUniforms | undefined;
}

/**
 * Tell the soil shader how much the eye's ray opens per pixel.
 *
 * The vertical field of view and the real drawing-buffer height are the only
 * inputs: this is the eye's resolution, so it does not change when a quadtree
 * patch does. Pass 0 when the camera is orthographic or the size is unknown and
 * the shader keeps its previous value.
 */
export function updateGroundPixelAngle(
  material: THREE.MeshStandardMaterial,
  camera: THREE.Camera,
  heightPx: number,
): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms?.uPixelAngle) return;
  const perspective = camera as THREE.PerspectiveCamera;
  const fov = perspective.isPerspectiveCamera ? perspective.fov : 0;
  const height = Math.max(1, heightPx);
  if (!(fov > 0) || !Number.isFinite(fov)) return;
  uniforms.uPixelAngle.value = (2 * Math.tan(THREE.MathUtils.degToRad(fov) * 0.5)) / height;
}

/** Push the sun's frame into the soil shader (position of the light is derived). */
export function updateGroundSun(
  material: THREE.MeshStandardMaterial,
  sunDir: THREE.Vector3,
  sunColor: THREE.Color,
  sunIntensity: number,
): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms) return;
  (uniforms.uSunDir.value as THREE.Vector3).copy(sunDir);
  (uniforms.uSunColor.value as THREE.Color).copy(sunColor);
  uniforms.uSunIntensity.value = sunIntensity;
}

/** Push the sky fill into the soil shader so slopes read without direct sun. */
export function updateGroundFill(
  material: THREE.MeshStandardMaterial,
  skyColor: THREE.Color,
  intensity: number,
): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms) return;
  const color = uniforms.uGroundSkyColor?.value as THREE.Color | undefined;
  if (color) color.copy(skyColor);
  if (uniforms.uGroundSkyIntensity) uniforms.uGroundSkyIntensity.value = intensity;
}

/** Set the soil moisture the shader tints with, 0 dry .. 1 saturated. */
/**
 * AL-04: point the ground at the shared atmosphere model. Safe to call before
 * the shader compiles: the values are cached on the material and the compiled
 * shader picks them up, so there is no window where the ground uses defaults.
 */
export function setGroundAtmosphere(
  material: THREE.MeshStandardMaterial,
  params: AtmosphereParams,
): void {
  material.userData.atmosphereParams = params;
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms?.uAtmoExtinction) return;
  (uniforms.uAtmoExtinction.value as THREE.Vector3).set(
    params.extinction[0],
    params.extinction[1],
    params.extinction[2],
  );
  uniforms.uAtmoScaleHeight.value = params.scaleHeightM;
  uniforms.uAtmoSunPhaseG.value = params.sunPhaseG;
  uniforms.uAtmoInScatter.value = params.inScatter;
  uniforms.uAtmoHorizonBoost.value = params.horizonBoost;
}

export function setGroundMoisture(material: THREE.MeshStandardMaterial, moisture: number): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (uniforms?.uSoilMoisture) uniforms.uSoilMoisture.value = moisture;
}

/**
 * Frame of the water-table height texture plus how strongly it darkens soil.
 *
 * The texture holds the same per-tile table the water surface is drawn from, as
 * an RGBA8 height ramp; the soil shader reads it in world XZ, so soil below the
 * table is waterlogged in pits and tunnels, not only where the puddle layer
 * happens to sit on the surface.
 */
export interface WaterTableDamping {
  texture: THREE.Texture;
  originX: number;
  originZ: number;
  cellSizeM: number;
  cells: number;
  minY: number;
  spanY: number;
  /** 0 leaves soil unchanged, 1 takes it to black under the water line. */
  strength: number;
  /** Metres above the table that stay visibly damp (capillary rise). */
  dampBandM: number;
}

/** River route mask for the soil shader's damp-bank tint. */
export interface RiverBankDamping {
  /** Baked mask: red marks the channel, green the damp band beside it. */
  mask: { texture: THREE.Texture; originX: number; originZ: number; sizeM: number };
  /** 0 leaves banks unchanged, 1 takes them to black. */
  strength: number;
}

/**
 * Damp the soil along the river banks.
 *
 * The carved banks sit above the water table, so the table lookup alone leaves
 * them looking dry right up to the stream. Ground near a channel is damp from
 * the water it carries, so this tints the band the surveyed route bakes into its
 * mask — the band bends with the valley instead of following an authored curve.
 */
export function setRiverBankDamping(
  material: THREE.MeshStandardMaterial,
  banks: RiverBankDamping | null,
): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms) return;
  if (!banks) {
    if (uniforms.uRiverMaskAvailable) uniforms.uRiverMaskAvailable.value = 0.0;
    return;
  }
  if (uniforms.uRiverMask) uniforms.uRiverMask.value = banks.mask.texture;
  if (uniforms.uRiverMaskOrigin)
    (uniforms.uRiverMaskOrigin.value as THREE.Vector2).set(banks.mask.originX, banks.mask.originZ);
  if (uniforms.uRiverMaskSize) uniforms.uRiverMaskSize.value = banks.mask.sizeM;
  if (uniforms.uRiverDampStrength) uniforms.uRiverDampStrength.value = banks.strength;
  if (uniforms.uRiverMaskAvailable) uniforms.uRiverMaskAvailable.value = 1.0;
}

/** Hand the soil shader the water table so it can darken the soil it touches. */
export function setWaterTableDamping(
  material: THREE.MeshStandardMaterial,
  damping: WaterTableDamping | null,
): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms) return;
  if (!damping) {
    if (uniforms.uWaterTableAvailable) uniforms.uWaterTableAvailable.value = 0.0;
    return;
  }
  if (uniforms.uWaterTable) uniforms.uWaterTable.value = damping.texture;
  if (uniforms.uWaterTableOrigin)
    (uniforms.uWaterTableOrigin.value as THREE.Vector2).set(damping.originX, damping.originZ);
  if (uniforms.uWaterTableCell) uniforms.uWaterTableCell.value = damping.cellSizeM;
  if (uniforms.uWaterTableCells) uniforms.uWaterTableCells.value = damping.cells;
  if (uniforms.uWaterTableRange)
    (uniforms.uWaterTableRange.value as THREE.Vector2).set(damping.minY, damping.spanY);
  if (uniforms.uWaterDampStrength) uniforms.uWaterDampStrength.value = damping.strength;
  if (uniforms.uWaterDampBandM) uniforms.uWaterDampBandM.value = damping.dampBandM;
  if (uniforms.uWaterTableAvailable) uniforms.uWaterTableAvailable.value = 1.0;
}

/**
 * Standing water the soil shader should draw, or null to leave the ground dry.
 *
 * The field is the whole state: the shader compares the water's surface height
 * with the pixel's own, so "where is the puddle" is answered the same way
 * everywhere the ground is drawn. See surfaceWaterField.ts.
 */
export interface SurfaceWaterSurface {
  texture: THREE.Texture;
  /** World XZ of the grid's lower-left corner. */
  originX: number;
  originZ: number;
  cellSizeM: number;
  cells: number;
  /** How dark the damp shoreline goes, 0..1. */
  dampOpacity: number;
  /** How quickly light is eaten with depth, per metre. */
  absorptionPerM: number;
  /** Seconds the ripples and rings have been running. */
  time: number;
  /** 0..1, how hard it is raining right now. */
  rainStrength: number;
  /** Draw the field as settled snow instead of water. */
  snow: boolean;
}

/** Point the soil shader at the standing-water field (or away from it). */
export function setSurfaceWater(
  material: THREE.MeshStandardMaterial,
  surface: SurfaceWaterSurface | null,
): void {
  const uniforms = getGroundShader(material)?.uniforms;
  if (!uniforms) return;
  if (!surface) {
    if (uniforms.uPuddleAvailable) uniforms.uPuddleAvailable.value = 0.0;
    return;
  }
  if (uniforms.uPuddleField) uniforms.uPuddleField.value = surface.texture;
  if (uniforms.uPuddleOrigin)
    (uniforms.uPuddleOrigin.value as THREE.Vector2).set(surface.originX, surface.originZ);
  if (uniforms.uPuddleCell) uniforms.uPuddleCell.value = surface.cellSizeM;
  if (uniforms.uPuddleCells) uniforms.uPuddleCells.value = surface.cells;
  if (uniforms.uPuddleDamp) uniforms.uPuddleDamp.value = surface.dampOpacity;
  if (uniforms.uWaterAbsorption) uniforms.uWaterAbsorption.value = surface.absorptionPerM;
  if (uniforms.uWaterTime) uniforms.uWaterTime.value = surface.time;
  if (uniforms.uRainStrength) uniforms.uRainStrength.value = surface.rainStrength;
  if (uniforms.uSnowCover) uniforms.uSnowCover.value = surface.snow ? 1.0 : 0.0;
  if (uniforms.uPuddleAvailable) uniforms.uPuddleAvailable.value = 1.0;
}

const SOIL_PATCH_MARKER = 'c03-environment-ground-v2';

export function createGround(
  scene: THREE.Scene,
  config: RenderConfig,
  soilUniforms: RootSightUniforms,
  showGround = true,
): Ground {
  // The world is the planet itself: the ground is the whole sphere, so there is
  // no cap to end at, no seam against a body underneath, and the player can walk
  // anywhere on it. planet_radius_m = 0 keeps a flat plane for tests and for any
  // config that has not moved to a planet yet.
  const planetRadius = config.planetRadiusM;
  const onPlanet = planetRadius > 0;
  const geometry = onPlanet
    ? null
    : new THREE.PlaneGeometry(
        config.terrainRadius * 2,
        config.terrainRadius * 2,
        config.terrainMeshSubdivisions,
        config.terrainMeshSubdivisions,
      );

  // The palette owns the soil's colour. `soil_mid` is "ground in plain light"
  // and `soil_wet` the damp step of the same ramp, so the ground, the dug wall and
  // the aperture body are one family of browns instead of two hand-picked ones.
  const soilDry = worldColour('soil_mid');
  const soilWet = worldColour('soil_wet');
  // The mineral accent darkens a soil rather than tinting it a foreign colour:
  // the old blue made wet ground read as metal fittings scattered in the dirt.
  const soilMineral = worldColour('soil_shade');
  // The clods' two steps: the lit top of a clod and the hollow between them.
  // Relief out of palette colours, so a lightened or darkened brown is *soil*
  // rather than a shaded plane.
  const soilClodLift = worldColour('soil_lit');
  const soilHollow = worldColour('soil_shade');
  // No vegetation yet: the "cover" is pale, dry earth, not foliage.
  const soilCover = soilDry.clone().lerp(soilClodLift, 0.5);
  const material = new THREE.MeshStandardMaterial({
    color: soilDry.clone(),
    roughness: 0.95,
    metalness: 0.02,
    // Opaque on purpose: a transparent ground moves the whole terrain into the
    // transparent pass, where it sorts after opaque geometry and fights rain,
    // the cavity wall and the backdrop.
    transparent: false,
    depthWrite: true,
    // The opening's edge is resolved per multisample: the shader writes the cut
    // mask to alpha and coverage turns it into a smooth boundary instead of a
    // stair-stepped discard. Coverage of a hole, not colour, so the material
    // stays opaque and depth-correct.
    alphaToCoverage: true,
    // Root Sight puts the camera under the surface. A single-sided cap leaves
    // the hole floating against the sky; the shader already flips the normal
    // for back faces, so the ground renders from below as the surrounding soil.
    side: THREE.DoubleSide,
    // AL-04: distance is handled by the shared atmosphere model below, so the
    // renderer's own scene fog would be a second, disagreeing air out here.
    fog: false,
  });

  material.onBeforeCompile = (shader) => {
    material.userData.shader = shader;
    // Root Sight values are shared by reference with the transition update.
    // One shared value for every surface that uses the soil material: the
    // opening has to be cut in the fine patch, the coarse ring and the slab's
    // underside with the same radius, or the cavity's lip shows a step.
    shader.uniforms.uRootSightProgress = soilUniforms.uRootSightProgress;
    shader.uniforms.uRootSightCenter = soilUniforms.uRootSightCenter;
    shader.uniforms.uRootSightApertureCenter = soilUniforms.uRootSightApertureCenter;
    shader.uniforms.uRootSightRadius = soilUniforms.uRootSightRadius;
    shader.uniforms.uRootSightApertureRadius = soilUniforms.uRootSightApertureRadius;
    shader.uniforms.uRootSightApertureTopY = soilUniforms.uRootSightApertureTopY;
    shader.uniforms.uRootSightApertureBottomY = soilUniforms.uRootSightApertureBottomY;
    shader.uniforms.uRootSightWallColor = soilUniforms.uRootSightWallColor;
    shader.uniforms.uRootSightCamera = soilUniforms.uRootSightCamera;
    shader.uniforms.uRootSightEyeInPit = soilUniforms.uRootSightEyeInPit;
    shader.uniforms.uRootSightNodes = soilUniforms.uRootSightNodes;
    shader.uniforms.uRootSightNodeCount = soilUniforms.uRootSightNodeCount;
    // Set from the camera's height above the actual displaced terrain, not from
    // the bare planet sphere. Relief can put the eye below a hill while it is
    // still outside the mean sphere, which left this shader in surface mode.
    shader.uniforms.uEyeUnderGround = { value: 0.0 };
    shader.uniforms.uSoilDryColor = { value: soilDry };
    shader.uniforms.uSoilWetColor = { value: soilWet };
    shader.uniforms.uSoilMineralColor = { value: soilMineral };
    shader.uniforms.uSoilClodLiftColor = { value: soilClodLift };
    shader.uniforms.uSoilHollowColor = { value: soilHollow };
    // Land cover borrows the shade step of the foliage ramp: the ground's low
    // growth is the same plant kingdom as the plant, a few steps down.
    shader.uniforms.uSoilCoverColor = { value: soilCover };
    shader.uniforms.uSoilGrainStrength = { value: config.soilGrainStrength };
    shader.uniforms.uSoilMineralStrength = { value: config.soilMineralStrength };
    shader.uniforms.uSoilMoisture = { value: 0.2 };
    shader.uniforms.uSunDir = { value: new THREE.Vector3(0, 1, 0) };
    shader.uniforms.uSunColor = { value: worldColour('sunlight') };
    shader.uniforms.uSunIntensity = { value: 1.0 };
    // A sky fill keeps slopes readable when the sun is low or below the
    // horizon; without it the hills flatten into one dark sheet at night.
    shader.uniforms.uGroundSkyColor = { value: worldColour('sky_bounce') };
    shader.uniforms.uGroundSkyIntensity = { value: 0.4 };
    // Resource grid uniforms for per-tile ground lighting
    shader.uniforms.uResourceGrid = { value: null };
    shader.uniforms.uResourceGridSize = { value: new THREE.Vector2(1, 1) };
    shader.uniforms.uTileSize = { value: 1.0 };
    shader.uniforms.uResourceGridAvailable = { value: 0.0 };
    // Tile sampling frame: the world is a surface at this radius, so the grid
    // is read in arc-length coordinates from the pole rather than in the
    // sphere's projected x/z, which compresses near the rim.
    shader.uniforms.uWaterTable = { value: null };
    shader.uniforms.uWaterTableOrigin = { value: new THREE.Vector2(0, 0) };
    shader.uniforms.uWaterTableCell = { value: 2 };
    shader.uniforms.uWaterTableCells = { value: 0 };
    shader.uniforms.uWaterTableRange = { value: new THREE.Vector2(0, 1) };
    shader.uniforms.uWaterTableAvailable = { value: 0.0 };
    shader.uniforms.uWaterDampStrength = { value: 0.35 };
    shader.uniforms.uWaterDampBandM = { value: 0.6 };
    shader.uniforms.uRiverMask = { value: null };
    shader.uniforms.uRiverMaskOrigin = { value: new THREE.Vector2(0, 0) };
    shader.uniforms.uRiverMaskSize = { value: 1 };
    shader.uniforms.uRiverMaskAvailable = { value: 0.0 };
    shader.uniforms.uRiverDampStrength = { value: 0.3 };
    // Standing water: a field the ground itself samples, so a pool's shore is
    // where this surface crosses the water's height (see surfaceWaterField.ts).
    shader.uniforms.uPuddleField = { value: null };
    shader.uniforms.uPuddleOrigin = { value: new THREE.Vector2(0, 0) };
    shader.uniforms.uPuddleCell = { value: 1 };
    shader.uniforms.uPuddleCells = { value: 0 };
    shader.uniforms.uPuddleAvailable = { value: 0.0 };
    shader.uniforms.uWaterBodyColor = { value: worldColour('water_body') };
    shader.uniforms.uWaterDeepColor = { value: worldColour('water_deep') };
    // Water reflects the sky, so the reflection colour is the sky's, not a fourth
    // water swatch: a pool takes on the colour of the hour it is looked at.
    // The puddle's reflection is water-filtered, not a mirror of the near-white
    // horizon. `sky_horizon` made every shallow film at a grazing angle a pale
    // white island; the pool body's own role keeps the blue-green colour.
    shader.uniforms.uWaterSkyColor = { value: worldColour('water_body') };
    shader.uniforms.uWaterZenithColor = { value: worldColour('sky_zenith') };
    shader.uniforms.uWaterAbsorption = { value: 1.6 };
    shader.uniforms.uPuddleDamp = { value: 0.5 };
    shader.uniforms.uWaterTime = { value: 0 };
    shader.uniforms.uRainStrength = { value: 0 };
    shader.uniforms.uSnowCover = { value: 0 };
    // The shadow is read from the same procedural field the sky draws, so the
    // cloud overhead and the shadow it casts are one cloud. This is the deck's
    // coverage, which is also the sky's threshold.
    shader.uniforms.uCloudCover = { value: 0.5 };
    // 1.5, not 0.7. The shader's dip is `mix(1.0, 0.42, cloud * strength)`, and
    // at 0.7 a full cloud only reached 0.59 of the direct term - which the
    // ground's own colour law turns into a tone shift you cannot see. At 1.5 a
    // full cloud reaches the floor, so the shade is as deep as it was authored
    // to be and still only multiplies the sun's share, never the sky fill.
    shader.uniforms.uCloudShadowStrength = { value: 1.5 };
    // The sky's clock, so the shadow of a cloud moves when the cloud does.
    shader.uniforms.uCloudTime = { value: 0 };
    // The globe's relief normals are baked by EnvironmentRenderer once the
    // planet's relief parameters exist; until then the shader must keep the
    // geometry normals rather than sample an empty cube.
    shader.uniforms.uPlanetNormalCube = { value: null };
    // Hillshade exaggeration of the field's own slope, not a different terrain.
    shader.uniforms.uPlanetNormalStrength = { value: 3 };
    shader.uniforms.uPlanetNormalAvailable = { value: 0 };
    shader.uniforms.uPlanetSpin = { value: 0 };
    // 0 = ring fully drawn, 1 = fully faded. Set from the eye's altitude.
    shader.uniforms.uRingFade = { value: 0 };
    shader.uniforms.uPlanetCenter = {
      value: new THREE.Vector3(0, -Math.max(planetRadius, 0), 0),
    };
    shader.uniforms.uPlanetRadius = { value: planetRadius };
    shader.uniforms.uPlanetEnabled = { value: onPlanet ? 1.0 : 0.0 };
    // Arc radius around the pole where the coarse globe is hidden. The fine
    // transition ring (EnvironmentRenderer) covers this cut; planet view sets
    // the radius to zero so the full globe is drawn there.
    shader.uniforms.uFarReliefCutRadius = { value: 0 };
    // Radians per pixel for this camera height; updated each frame from the real
    // drawing buffer. The soil shader uses it for an LOD-independent footprint.
    shader.uniforms.uPixelAngle = { value: 0.0015 };
    const atmoParams =
      (material.userData.atmosphereParams as AtmosphereParams | undefined) ?? DEFAULT_ATMOSPHERE;
    shader.uniforms.uAtmoExtinction = {
      value: new THREE.Vector3().fromArray(atmoParams.extinction as unknown as number[]),
    };
    shader.uniforms.uAtmoScaleHeight = { value: atmoParams.scaleHeightM };
    shader.uniforms.uAtmoSunPhaseG = { value: atmoParams.sunPhaseG };
    shader.uniforms.uAtmoInScatter = { value: atmoParams.inScatter };
    shader.uniforms.uAtmoHorizonBoost = { value: atmoParams.horizonBoost };

    shader.vertexShader = applySoilVertexShader(shader.vertexShader);
    shader.fragmentShader = applySoilFragmentShader(shader.fragmentShader, {
      prelude: ATMOSPHERE_FRAGMENT_PRELUDE,
      apply: ATMOSPHERE_APPLY,
    });
  };
  material.customProgramCacheKey = () => SOIL_PATCH_MARKER;

  // The cutaway is a property of the surface patch, not every mesh that uses
  // the soil material. A per-vertex flag keeps the planet and outer ring solid
  // without relying on draw order: onBeforeRender cannot safely switch a
  // uniform on a material shared by several meshes, and from below the stale
  // value left the opening covered by dirt.
  const setSurfaceCut = (target: THREE.Mesh, enabled: boolean): void => {
    const count = target.geometry.getAttribute('position')?.count ?? 0;
    const values = new Float32Array(count);
    if (enabled) values.fill(1);
    target.geometry.setAttribute('aSurfaceCut', new THREE.BufferAttribute(values, 1));
    // Only the coarse globe carries the far-relief cut. Every other soil mesh
    // says zero so the shader never mistakes the play disc for the globe.
    target.geometry.setAttribute(
      'aFarRelief',
      new THREE.BufferAttribute(new Float32Array(count), 1),
    );
  };

  let mesh: THREE.Mesh | null = null;
  const terrainMeshes: THREE.Mesh[] = [];
  if (showGround) {
    if (onPlanet) {
      mesh = createPlanetBody(planetRadius, material);
      // The body is cut as well. It is the same ground at its coarsest, and
      // where the relief dips below the mean sphere this smooth shell stands
      // *above* the detail patch - so an uncut body filled every Root Sight
      // opening with a bare brown disc and the cavity walls never appeared.
      // Measured 2026-11-16: `aSurfaceCut` was 1 on `planet-terrain-detail` and
      // 0 here, the hole showed this sphere, and a camera under the soil - which
      // hides the body outright - saw the cavity normally. The cut is a
      // per-fragment position test, so cutting the body costs only the aperture
      // inside it. Every soil patch is cut for the same reason.
      setSurfaceCut(mesh, true);
      // One fixed disc for the whole playable radius, and one static globe
      // behind it. No patches and no camera-selected resolution: the disc is
      // built once at 2 m cells, its rim drops four metres into the globe, and
      // the only edge is buried under the player's own ground.
      if (config.terrainAmplitudeM > 0) {
        const disk = createPlayDisk({
          radiusM: planetRadius,
          field: getTerrainParams(),
          material,
          playRadiusM: Math.max(20, config.terrainRadius),
        });
        mesh.add(disk);
        setSurfaceCut(disk, true);
        terrainMeshes.push(disk);
        // The soil has thickness. The patch is a sheet: without walls and an
        // underside, opening the ground revealed the back of that sheet and the
        // empty space behind it. The slab lines the patch with the depth the
        // config already claimed the soil had, and takes the same aperture cut,
        // so the cut faces are earth and not a place the sky shows through.
        // The body has to be at least as deep as the cavity that will be cut
        // into it. It was the configured topsoil depth, 1.6 m - and the pit is
        // 1.9 mouth radii deep, so a 1.24 m mouth is a 2.4 m pit whose floor hung
        // out of the bottom of the world. The underside had to be perforated to
        // let the pit through, and an eye below the body saw the pit's own shell
        // from outside with the sky behind it: that is the "cave walls" the
        // underground view showed. The widest cut the config allows sets the
        // thickness, so the body already contains the pit at any aperture.
        const widestMouthM = Math.max(
          soilUniforms.uRootSightRadius.value,
          soilUniforms.uRootSightApertureRadius.value,
        );
        //
        // The body is twenty metres thick, not the 1.6 m topsoil layer: the
        // camera flies free under the surface, and an eye below the underside is
        // under the planet, where the shader has no earth left to be inside of.
        // Twenty covers the deepest burrow the config allows (12 m) and the
        // headroom under it, so every depth the game can put the eye at stays
        // inside the body. `getSoilBodyDepthM` clamps the burrow to this.
        const bodyDepthM = Math.max(
          config.soilDepthM,
          cavityDepthM(widestMouthM) + 0.6,
          SOIL_BODY_MIN_DEPTH_M,
        );
        // The body spans what the play disc spans, not the fine patch's square.
        // It was `min(180, patchRadiusM * 2)`, a 176 m square sitting at the
        // world's centre: every eye past its rim was standing outside the earth,
        // so a metre under the surface it saw the sky dome's dark inside with the
        // slab's distant wall as a brown band across the bottom of the frame -
        // exactly the band a camera underground kept reporting. The play disc is
        // the ground the player can reach, and its rim is already buried in the
        // globe, so the earth has to reach it minus the same inset.
        const bodyRadiusM = Math.max(20, config.terrainRadius) - SOIL_SLAB_INSET_M;
        const bodyExtentM = bodyRadiusM * 2;
        const slab = createSoilSlab({
          radius: planetRadius,
          field: getTerrainParams(),
          material,
          // Three-metre cells around the wall: the body has to read as earth seen
          // from inside it and in cross-section at the rim, and its walls are what
          // a buried eye looks at. The fine surface keeps its own two-metre disc.
          segments: Math.max(64, Math.min(2048, Math.round((Math.PI * 2 * bodyRadiusM) / 3))),
          // A centimetre under the surface: at the seam, a wall's top edge is a cut
          // through the strata. See SOIL_SLAB_INSET_M.
          extentM: bodyExtentM,
          // Round, because the ground it fills is the play disc: a square body of
          // this width would stand its corners 250 m outside the ground's rim.
          discRadiusM: bodyRadiusM,
          skinM: TERRAIN_SKIN_M - SOIL_SLAB_SINK_M,
          depthM: Math.max(0.2, bodyDepthM),
          // No hole: the underside now sits below the deepest floor the bowl can
          // reach, so the sheet no longer crosses the cavity. The option stays
          // because it is how the old body is reproduced for comparison.
          holeRadiusM: 0,
        });
        slab.userData.bodyDepthM = Math.max(0.2, bodyDepthM);
        mesh.add(slab);
        setSurfaceCut(slab, true);
        // Deliberately NOT in `terrainMeshes`: that list becomes the physics
        // trimesh. The slab is the earth's own body - walls and an underside -
        // and colliding it would seal the ground into a closed box, so everything
        // under the surface would be inside a solid and "is this root in soil"
        // would stop meaning anything. Physics keeps the surface patches.
      }
    } else {
      mesh = new THREE.Mesh(geometry as THREE.BufferGeometry, material);
      setSurfaceCut(mesh, true);
    }
    // Only the fallback plane has to be laid down from its default XY
    // orientation; the planet body is already built around its own centre.
    if (!onPlanet) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0;
      terrainMeshes.push(mesh);
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  return { mesh, material, terrainMeshes };
}
