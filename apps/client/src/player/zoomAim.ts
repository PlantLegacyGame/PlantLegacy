/**
 * Where a wheel gesture is allowed to aim, and how far it moves the eye.
 *
 * The camera zooms toward what the middle of the screen sees, not toward
 * whatever was picked last. Two rules keep that honest:
 *
 * 1. The centre of the screen has to hit a *bounded* place. A ray into the sky,
 *    or past the drawn ground, is not a target: the orbit keeps the target it
 *    had instead of inventing one at infinity.
 * 2. In planet view the wheel changes altitude only. The orbit's subject is the
 *    body's centre, so a zoom must not steer the eye toward a clicked part of
 *    the surface; that steering is what made the globe swing while zooming.
 */

export interface ZoomAimPoint {
  x: number;
  y: number;
  z: number;
}

export interface ZoomAimBounds {
  /** Radius of the drawn ground around the body axis, metres. */
  terrainRadiusM: number;
  /** How far ahead of the eye a zoom target may sit, metres. */
  maxAheadM: number;
}

/**
 * Whether a wheel notch should re-aim the orbit at the viewport centre.
 *
 * Only closing in re-aims: zooming out is how the player sees what surrounds
 * them, and moving the target then would drag the frame somewhere they did not
 * ask for. A plant binding is a deliberate subject, so the wheel keeps that
 * framing instead of converting it to a patch of ground.
 */
export function groundZoomRetargets(
  deltaY: number,
  cameraBinding: string | null | undefined,
): boolean {
  return deltaY < 0 && cameraBinding !== 'plant';
}

/**
 * A screen-centre ground point, if it is a place the camera may zoom into.
 * Returns null for a miss, a point off the drawn ground, or one absurdly far
 * ahead of the eye — the caller then leaves the orbit target alone.
 */
export function boundedZoomTarget<T extends ZoomAimPoint>(
  point: T | null,
  eye: { x: number; z: number },
  bounds: ZoomAimBounds,
): T | null {
  if (!point) return null;
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) {
    return null;
  }
  const fromCentre = Math.hypot(point.x, point.z);
  if (!(fromCentre <= bounds.terrainRadiusM)) return null;
  const ahead = Math.hypot(point.x - eye.x, point.z - eye.z);
  if (!(ahead <= bounds.maxAheadM)) return null;
  return point;
}

/**
 * The altitude after one wheel step, held between the floor and the ceiling.
 *
 * `step` is a multiplier (below 1 closes in). The clamps are written against
 * the current altitude so a notch at the floor cannot push the eye out, and a
 * notch at the ceiling cannot pull it in.
 */
export function planetAltitudeAfterStep(
  altitudeM: number,
  step: number,
  floorM: number,
  ceilingM: number,
): number {
  if (!Number.isFinite(altitudeM) || !(step > 0)) return Math.max(0, altitudeM);
  const next = altitudeM * step;
  return Math.min(Math.max(next, Math.min(floorM, altitudeM)), Math.max(altitudeM, ceilingM));
}
