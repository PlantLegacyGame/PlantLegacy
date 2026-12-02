import * as THREE from 'three';

/** How one blade leaves its node: the direction it runs, and its face normal. */
export interface BladeFrame {
  /** From the base of the blade to its tip. */
  forward: THREE.Vector3;
  /** Out of the upper face of the lamina. */
  normal: THREE.Vector3;
}

/**
 * The frame a leaf's blade is drawn in.
 *
 * One rule, in one place. The mesh renderer and the WebGPU builder both build
 * their laminae from this: without it the same plant had two canopies, because
 * the mesh path forced the blade's rise while the packed path spiralled it
 * around the stem by a golden angle and took its face normal from a hash. A
 * blade is a surface, so its pitch is most of what it looks like from the
 * game's low camera: a leaf that leaves the shoot at 30 degrees is a broad
 * paddle from above and a wire from the side.
 *
 * `axis` is the direction of the part the blade leaves; `angle` turns the blade
 * about that axis, which is how a whorl of leaves shares one shoot.
 */
export function bladeFrameFor(axis: THREE.Vector3, angle: number, isCotyledon = false): BladeFrame {
  const safeAxis = axis.lengthSq() < 1e-6 ? new THREE.Vector3(0, 1, 0) : axis.clone().normalize();

  // A blade leaves sideways from the shoot. A cotyledon is the exception: it
  // leaves along its own node's direction, because the pair grows out of the
  // seed where the stem is vertical and a horizontal cross product is
  // degenerate - both seed leaves then pointed down +X as one round cap.
  const forward = new THREE.Vector3();
  if (isCotyledon) {
    forward.copy(safeAxis);
  } else {
    forward.set(safeAxis.x, 0, safeAxis.z);
    if (forward.lengthSq() < 1e-4) forward.set(Math.cos(angle), 0, Math.sin(angle));
    forward.normalize().applyAxisAngle(safeAxis, angle);
  }

  // A lamina leaves the shoot and rises before it levels off. Drawn flat the
  // blade was seen edge-on from the game's low camera and read as a wire with a
  // green smudge on it; the rise is what gives the canopy its silhouette.
  forward.y = Math.max(forward.y, isCotyledon ? 0.34 : 0.5);
  forward.normalize();

  const normal = new THREE.Vector3(0, 1, 0)
    .addScaledVector(forward, isCotyledon ? 0.1 : 0.2)
    .normalize();
  forward.addScaledVector(normal, -forward.dot(normal)).normalize();
  return { forward, normal };
}
