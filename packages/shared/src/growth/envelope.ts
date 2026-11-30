/**
 * The legal direction envelope for a node type, from the same constraint record
 * the server validates against.
 *
 * `clampGrowthDirectionByGene` answers one requested direction. The aim gizmo
 * needs the space around that answer: the latitude band(s) whose y and
 * horizontal shares are both legal. Deriving it here means the drawn sector and
 * the clamp can never hold two different tables.
 */
import { NODE_GROWTH_CONSTRAINTS } from './constraints.ts';
import type { GrowthGeneConstraints, NodeType } from './types.ts';

export interface GrowthEnvelopeBand {
  /** Lowest legal y component, inclusive. */
  lowY: number;
  /** Highest legal y component, inclusive. */
  highY: number;
}

export interface GrowthEnvelope {
  nodeType: NodeType | string;
  constraints: GrowthGeneConstraints;
  /** One band normally; two when the horizontal floor cuts through zero. */
  bands: GrowthEnvelopeBand[];
  /** Total allowed arc span, in degrees. */
  spanDeg: number;
}

function effectiveBands(constraints: GrowthGeneConstraints): GrowthEnvelopeBand[] {
  const minHorizontal = Math.max(0, Math.min(1, constraints.minHorizontal));
  const maxHorizontal = Math.max(0, Math.min(1, constraints.maxHorizontal));
  // |y| must be at least this to keep the horizontal share under maxHorizontal.
  const minAbsY = Math.sqrt(Math.max(0, 1 - maxHorizontal * maxHorizontal));
  // |y| must be at most this to keep the horizontal share over minHorizontal.
  const maxAbsY = Math.sqrt(Math.max(0, 1 - minHorizontal * minHorizontal));

  const low = Math.max(constraints.minY, -maxAbsY);
  const high = Math.min(constraints.maxY, maxAbsY);
  if (low > high) {
    // A malformed pair should still give the renderer something legal to draw:
    // the type's preferred end, which is inside both y bounds by definition.
    const preferred = constraints.downwardPreferred
      ? constraints.minY
      : constraints.upwardPreferred
        ? constraints.maxY
        : (constraints.minY + constraints.maxY) * 0.5;
    return [{ lowY: preferred, highY: preferred }];
  }

  // A horizontal ceiling of 1 leaves no gap at the equator; the two half-bands
  // are one continuous band. Otherwise a type that allows both signs of y has
  // two bands with an illegal horizontal slice between them.
  if (minAbsY <= 1e-9) return [{ lowY: low, highY: high }];

  const bands: GrowthEnvelopeBand[] = [];
  const below = { lowY: low, highY: Math.min(high, -minAbsY) };
  if (below.lowY <= below.highY) bands.push(below);
  const above = { lowY: Math.max(low, minAbsY), highY: high };
  if (above.lowY <= above.highY) bands.push(above);
  return bands.length > 0 ? bands : [{ lowY: low, highY: high }];
}

/** Legal latitude bands and their angular span for one node type. */
export function growthEnvelopeFor(nodeType: NodeType | string): GrowthEnvelope {
  const constraints = NODE_GROWTH_CONSTRAINTS[nodeType as NodeType] ?? NODE_GROWTH_CONSTRAINTS.stem;
  const bands = effectiveBands(constraints);
  let spanDeg = 0;
  for (const band of bands) {
    spanDeg +=
      ((Math.asin(Math.min(1, Math.max(-1, band.highY))) -
        Math.asin(Math.min(1, Math.max(-1, band.lowY)))) *
        180) /
      Math.PI;
  }
  return { nodeType, constraints, bands, spanDeg };
}

/** Whether a unit direction lies inside at least one legal envelope band. */
export function directionInsideEnvelope(
  nodeType: NodeType | string,
  direction: { x: number; y: number; z: number },
): boolean {
  const horizontal = Math.hypot(direction.x, direction.z);
  const envelope = growthEnvelopeFor(nodeType);
  return envelope.bands.some(
    (band) =>
      direction.y >= band.lowY - 1e-9 &&
      direction.y <= band.highY + 1e-9 &&
      horizontal >= envelope.constraints.minHorizontal - 1e-6 &&
      horizontal <= envelope.constraints.maxHorizontal + 1e-6,
  );
}
