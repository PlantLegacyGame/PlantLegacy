import { resolveDrawnRadius } from '@plant-legacy/shared/growth';

/** The default cap a renderer applies to a blade's length. */
export const DEFAULT_MAX_LEAF_SIZE = 0.45;

/** How big one foliage blade is drawn: its length, and the width across it. */
export interface BladeSize {
  length: number;
  width: number;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/**
 * The blade a leaf or cotyledon node is drawn with.
 *
 * One rule, in one place. The mesh renderer builds its blades from this, and
 * Plant Lab frames the camera from it: the lab used to fit node positions only,
 * so a real plant's canopy hung over the top of the frame. Foliage is the part
 * that reaches past the position the packet carries, and a second copy of this
 * arithmetic is how the two would drift apart again.
 *
 * `parentRadius` is the drawn radius of the node the blade leaves, because a
 * cotyledon is a seed leaf sized against the seed it grows out of rather than
 * against itself. `maxLeafSize` is the renderer's quality cap, so a blade is
 * never reported longer than it can be drawn.
 */
export function bladeSizeFor(
  nodeType: string | undefined,
  node: { radius?: number; biomass: number },
  parentRadius: number,
  maxLeafSize: number = DEFAULT_MAX_LEAF_SIZE,
): BladeSize | null {
  if (nodeType !== 'leaf' && nodeType !== 'cotyledon') return null;
  const cotyledon = nodeType === 'cotyledon';
  const length = cotyledon
    ? // A seed leaf is the seedling's first pair, not a lily pad twice the size of
      // the foliage that follows it: 6.2 radii let a cotyledon reach 0.54 m and
      // swallow the whole shoot.
      clamp(parentRadius * 5.4, 0.28, maxLeafSize)
    : clamp(
        // 20 radii of the node the blade leaves, not 14: on a 0.5 m internode a
        // 0.17 m leaf is a paper flag, and the canopy came out as bare stems with
        // leaves pinned to them. The floor keeps a seedling's first leaf visible
        // and the ceiling keeps a mature leaf from swallowing the shoot.
        resolveDrawnRadius(nodeType, node.radius, node.biomass) * 20,
        0.2,
        // A leaf should cover the stem it hangs on: the server grows internodes
        // at 0.35 m, so a 0.36 m cap let the canopy just miss its own spacing and
        // the shoot read as a bare mast. 0.42 is a bit over one internode without
        // turning a leaf into a paddle.
        Math.min(0.42, maxLeafSize),
      );
  // A true leaf is an ovate blade, not a sliver: at 0.66 the lamina read as a
  // grass blade beside its own stem, and the packed path drew it even narrower.
  return { length, width: length * (cotyledon ? 0.88 : 0.74) };
}
