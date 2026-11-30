/**
 * The heights the Rapier heightfield is built from.
 *
 * Rapier's JS binding takes the number of *cells* and a `(cells + 1)²` matrix of
 * vertex heights. The sampling used to be written inline at boot from the raw
 * terrain field, which is why a crater carved on the server left the collider on
 * the old ground. It is a function now so the collider and the drawn disc can be
 * handed the same surface, and so the matrix can be checked without Rapier.
 */
export function heightfieldHeights(
  cells: number,
  width: number,
  heightAt: (x: number, z: number) => number,
): Float32Array {
  const side = Math.max(1, Math.round(cells));
  const size = Math.max(1, width);
  const heights = new Float32Array((side + 1) * (side + 1));
  for (let col = 0; col <= side; col += 1) {
    for (let row = 0; row <= side; row += 1) {
      const x = (col / side - 0.5) * size;
      const z = (row / side - 0.5) * size;
      heights[col * (side + 1) + row] = heightAt(x, z);
    }
  }
  return heights;
}

/**
 * One corner height of the coarse ground band.
 *
 * The band spans four times the play radius, so it overlaps the fine disc. Two
 * colliders over the same ground is fine only if the coarse one is never the
 * higher surface: a 38.75 m grid can sit metres above the fine disc on a slope
 * (and did, over a crater, until it was rebuilt). Inside the disc the band is
 * pushed below it; outside, where it is the only ground, it is exact.
 */
export function terrainBandHeightAt(
  x: number,
  z: number,
  groundAt: (x: number, z: number) => number,
  playRadiusM: number,
  sinkM = 500,
): number {
  return Math.hypot(x, z) < playRadiusM ? groundAt(x, z) - sinkM : groundAt(x, z);
}

/** The height a built matrix holds at a cell corner, or NaN outside it. */
export function heightfieldSample(
  heights: Float32Array,
  cells: number,
  width: number,
  x: number,
  z: number,
): number {
  const side = Math.max(1, Math.round(cells));
  if (!(heights.length === (side + 1) * (side + 1))) return Number.NaN;
  const col = Math.round((x / Math.max(1, width) + 0.5) * side);
  const row = Math.round((z / Math.max(1, width) + 0.5) * side);
  if (col < 0 || col > side || row < 0 || row > side) return Number.NaN;
  return heights[col * (side + 1) + row] ?? Number.NaN;
}
