/**
 * A plant's scars, drawn.
 *
 * The server keeps one summary per season (`PlantSeasonRings`) and sends it with
 * the plant; this owns the visible half only, and it is scars: a dark patch on
 * each part whose tissue health has fallen below full. The season *rings* are no
 * longer drawn - a band on the soil around the plant's base was a cream disc
 * with a hole in it at the foot of a seed, and a record of the past is not worth
 * a decal on the ground. The summary still arrives and is still kept; nothing
 * draws it.
 *
 * Presentation only: nothing here decides damage, growth or a death.
 *
 * Everything is static. A scar is a record of what already happened, so there
 * is no per-frame update and no timer: the group is rebuilt when a plant's node
 * health changes, which is when a sync or a damage event arrives.
 */
import * as THREE from 'three';
import {
  plantBase,
  type ScarNodeView,
  type SeasonRingView,
  scarMarks,
} from './seasonRingLayout.ts';

/** The near-black a dead patch is drawn in. */
const SCAR_COLOUR = 0x2a1d16;

export interface SeasonRingsOptions {
  scene: THREE.Scene;
  /** Height of the drawn soil at a world position. */
  groundY: (x: number, z: number) => number;
}

export class SeasonRings {
  private readonly scene: THREE.Scene;
  private readonly groundY: (x: number, z: number) => number;
  private readonly groups = new Map<string, THREE.Group>();

  constructor(options: SeasonRingsOptions) {
    this.scene = options.scene;
    this.groundY = options.groundY;
  }

  /** Rebuild one plant's scars from the latest payload. */
  setPlant(plantId: string, rings: SeasonRingView[], nodes: ScarNodeView[]): void {
    this.remove(plantId);
    if (rings.length === 0 && nodes.length === 0) return;

    const group = new THREE.Group();
    group.name = `season-rings:${plantId}`;
    // The ground is passed in so the fallback can pick the node standing on the
    // soil rather than the end of a shoot that leans away from the crown.
    const base = plantBase(nodes, (x, z) => this.groundY(x, z));
    const baseX = base?.x ?? 0;
    const baseZ = base?.z ?? 0;
    // No season bands. They were drawn as a ring of rings on the soil at the
    // plant's own base - pale wood for a season that grew, a dark seam between -
    // and at the foot of a seed that is a cream disc with a hole in it. The
    // record they show lives in the plant's own scars below, which are on the
    // tissue that earned them instead of painted on the ground under it.
    for (const mark of scarMarks(nodes)) {
      const geometry = new THREE.SphereGeometry(mark.size, 8, 6);
      const material = new THREE.MeshBasicMaterial({
        color: SCAR_COLOUR,
        transparent: true,
        opacity: 0.45 + 0.45 * mark.severity,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geometry, material);
      // Flattened against the part it marks, so it reads as a lesion rather than
      // a bead hanging on the branch.
      mesh.scale.set(1, 0.45, 1);
      // A mark centred on the node sits inside the node's own mesh and is hidden
      // by it. Push it out to the part's skin on the side away from the stem,
      // where a lesion would actually be. The distance is the part's own size:
      // the old rule pushed by up to 12 cm whatever it was marking, which hung a
      // leaf's lesion off the edge of the blade instead of on it.
      const outward = Math.hypot(mark.x - baseX, mark.z - baseZ);
      const pushOut = Math.min(0.12, Math.max(0.004, mark.size));
      const dirX = outward === 0 ? 0 : (mark.x - baseX) / outward;
      const dirZ = outward === 0 ? 0 : (mark.z - baseZ) / outward;
      mesh.position.set(mark.x + dirX * pushOut, mark.y, mark.z + dirZ * pushOut);
      mesh.userData['scarOf'] = mark.id;
      group.add(mesh);
    }

    this.groups.set(plantId, group);
    this.scene.add(group);
  }

  remove(plantId: string): void {
    const group = this.groups.get(plantId);
    if (!group) return;
    this.scene.remove(group);
    for (const child of group.children) {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) for (const one of material) one.dispose();
        else material.dispose();
      }
    }
    this.groups.delete(plantId);
  }

  clear(): void {
    for (const plantId of Array.from(this.groups.keys())) this.remove(plantId);
  }

  dispose(): void {
    this.clear();
  }
}
