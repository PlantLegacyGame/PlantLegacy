/**
 * Terrain parity: does the ground we draw equal the ground we simulate?
 *
 * The shared field (`packages/shared/src/world/terrainField.ts`) is the
 * authority: the server grows roots against it and the client places plants on
 * it. The renderer does not ship that height per pixel - it samples the field at
 * grid corners and draws straight triangles between them. Between two corners
 * the drawn ground is a flat plane and the field is a curve, so the two disagree
 * everywhere except at the vertices. This module measures that disagreement on
 * the geometry the renderer actually builds.
 *
 * The contract, copied from A Journey's `worldmaps` validation (see
 * `docs/a-journey-source-analysis.md` section 4.2): a cheap representation is
 * accepted only if it reproduces the authority within a stated tolerance on a
 * sample, and the checker can say which finer cell would pass when it does not.
 *
 * Two things are gated, and both are derived from something other than the
 * renderer's own output:
 *
 *   - the detail patch (0.25 m cells) is the ground a plant stands on: the
 *     client's ground queries and its collider read `detailGridHeightAt`, so it
 *     must stay within the drawn radius of a seed;
 *   - every vertex (both surfaces) must equal the field it samples, within a
 *     thousandth of its cell - a vertex is sampled, not interpolated, so a
 *     correct mesh is exact there.
 *
 * One thing is measured but not gated: the play disc's interior error, read
 * against an ideal grid of the same cell. Nothing queries the disc's heights, and
 * a 2 m cell cannot do better than its cell allows, so that number is context -
 * and the ladder says what a finer cell would buy.
 *
 * What it does not prove: anything about the GPU. The mesh here is the geometry
 * the renderer uploads, but no shader runs, so a vertex-shader displacement or a
 * material that moves vertices is invisible to it. That gap is stated in
 * `docs/planet-scale.md` section 3.2.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { nodeRenderRadius } from '../../packages/shared/src/growth/geometry.ts';

/**
 * The contact budget: how far the surface a plant stands on may sit from the
 * field, metres.
 *
 * Derived, not chosen. It is the drawn radius of a seed - `nodeRenderRadius`
 * gives 75 mm at full biomass. A plant is placed at the field height, so while
 * the drawn ground is within one seed radius of the field, the seed's own body
 * still overlaps the surface it rests on and contact reads as contact; past that
 * the plant visibly floats above (or sinks into) what the player sees.
 *
 * It follows the model: shrink the seed and the budget tightens by itself. The
 * shipped detail patch measures 68 mm against it.
 */
export const CONTACT_BUDGET_M = nodeRenderRadius('seed', 1);

/**
 * The vertex budget: how far a drawn vertex may sit from the field, as a
 * fraction of its own cell.
 *
 * This is the leg that catches an ordinary regression. The interior error below
 * is dominated by interpolation and is therefore loose by nature - a 2 m cell on
 * this ground cannot do better than half a metre - but a vertex has no
 * interpolation in it at all: the builder samples the field at that exact point,
 * so a correct mesh is exact to float32 there. A thousandth of a cell (2 mm at
 * 2 m, 0.25 mm at 0.25 m) is below anything visible and far above the storage
 * noise, so anything that moves a sampled corner - a skin counted twice, a
 * stale mip, a cell offset by one, a clipped range - fails immediately instead
 * of hiding inside the half metre the interior is allowed.
 */
export const VERTEX_BUDGET_OF_CELL = 0.001;

/**
 * Cell sizes the fallback ladder walks down, metres.
 *
 * 1 m is the floor: `createPlayDisk` clamps `cellSizeM` to at least 1
 * (a 620 m disc at 0.5 m would be 9.7 M vertices and is not a real option in a
 * browser). The ladder reports the builder's *effective* cell, so a clamped
 * request cannot masquerade as a finer grid.
 */
export const LADDER_CELLS_M = [2, 1];

/** Deterministic PRNG (mulberry32), so a failure names the same point twice. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A triangle index over a mesh's own vertices and indices, bucketed in XZ.
 *
 * The mesh is read, never re-derived: a change to the builder's cell size, ring
 * layout, skin or offset changes the numbers this measures.
 */
export function buildTriangleIndex(geometry, { cellM = 4 } = {}) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  if (!position || !index) throw new Error('terrain parity: geometry needs positions and indices');

  const count = Math.floor(index.count / 3);
  const xs = new Float64Array(count * 3);
  const zs = new Float64Array(count * 3);
  const ys = new Float64Array(count * 3);
  const buckets = new Map();
  let skipped = 0;

  for (let triangle = 0; triangle < count; triangle += 1) {
    const a = index.getX(triangle * 3);
    const b = index.getX(triangle * 3 + 1);
    const c = index.getX(triangle * 3 + 2);
    const ax = position.getX(a);
    const az = position.getZ(a);
    const bx = position.getX(b);
    const bz = position.getZ(b);
    const cx = position.getX(c);
    const cz = position.getZ(c);
    // The rim wall shares x/z between its top and bottom ring, so it projects to
    // a line and can never contain a sample. Skipping it keeps every other
    // triangle honest.
    const area2 = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(area2) < 1e-9) {
      skipped += 1;
      continue;
    }
    const slot = triangle * 3;
    xs[slot] = ax;
    ys[slot] = position.getY(a);
    zs[slot] = az;
    xs[slot + 1] = bx;
    ys[slot + 1] = position.getY(b);
    zs[slot + 1] = bz;
    xs[slot + 2] = cx;
    ys[slot + 2] = position.getY(c);
    zs[slot + 2] = cz;

    const minX = Math.min(ax, bx, cx);
    const maxX = Math.max(ax, bx, cx);
    const minZ = Math.min(az, bz, cz);
    const maxZ = Math.max(az, bz, cz);
    for (let iz = Math.floor(minZ / cellM); iz <= Math.floor(maxZ / cellM); iz += 1) {
      for (let ix = Math.floor(minX / cellM); ix <= Math.floor(maxX / cellM); ix += 1) {
        const key = `${ix},${iz}`;
        const list = buckets.get(key);
        if (list) list.push(triangle);
        else buckets.set(key, [triangle]);
      }
    }
  }

  return { xs, ys, zs, buckets, cellM, triangles: count, skipped };
}

/**
 * The drawn height at (x, z): barycentric interpolation inside the triangle that
 * contains the point, which is what the rasteriser draws. Null when no triangle
 * covers it - a hole in the ground is a failure, not a miss.
 */
export function drawnHeightAt(index, x, z) {
  const { xs, ys, zs, buckets, cellM } = index;
  const list = buckets.get(`${Math.floor(x / cellM)},${Math.floor(z / cellM)}`);
  if (!list) return null;
  for (const triangle of list) {
    const slot = triangle * 3;
    const x0 = xs[slot];
    const z0 = zs[slot];
    const x1 = xs[slot + 1];
    const z1 = zs[slot + 1];
    const x2 = xs[slot + 2];
    const z2 = zs[slot + 2];
    const denominator = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (denominator === 0) continue;
    const w0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / denominator;
    const w1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / denominator;
    const w2 = 1 - w0 - w1;
    const edge = -1e-6;
    if (w0 < edge || w1 < edge || w2 < edge) continue;
    return w0 * ys[slot] + w1 * ys[slot + 1] + w2 * ys[slot + 2];
  }
  return null;
}

/**
 * Uniform-area points inside a disc, plus a deterministic grid of the same area.
 *
 * The random pass is unbiased across the disc; the grid pass guarantees that a
 * narrow crest cannot hide between samples, which is exactly where a grid mesh
 * and a curved field disagree most.
 */
export function samplePoints(radiusM, { random = 900, grid = 44, seed = 20261201 } = {}) {
  const random32 = mulberry32(seed);
  const points = [];
  const inner = Math.max(0, radiusM - 1);
  for (let i = 0; i < random; i += 1) {
    const r = inner * Math.sqrt(random32());
    const angle = random32() * Math.PI * 2;
    points.push({ x: Math.cos(angle) * r, z: Math.sin(angle) * r });
  }
  for (let j = 0; j < grid; j += 1) {
    for (let i = 0; i < grid; i += 1) {
      const x = -inner + (2 * inner * (i + 0.5)) / grid;
      const z = -inner + (2 * inner * (j + 0.5)) / grid;
      if (Math.hypot(x, z) <= inner) points.push({ x, z });
    }
  }
  return points;
}

/**
 * Measure |drawn - truth| over a point set.
 *
 * Returns the worst point by name, the RMS, and how many samples found no
 * triangle at all, so a failure reads as a number and a place rather than
 * "parity broke".
 */
export function measureParity({ drawnAt, truthAt, points }) {
  let maxError = 0;
  let sumSquares = 0;
  let uncovered = 0;
  let counted = 0;
  let worst = null;
  for (const point of points) {
    const drawn = drawnAt(point.x, point.z);
    if (drawn === null || !Number.isFinite(drawn)) {
      uncovered += 1;
      continue;
    }
    const error = Math.abs(drawn - truthAt(point.x, point.z));
    counted += 1;
    sumSquares += error * error;
    if (error > maxError) {
      maxError = error;
      worst = { x: point.x, z: point.z, drawn, truth: truthAt(point.x, point.z) };
    }
  }
  return {
    samples: counted,
    uncovered,
    maxErrorM: maxError,
    rmsErrorM: counted > 0 ? Math.sqrt(sumSquares / counted) : 0,
    worst,
  };
}

/**
 * Every drawn vertex against the field it claims to sample.
 *
 * The interior comparison measures interpolation, which a coarse cell makes
 * expensive by construction; this measures the builder's plumbing, which should
 * cost nothing at all. The caller walks its own surface - a `BufferGeometry` for
 * the disc, a height matrix for the patch - and hands each corner here, so both
 * shapes share one rule. Callers skip what is not surface: the disc's rim wall
 * hangs four metres below the ground it borders.
 */
export function measureVertices({ each, truthAt }) {
  let maxError = 0;
  let worst = null;
  let counted = 0;
  each((x, z, drawn) => {
    const truth = truthAt(x, z);
    if (!Number.isFinite(truth)) return;
    counted += 1;
    const error = Math.abs(drawn - truth);
    if (error > maxError) {
      maxError = error;
      worst = { x, z, drawn, truth };
    }
  });
  return { vertices: counted, maxErrorM: maxError, worst };
}

/**
 * The field on a square lattice, interpolated the way a grid mesh does.
 *
 * This is the scale the disc's reported cost is read against: same field, same
 * cell, ideal pairing. Building it costs one field sample per lattice corner and
 * no geometry at all, so the comparison comes from the ground and the cell size
 * rather than from the disc itself.
 */
export function fieldLattice({ truthAt, radiusM, cellM }) {
  const cells = Math.max(1, Math.ceil((2 * radiusM) / cellM));
  const span = cells * cellM;
  const row = cells + 1;
  const heights = new Float64Array(row * row);
  for (let j = 0; j < row; j += 1) {
    for (let i = 0; i < row; i += 1) {
      heights[j * row + i] = truthAt(-span / 2 + i * cellM, -span / 2 + j * cellM);
    }
  }
  return { heights, cells, cellM, span };
}

/**
 * Height on that lattice, or null just outside it as a mesh would be.
 *
 * The lattice is split along the same diagonal the detail patch uses
 * (`detailGridHeightAt`: p00-p11), so the reference is a *triangle* surface a
 * real mesh could be built as, not the smoother bilinear sheet no triangle mesh
 * can reproduce. That is what makes it a fair thing to hold the disc to: an
 * ideal grid of the same cell, built the way this project builds grids.
 */
export function latticeHeightAt(lattice, x, z) {
  const { heights, cells, cellM, span } = lattice;
  const u = (x + span / 2) / cellM;
  const v = (z + span / 2) / cellM;
  const tolerance = 1e-9;
  if (u < -tolerance || v < -tolerance || u > cells + tolerance || v > cells + tolerance) {
    return null;
  }
  const i = Math.min(cells - 1, Math.max(0, Math.floor(u)));
  const j = Math.min(cells - 1, Math.max(0, Math.floor(v)));
  const fu = u - i;
  const fv = v - j;
  const row = cells + 1;
  const h00 = heights[j * row + i];
  const h10 = heights[j * row + i + 1];
  const h01 = heights[(j + 1) * row + i];
  const h11 = heights[(j + 1) * row + i + 1];
  // Two triangles on the p00-p11 diagonal: fu >= fv is the one holding p00, p10,
  // p11; the other holds p00, p01, p11.
  return fu >= fv
    ? h00 + (h10 - h00) * fu + (h11 - h10) * fv
    : h00 + (h01 - h00) * fv + (h11 - h01) * fu;
}

/** The coarsest ladder rung whose drawn surface fits a budget, in metres. */
export function passingCell(measurements, budgetM) {
  let best = null;
  for (const entry of measurements) {
    if (!(entry.maxErrorM <= budgetM)) continue;
    if (best === null || entry.cellM > best.cellM) best = entry;
  }
  return best;
}

/** `config/terrain.json` and `config/render.json` values, by camelCase key. */
export function loadConfig(root) {
  const read = (file) =>
    JSON.parse(readFileSync(path.join(root, 'config', file), 'utf8')).values ?? {};
  const camel = (source) =>
    Object.fromEntries(
      Object.entries(source).map(([key, entry]) => [
        key.replace(/_([a-z0-9])/g, (_, letter) => letter.toUpperCase()),
        entry.value,
      ]),
    );
  return { terrain: camel(read('terrain.json')), render: camel(read('render.json')) };
}
