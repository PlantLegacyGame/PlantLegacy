/**
 * The seamless far surface.
 *
 * The chunk quadtree exists to spend triangles under the eye, and its price is
 * a ring of LOD boundaries. At ten kilometres those boundaries are already a
 * few pixels of dark skirt; no amount of matching normals removes a wall that
 * is physically below the fine patch's edge. Above the range where the authored
 * play area still needs its own meshes, the honest far LOD is one mesh: an
 * icosphere has no cube-face edges and no poles, so there is nowhere for a seam
 * to be. It reads the same `planetSurfaceReliefAt` function as the chunks, so
 * its silhouette is the same surface, only sampled more coarsely.
 */
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Three's icosphere detail is a *linear* subdivision, not 4^detail: detail 96
 * is 20 x 97^2 = 188,180 faces, about a kilometre per triangle on a 100 km
 * body. Detail 6 was only 980 faces - six-kilometre blobs, not a surface.
 *
 * 64 (84,500 faces, 1.5 km per triangle) was what the ground under a
 * kilometre-high eye was made of: a few flat facets carrying the whole near
 * field, with the soil shader's metre-scale structure faded out past 90 m and
 * nothing left but the kilometre-scale provinces to shade them. Measured in the
 * client (2026-11-28): 64 builds in 322 ms, 96 in 460 ms, so the finer globe
 * costs 138 ms once, at world construction, and 52k more vertices. **128 is what
 * ships** (`FAR_RELIEF_DETAIL` below): 332,820 faces, roughly another 300 ms of
 * start-up over 96, for a third less facet again. That is the trade this build
 * makes; if a start-up stutter ever matters more than facets, the detail is the
 * one lever and nothing else in the far field has to change.
 */
export const FAR_RELIEF_DETAIL = 128;

export interface FarReliefOptions {
  radiusM: number;
  material: THREE.Material;
  /** Metres of relief above the body at a direction. */
  reliefAt: (direction: THREE.Vector3) => number;
  detail?: number;
}

export function createFarReliefMesh(options: FarReliefOptions): THREE.Mesh {
  const radius = Math.max(1, options.radiusM);
  // The geometry starts as a unit icosphere. Welding its copied vertices gives
  // one smooth normal per direction instead of one normal per triangle, which
  // is what keeps the coarse far surface from reading as facets.
  const unit = new THREE.IcosahedronGeometry(1, options.detail ?? FAR_RELIEF_DETAIL);
  const geometry = mergeVertices(unit);
  unit.dispose();

  const position = geometry.getAttribute('position');
  const direction = new THREE.Vector3();
  // The far field shares the soil material, so it must speak the same cut
  // language as every other earth surface: without this attribute the shader
  // reads zero and a Root Sight opening under a high eye is covered by the
  // coarse sphere.
  geometry.setAttribute(
    'aSurfaceCut',
    new THREE.BufferAttribute(new Float32Array(position.count).fill(1), 1),
  );
  // This is the only surface that must clear the play disc's neighbourhood: a
  // 1.5 km triangle can bridge the whole detailed cap and appear as a ceiling.
  // The transition ring fills that neighbourhood, so the shader can cut this
  // mesh out under the ring without leaving a hole in the surface.
  geometry.setAttribute(
    'aFarRelief',
    new THREE.BufferAttribute(new Float32Array(position.count).fill(1), 1),
  );
  for (let i = 0; i < position.count; i += 1) {
    direction.fromBufferAttribute(position, i).normalize();
    const height = radius + options.reliefAt(direction);
    position.setXYZ(i, direction.x * height, direction.y * height, direction.z * height);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const mesh = new THREE.Mesh(geometry, options.material);
  // Same placement convention as the relief levels: geometry is centred on the
  // body's centre, the mesh is sunk by one radius to put the pole at y = 0.
  mesh.position.y = -radius;
  mesh.name = 'planet-far-relief';
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}
