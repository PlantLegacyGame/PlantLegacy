/**
 * The globe's real relief normals, as a cube map.
 *
 * The globe is an icosphere: at the shipped detail its triangles are about a
 * kilometre across, so its shading can only carry hills that large. From orbit
 * the body therefore read as a smooth ball with a few provinces painted on it -
 * the terrain's own 900 m, 380 m and 160 m octaves exist in the field but not in
 * the mesh, and no amount of colour would put them back.
 *
 * This bakes the *actual* field's normals into a cube map: six faces, each texel
 * a direction on the sphere, the gradient of `planetReliefAt` at that direction.
 * The soil shader mixes them into the normal of far-relief fragments only, so
 * the globe is shaded by the terrain it is made of rather than by its facets.
 * Nothing is invented: every normal comes from the same function the server
 * validates growth against, and no colour is added.
 *
 * A cube rather than an equirectangular map because the play area is at the pole
 * - exactly where an equirectangular texture pinches - and a cube has no pole.
 */
import * as THREE from 'three';
import { type PlanetReliefParams, planetReliefAt } from './planetRelief.js';

/** Resolution of each cube face. 256 is ~0.6 km per texel on a 100 km body. */
export const RELIEF_NORMAL_CUBE_SIZE = 256;

const UP = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3(1, 0, 0);
const scratchDir = new THREE.Vector3();
const scratchEast = new THREE.Vector3();
const scratchNorth = new THREE.Vector3();
const scratchA = new THREE.Vector3();
const scratchB = new THREE.Vector3();

/**
 * Surface normal of the global relief at a direction, in planet-local space.
 *
 * `stepRad` is the angular half-step the gradient is taken over: about one
 * texel for the cube, larger for a mesh vertex.
 */
export function reliefNormalAt(
  params: PlanetReliefParams,
  radiusM: number,
  direction: THREE.Vector3,
  stepRad: number,
  out = new THREE.Vector3(),
): THREE.Vector3 {
  const radius = Math.max(1, radiusM);
  const dir = scratchDir.copy(direction).normalize();
  // East/north frame at this point; the pole needs a stable fallback axis.
  scratchEast.crossVectors(Math.abs(dir.y) > 0.98 ? SIDE : UP, dir).normalize();
  scratchNorth.crossVectors(dir, scratchEast).normalize();
  const step = Math.max(1e-6, stepRad);

  scratchA.copy(dir).addScaledVector(scratchEast, step).normalize();
  scratchB.copy(dir).addScaledVector(scratchEast, -step).normalize();
  const eastSlope =
    (planetReliefAt(scratchA, params) - planetReliefAt(scratchB, params)) / (2 * step * radius);

  scratchA.copy(dir).addScaledVector(scratchNorth, step).normalize();
  scratchB.copy(dir).addScaledVector(scratchNorth, -step).normalize();
  const northSlope =
    (planetReliefAt(scratchA, params) - planetReliefAt(scratchB, params)) / (2 * step * radius);

  return out
    .copy(dir)
    .addScaledVector(scratchEast, -eastSlope)
    .addScaledVector(scratchNorth, -northSlope)
    .normalize();
}

/** Direction of the texel at (i, j) on one cube face, three's face order. */
function faceDirection(face: number, u: number, v: number, out: THREE.Vector3): THREE.Vector3 {
  switch (face) {
    case 0:
      return out.set(1, -v, -u);
    case 1:
      return out.set(-1, -v, u);
    case 2:
      return out.set(u, 1, v);
    case 3:
      return out.set(u, -1, -v);
    case 4:
      return out.set(u, -v, 1);
    default:
      return out.set(-u, -v, -1);
  }
}

/**
 * Bake the relief normals into a cube map texture, in linear (non-colour) data.
 *
 * Canvases rather than raw `DataTexture` faces: `CubeTexture` from images takes
 * care of the flip and the face order, which is the one part of a cube map that
 * is easy to get wrong by hand.
 */
export function createReliefNormalCube(
  params: PlanetReliefParams,
  radiusM: number,
  size = RELIEF_NORMAL_CUBE_SIZE,
): THREE.CubeTexture {
  const texels = Math.max(16, Math.round(size));
  const faces: HTMLCanvasElement[] = [];
  const stepRad = Math.PI / 2 / texels;
  const normal = new THREE.Vector3();
  const dir = new THREE.Vector3();

  for (let face = 0; face < 6; face += 1) {
    const canvas = document.createElement('canvas');
    canvas.width = texels;
    canvas.height = texels;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('reliefNormalCube: no 2D canvas context');
    const image = context.createImageData(texels, texels);
    for (let j = 0; j < texels; j += 1) {
      const v = ((j + 0.5) / texels) * 2 - 1;
      for (let i = 0; i < texels; i += 1) {
        const u = ((i + 0.5) / texels) * 2 - 1;
        faceDirection(face, u, v, dir);
        reliefNormalAt(params, radiusM, dir, stepRad, normal);
        const offset = (j * texels + i) * 4;
        image.data[offset] = Math.round((normal.x * 0.5 + 0.5) * 255);
        image.data[offset + 1] = Math.round((normal.y * 0.5 + 0.5) * 255);
        image.data[offset + 2] = Math.round((normal.z * 0.5 + 0.5) * 255);
        image.data[offset + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    faces.push(canvas);
  }

  const texture = new THREE.CubeTexture(faces);
  texture.needsUpdate = true;
  // A normal, not a colour: no sRGB decode, and no mip chain - the faces are
  // sampled per fragment and the texel footprint at orbit is close to 1:1.
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}
