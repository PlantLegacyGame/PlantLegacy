/**
 * T56: the crust volume in streamed chunks.
 *
 * One block of earth under the player answered "is the eye inside real soil?" but
 * it was one square: leaving it rebuilt a whole 30 m block, and the block's four
 * walls were surfaces no one should ever see. This tiles the same field into
 * fixed chunks that can be built, kept and dropped independently.
 *
 * **Welding across a border.** A chunk samples one cell *past* each of its
 * sides and meshes those halo cells too; every quad is then emitted by exactly
 * one chunk, the one that owns the quad's edge-axis cell. A border cell is
 * therefore meshed twice, from the same field values and the same arithmetic,
 * and the duplicate vertices land on the same world positions - the seam is
 * welded by construction rather than by a merge tolerance. The alternative
 * (mesh only own cells) leaves the quads whose four cells straddle the border
 * owned by neither chunk, which is a one-cell crack all the way round every
 * chunk.
 *
 * There are no side walls. Chunks tile a continuous body, so a chunk edge is
 * an open boundary of *sampling*, not of earth; the streamed set just ends
 * somewhere under the surface.
 */

import { type SurfaceNetMesh, surfaceNets } from './surfaceNets.ts';
import type { GroundHeight, TerrainVolumeParams } from './terrainVolume.ts';

/**
 * How far the crust's top sits under the drawn sheet, metres.
 *
 * Never less than half a cell plus a centimetre: surface nets lands a face's
 * vertices within half a cell of the plane the field put there, so a shallower
 * cut can poke through the sheet and paint rock on the grass.
 */
export function crustTopDepthM(
  params: Pick<TerrainVolumeParams, 'crustSkinM' | 'crustCellM'>,
): number {
  const step = Math.max(0.05, params.crustCellM);
  return Math.max(Math.max(0, params.crustSkinM), step * 0.5 + 0.01);
}

/** A chunk's mesh plus the bed fraction the renderer paints from. */
export interface CrustChunkMesh extends SurfaceNetMesh {
  /** Each vertex's fraction through its bed, from its absolute height. */
  strata: Float32Array;
}

/** Cells per chunk side: a quarter of the authored block, at least four. */
export function crustChunkCells(params: TerrainVolumeParams): number {
  const step = Math.max(0.05, params.crustCellM);
  const wanted = Math.max(1, params.crustExtentM) / 4;
  return Math.max(4, Math.round(wanted / step));
}

/** World size of one chunk, snapped to the field grid so chunks tile exactly. */
export function crustChunkSizeM(params: TerrainVolumeParams): number {
  return crustChunkCells(params) * Math.max(0.05, params.crustCellM);
}

/** How far from the eye chunks are kept: half the authored block. */
export function crustStreamRadiusM(params: TerrainVolumeParams): number {
  return Math.max(crustChunkSizeM(params), Math.max(1, params.crustExtentM) / 2);
}

/** Integer chunk coordinates; the same numbers in every process. */
export interface CrustChunkCoord {
  x: number;
  z: number;
}

export function crustChunkKey(x: number, z: number): string {
  return `${x}:${z}`;
}

/**
 * Every chunk whose square comes within `crustStreamRadiusM` of the eye.
 *
 * Nearest first, so a streaming budget that builds one or two a frame fills the
 * ground under the camera before the fringe. The square is tested by its
 * nearest point to the eye rather than its centre, or a chunk the eye can see
 * from its corner would be dropped.
 */
export function crustChunkCoordsAround(
  eyeX: number,
  eyeZ: number,
  params: TerrainVolumeParams,
): CrustChunkCoord[] {
  const span = crustChunkSizeM(params);
  const radius = crustStreamRadiusM(params);
  const minX = Math.floor((eyeX - radius) / span);
  const maxX = Math.floor((eyeX + radius) / span);
  const minZ = Math.floor((eyeZ - radius) / span);
  const maxZ = Math.floor((eyeZ + radius) / span);
  const out: Array<CrustChunkCoord & { distanceSq: number }> = [];
  for (let x = minX; x <= maxX; x += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      const left = x * span;
      const bottom = z * span;
      const nearestX = Math.min(Math.max(eyeX, left), left + span);
      const nearestZ = Math.min(Math.max(eyeZ, bottom), bottom + span);
      const dx = eyeX - nearestX;
      const dz = eyeZ - nearestZ;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq > radius * radius) continue;
      out.push({ x, z, distanceSq });
    }
  }
  out.sort((a, b) => a.distanceSq - b.distanceSq || a.x - b.x || a.z - b.z);
  return out.map(({ x, z }) => ({ x, z }));
}

/** The chunk field without the block's side cut: top and floor only. */
function chunkSdf(columnHeight: number, topDepthM: number, depthM: number, y: number): number {
  const top = y - (columnHeight - topDepthM);
  // The floor follows the local column too. A flat floor at the chunk's lowest
  // sample stepped down at every seam on a slope, which is a visible ledge in
  // the earth exactly where the chunks join.
  const floor = columnHeight - topDepthM - depthM - y;
  return Math.max(top, floor);
}

/**
 * Mesh one chunk, or `null` when the crust is disabled or the chunk is empty.
 *
 * The sample grid runs from one cell before the chunk to one cell after it, so
 * the quads on the border have all four of their cells. A quad is emitted by
 * the chunk that owns its edge-axis cell, so exactly one chunk owns each, and
 * the duplicated border cells give both chunks the same weld vertices.
 */
export function buildCrustChunkMesh(
  ground: GroundHeight,
  params: TerrainVolumeParams,
  chunkX: number,
  chunkZ: number,
): CrustChunkMesh | null {
  if (!params.crustEnabled) return null;
  const step = Math.max(0.05, params.crustCellM);
  const cells = crustChunkCells(params);
  const span = cells * step;
  const startX = chunkX * span;
  const startZ = chunkZ * span;
  const margin = Math.max(step, params.marginM);
  const depth = Math.max(0.2, params.crustDepthM);
  const topDepth = crustTopDepthM(params);

  // Cells from start-1 to start+cells inclusive: own cells plus a one-cell
  // halo. Cell counts + 1 is the sample count.
  const cellsWithHalo = cells + 2;
  const samples = cellsWithHalo + 1;
  const minX = startX - step;
  const minZ = startZ - step;

  const columns = new Float32Array(samples * samples);
  let topGroundY = Number.NEGATIVE_INFINITY;
  let lowestGroundY = Number.POSITIVE_INFINITY;
  for (let iz = 0; iz < samples; iz += 1) {
    const z = minZ + iz * step;
    for (let ix = 0; ix < samples; ix += 1) {
      const x = minX + ix * step;
      const sampled = ground(x, z);
      const height = Number.isFinite(sampled) ? sampled : 0;
      columns[iz * samples + ix] = height;
      if (height > topGroundY) topGroundY = height;
      if (height < lowestGroundY) lowestGroundY = height;
    }
  }
  const floorY = lowestGroundY - topDepth - depth;
  // Snap the Y grid to the world lattice, not to this chunk's floor. Adjacent
  // chunks have different lowest ground on a slope, and a grid anchored to each
  // floor samples the same border column at different heights: the two sides
  // then interpolate their surface vertices to different Y values and the seam
  // opens, even though X and Z are welded.
  const minY = Math.floor((floorY - margin) / step) * step;
  const maxY = topGroundY - topDepth + margin;
  const ny = Math.max(2, Math.ceil((maxY - minY) / step) + 1);

  const columnAt = (x: number, z: number): number => {
    const ix = Math.min(samples - 1, Math.max(0, Math.round((x - minX) / step)));
    const iz = Math.min(samples - 1, Math.max(0, Math.round((z - minZ) / step)));
    return columns[iz * samples + ix] ?? 0;
  };

  const mesh = surfaceNets({
    min: [minX, minY, minZ],
    step,
    counts: [samples, ny, samples],
    sdf: (x, y, z) => chunkSdf(columnAt(x, z), topDepth, depth, y),
    // Cell 0 is the halo before the chunk; the owned cells are 1..cells. A quad
    // belongs to the chunk that owns its edge-axis cell, so the two sides never
    // emit the same face. Their halo cells still produce the same vertices at
    // the border, which is the weld. There is no halo in Y: the grid already
    // runs from below the floor to above the top, and limiting Y to the chunk's
    // cell count dropped the top quads wherever the local ground stood above
    // the chunk's lowest sample - holes in the surface on every slope.
    edgeRange: { x: [1, cells], z: [1, cells] },
  });
  if (mesh.vertices === 0) return null;

  const cropped = compactVertices(mesh);
  if (!cropped) return null;

  const band = Math.max(0.05, params.strataBandM);
  const strata = new Float32Array(cropped.vertices);
  for (let v = 0; v < cropped.vertices; v += 1) {
    // Absolute height, not height above this chunk's floor: neighbouring
    // chunks have different floors on a slope, and a floor-relative bed phase
    // would put a visible colour step on every seam.
    const height = cropped.positions[v * 3 + 1] / band;
    strata[v] = height - Math.floor(height);
  }

  return { ...cropped, strata };
}

/**
 * Drop the halo vertices no owned quad references any more.
 */
function compactVertices(mesh: SurfaceNetMesh): SurfaceNetMesh | null {
  const { positions, normals, indices, vertices } = mesh;
  const remap = new Int32Array(vertices).fill(-1);
  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outIndices: number[] = [];
  const keep = (old: number): number => {
    const mapped = remap[old] as number;
    if (mapped >= 0) return mapped;
    const next = outPositions.length / 3;
    remap[old] = next;
    outPositions.push(
      positions[old * 3] as number,
      positions[old * 3 + 1] as number,
      positions[old * 3 + 2] as number,
    );
    outNormals.push(
      normals[old * 3] as number,
      normals[old * 3 + 1] as number,
      normals[old * 3 + 2] as number,
    );
    return next;
  };

  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] as number;
    const b = indices[t + 1] as number;
    const c = indices[t + 2] as number;
    outIndices.push(keep(a), keep(b), keep(c));
  }
  if (outIndices.length === 0) return null;
  return {
    positions: Float32Array.from(outPositions),
    normals: Float32Array.from(outNormals),
    indices: Uint32Array.from(outIndices),
    vertices: outPositions.length / 3,
    quads: Math.floor(outIndices.length / 6),
  };
}
