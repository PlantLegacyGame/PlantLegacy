/**
 * A leaf blade's surface, base at x = 0 and tip along +X.
 *
 * One lamina definition for both renderers. The mesh path has always built a
 * rounded, slightly cupped blade; the packed path drew a four-corner quad, so
 * the same leaf was a shape in one renderer and a card in the other. The surface
 * lives here so they cannot drift apart again, and `isCotyledon` keeps the
 * broader, fleshier seed-leaf profile in both.
 */
export function leafSurfacePoints(
  length: number,
  width: number,
  rows: number,
  cols: number,
  isCotyledon: boolean,
): number[] {
  const positions: number[] = [];

  for (let row = 0; row <= rows; row += 1) {
    const u = row / rows;
    // The exponent sets where the blade is widest: a low power keeps the
    // shoulders full, a high one tapers the leaf to a spear. 0.62 gives a true
    // leaf an ovate body with a drawn-out tip; a cotyledon stays rounder still.
    const profile =
      Math.sin(Math.PI * u) ** (isCotyledon ? 0.45 : 0.62) *
      (isCotyledon ? 1 : 0.78 + 0.22 * (1 - u));
    for (let col = 0; col <= cols; col += 1) {
      const v = (col / cols) * 2 - 1;
      const x = length * u;
      const y = width * 0.5 * profile * v;
      // Cup the blade toward its normal and raise the midrib slightly. The
      // centre line catches a highlight, so the leaf reads as a lamina rather
      // than a flat coloured card.
      const cup = width * 0.055 * Math.sin(Math.PI * u) * (1 - v * v);
      const midrib = width * 0.035 * Math.max(0, 1 - Math.abs(v) * 5) * Math.sin(Math.PI * u);
      // A lamina is not a plate: it leaves the shoot, holds its face up and lets
      // the tip fall away. Without the droop a leaf of any width reads as a flat
      // card hanging off the stem, which is what made the canopy look painted on.
      const droop = isCotyledon ? 0 : length * 0.12 * u * u;
      const z = cup + midrib - droop - width * 0.02 * Math.abs(v) * profile;
      positions.push(x, y, z);
    }
  }
  return positions;
}

/** Grid indices for {@link leafSurfacePoints}, wound like the mesh path's blade. */
export function leafSurfaceIndices(rows: number, cols: number): number[] {
  const indices: number[] = [];
  const stride = cols + 1;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * stride + col;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return indices;
}
