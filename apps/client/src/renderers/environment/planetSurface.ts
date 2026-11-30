/**
 * Planet surface math (world-as-a-planet).
 *
 * The world is the surface of a sphere. Stage 1 keeps the simulation's 2D
 * coordinates (x, z) and treats them as metres measured across the surface from
 * the pole, so every renderer only has to drop a position onto the sphere.
 *
 * Relief now comes from the shared `@plant-legacy/shared/world` terrain field:
 * the server validates growth against the same function, so the ground the
 * client draws is the ground the simulation believes in. Only the planet's
 * curvature is added here.
 */
import {
  type TerrainFieldParams,
  terrainHeightAt,
  terrainMaterialAt,
  terrainNormalAt,
  terrainValueNoise,
} from '@plant-legacy/shared/world';
import * as THREE from 'three';

/**
 * How far below the tangent plane at the pole a point sits, in metres.
 *
 * `radius` is the planet's radius; `x`/`z` are metres from the pole. A point
 * past the horizon is clamped to the full radius rather than producing NaN.
 */
export function planetSurfaceDrop(radius: number, x: number, z: number): number {
  if (!Number.isFinite(radius) || radius <= 0) return 0;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 0;
  const r2 = x * x + z * z;
  if (r2 >= radius * radius) return radius;
  return radius - Math.sqrt(radius * radius - r2);
}

/**
 * "Up" on the planet at (x, z): the outward surface normal. Anything standing
 * on the surface is oriented against this rather than world +Y.
 */
export function planetUp(radius: number, x: number, z: number): THREE.Vector3 {
  return planetSurfaceFrame(radius, x, z).normal;
}

/**
 * Up at (x, z), with world up as the flat world's answer.
 *
 * `planetUp` needs a radius to curve around; at radius 0 the ground is a plane
 * and its up is world +Y. The growth aim's starting normal and the ring frame it
 * has to agree with both decide between those two every frame, so the fallback
 * lives here once instead of in each of them.
 */
export function surfaceUpAt(radius: number, x: number, z: number): THREE.Vector3 {
  return Number.isFinite(radius) && radius > 0
    ? planetUp(radius, x, z)
    : new THREE.Vector3(0, 1, 0);
}

/** Gravity at (x, z): straight down toward the planet's centre. */
export function planetGravity(radius: number, x: number, z: number): THREE.Vector3 {
  return planetUp(radius, x, z).multiplyScalar(-1);
}

/** Surface height at (x, z), with the pole at y = 0. */
export function planetSurfaceY(radius: number, x: number, z: number): number {
  const drop = planetSurfaceDrop(radius, x, z);
  // Avoid -0 at the pole: it compares unequal to 0 under Object.is.
  return drop === 0 ? 0 : -drop;
}

/**
 * The point `altitude` metres above the surface at (x, z), and the outward
 * normal there (which is also "up" for anything standing on the planet).
 */
export function planetSurfaceFrame(
  radius: number,
  x: number,
  z: number,
  altitude = 0,
): { point: THREE.Vector3; normal: THREE.Vector3 } {
  const centreY = -radius;
  const y = planetSurfaceY(radius, x, z);
  const normal = new THREE.Vector3(x, y - centreY, z);
  if (normal.lengthSq() === 0) normal.set(0, 1, 0);
  else normal.normalize();
  const point = new THREE.Vector3(x, y, z).addScaledVector(normal, altitude);
  return { point, normal };
}

/** Lift that keeps a patch above the sphere it covers, avoiding z-fighting. */
export const TERRAIN_SKIN_M = 0.02;

/**
 * How far the coarse ring sits below the fine patch at their shared edge, in
 * metres.
 *
 * A seam is a boundary two meshes share. The old patches sampled independent
 * grids and then tried to hide the millimetre gap between their edges with an
 * overlap. That is a coverage trick, not a closed surface: it works only while
 * the upper sheet covers the lower one. The fixed-radius rings now share their
 * boundary vertices with the sheet inside them and are triangulated from that
 * exact loop outward. Both sides evaluate the same height at the same point, so
 * the edge is one line, not two nearly equal lines. No sheet passes under
 * another and no sink or skirt is needed at a fixed seam.
 */
export const TERRAIN_EDGE_SEGMENTS = 256;

/**
 * How far the soil slab's walls stand inside the fine patch's edge, in metres.
 *
 * The slab used to be built to exactly the patch's own square, so its walls rose
 * to the terrain surface *at the level of detail seam*. The old rings sampled a
 * different grid, so wherever the ring interpolated a little above the patch a
 * vertical slice of the wall showed above the ground - and a wall is a century of
 * strata, so the seam read as a knife cut through sideways layers (play-test
 * 2026-11-26). Four metres in, the wall's top edge is under flat-ish interior
 * ground, on the wrong side of the seam, where nothing can peek over it.
 */
export const SOIL_SLAB_INSET_M = 4;

/**
 * How far the slab's top edge sits under the visible surface, in metres.
 *
 * Its walls have to meet the ground, but a top edge that is level with it pokes
 * through wherever a wall segment spans a dip in the surface. A centimetre of
 * sink keeps the joint buried and is far too small to see from inside the earth.
 */
export const SOIL_SLAB_SINK_M = 0.01;

/**
 * The detailed ground is one fixed mesh over the playable disc.
 *
 * The old square sheets were selected by the camera: four representations of
 * the same field, each with its own edge. This disc is the whole play area at
 * one resolution, built once, with the same height function the server samples.
 * Two metres per cell at 620 m is about 600k vertices - large, but it is one
 * draw, one geometry and no LOD boundary anywhere inside the world.
 */
/** The walkable disc's radius; the ground beyond it is the transition ring. */
export const PLAY_DISK_RADIUS_M = 620;

/** The transition ring's outer radius, where it hands over to the globe. */
export const HORIZON_RING_OUTER_M = 20_000;

export const PLAY_DISK_CELL_M = 2;
/** Slack on a ground mesh's bounding sphere so terrain edits never rescan it. */
const TERRAIN_EDIT_BOUNDS_MARGIN_M = 64;

export interface PlayDiskOptions {
  radiusM: number;
  field: TerrainFieldParams;
  material: THREE.Material;
  playRadiusM?: number;
  cellSizeM?: number;
  skinM?: number;
  /**
   * Metres the surface has been lowered at a pole-local point. The base field is
   * the ground before anything was done to it; terrain edits (craters first) are
   * subtracted here, so the disc is the server's soil rather than a snapshot.
   */
  heightOffsetAt?: (x: number, z: number) => number;
}

/**
 * One circular ground mesh covering the playable radius, with a buried rim
 * wall so the seam against the static globe is never a visible edge.
 *
 * The rim wall is part of the same geometry: one BufferGeometry and one draw,
 * not a skirt mesh to manage. Its top ring is the disc's own edge vertex for
 * vertex, so there is no gap between the surface and the wall.
 */
export function createPlayDisk(options: PlayDiskOptions): THREE.Mesh {
  const radius = Math.max(1, options.radiusM);
  const outer = Math.max(8, options.playRadiusM ?? PLAY_DISK_RADIUS_M);
  const cell = Math.max(1, options.cellSizeM ?? PLAY_DISK_CELL_M);
  const rings = Math.max(8, Math.ceil(outer / cell));
  const segments = Math.max(64, Math.ceil((Math.PI * 2 * outer) / cell));
  const skinM = options.skinM ?? TERRAIN_SKIN_M;
  const heightAt = (x: number, z: number): number =>
    patchLocalSurfaceY(radius, x, z, options.field, skinM) - (options.heightOffsetAt?.(x, z) ?? 0);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const step = 0.5;
  const pushNormal = (x: number, z: number): void => {
    const dx = heightAt(x - step, z) - heightAt(x + step, z);
    const dz = heightAt(x, z - step) - heightAt(x, z + step);
    const length = Math.hypot(dx, 2 * step, dz) || 1;
    normals.push(dx / length, (2 * step) / length, dz / length);
  };

  // Centre, then concentric rings. Every ring has the same segment count, so
  // the triangles have no T-junctions anywhere inside the disc - the seam
  // closure the old square ring worked for is simply not needed.
  const centreHeight = heightAt(0, 0);
  positions.push(0, centreHeight, 0);
  normals.push(0, 1, 0);
  uvs.push(0.5, 0.5);
  for (let ring = 1; ring <= rings; ring += 1) {
    const ringRadius = (outer * ring) / rings;
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      const x = Math.cos(angle) * ringRadius;
      const z = Math.sin(angle) * ringRadius;
      positions.push(x, heightAt(x, z), z);
      pushNormal(x, z);
      uvs.push((x / outer + 1) * 0.5, (z / outer + 1) * 0.5);
    }
  }

  const ringStart = (ring: number): number => 1 + (ring - 1) * segments;
  for (let segment = 0; segment < segments; segment += 1) {
    const next = (segment + 1) % segments;
    indices.push(0, 1 + next, 1 + segment);
  }
  for (let ring = 1; ring < rings; ring += 1) {
    const inner = ringStart(ring);
    const outerRing = ringStart(ring + 1);
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments;
      indices.push(inner + segment, inner + next, outerRing + segment);
      indices.push(inner + next, outerRing + next, outerRing + segment);
    }
  }

  // The rim wall, in the same geometry. The static globe is a polyhedron and
  // sits a few metres inside the exact sphere at this radius; four metres of
  // buried wall covers that and the skin without a second mesh or a visible
  // line at the disc's edge.
  const rimTop = ringStart(rings);
  const bottom = positions.length / 3;
  for (let segment = 0; segment < segments; segment += 1) {
    const topIndex = rimTop + segment;
    const x = positions[topIndex * 3];
    const topY = positions[topIndex * 3 + 1];
    const z = positions[topIndex * 3 + 2];
    positions.push(x, topY - 8, z);
    const length = Math.hypot(x, z) || 1;
    normals.push(x / length, 0, z / length);
    uvs.push(segment / segments, 1);
  }
  for (let segment = 0; segment < segments; segment += 1) {
    const next = (segment + 1) % segments;
    const top = rimTop + segment;
    const topNext = rimTop + next;
    indices.push(top, topNext, bottom + segment);
    indices.push(topNext, bottom + next, bottom + segment);
  }

  // Curvature ambient occlusion, baked from the grid that is already here.
  //
  // A hollow should not get the same sky fill as a crown: the ambient term is
  // the only light that reaches the bottom of a dip, so without this a pit and
  // the flat beside it are lit identically and the terrain reads as a painted
  // surface with a normal map, not as ground with depth. LOWLIGHT bakes this
  // into the alpha of its height pass; here the mesh's own neighbours are
  // enough - no extra field samples, no texture, one float per vertex.
  //
  // Stored as an offset from neutral (0 = no occlusion) so a geometry that
  // does not carry the attribute - the transition rings, the globe - reads 1.0
  // instead of 0.0, which would blacken them.
  const aoOffsets = new Float32Array(positions.length / 3);
  const heightOf = (ring: number, segment: number): number => {
    const r = Math.min(rings, Math.max(1, ring));
    const s = ((segment % segments) + segments) % segments;
    return positions[(1 + (r - 1) * segments + s) * 3 + 1];
  };
  for (let ring = 1; ring <= rings; ring += 1) {
    for (let segment = 0; segment < segments; segment += 1) {
      const index = 1 + (ring - 1) * segments + segment;
      const height = positions[index * 3 + 1];
      const mean =
        (heightOf(ring - 1, segment) +
          heightOf(ring + 1, segment) +
          heightOf(ring, segment - 1) +
          heightOf(ring, segment + 1)) *
        0.25;
      // Two and a half metres of hollow saturates it: the relief is gentle, so
      // a smaller scale would shade every ripple and a larger one nothing.
      const concavity = Math.max(0, (mean - height) / 2.5);
      aoOffsets[index] = -Math.min(0.45, concavity * 0.45);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute(
    'aSurfaceCut',
    new THREE.BufferAttribute(new Float32Array(positions.length / 3).fill(1), 1),
  );
  geometry.setAttribute('aSoilAo', new THREE.BufferAttribute(aoOffsets, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  // Terrain edits only lower the ground. A margin on the base sphere still
  // contains the moved surface, and avoids a 600k-vertex rescan inside one
  // update slice.
  if (geometry.boundingSphere) geometry.boundingSphere.radius += TERRAIN_EDIT_BOUNDS_MARGIN_M;

  const mesh = new THREE.Mesh(geometry, options.material);
  mesh.name = 'planet-play-disk';
  mesh.position.y = radius;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.playRadiusM = outer;
  mesh.userData.playDiskCellM = cell;
  mesh.userData.playDiskRings = rings;
  mesh.userData.playDiskSegments = segments;
  // Enough to move the disc again without the caller keeping a second copy of
  // the options; the material travels on the mesh itself. The base heights and
  // normals are cached so an edit only has to subtract its drop from values that
  // were already computed: rebuilding meant 3M terrain-field samples and a 1.5 s
  // frame.
  mesh.userData.playDiskOptions = {
    radiusM: radius,
    field: options.field,
    playRadiusM: outer,
    cellSizeM: cell,
    skinM,
  } satisfies Omit<PlayDiskOptions, 'material' | 'heightOffsetAt'>;
  const vertexCount = positions.length / 3;
  const baseHeights = new Float32Array(vertexCount);
  for (let i = 0; i < vertexCount; i += 1) baseHeights[i] = positions[i * 3 + 1] as number;
  mesh.userData.playDiskBaseHeights = baseHeights;
  mesh.userData.playDiskBaseNormals = Float32Array.from(normals);
  mesh.userData.playDiskStepM = step;
  mesh.userData.playDiskRingSpacingM = outer / rings;
  return mesh;
}

/**
 * Lower the existing play disc by a new surface offset, in place.
 *
 * The geometry is not regenerated: its base heights and normals are cached on
 * the mesh, so every vertex only subtracts the drop at its own x/z. Land that
 * was not edited keeps exactly the normals and baked AO it had, and the rim
 * wall moves with its own top ring because it shares x/z with it.
 *
 * The cost is one drop lookup per vertex plus four for the sheet normals - tens
 * of milliseconds - against the 1.5 s a full resample cost.
 */
/** A surface edit that can be advanced in frame-sized slices. */
export interface SurfaceUpdateStep {
  /** Advance for at most `budgetMs`; true once the whole surface is written. */
  step(budgetMs?: number): boolean;
}

/** Vertices between two budget checks; small enough that one check is ~1 ms. */
const SURFACE_UPDATE_CHUNK = 1_024;

/**
 * Split the disc's in-place edit into chunks so no single frame takes it all.
 *
 * Heights have to finish before normals (they read their neighbours), and AO
 * reads the finished heights too, so the job runs in three passes. Each pass
 * uploads only the vertex range it just wrote, which keeps the buffer upload off
 * the critical frame as well: a whole-attribute upload of 600k vertices was the
 * other half of the hitch.
 */
export function createPlayDiskSurfaceUpdate(
  disk: THREE.Mesh,
  heightOffsetAt: (x: number, z: number) => number,
): SurfaceUpdateStep | null {
  const userData = disk.userData;
  const baseHeights = userData.playDiskBaseHeights as Float32Array | undefined;
  const baseNormals = userData.playDiskBaseNormals as Float32Array | undefined;
  const rings = userData.playDiskRings as number | undefined;
  const segments = userData.playDiskSegments as number | undefined;
  if (!baseHeights || !baseNormals || !rings || !segments) return null;
  const geometry = disk.geometry;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const soilAo = geometry.getAttribute('aSoilAo') as THREE.BufferAttribute | undefined;
  const step = (userData.playDiskStepM as number | undefined) ?? 0.5;
  const sheetCount = 1 + rings * segments;
  const count = Math.min(position.count, baseHeights.length);
  const drop = new Float32Array(count);
  const spacingM = (userData.playDiskRingSpacingM as number | undefined) ?? 2;
  const heightOf = (ring: number, segment: number): number => {
    const r = Math.min(rings, Math.max(1, ring));
    const s = ((segment % segments) + segments) % segments;
    return position.getY(1 + (r - 1) * segments + s);
  };
  /** Upload only the elements just written, not the whole attribute. */
  const upload = (attribute: THREE.BufferAttribute, start: number, elements: number): void => {
    if (elements <= 0) return;
    attribute.addUpdateRange(start, elements);
    attribute.needsUpdate = true;
  };

  type Phase = 'heights' | 'normals' | 'ao' | 'done';
  let phase: Phase = 'heights';
  let cursor = 0;

  return {
    step(budgetMs = Number.POSITIVE_INFINITY): boolean {
      const started = performance.now();
      const overBudget = (): boolean => performance.now() - started >= budgetMs;
      for (;;) {
        if (phase === 'heights') {
          // Every sheet vertex and every rim-wall vertex moves by its drop.
          const start = cursor;
          while (cursor < count) {
            const d = heightOffsetAt(position.getX(cursor), position.getZ(cursor));
            drop[cursor] = d;
            position.setY(cursor, (baseHeights[cursor] as number) - d);
            cursor += 1;
            if ((cursor - start) % SURFACE_UPDATE_CHUNK === 0 && overBudget()) break;
          }
          upload(position, start * 3, (cursor - start) * 3);
          if (cursor < count) return false;
          phase = 'normals';
          cursor = 1;
          continue;
        }

        if (phase === 'normals') {
          // Only the vertices the edit touched are resampled, from their own
          // ring/segment neighbours. Untouched ground keeps the analytic normal
          // it was drawn with, so nothing outside the rim changes shade.
          const start = cursor;
          const end = Math.min(sheetCount, count);
          while (cursor < end) {
            const i = cursor;
            if (drop[i] !== 0) {
              const ring = Math.floor((i - 1) / segments) + 1;
              const segment = (i - 1) % segments;
              const slopeX = (heightOf(ring, segment - 1) - heightOf(ring, segment + 1)) / spacingM;
              const slopeZ = (heightOf(ring - 1, segment) - heightOf(ring + 1, segment)) / spacingM;
              const inverse = 1 / Math.hypot(slopeX, 1, slopeZ);
              normal.setXYZ(i, slopeX * inverse, inverse, slopeZ * inverse);
            }
            cursor += 1;
            if ((cursor - start) % SURFACE_UPDATE_CHUNK === 0 && overBudget()) break;
          }
          upload(normal, start * 3, (cursor - start) * 3);
          if (cursor < end) return false;
          // The centre vertex has no ring of its own: one finite difference of
          // the drop against the cached base normal.
          if (count > 0 && drop[0] !== 0) {
            const ny = baseNormals[1] as number;
            if (ny > 1e-6) {
              const x = position.getX(0);
              const z = position.getZ(0);
              const dx =
                (baseNormals[0] as number) / ny -
                (heightOffsetAt(x - step, z) - heightOffsetAt(x + step, z));
              const dz =
                (baseNormals[2] as number) / ny -
                (heightOffsetAt(x, z - step) - heightOffsetAt(x, z + step));
              const inverse = 1 / Math.hypot(dx, 1, dz);
              normal.setXYZ(0, dx * inverse, inverse, dz * inverse);
            }
            upload(normal, 0, 3);
          }
          phase = soilAo ? 'ao' : 'done';
          cursor = 1;
          continue;
        }

        if (phase === 'ao' && soilAo) {
          // Baked AO is concavity against the same four neighbours; recomputing
          // it for the moved vertices darkens the new hollow and leaves the rest
          // identical.
          const heightAt = (ring: number, segment: number): number => {
            const r = Math.min(rings, Math.max(1, ring));
            const s = ((segment % segments) + segments) % segments;
            return position.getY(1 + (r - 1) * segments + s);
          };
          const start = cursor;
          const end = Math.min(sheetCount, count);
          while (cursor < end) {
            const index = cursor;
            if (drop[index] !== 0) {
              const ring = Math.floor((index - 1) / segments) + 1;
              const segment = (index - 1) % segments;
              const height = position.getY(index);
              const mean =
                (heightAt(ring - 1, segment) +
                  heightAt(ring + 1, segment) +
                  heightAt(ring, segment - 1) +
                  heightAt(ring, segment + 1)) *
                0.25;
              const concavity = Math.max(0, (mean - height) / 2.5);
              soilAo.setX(index, -Math.min(0.45, concavity * 0.45));
            }
            cursor += 1;
            if ((cursor - start) % SURFACE_UPDATE_CHUNK === 0 && overBudget()) break;
          }
          upload(soilAo, start, cursor - start);
          if (cursor < end) return false;
          phase = 'done';
          continue;
        }

        // The base sphere carries an edit margin, so no full rescan here.
        phase = 'done';
        return true;
      }
    },
  };
}

/** Apply the whole disc edit at once (tests, and callers that can afford it). */
export function updatePlayDiskSurface(
  disk: THREE.Mesh,
  heightOffsetAt: (x: number, z: number) => number,
): boolean {
  const job = createPlayDiskSurfaceUpdate(disk, heightOffsetAt);
  if (!job) return false;
  return job.step();
}

/**
 * Lower an existing surface ring by a new offset, in place.
 *
 * The transition ring's first row is the play disc's rim, so an edit that drops
 * the rim has to drop the ring with it or the seam is a cliff. Regenerating the
 * ring resampled the whole 20 km relief for 150 ms; moving its cached heights
 * costs a lookup per vertex, and only the surface rows touched by the edit need
 * new normals.
 */
export function createSurfaceRingUpdate(
  ring: THREE.Mesh,
  heightOffsetAt: (x: number, z: number) => number,
): SurfaceUpdateStep | null {
  const userData = ring.userData;
  const baseHeights = userData.surfaceRingBaseHeights as Float32Array | undefined;
  const baseNormals = userData.surfaceRingBaseNormals as Float32Array | undefined;
  const surfaceCount = userData.surfaceRingSurfaceCount as number | undefined;
  if (!baseHeights || !baseNormals || !surfaceCount) return null;
  const geometry = ring.geometry;
  const position = geometry.getAttribute('position') as THREE.BufferAttribute;
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute;
  const step = (userData.surfaceRingStepM as number | undefined) ?? 0.5;
  const count = Math.min(position.count, baseHeights.length);
  let cursor = 0;
  const upload = (attribute: THREE.BufferAttribute, start: number, elements: number): void => {
    if (elements <= 0) return;
    attribute.addUpdateRange(start, elements);
    attribute.needsUpdate = true;
  };

  return {
    step(budgetMs = Number.POSITIVE_INFINITY): boolean {
      const started = performance.now();
      const start = cursor;
      while (cursor < count) {
        const i = cursor;
        const x = position.getX(i);
        const z = position.getZ(i);
        const d = heightOffsetAt(x, z);
        position.setY(i, (baseHeights[i] as number) - d);

        // Same cached-base trick as the play disc: n.x/n.y is the base slope
        // across `step`, so only the offset's difference has to be added.
        if (i < surfaceCount) {
          const ny = baseNormals[i * 3 + 1] as number;
          if (ny > 1e-6) {
            const dx =
              (baseNormals[i * 3] as number) / ny -
              (heightOffsetAt(x - step, z) - heightOffsetAt(x + step, z));
            const dz =
              (baseNormals[i * 3 + 2] as number) / ny -
              (heightOffsetAt(x, z - step) - heightOffsetAt(x, z + step));
            const inverse = 1 / Math.hypot(dx, 1, dz);
            normal.setXYZ(i, dx * inverse, inverse, dz * inverse);
          }
        }

        cursor += 1;
        if ((cursor - start) % SURFACE_UPDATE_CHUNK === 0) {
          if (performance.now() - started >= budgetMs) break;
        }
      }
      upload(position, start * 3, (cursor - start) * 3);
      upload(normal, start * 3, (cursor - start) * 3);
      if (cursor < count) return false;
      return true;
    },
  };
}

/** Apply the whole ring edit at once (tests, and callers that can afford it). */
export function updateSurfaceRingOffset(
  ring: THREE.Mesh,
  heightOffsetAt: (x: number, z: number) => number,
): boolean {
  const job = createSurfaceRingUpdate(ring, heightOffsetAt);
  if (!job) return false;
  return job.step();
}

/**
 * A circular ring of ground from an inner radius to an outer radius.
 *
 * Its first row can reuse the play disc's own angular resolution, which lets
 * the ring start on the disc's rim vertex for vertex. Heights come from the
 * caller so the ring can blend the authored near surface into the global
 * planet field without owning either field itself. The outer edge has a short
 * inward lip so it disappears under the coarser globe instead of ending in a
 * visible cut.
 */
export interface SurfaceRingOptions {
  innerRadiusM: number;
  outerRadiusM: number;
  segments: number;
  rows?: number;
  heightAt: (x: number, z: number) => number;
  material: THREE.Material;
  lipDepthM?: number;
  name?: string;
}

export function createSurfaceRing(options: SurfaceRingOptions): THREE.Mesh {
  const inner = Math.max(0, options.innerRadiusM);
  const outer = Math.max(inner + 1e-3, options.outerRadiusM);
  const segments = Math.max(8, Math.min(4096, Math.round(options.segments)));
  const rows = Math.max(1, Math.min(256, Math.round(options.rows ?? 48)));
  const lipDepth = Math.max(0, options.lipDepthM ?? 0);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Quadratic row spacing: the first cells are only a few metres wide at the
  // disc rim, where the eye can be, and grow towards the coarse globe. A
  // linear ring would put the first radial step hundreds of metres wide there.
  for (let row = 0; row <= rows; row += 1) {
    const t = row / rows;
    const radius = inner + (outer - inner) * t * t;
    for (let segment = 0; segment < segments; segment += 1) {
      const angle = (segment / segments) * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      positions.push(x, options.heightAt(x, z), z);
      uvs.push((x / outer + 1) * 0.5, (z / outer + 1) * 0.5);
    }
  }

  for (let row = 0; row < rows; row += 1) {
    const innerRow = row * segments;
    const outerRow = (row + 1) * segments;
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments;
      const a = innerRow + segment;
      const b = innerRow + next;
      const c = outerRow + segment;
      const d = outerRow + next;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  // A short wall at the far edge, facing outward. The coarse globe is sampled
  // at 1.5 km triangles and can sit a few metres above or below the ring's own
  // exact global height; the lip keeps a sky sliver from appearing between them.
  if (lipDepth > 0) {
    const outerStart = rows * segments;
    const lipStart = positions.length / 3;
    for (let segment = 0; segment < segments; segment += 1) {
      const index = outerStart + segment;
      const x = positions[index * 3];
      const z = positions[index * 3 + 2];
      positions.push(x, positions[index * 3 + 1] - lipDepth, z);
      uvs.push((x / outer + 1) * 0.5, 1);
    }
    for (let segment = 0; segment < segments; segment += 1) {
      const next = (segment + 1) % segments;
      const top = outerStart + segment;
      const topNext = outerStart + next;
      indices.push(top, topNext, lipStart + segment);
      indices.push(topNext, lipStart + next, lipStart + segment);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);

  const normals = new Float32Array(positions.length);
  const step = 0.5;
  const surfaceCount = (rows + 1) * segments;
  for (let index = 0; index < surfaceCount; index += 1) {
    const x = positions[index * 3];
    const z = positions[index * 3 + 2];
    const dx = options.heightAt(x - step, z) - options.heightAt(x + step, z);
    const dz = options.heightAt(x, z - step) - options.heightAt(x, z + step);
    const length = Math.hypot(dx, 2 * step, dz) || 1;
    normals[index * 3] = dx / length;
    normals[index * 3 + 1] = (2 * step) / length;
    normals[index * 3 + 2] = dz / length;
  }
  // The lip is a wall, not another sample of the ground: give it the outward
  // radial normal the rim wall of the play disc uses.
  for (let index = surfaceCount; index < positions.length / 3; index += 1) {
    const x = positions[index * 3];
    const z = positions[index * 3 + 2];
    const length = Math.hypot(x, z) || 1;
    normals[index * 3] = x / length;
    normals[index * 3 + 2] = z / length;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute(
    'aSurfaceCut',
    new THREE.BufferAttribute(new Float32Array(positions.length / 3).fill(1), 1),
  );
  geometry.setAttribute(
    'aFarRelief',
    new THREE.BufferAttribute(new Float32Array(positions.length / 3), 1),
  );
  // This ring is the only surface that fades out with altitude: the soil shader
  // discards its fragments in a hash pattern instead of hiding the mesh, so the
  // handover to the globe at four kilometres is a fade and not a pop.
  geometry.setAttribute(
    'aRing',
    new THREE.BufferAttribute(new Float32Array(positions.length / 3).fill(1), 1),
  );
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += TERRAIN_EDIT_BOUNDS_MARGIN_M;

  const vertexCount = positions.length / 3;
  const baseHeights = new Float32Array(vertexCount);
  for (let i = 0; i < vertexCount; i += 1) baseHeights[i] = positions[i * 3 + 1] as number;

  const mesh = new THREE.Mesh(geometry, options.material);
  mesh.name = options.name ?? 'planet-surface-ring';
  mesh.userData.surfaceRingBaseHeights = baseHeights;
  mesh.userData.surfaceRingBaseNormals = Float32Array.from(normals);
  mesh.userData.surfaceRingSurfaceCount = surfaceCount;
  mesh.userData.surfaceRingStepM = step;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * Height of the hills past the authored patch, in metres.
 *
 * The patch fades its relief to zero at its own rim so the fine ground meets
 * the smooth planet with no step - which is right where the player walks, and
 * wrong where the eye looks: past 620 m the world became a bare arc, and the
 * horizon read as a drawn line rather than a skyline (S30). This is the relief
 * that carries on out there: three octaves of the same value noise the field
 * uses, at wavelengths of hundreds of metres, so the far ground has hills big
 * enough to break the arc and no detail finer than the far mesh can draw.
 *
 * It is a landmass now, not a shoal. These hills were sunk under sea level by
 * one metre for a while, which left the play area an island a few hundred
 * metres across in an infinite teal sheet: from three kilometres the whole world
 * was water with one thin strip of sand in it, and from orbit the only feature
 * over the pole was the sea's own hole. At eighty metres the world sits on a
 * real island - high ground, valleys, a coast where the field crosses the sea
 * level at four to six kilometres - so what is under the plant is also what the
 * planet is made of. The troughs still dip to the sphere, which only deepens the
 * water in an inlet.
 */
export const FAR_FIELD_RELIEF_M = 80;
/** Metres the far hills are sunk below their noise floor. */
export const FAR_FIELD_SINK_M = 0;

/**
 * Where the far field starts growing in, and how far it takes to be full.
 *
 * The distance is measured to the *square* the ring's hole cuts, not to a
 * radius: the ring is a square patch, so a vertex on its edge at (620, 300) is
 * 688 m from the centre but exactly on the seam, and blending by radius would
 * lift it almost a metre above the ring it has to meet. Measured this way the
 * far field is exactly zero along the whole edge - every side and every corner -
 * and the two meshes share the bare sphere there.
 */
export function farFieldRelief(x: number, z: number, field: TerrainFieldParams): number {
  const radius = Math.max(20, field.patchRadiusM);
  const distance = Math.max(Math.abs(x), Math.abs(z));
  if (!Number.isFinite(distance) || distance <= radius) return 0;
  const t = Math.min(1, (distance - radius) / (radius * 0.9));
  const blend = t * t * (3 - 2 * t);
  const seed = (field.seed ^ 0x2f6e2b1) | 0;
  const octave = (wavelength: number, offset: number, weight: number): number =>
    weight *
    terrainValueNoise(
      x / wavelength + offset,
      z / wavelength - offset * 0.7,
      seed + Math.round(offset * 131),
    );
  const noise = Math.min(
    1,
    Math.max(0, octave(900, 0.31, 0.55) + octave(420, 2.7, 0.28) + octave(210, 7.9, 0.17)),
  );
  // The mesh ends at 6 km. Fade the outer relief to the bare sphere so the
  // square edge is under the sea and can never be seen as a cut cliff - and do
  // it by radius, not by the square's own max axis: faded by max, every side
  // still ends at the same square and the whole island cluster reads as a
  // stamped block from orbit. A radial shore leaves an archipelago.
  const edge = 1 - Math.min(1, Math.max(0, (Math.hypot(x, z) - 4200) / 1400));
  const edgeBlend = edge * edge * (3 - 2 * edge);
  return blend * edgeBlend * (1.5 + FAR_FIELD_RELIEF_M * noise - FAR_FIELD_SINK_M);
}

/**
 * Relief at a position: the authored field inside the patch, plus the far
 * hills outside it. One function, so the ground, the water solved on it and
 * everything placed on it agree about where the surface is.
 */
/**
 * Height the play area's ground never falls below, metres.
 *
 * The authored ground around the island dips under the configured sea level
 * (`sea_level_m` 6) within a couple of kilometres of the pole: a shallow ring of
 * basin that no one authored as a lake. The planet-wide sea and the local ocean
 * dome both read this ground for their bed, so they flooded that ring - and
 * because the ring is bounded by the square the authored patches own, the flood
 * had straight edges: the blue rectangle with the island in the middle, seen at
 * 1.2 km. The floor is two metres above sea level so the whole play area is dry
 * land and the sea starts where the ground genuinely falls away.
 */
export const PLAY_DRY_FLOOR_M = 8;
/** Arc distance the floor holds over, metres. */
export const PLAY_DRY_FLOOR_HOLD_M = 2_400;
/** Metres of arc past the hold over which the floor fades back to the ground. */
export const PLAY_DRY_FLOOR_FADE_M = 3_600;

/**
 * Lift authored ground up to the play area's dry floor near the pole.
 *
 * Faded out over `PLAY_DRY_FLOOR_FADE_M` so the open sea beyond it is the ground
 * it always was. Shared by the terrain field and by the sea's bed, so the water
 * and the ground it stands on cannot disagree about where the floor is.
 */
export function withPlayDryFloor(x: number, z: number, relief: number): number {
  const outer = PLAY_DRY_FLOOR_HOLD_M + PLAY_DRY_FLOOR_FADE_M;
  const r = Math.hypot(x, z);
  if (r >= outer || relief >= PLAY_DRY_FLOOR_M) return relief;
  const t = Math.max(0, Math.min(1, (r - PLAY_DRY_FLOOR_HOLD_M) / PLAY_DRY_FLOOR_FADE_M));
  const hold = 1 - t * t * (3 - 2 * t);
  return relief + (PLAY_DRY_FLOOR_M - relief) * hold;
}

export function terrainRelief(x: number, z: number, field: TerrainFieldParams): number {
  const near = terrainHeightAt(field, x, z);
  if (!(field.amplitudeM > 0)) return near;
  return near + farFieldRelief(x, z, field);
}

/**
 * Surface height at (x, z) including the terrain displacement and the same
 * skin the detail patch is raised by. Placement code must use this rather than
 * the bare sphere, or plants sink into the swells and the seed ends up under
 * the drawn ground by the skin thickness.
 */
export function planetTerrainY(
  radius: number,
  x: number,
  z: number,
  field: TerrainFieldParams,
): number {
  const relief = field.amplitudeM > 0 ? terrainRelief(x, z, field) : 0;
  // The flat fallback ground has no patch above it, so it needs no skin.
  const skin = radius > 0 ? TERRAIN_SKIN_M : 0;
  return planetSurfaceY(radius, x, z) + relief + skin;
}

/**
 * Height of a ground patch's own surface, in metres above the pole's tangent
 * plane: the curvature drop, the relief on it and the skin it is raised by.
 *
 * This is the number a patch vertex stores, and it is deliberately small. A vertex
 * height written as `sqrt(radius² - r²)` is about the radius itself - 100,000 m
 * today - and float32 spaces values that size by `radius × 2⁻²³`: 7.8 mm at 100 km,
 * 0.5 m at Earth radius, paid by every vertex and growing with the planet. Written
 * as the drop instead, the stored number is a couple of metres of curvature plus
 * the relief, and the radius lives in the mesh's placement (`+radius` inside the
 * body at `-radius`), where it cancels exactly.
 *
 * Exported so the soil slab can hang its walls off exactly this number: the walls
 * and the patch they line share an edge, and a slab built from a different height
 * would leave a step along that edge. Both meshes carry the same `+radius`
 * placement, so both store patch-local metres.
 */
export function patchLocalSurfaceY(
  radius: number,
  x: number,
  z: number,
  field: TerrainFieldParams,
  skinM: number,
): number {
  const horizontal = Math.min(Math.hypot(x, z), radius * 0.99);
  const drop = radius - Math.sqrt(Math.max(radius * radius - horizontal * horizontal, 0));
  return -drop + terrainRelief(x, z, field) + skinM;
}

/**
 * The planet's surface, and therefore the whole traversable ground. Its pole is
 * at y = 0, which is where the play area's tangent plane is. One sphere means
 * one surface: there is no cap to end, no seam where two grounds meet, and no
 * edge that stops the player.
 */
/**
 * Facets around the planet body's equator.
 *
 * 256 left the body's facets 7.5 m inside the true sphere at a 100 km radius,
 * and the far patch - built on the exact sphere - ended over that step. 384
 * nearly halves the sag, and the skirt is sized from `planetFacetSag` at this
 * same number, so the two cannot drift apart.
 */
export const PLANET_BODY_SEGMENTS = 384;

export function createPlanetBody(
  radius: number,
  material: THREE.Material,
  widthSegments = PLANET_BODY_SEGMENTS,
  heightSegments = PLANET_BODY_SEGMENTS / 2,
): THREE.Mesh {
  const geometry = new THREE.SphereGeometry(radius, widthSegments, heightSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'planet-surface';
  mesh.position.y = -radius;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * How far inside the true sphere the body's widest facets sit, in metres.
 *
 * A sphere mesh is a polyhedron: every flat face is a chord, and the chord sags
 * towards the centre by `radius · (1 − cos(π / segments))`. At the shipped
 * radius that is metres, not millimetres, and the ground patches are built on
 * the *exact* sphere - so at the patch's outer edge the body's first facet can
 * stand below it, a step down into nothing. The skirt is sized from this number
 * rather than from a guess.
 */
export function planetFacetSag(radius: number, segments: number): number {
  const n = Math.max(3, Math.round(segments));
  if (!Number.isFinite(radius) || radius <= 0) return 0;
  return radius * (1 - Math.cos(Math.PI / n));
}

/**
 * A wall hanging from a square ground patch's edge, down far enough to meet the
 * planet body underneath it.
 *
 * The ground patches are built on the exact sphere; the body is a polyhedron and
 * its facets sit *inside* that sphere, by `planetFacetSag`. At the far patch's
 * outer edge the two surfaces therefore part company - the coarse ground ends and
 * the body is metres lower - and an eye at that edge, or the camera looking along
 * it, saw the patch floating over a gap. The skirt closes that step with the same
 * height function the patch uses, so its top edge is the patch's own edge and its
 * bottom is buried in the body.
 */
export function createTerrainSkirt(
  radius: number,
  field: TerrainFieldParams,
  material: THREE.Material,
  extentM: number,
  skinM: number,
  depthM: number,
  segments = 64,
  name = 'planet-terrain-skirt',
): THREE.Mesh {
  const half = Math.max(1, extentM) / 2;
  const steps = Math.max(8, Math.round(segments));
  const depth = Math.max(0.5, depthM);
  const topY = (x: number, z: number): number => patchLocalSurfaceY(radius, x, z, field, skinM);

  // One closed loop round the square, counter-clockwise from above, the same
  // walk the soil slab's walls take, so the quads face outwards.
  const loop: { x: number; z: number }[] = [];
  for (let i = 0; i < steps; i += 1) loop.push({ x: -half + (2 * half * i) / steps, z: -half });
  for (let i = 0; i < steps; i += 1) loop.push({ x: half, z: -half + (2 * half * i) / steps });
  for (let i = 0; i < steps; i += 1) loop.push({ x: half - (2 * half * i) / steps, z: half });
  for (let i = 0; i < steps; i += 1) loop.push({ x: -half, z: half - (2 * half * i) / steps });

  const count = loop.length;
  const positions: number[] = [];
  for (const point of loop) positions.push(point.x, topY(point.x, point.z), point.z);
  for (const point of loop) positions.push(point.x, topY(point.x, point.z) - depth, point.z);
  const indices: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const next = (i + 1) % count;
    indices.push(i, count + i, next, next, count + i, count + next);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  // The patch's own placement: patch-local metres, cancelled by the body's
  // `-radius`, so the skirt joins the patch it hangs from in world space.
  mesh.position.y = radius;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * One metre-scale ground patch that follows the sphere and carries the relief,
 * in patch-local metres, placed at the planet's radius. Same material as the
 * planet so the soil shader, the Root Sight cavity and the lighting apply
 * identically; it only adds geometry where the player can see it.
 *
 * `extentM` is the full width of the square. A ring around it is built by
 * `createTerrainRing`, whose inner edge is this square's edge.
 */
export function createTerrainPatch(
  radius: number,
  field: TerrainFieldParams,
  material: THREE.Material,
  segments = 96,
  extentM = 180,
  skinM = TERRAIN_SKIN_M,
  reliefAt?: (x: number, z: number) => number,
): THREE.Mesh {
  const extent = Math.max(1, extentM);
  const divisions = Math.max(2, Math.min(256, Math.round(segments)));
  const geometry = new THREE.PlaneGeometry(extent, extent, divisions, divisions);
  geometry.rotateX(-Math.PI / 2);
  const positions = geometry.getAttribute('position');
  // One surface function for the patch and the ring outside it. Heights and
  // normals both read this, with a fixed world-space step, so a shared boundary
  // point agrees at any tessellation.
  const heightAt = (x: number, z: number): number =>
    patchLocalSurfaceY(radius, x, z, field, skinM) + (reliefAt ? reliefAt(x, z) : 0);
  for (let i = 0; i < positions.count; i += 1) {
    positions.setY(i, heightAt(positions.getX(i), positions.getZ(i)));
  }
  positions.needsUpdate = true;

  // Normals from the same height function, with one fixed step. The step is in
  // metres, not in cells, so a patch and the ring outside it answer with the
  // same normal at a shared boundary point; the seam is not a lighting edge even
  // though the two meshes have different interior spacing.
  const normals = geometry.getAttribute('normal');
  const step = 0.5;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const dx = heightAt(x - step, z) - heightAt(x + step, z);
    const dz = heightAt(x, z - step) - heightAt(x, z + step);
    const length = Math.hypot(dx, 2 * step, dz) || 1;
    normals.setXYZ(i, dx / length, (2 * step) / length, dz / length);
  }
  normals.needsUpdate = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'planet-terrain';
  // The vertices are metres above the pole's tangent plane; the radius lives in
  // this placement. The patch is added as a child of the planet body (which sits
  // at `y = -radius`), so the two cancel in world space and nothing large is ever
  // stored in a vertex attribute.
  mesh.position.y = radius;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

/**
 * The near-field ground: a high-resolution patch for the play area plus a
 * coarse ring out to the configured radius. Both carry the same field, so a
 * 500 m walk sees the same hills instead of a smooth ball beyond 90 m. The
 * outer patch has its centre removed and the inner patch overlaps its rim by a
 * little, so there is one ground surface everywhere and no coincident sheets.
 */
/**
 * The square ring between two concentric squares, with the inner loop sampled
 * at exactly the same points as the sheet that fills it.
 *
 * This is the seam closure. The ring does not start at a separately sampled
 * grid just inside the inner square: its first loop is the inner square's own
 * boundary, point for point, and every further loop is mapped outward from that
 * loop. The two meshes therefore meet along one polyline with no T-junction and
 * no overlap, so there is no hairline to cover and nothing to sink.
 *
 * `edgeSegments` is the number of intervals on each side, including the inner
 * and outer loops. A square loop has `4 * edgeSegments` vertices: one corner
 * starts each side, and the closing edge runs back to the first corner.
 */
export function createTerrainRing(
  radius: number,
  field: TerrainFieldParams,
  material: THREE.Material,
  innerHalfM: number,
  outerHalfM: number,
  edgeSegments = TERRAIN_EDGE_SEGMENTS,
  radialRows = 48,
  skinM = TERRAIN_SKIN_M,
  reliefAt?: (x: number, z: number) => number,
  name = 'planet-terrain-ring',
): THREE.Mesh {
  const inner = Math.max(0, innerHalfM);
  const outer = Math.max(inner + 1e-3, outerHalfM);
  const segments = Math.max(8, Math.min(512, Math.round(edgeSegments)));
  const rows = Math.max(1, Math.min(256, Math.round(radialRows)));
  const loopCount = segments * 4;
  const heightAt = (x: number, z: number): number =>
    patchLocalSurfaceY(radius, x, z, field, skinM) + (reliefAt ? reliefAt(x, z) : 0);

  const point = (half: number, index: number, target: THREE.Vector3): THREE.Vector3 => {
    const side = Math.floor(index / segments);
    const f = (index % segments) / segments;
    switch (side) {
      case 0:
        return target.set(-half + 2 * half * f, 0, -half);
      case 1:
        return target.set(half, 0, -half + 2 * half * f);
      case 2:
        return target.set(half - 2 * half * f, 0, half);
      default:
        return target.set(-half, 0, half - 2 * half * f);
    }
  };

  const positions: number[] = [];
  const uvs: number[] = [];
  const scratch = new THREE.Vector3();
  for (let row = 0; row <= rows; row += 1) {
    const half = inner + ((outer - inner) * row) / rows;
    for (let i = 0; i < loopCount; i += 1) {
      point(half, i, scratch);
      positions.push(scratch.x, heightAt(scratch.x, scratch.z), scratch.z);
      uvs.push((scratch.x / outer + 1) * 0.5, (scratch.z / outer + 1) * 0.5);
    }
  }

  const indices: number[] = [];
  for (let row = 0; row < rows; row += 1) {
    const innerRow = row * loopCount;
    const outerRow = (row + 1) * loopCount;
    for (let i = 0; i < loopCount; i += 1) {
      const next = (i + 1) % loopCount;
      const a = innerRow + i;
      const b = innerRow + next;
      const c = outerRow + i;
      const d = outerRow + next;
      // The loop above runs counter-clockwise seen from +Y, and the next row is
      // farther out, so this order faces up. The other order makes the ring a
      // one-sided sheet seen from below: a black band exactly on the seam.
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  // Same fixed-world-step normals as the patch inside it, so the two meshes
  // agree at the shared loop instead of lighting it as a crease.
  const normals = new Float32Array(positions.length);
  const step = 0.5;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const z = positions[i + 2];
    const dx = heightAt(x - step, z) - heightAt(x + step, z);
    const dz = heightAt(x, z - step) - heightAt(x, z + step);
    const length = Math.hypot(dx, 2 * step, dz) || 1;
    normals[i] = dx / length;
    normals[i + 1] = (2 * step) / length;
    normals[i + 2] = dz / length;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.position.y = radius;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData.terrainEdgeSegments = segments;
  mesh.userData.terrainRadialRows = rows;
  return mesh;
}

/**
 * Full width of the coarse ring, in metres: the patch radius doubled. Exported
 * so a caller building a ring's outer edge uses the same square.
 */
export function terrainOuterExtentM(field: TerrainFieldParams): number {
  return Math.max(20, field.patchRadiusM) * 2;
}

/**
 * Full width of the far field, in metres: six kilometres across, so its edges
 * are past the horizon from any eye on the play area and no edge can be seen.
 */
export const FAR_FIELD_EXTENT_M = 6000;

/** Half-width of the high-detail authored sheet around the play area. */
export const TERRAIN_DETAIL_HALF_EXTENT_M = 180;

/**
 * The ground from the edge of the authored patch to the horizon.
 *
 * Its inner loop is the outer ring's own outer loop, point for point, and the
 * first radial row starts there. At 620 m the relief is zero, so the two rings
 * share the bare sphere as well as the boundary. Its cells are about forty
 * metres now: at the old hundred-metre grid the 210 m hills were two samples
 * wide, so the coast came out as stair-steps and straight facets - the "blocky
 * islands" at 10 km.
 */
export function createTerrainFarField(
  radius: number,
  field: TerrainFieldParams,
  material: THREE.Material,
  segments = TERRAIN_EDGE_SEGMENTS,
  reliefAt?: (x: number, z: number) => number,
): THREE.Mesh {
  return createTerrainRing(
    radius,
    field,
    material,
    terrainOuterExtentM(field) / 2,
    FAR_FIELD_EXTENT_M / 2,
    Math.max(8, Math.round(segments)),
    64,
    TERRAIN_SKIN_M,
    reliefAt,
    'planet-terrain-horizon',
  );
}

/**
 * Rebuild the horizon with the planet-wide relief included.
 *
 * The horizon is created before the global field exists (it is part of the
 * authored ground), so its first geometry knows only the near field. Once the
 * relief parameters are known, the same mesh is given the combined field in
 * place: same radius, same square, same material, one extra height term. Without
 * this the horizon ends at six kilometres as a flat plain while the chunk tree
 * immediately outside it stands on the global hills - the square shade the
 * player sees from ten kilometres up.
 */
export function retargetTerrainFarField(
  mesh: THREE.Mesh,
  radius: number,
  field: TerrainFieldParams,
  reliefAt: (x: number, z: number) => number,
  segments = 256,
): void {
  const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  if (!material) return;
  // Keep the shared boundary loop: rebuilding at another segment count would
  // move the inner edge off the ring it is welded to and open the seam again.
  const edgeSegments = Number(mesh.userData.terrainEdgeSegments) || segments;
  const rebuilt = createTerrainFarField(radius, field, material, edgeSegments, reliefAt);
  mesh.geometry.dispose();
  mesh.geometry = rebuilt.geometry;
  mesh.userData.terrainEdgeSegments = edgeSegments;
  mesh.userData.terrainRadialRows = rebuilt.userData.terrainRadialRows;
}

export function createTerrainPatches(
  radius: number,
  field: TerrainFieldParams,
  material: THREE.Material,
  innerSegments: number,
): { inner: THREE.Mesh; outer: THREE.Mesh; horizon: THREE.Mesh } {
  const patchRadius = Math.max(20, field.patchRadiusM);
  const innerExtent = Math.min(TERRAIN_DETAIL_HALF_EXTENT_M, patchRadius * 2);
  // Every fixed boundary uses one loop count. The inner sheet, the ring around
  // it and the horizon ring are all triangulated from that same loop, so their
  // shared edges are coincident vertex for vertex. The config used to set only
  // the inner sheet's divisions, which is why the ring needed an overlap.
  const edgeSegments = Math.max(
    128,
    Math.min(TERRAIN_EDGE_SEGMENTS, Math.round(innerSegments) * 2),
  );
  const inner = createTerrainPatch(
    radius,
    field,
    material,
    edgeSegments,
    innerExtent,
    TERRAIN_SKIN_M,
  );
  inner.name = 'planet-terrain-detail';
  // No centre, no sink, no overlap: the ring's first loop is the inner sheet's
  // boundary, and it fans outward from there.
  const outer = createTerrainRing(
    radius,
    field,
    material,
    innerExtent / 2,
    terrainOuterExtentM(field) / 2,
    edgeSegments,
    48,
    TERRAIN_SKIN_M,
    undefined,
    'planet-terrain-far',
  );
  // The far field: hills from the ring's edge out past the horizon, so the
  // skyline is relief rather than the planet's own smooth arc. Its inner loop is
  // the outer ring's outer loop, at the same edge count and the same heights.
  const horizon = createTerrainFarField(radius, field, material, edgeSegments);
  return { inner, outer, horizon };
}

/** Material at a depth below the surface, for the strata shading. */
export function terrainMaterialDepth(field: TerrainFieldParams, depthM: number) {
  return terrainMaterialAt(field, depthM);
}

/** Surface normal including relief, in the pole-local frame. */
export function terrainNormal(
  field: TerrainFieldParams,
  x: number,
  z: number,
  epsilonM = 0.5,
): { x: number; y: number; z: number } {
  return terrainNormalAt(field, x, z, epsilonM);
}
