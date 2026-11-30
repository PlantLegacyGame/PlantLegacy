/**
 * The soil as a slab, not a sheet.
 *
 * The ground was a displaced plane. It had no underside and no sides, so any eye
 * that saw it edge-on - a burrowed Root Sight eye, a low camera at the pit's lip,
 * the cut itself - was looking at the back of a single-sided surface with empty
 * space behind it. That is why the world could be cut open and reveal nothing:
 * there was nothing there to reveal.
 *
 * This builds the thickness the surface never had: a wall around the patch and an
 * underside beneath it, both hung off exactly the same height function the patch
 * uses, so the slab and its top cannot disagree at the shared edge. It is not a
 * decorator on the soil shader - it is geometry with an inside.
 */

import type { TerrainFieldParams } from '@plant-legacy/shared/world';
import * as THREE from 'three';
import { patchLocalSurfaceY } from './planetSurface.ts';

export interface SoilSlabOptions {
  radius: number;
  field: TerrainFieldParams;
  material: THREE.Material;
  /** Vertices along each edge of the square. */
  segments: number;
  /** Full width of the square, matching the terrain patch it lines. */
  extentM: number;
  /** The same lift the patch is raised by, so the top edge meets it. */
  skinM: number;
  /** How thick the earth is, in metres. */
  depthM: number;
  /**
   * Build the body as a disc of this radius instead of a square of `extentM`.
   *
   * The ground the player can reach is the play disc, and its rim is a circle. A
   * square body of the same width would put its corners a quarter of the world
   * outside that circle, where its walls stand up beside the rim in open air. The
   * disc body's wall follows the rim instead, all the way round.
   */
  discRadiusM?: number;
  /**
   * Radius of a hole in the underside, in metres.
   *
   * The earth's bottom is a sheet, and Root Sight cuts a bowl out of the earth
   * above it. A sheet that spans the cavity crosses it: from inside the pit the
   * underside is a second floor, and from under it a flat ceiling across the
   * hole. The cavity is a void in the body, so the body's underside is absent
   * where the void is.
   */
  holeRadiusM?: number;
}

/**
 * Perimeter walls plus an underside under a square terrain patch.
 *
 * Winding: the top ring runs counter-clockwise seen from above, so the wall quads
 * face outwards and the underside faces down. Both use the terrain material, so
 * the strata shading, the aperture cut and the light all apply to the cut faces
 * exactly as they do to the surface.
 */
export function createSoilSlab(options: SoilSlabOptions): THREE.Mesh {
  const half = Math.max(1, options.extentM) / 2;
  const steps = Math.max(8, Math.round(options.segments));
  const depth = Math.max(0.05, options.depthM);

  // The same patch-local metres the patch above it stores, and the same placement:
  // a slab written at the planet's radius instead would sit a planet away from the
  // surface it is supposed to line, and every vertex would quantise at the radius.
  const topY = (x: number, z: number): number =>
    patchLocalSurfaceY(options.radius, x, z, options.field, options.skinM);

  const discRadius = Math.max(0, options.discRadiusM ?? 0);

  // One closed loop for the wall's top edge, counter-clockwise from above: the
  // square's perimeter, or the rim of the disc when the body is round.
  const loop: { x: number; z: number }[] = [];
  if (discRadius > 0) {
    const around = Math.max(64, steps);
    for (let i = 0; i < around; i += 1) {
      const angle = (Math.PI * 2 * i) / around;
      loop.push({ x: Math.cos(angle) * discRadius, z: Math.sin(angle) * discRadius });
    }
  } else {
    for (let i = 0; i < steps; i += 1) loop.push({ x: -half + (2 * half * i) / steps, z: -half });
    for (let i = 0; i < steps; i += 1) loop.push({ x: half, z: -half + (2 * half * i) / steps });
    for (let i = 0; i < steps; i += 1) loop.push({ x: half - (2 * half * i) / steps, z: half });
    for (let i = 0; i < steps; i += 1) loop.push({ x: -half, z: half - (2 * half * i) / steps });
  }

  const count = loop.length;
  const positions: number[] = [];
  const indices: number[] = [];

  // Wall: top ring then bottom ring, so a quad's four corners are
  // (top i, top i+1, bottom i, bottom i+1).
  for (const point of loop) {
    positions.push(point.x, topY(point.x, point.z), point.z);
  }
  for (const point of loop) {
    positions.push(point.x, topY(point.x, point.z) - depth, point.z);
  }
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % count;
    const topA = i;
    const topB = next;
    const bottomA = count + i;
    const bottomB = count + next;
    indices.push(topA, bottomA, topB, topB, bottomA, bottomB);
  }

  // Underside: coarser than the wall, because it is only ever seen from inside
  // the earth where there is no detail to lose.
  const holeRadius = Math.max(0, options.holeRadiusM ?? 0);
  if (discRadius > 0) {
    // A polar floor under the disc: a centre vertex, then rings out to the rim,
    // wound to face down like the square's. No hole: a round body has no corners
    // poking past the ground and the cavity is cut out of the soil shader.
    const rings = Math.max(4, Math.round(discRadius / 12));
    const around = Math.max(64, Math.round((Math.PI * 2 * discRadius) / 12));
    const centre = positions.length / 3;
    positions.push(0, topY(0, 0) - depth, 0);
    const firstRing = positions.length / 3;
    for (let ring = 1; ring <= rings; ring += 1) {
      const radius = (discRadius * ring) / rings;
      for (let k = 0; k < around; k += 1) {
        const angle = (Math.PI * 2 * k) / around;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        positions.push(x, topY(x, z) - depth, z);
      }
    }
    // Fan the innermost ring onto the centre.
    for (let k = 0; k < around; k += 1) {
      const a = firstRing + k;
      const b = firstRing + ((k + 1) % around);
      indices.push(centre, a, b);
    }
    // Then quad rings outward, each facing down.
    for (let ring = 0; ring < rings - 1; ring += 1) {
      const inner = firstRing + ring * around;
      const outer = inner + around;
      for (let k = 0; k < around; k += 1) {
        const next = (k + 1) % around;
        const a = inner + k;
        const b = inner + next;
        const c = outer + k;
        const d = outer + next;
        indices.push(a, c, b, b, c, d);
      }
    }
    return finishMesh(options, positions, indices, holeRadius);
  }
  const underSteps = Math.max(4, Math.round(steps / 4));
  const base = positions.length / 3;
  for (let iz = 0; iz <= underSteps; iz += 1) {
    for (let ix = 0; ix <= underSteps; ix += 1) {
      const x = -half + (2 * half * ix) / underSteps;
      const z = -half + (2 * half * iz) / underSteps;
      positions.push(x, topY(x, z) - depth, z);
    }
  }
  const row = underSteps + 1;
  for (let iz = 0; iz < underSteps; iz += 1) {
    for (let ix = 0; ix < underSteps; ix += 1) {
      const a = base + iz * row + ix;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      // Leave the cavity out of the earth's bottom. Any corner inside the void
      // is enough to drop the quad: a quad that merely straddles the bowl's
      // mouth would still be a strip of ceiling across the hole.
      if (holeRadius > 0) {
        let inHole = false;
        for (const index of [a, b, c, d]) {
          const vx = positions[index * 3] ?? 0;
          const vz = positions[index * 3 + 2] ?? 0;
          if (Math.hypot(vx, vz) < holeRadius) {
            inHole = true;
            break;
          }
        }
        if (inHole) continue;
      }
      // Wound to face down: seen from inside the earth, the slab's underside is
      // the ceiling of the space the roots live in.
      indices.push(a, b, c, b, d, c);
    }
  }

  return finishMesh(options, positions, indices, holeRadius);
}

function finishMesh(
  options: SoilSlabOptions,
  positions: number[],
  indices: number[],
  holeRadius: number,
): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // How this body was built, on the geometry itself. A dev probe rebuilds it
  // (with, or with no, cavity hole) at exactly these numbers instead of
  // re-deriving radius, extent, depth and segments and drifting from the ground.
  geometry.userData.slabOptions = { ...options, holeRadiusM: holeRadius };

  const mesh = new THREE.Mesh(geometry, options.material);
  mesh.name = 'planet-soil-slab';
  mesh.position.y = options.radius;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}
