/**
 * Draws one streamed crust chunk.
 *
 * The field, the mesher and the beds are the shared package's; this turns the
 * arrays into a `BufferGeometry` and paints them with the soil palette's beds.
 * The material is shared across chunks - they are one body cut into pieces, not
 * separate objects, and a clone per chunk would compile the same shader once
 * per chunk.
 */
import type { CrustChunkMesh } from '@plant-legacy/shared/world';
import * as THREE from 'three';

/** A chunk entering or leaving the streamed set, for the physics side. */
export type CrustChunkEvent =
  | { type: 'add'; key: string; chunk: CrustChunkMesh }
  | { type: 'remove'; key: string };

export type CrustChunkListener = (event: CrustChunkEvent) => void;

/** Build a chunk's drawable object with the body's shared material. */
export function createCrustChunkObject(
  chunk: CrustChunkMesh,
  soil: THREE.Color,
  material: THREE.Material,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(chunk.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(chunk.normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(chunk.indices, 1));

  // Same bed ramp as the arch: packed darker at the base, lighter at the top,
  // with grain deterministic in world position.
  const base = soil.clone().multiplyScalar(0.82);
  const light = soil.clone().multiplyScalar(1.14);
  const colours = new Float32Array(chunk.vertices * 3);
  const shade = new THREE.Color();
  for (let v = 0; v < chunk.vertices; v += 1) {
    const bed = 0.5 - 0.5 * Math.cos((chunk.strata[v] as number) * Math.PI * 2);
    shade.copy(base).lerp(light, bed);
    const x = chunk.positions[v * 3] as number;
    const y = chunk.positions[v * 3 + 1] as number;
    const z = chunk.positions[v * 3 + 2] as number;
    const grain = 0.93 + 0.14 * Math.abs(Math.sin(x * 12.9898 + y * 78.233 + z * 37.719));
    colours[v * 3] = shade.r * grain;
    colours[v * 3 + 1] = shade.g * grain;
    colours[v * 3 + 2] = shade.b * grain;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));

  // The soil shader's cut contract, as the block and the ground carry it.
  geometry.setAttribute(
    'aSurfaceCut',
    new THREE.BufferAttribute(new Float32Array(chunk.vertices).fill(1), 1),
  );
  geometry.setAttribute('aSkirt', new THREE.BufferAttribute(new Float32Array(chunk.vertices), 1));
  geometry.setAttribute(
    'aSkirtTop',
    new THREE.BufferAttribute(new Float32Array(chunk.positions), 3),
  );
  geometry.computeBoundingSphere();

  const object = new THREE.Mesh(geometry, material);
  object.name = 'crust-chunk';
  object.castShadow = true;
  object.receiveShadow = true;
  return object;
}
