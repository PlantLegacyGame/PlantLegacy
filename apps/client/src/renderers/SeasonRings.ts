/**
 * A plant's seasons and its scars, drawn.
 *
 * The server keeps one summary per season (`PlantSeasonRings`) and sends it with
 * the plant; this owns the visible half only. A ring is a band on the ground
 * around the plant's base, one per season, widening outward; a scar is a dark
 * patch on each part whose tissue health has fallen below full. Both are
 * presentation: nothing here decides damage, growth or a death.
 *
 * Everything is static. Rings are a record of what already happened, so there is
 * no per-frame update and no timer: the group is rebuilt when a plant's rings or
 * node health change, which is when a sync or a damage event arrives.
 */
import * as THREE from 'three';
import {
  plantBase,
  ringLayout,
  type ScarNodeView,
  type SeasonRingView,
  scarMarks,
} from './seasonRingLayout.ts';

export interface SeasonRingsOptions {
  scene: THREE.Scene;
  /** Height of the drawn soil at a world position. */
  groundY: (x: number, z: number) => number;
}

/**
 * Pale wood for a season that grew, dark for one that lost tissue, and the
 * near-black the lesions and the seams are drawn in.
 *
 * These were bark mid-tones first and read as a damp patch on the sand: a season
 * the plant grew and a season it was eaten looked like the same puddle. The
 * healthy wood is deliberately lighter than the soil so the bands separate from
 * the ground they lie on.
 */
const HEALTHY_COLOUR = 0xcbb894;
const DAMAGED_COLOUR = 0x33231a;
const SCAR_COLOUR = 0x2a1d16;
/** A dark seam at each season boundary, so the rings can be counted. */
const SEAM_COLOUR = 0x241811;
const SEAM_WIDTH_M = 0.005;
/** Lift above the ground, so a ring is not z-fighting the soil it lies on. */
const RING_LIFT_M = 0.012;

export class SeasonRings {
  private readonly scene: THREE.Scene;
  private readonly groundY: (x: number, z: number) => number;
  private readonly groups = new Map<string, THREE.Group>();

  constructor(options: SeasonRingsOptions) {
    this.scene = options.scene;
    this.groundY = options.groundY;
  }

  /** Rebuild one plant's rings and scars from the latest payload. */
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
    if (base) {
      const bands = ringLayout(rings, base.radiusM);
      const baseGround = this.groundY(base.x, base.z);
      for (const band of bands) {
        const geometry = new THREE.RingGeometry(band.innerRadius, band.outerRadius, 48);
        // A ring is flat and the soil is not. Laying it level made it cut into
        // the hillside on one side and hang over the other, so every vertex is
        // pulled to the ground it crosses and the band drapes over the slope.
        geometry.rotateX(-Math.PI / 2);
        this.drape(geometry, base.x, base.z, baseGround);
        const material = new THREE.MeshBasicMaterial({
          color: new THREE.Color(HEALTHY_COLOUR).lerp(new THREE.Color(DAMAGED_COLOUR), band.damage),
          transparent: true,
          opacity: band.opacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(base.x, baseGround + RING_LIFT_M, base.z);
        mesh.userData['seasonRing'] = band.season;
        group.add(mesh);

        // The seam: without it three similar bands read as one brown puddle.
        const seam = new THREE.RingGeometry(
          Math.max(band.innerRadius, band.outerRadius - SEAM_WIDTH_M),
          band.outerRadius + SEAM_WIDTH_M * 0.5,
          48,
        );
        seam.rotateX(-Math.PI / 2);
        this.drape(seam, base.x, base.z, baseGround);
        const seamMesh = new THREE.Mesh(
          seam,
          new THREE.MeshBasicMaterial({
            color: SEAM_COLOUR,
            transparent: true,
            opacity: 0.5 + 0.3 * band.damage,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        seamMesh.position.set(base.x, baseGround + RING_LIFT_M * 2, base.z);
        seamMesh.userData['seasonSeam'] = band.season;
        group.add(seamMesh);
      }
    }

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

  /** Pull a level ring geometry onto the drawn ground it lies over. */
  private drape(
    geometry: THREE.BufferGeometry,
    originX: number,
    originZ: number,
    originY: number,
  ): void {
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i += 1) {
      const x = positions.getX(i) + originX;
      const z = positions.getZ(i) + originZ;
      positions.setY(i, this.groundY(x, z) - originY);
    }
    positions.needsUpdate = true;
    geometry.computeBoundingSphere();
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

  /** Rings drawn for a plant, for the dev panel and tests. */
  ringCount(plantId: string): number {
    const group = this.groups.get(plantId);
    if (!group) return 0;
    return group.children.filter((child) => child.userData['seasonRing'] !== undefined).length;
  }

  dispose(): void {
    this.clear();
  }
}
