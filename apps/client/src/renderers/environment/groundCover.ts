/**
 * The instanced ground-cover layer around the player.
 *
 * It is a single opaque draw: two crossed tapered quads per blade, a world-grid
 * placement from `groundCoverPlacement.ts`, and a vertex-shader wind. Nothing
 * here is a collider, a resource, or a server object. The layer only draws, and
 * it is built inside the active quality tier's instance budget.
 */
import * as THREE from 'three';
import type { RenderConfig } from '../../config/clientConfig.js';
import { worldColour } from '../worldPalette.ts';
import { type GroundCoverPlacementOptions, placeGroundCover } from './groundCoverPlacement.ts';

export interface GroundCoverState {
  visible: boolean;
  cavityOpen: boolean;
  cavityCenterX: number;
  cavityCenterZ: number;
  cavityRadiusM: number;
}

export interface GroundCoverPlacement {
  groundYAt(x: number, z: number): number;
  slopeAt(x: number, z: number): number;
  waterDepthAt(x: number, z: number): number;
  seaSurfaceYAt?(x: number, z: number): number | null;
}

export interface GroundCoverLayer {
  mesh: THREE.InstancedMesh;
  update(dt: number, centerX: number, centerZ: number, state: GroundCoverState): void;
  setDensity(density: number): void;
  setPlacement(placement: GroundCoverPlacement): void;
  dispose(): void;
  /** Blades currently drawn; 0 when the tier or config disables them. */
  readonly instanceCount: number;
}

const COVER_PROGRAM_KEY = 'pl-ground-cover-v1';

/** Two crossed, tapered quads. Height is 1; the instance matrix scales it. */
function createBladeGeometry(widthRatio: number, maxInstances: number): THREE.BufferGeometry {
  const half = Math.max(0.005, widthRatio) * 0.5;
  const top = half * 0.16;
  const positions = new Float32Array([
    -half,
    0,
    0,
    half,
    0,
    0,
    top,
    1,
    0,
    -top,
    1,
    0,
    0,
    0,
    -half,
    0,
    0,
    half,
    0,
    1,
    top,
    0,
    1,
    -top,
  ]);
  const normals = new Float32Array([
    0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
  ]);
  const indices = new Uint16Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  // `instanceColor` alone is a vertex-stage colour in this three version; the
  // fragment stage only reads `vColor` under USE_COLOR. A white per-vertex colour
  // turns that path on without changing the instance tint.
  geometry.setAttribute(
    'color',
    new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 3).fill(1), 3),
  );
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute(
    'aPhase',
    new THREE.InstancedBufferAttribute(new Float32Array(maxInstances), 1),
  );
  return geometry;
}

export function createGroundCover(
  scene: THREE.Scene,
  config: RenderConfig,
  show = true,
): GroundCoverLayer {
  const maxInstances = Math.max(0, Math.floor(config.groundCoverMaxInstances));
  const enabled = show && config.groundCoverEnabled && maxInstances > 0;
  const geometry = createBladeGeometry(config.groundCoverWidthRatio, maxInstances);
  const shade = worldColour('leaf_shade');
  const lit = worldColour('leaf_lit');
  const tintScratch = new THREE.Color();

  const uniforms = {
    uCoverTime: { value: 0 },
    uCoverWindStrength: { value: config.groundCoverWindStrength },
    uCoverWindSpeed: { value: config.groundCoverWindSpeed },
    uCoverFadeStart: { value: config.groundCoverRadiusM * config.groundCoverFadeStart },
    uCoverFadeEnd: { value: config.groundCoverRadiusM },
  };

  const material = new THREE.MeshLambertMaterial({
    // White so the per-instance palette tint is the blade's only colour.
    color: new THREE.Color(1, 1, 1),
    side: THREE.DoubleSide,
    // Opaque, not an alpha-tested card: the silhouette is geometry, so the
    // layer writes depth like the ground and never sorts against the water.
    vertexColors: true,
    transparent: false,
    depthWrite: true,
    fog: false,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPhase;
        uniform float uCoverTime;
        uniform float uCoverWindStrength;
        uniform float uCoverWindSpeed;
        uniform float uCoverFadeStart;
        uniform float uCoverFadeEnd;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 coverOrigin = instanceMatrix[3].xyz;
        float coverDistance = distance(cameraPosition, coverOrigin);
        float coverFade = 1.0 - smoothstep(uCoverFadeStart, uCoverFadeEnd, coverDistance);
        float coverGust =
          sin(uCoverTime * uCoverWindSpeed + aPhase + coverOrigin.x * 0.31 + coverOrigin.z * 0.23);
        transformed.x += coverGust * uCoverWindStrength * transformed.y;
        transformed.z += coverGust * uCoverWindStrength * 0.55 * transformed.y;
        transformed *= coverFade;`,
      );
  };
  material.customProgramCacheKey = () => COVER_PROGRAM_KEY;

  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, maxInstances));
  mesh.name = 'ground-cover';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  if (enabled) scene.add(mesh);

  let density = 1;
  let placement: GroundCoverPlacement | null = null;
  let lastBuildX = Number.NaN;
  let lastBuildZ = Number.NaN;
  let lastBuildCavity = '';
  let sinceRefresh = 0;
  let dirty = true;
  let visible = false;
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();

  const rebuild = (centerX: number, centerZ: number, state: GroundCoverState): void => {
    if (!enabled || !placement) {
      mesh.count = 0;
      return;
    }
    const placementOptions: GroundCoverPlacementOptions = {
      maxInstances,
      density,
      radiusM: config.groundCoverRadiusM,
      cellSizeM: config.groundCoverCellM,
      heightM: config.groundCoverHeightM,
      heightVariation: config.groundCoverHeightVariation,
      slopeLimitRad: config.groundCoverSlopeLimitRad,
      waterMarginM: config.groundCoverWaterMarginM,
      centerX,
      centerZ,
      groundYAt: placement.groundYAt,
      slopeAt: placement.slopeAt,
      waterDepthAt: placement.waterDepthAt,
      seaSurfaceYAt: placement.seaSurfaceYAt,
      cavityOpen: state.cavityOpen,
      cavityCenterX: state.cavityCenterX,
      cavityCenterZ: state.cavityCenterZ,
      cavityRadiusM: state.cavityRadiusM,
    };
    const spots = placeGroundCover(placementOptions);
    mesh.count = spots.length;
    const phases = geometry.getAttribute('aPhase') as THREE.InstancedBufferAttribute;
    for (let i = 0; i < spots.length; i += 1) {
      const spot = spots[i];
      if (!spot) continue;
      position.set(spot.x, spot.y, spot.z);
      scale.set(spot.heightM, spot.heightM, spot.heightM);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
      tintScratch.copy(shade).lerp(lit, spot.tint);
      mesh.setColorAt(i, tintScratch);
      phases.setX(i, spot.phase);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    phases.needsUpdate = true;
    lastBuildX = centerX;
    lastBuildZ = centerZ;
    lastBuildCavity = `${state.cavityOpen ? 1 : 0}:${state.cavityCenterX.toFixed(2)}:${state.cavityCenterZ.toFixed(2)}:${state.cavityRadiusM.toFixed(2)}`;
    sinceRefresh = 0;
    dirty = false;
  };

  return {
    mesh,
    get instanceCount() {
      return mesh.count;
    },
    setDensity(next: number) {
      const clamped = Math.max(0, Math.min(1, next));
      if (Math.abs(clamped - density) < 1e-4) return;
      density = clamped;
      dirty = true;
    },
    setPlacement(next: GroundCoverPlacement) {
      placement = next;
      dirty = true;
    },
    update(dt: number, centerX: number, centerZ: number, state: GroundCoverState) {
      uniforms.uCoverTime.value += Math.max(0, dt);
      visible = state.visible && enabled;
      if (!visible) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      sinceRefresh += Math.max(0, dt);
      const cavityKey = `${state.cavityOpen ? 1 : 0}:${state.cavityCenterX.toFixed(2)}:${state.cavityCenterZ.toFixed(2)}:${state.cavityRadiusM.toFixed(2)}`;
      const moved =
        !Number.isFinite(lastBuildX) ||
        Math.hypot(centerX - lastBuildX, centerZ - lastBuildZ) > config.groundCoverRebuildM;
      if (
        dirty ||
        moved ||
        cavityKey !== lastBuildCavity ||
        sinceRefresh >= config.groundCoverRefreshS
      ) {
        rebuild(centerX, centerZ, state);
      }
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
