/**
 * T60: draw the legal direction envelope as a translucent spherical band.
 *
 * The band is built from `growthEnvelopeFor`, which derives its latitude
 * bounds from the same `NODE_GROWTH_CONSTRAINTS` the server validates. This
 * module owns only the mesh; the caller owns the aim state and the DOM words.
 */
import { growthEnvelopeFor } from '@plant-legacy/shared/growth';
import * as THREE from 'three';

export interface GrowthEnvelopeStyle {
  opacity: number;
  edgeOpacity: number;
  arcSegments: number;
  lineWidth: number;
}

export interface GrowthEnvelopeMeshInput extends GrowthEnvelopeStyle {
  nodeType: string;
  radius: number;
}

const ENVELOPE_INK = 0x9ede63;

function disposeChildren(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const material = child.material;
      if (Array.isArray(material)) for (const entry of material) entry.dispose();
      else material.dispose();
    }
  }
}

/**
 * Rebuild only when the shape inputs change. The caller runs this every frame,
 * but the mesh is static while the player drags; only its position moves.
 */
export function rebuildGrowthEnvelope(group: THREE.Group, input: GrowthEnvelopeMeshInput): void {
  const segments = Math.max(8, Math.floor(input.arcSegments));
  const radius = Math.max(0.001, input.radius);
  const key = [
    input.nodeType,
    radius.toFixed(4),
    segments,
    input.opacity.toFixed(3),
    input.edgeOpacity.toFixed(3),
    input.lineWidth.toFixed(4),
  ].join('|');
  if (group.userData.envelopeKey === key) return;
  group.userData.envelopeKey = key;
  disposeChildren(group);

  const envelope = growthEnvelopeFor(input.nodeType);
  const fillMaterial = new THREE.MeshBasicMaterial({
    color: ENVELOPE_INK,
    transparent: true,
    opacity: Math.max(0, Math.min(1, input.opacity)),
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  const edgeMaterial = new THREE.MeshBasicMaterial({
    color: ENVELOPE_INK,
    transparent: true,
    opacity: Math.max(0, Math.min(1, input.edgeOpacity)),
    depthTest: false,
    depthWrite: false,
  });

  for (const band of envelope.bands) {
    const low = Math.max(-1, Math.min(1, band.lowY));
    const high = Math.max(-1, Math.min(1, band.highY));
    const start = Math.acos(high);
    const end = Math.acos(low);
    if (end > start + 1e-5) {
      const fill = new THREE.Mesh(
        new THREE.SphereGeometry(
          radius,
          segments,
          Math.max(2, Math.ceil(segments / 4)),
          0,
          Math.PI * 2,
          start,
          end - start,
        ),
        fillMaterial,
      );
      fill.renderOrder = 995;
      group.add(fill);
    }

    // Edge rings are what make the band read as a boundary rather than a haze.
    // A band pinned at a pole has no horizontal ring to draw there.
    for (const y of [low, high]) {
      const ringRadius = Math.sqrt(Math.max(0, 1 - y * y)) * radius;
      if (ringRadius < 1e-5) continue;
      const edge = new THREE.Mesh(
        new THREE.TorusGeometry(
          ringRadius,
          Math.max(0.0005, input.lineWidth),
          6,
          Math.max(16, segments * 2),
        ),
        edgeMaterial,
      );
      edge.position.y = y * radius;
      edge.rotation.x = Math.PI / 2;
      edge.renderOrder = 995;
      edge.userData.envelopeEdge = true;
      group.add(edge);
    }
  }
}
