import type * as THREE from 'three';

/**
 * The legacy numeric organ class a server node type is drawn as.
 *
 * `type` predates `nodeType`: the visual tables index by these five classes
 * while the server speaks exact organ names. The mapping lived as a copy in
 * `main.ts` (four of them) and again in Plant Lab, and a copy that drifts is
 * how a flower becomes a stem only in one renderer. This is the one table; the
 * fallback is the root class, matching every existing caller.
 */
const WIRE_NODE_CLASS: Record<string, number> = {
  seed: 4,
  // Roots: drawn underground, thin and pale, never in the body box.
  radicle: 0,
  root: 0,
  lateral_root: 0,
  rhizome: 0,
  tuber: 0,
  pneumatophore: 0,
  // Shoots: wood and the runner, all stem class.
  stem: 1,
  branch: 1,
  trunk: 1,
  culm: 1,
  stolon: 1,
  thorn: 1,
  vine: 2,
  // Blades: one blade per node, whatever the organ is called.
  leaf: 3,
  cotyledon: 3,
  flower: 3,
  spore_sac: 3,
  floating_leaf: 3,
};

export function wireNodeClass(type: string | undefined): number {
  return type === undefined ? 0 : (WIRE_NODE_CLASS[type] ?? 0);
}

/**
 * PlantNodeData represents a single node in a plant's graph as the client
 * receives it.
 *
 * Supports the legacy (type: number) format for backward compatibility. It is
 * declared here, rather than in `PlantRenderer.ts`, so the visual tables, the
 * GPU packer and the renderers can share it without importing the renderer
 * class back.
 */
export interface PlantNodeData {
  id: string;
  position: THREE.Vector3;
  /** Legacy: 0 = root, 1 = stem/trunk/branch, 2 = leaf */
  type: number;
  /** New: exact server node type (e.g. 'seed', 'radicle', 'root', 'stem', 'leaf', etc.) */
  nodeType?: string;
  radius: number;
  parentId: string | null;
  children?: string[];
  age: number;
  health: number;
  /** Server bitmask of acquired mutations; see renderers/plant/mutations.ts. */
  mutationFlags: number;
  /** Mutation ids, when the server sends names instead of the bitmask. */
  mutations?: string[];
  biomass: number;
  isOwnPlant?: boolean;
  /** Server plant id, so per-plant appearance survives the flat node list. */
  plantId?: string;
  spawnTime?: number;
  growthProgress?: number;
  isSeed?: boolean;
  layer?: 'root' | 'canopy';
  // Server-authoritative parent attachment position for growth animation sync
  parentAttachX?: number;
  parentAttachY?: number;
  parentAttachZ?: number;
  /** Where along the parent's own segment this node leaves it (1 = its end). */
  attachFraction?: number;
  /**
   * Joint offset from the parent's drawn position, in metres.
   *
   * A streamed crawl pose is interpolated, so the attachment point cannot be
   * taken from the packet while the node positions are still easing: it is a
   * fixed offset on the same rigid body and is re-derived from the parent's
   * drawn position every frame.
   */
  parentAttachOffsetX?: number;
  parentAttachOffsetY?: number;
  parentAttachOffsetZ?: number;
  // Server-authoritative target position where a growing node ends up.
  // When present and growthProgress < 1, the connector tube/segment runs from
  // the parent to this target (scaled by growthProgress), so new growth is
  // drawn connected to its parent instead of as a zero-length blob.
  targetX?: number;
  targetY?: number;
  targetZ?: number;
}
