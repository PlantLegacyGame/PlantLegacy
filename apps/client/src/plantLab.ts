/**
 * Plant Lab: the game's own plant, at a scale you can walk around.
 *
 * This page exists to answer one question quickly: "what will a mutation look
 * like on a real plant?" It therefore draws with the **shipping mesh path** -
 * `MeshPlantRenderer`, the same organ specs, palette, joints, spines, bark and
 * mutation looks the game uses - rather than with stand-in tubes. Two bodies
 * stand side by side: the left one holds no mutation, the right one holds the
 * selected one, so a style's tint, glow, variegation, bark thickness and spines
 * are compared against the same plant without it.
 *
 * Everything that decides appearance is data: `/config/palette` paints the
 * organs, `/config/mutation_visuals` is the 45-style table, `/config/mutations`
 * carries the shape effects (petal count, leaf and seed scale) and
 * `/config/growth` sizes the skeleton. Nothing here re-derives a colour or a
 * radius, which is the whole point: a lab that invents its own numbers proves
 * nothing about the game.
 *
 * Controls: [ and ] step through the styles, 0 clears to neutral, 1-3 set the
 * mutation level, G hides the ground, drag to orbit.
 */

import {
  isRootOrgan,
  nodeAttachmentPoint,
  nodeRenderRadius,
  resolveAttachFraction,
  seedBodyHalfHeight,
} from '@plant-legacy/shared/growth';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadPaletteConfig } from './config/clientConfig.ts';
import { fetchConfigDocument } from './config/configSource.js';
import { applyGrowthGeometry } from './config/growthGeometryConfig.js';
import { parseMutationVisuals } from './config/mutationVisuals.ts';
import { getPlantRendererConfig, loadPlantRendererConfig } from './config/plantRendererConfig.ts';
import { applyOrganPalette, MeshPlantRenderer } from './renderers/MeshPlantRenderer.ts';
import { bladeSizeFor, DEFAULT_MAX_LEAF_SIZE } from './renderers/plant/bladeSize.ts';
import {
  configureMutationVisuals,
  lookFromMutations,
  type MutationLookStack,
  type MutationVisualStyle,
} from './renderers/plant/mutations.ts';
import { type PlantNodeData, wireNodeClass } from './renderers/plant/plantNodeData.ts';
import { measureDrawnPlant } from './renderers/webgpu/PlantMeshBuilder.ts';
import { WebGPUDevice } from './renderers/webgpu/WebGPUDevice.ts';
import { WebGPURenderer } from './renderers/webgpu/WebGPURenderer.ts';

// ---------- scene ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8fb6c9');
scene.fog = new THREE.Fog('#8fb6c9', 6, 16);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.01, 60);
camera.position.set(2.4, 1.3, 3.1);

const canvasRenderer = new THREE.WebGLRenderer({ antialias: true });
canvasRenderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
canvasRenderer.setSize(window.innerWidth, window.innerHeight);
canvasRenderer.shadowMap.enabled = true;
// `PCFSoftShadowMap` was removed from three (r180+): assigning it logs a
// deprecation warning and quietly falls back to `PCFShadowMap`.
canvasRenderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(canvasRenderer.domElement);

const controls = new OrbitControls(camera, canvasRenderer.domElement);
controls.target.set(0, 0.35, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 0.4;
controls.maxDistance = 12;

scene.add(new THREE.HemisphereLight('#cfe7f5', '#4a3b28', 1.15));
const sun = new THREE.DirectionalLight('#fff3d6', 2.1);
sun.position.set(2.2, 3.4, 1.8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -4;
sun.shadow.camera.right = 4;
sun.shadow.camera.top = 4;
sun.shadow.camera.bottom = -4;
sun.shadow.bias = -0.0009;
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.CircleGeometry(5, 64),
  new THREE.MeshStandardMaterial({ color: '#6d4f34', roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(7, 35, '#8a6b47', '#7a5c3d');
grid.position.y = 0.001;
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.22;
scene.add(grid);

// ---------- the skeleton ----------
interface GrowthPayload {
  node_lengths?: Record<string, number>;
  node_costs?: Record<string, number>;
  seed_body_height_ratio?: number;
}

/**
 * The lab's fallback for an empty world: two bodies, not one.
 *
 * `grown` is a plant the way the game grows one - a root plate, two flat
 * cotyledons, a stack of stem internodes with alternating foliage, one branch
 * and a bloom. A single body carrying all nineteen organs was a sculpture: a
 * bark sleeve on a seedling, a pad in the canopy, a runner dragging the
 * silhouette sideways. So the mutation-only organs live on `samples` instead, a
 * small display laid out on the soil beside the plant - and the mutation preview
 * stays about a plant.
 */
/**
 * The parent as the shared attach rule wants it: its live position, and the
 * start of its own segment when it shipped one. The builder and the HUD's guard
 * both read a parent through here, so neither can describe it differently.
 */
const attachmentPart = (parent: PlantNodeData) => ({
  x: parent.position.x,
  y: parent.position.y,
  z: parent.position.z,
  nodeType: parent.nodeType,
  radius: parent.radius,
  biomass: parent.biomass,
  segmentStart:
    parent.parentAttachX !== undefined &&
    parent.parentAttachY !== undefined &&
    parent.parentAttachZ !== undefined
      ? { x: parent.parentAttachX, y: parent.parentAttachY, z: parent.parentAttachZ }
      : undefined,
});

/** Where a child leaves `parent`: the shared rule, never an offset invented here. */
const attachPoint = (
  parent: PlantNodeData,
  dir: THREE.Vector3,
  fraction: number,
): THREE.Vector3 => {
  const point = nodeAttachmentPoint(
    attachmentPart(parent),
    { x: dir.x, y: dir.y, z: dir.z },
    fraction,
  );
  return new THREE.Vector3(point.x, point.y, point.z);
};

/**
 * A lab body. `grown` is a plant the way the game grows one; `samples` is a
 * small display of the organs a grown body does not carry. Both are placed by the
 * same code, so a sample cannot drift from the rules the plant obeys.
 */
type LabBody = 'grown' | 'samples';

function buildPlant(
  lengths: Record<string, number>,
  costs: Record<string, number>,
  plantId: string,
  offset: THREE.Vector3,
  branchFraction: number,
  body: LabBody = 'grown',
): PlantNodeData[] {
  const length = (type: string) => lengths[type] ?? 0.2;
  const cost = (type: string) => costs[type] ?? 1;

  const nodes: PlantNodeData[] = [];
  const origin = offset.clone();

  const add = (
    type: string,
    parent: PlantNodeData | null,
    direction: THREE.Vector3,
    attachFraction = 1,
  ): PlantNodeData => {
    const dir = direction.clone().normalize();
    // A lateral leaves `attachFraction` along the parent's **own segment** (its
    // shipped start to its position); a seed's child leaves the coat surface.
    // This used to be the parent's tip plus a fixed 2 cm, whatever the fraction
    // said, so a branch at 0.6 hung beside the trunk instead of budding from it.
    const start = parent ? attachPoint(parent, dir, attachFraction) : origin.clone();
    const position = start.clone().addScaledVector(dir, length(type));
    // A child is never wider than the part carrying it. Every organ's radius
    // used to come from its own table entry alone, so a branch could be fatter
    // than the stem it left and the fork's knuckle grew to cover the thickest
    // child - a ball on a stalk. The server's radii are allometric for exactly
    // this reason; the lab applies the same rule to what it places.
    const tableRadius = nodeRenderRadius(type, cost(type));
    const carryingRadius = parent ? parent.radius : 0;
    const radius =
      carryingRadius > 0.02 ? Math.min(tableRadius, carryingRadius * 0.9) : tableRadius;
    const node: PlantNodeData = {
      id: `${plantId}:${type}:${nodes.length}`,
      plantId,
      position,
      // The wire's own organ class, not a second mapping: the WebGPU builder
      // reads `type` for its leaf (3) and seed (4) passes, and a class table
      // that disagrees with the packet draws a seed as a stem there.
      type: wireNodeClass(type),
      nodeType: type,
      radius,
      parentId: parent?.id ?? null,
      children: [],
      age: 0,
      health: 1,
      mutationFlags: 0,
      biomass: cost(type),
      isOwnPlant: false,
      growthProgress: 1,
      isSeed: type === 'seed',
      layer: type === 'seed' || isRootOrgan(type) ? 'root' : 'canopy',
      ...(parent
        ? {
            parentAttachX: start.x,
            parentAttachY: start.y,
            parentAttachZ: start.z,
            attachFraction,
          }
        : {}),
    };
    parent?.children?.push(node.id);
    nodes.push(node);
    return node;
  };

  const seed = add('seed', null, new THREE.Vector3(0, 1, 0));

  // The sample display carries the organs a grown body does not: a runner with
  // its storage and its breathing root, a woody trunk, a culm and its pad, a
  // thorn, a vine and a spore sac. It is small, and it stands beside the plant
  // rather than pretending to be one.
  if (body === 'samples') {
    addOrganSamples(add, seed);
    return nodes;
  }

  // --- roots ----------------------------------------------------------------
  // A root plate: the radicle goes down, the root turns out under the plant and
  // two feeders spread from it. No runner, no tuber, no breathing root - those
  // are mutations, and they belong on the sample display.
  const radicle = add('radicle', seed, new THREE.Vector3(0.25, -1, 0.1));
  const root = add('root', radicle, new THREE.Vector3(0.6, -1, 0.15));
  add('lateral_root', root, new THREE.Vector3(0.9, -0.25, 0.35), branchFraction);
  add('lateral_root', root, new THREE.Vector3(-0.85, -0.5, -0.3), branchFraction);

  // --- shoot ----------------------------------------------------------------
  // Cotyledons are the seed's first leaves and lie almost flat; they are not two
  // upright blades on the stem.
  add('cotyledon', seed, new THREE.Vector3(0.92, 0.28, 0.15));
  add('cotyledon', seed, new THREE.Vector3(-0.92, 0.28, -0.15));
  // A shoot is a stack of green internodes, the way the game's own bodies grow:
  // a stem continues into another stem, and foliage alternates up the column.
  let column = add('stem', seed, new THREE.Vector3(0.05, 1, 0.02));
  for (let internode = 0; internode < 2; internode += 1) {
    const side = internode % 2 === 0 ? 1 : -1;
    column = add('stem', column, new THREE.Vector3(0.07 * side, 1, 0.03 * side));
    // Leaves spread out to the side and slightly up: a blade seen edge-on reads
    // as a spike. They sit along the internode rather than only at its tip, so
    // the shoot is a leafy column instead of a mast with flags at the joints.
    add('leaf', column, new THREE.Vector3(0.85 * side, 0.35, 0.25 * side), 0.45);
    add('leaf', column, new THREE.Vector3(-0.5 * side, 0.4, -0.75 * side), 0.9);
  }

  // One branch, one leaf of its own and a bloom at its tip: a young plant, the
  // way the game grows one before any mutation widens the menu.
  const branch = add('branch', column, new THREE.Vector3(0.75, 0.4, 0.25));
  add('leaf', branch, new THREE.Vector3(0.55, 0.55, 0.15));
  add('flower', branch, new THREE.Vector3(0.25, 0.95, 0.25));

  return nodes;
}

/**
 * The organs a grown plant does not carry, on a small display sample.
 *
 * A body that carries every organ at once read as a sculpture, not a plant: the
 * trunk was a bark sleeve on a seedling, the pad hung in the canopy, and the
 * runner dragged the silhouette sideways. So the grown body stays a plant, and
 * the mutation-only organs are shown here instead - a sample sheet standing on
 * the soil beside it, at the same scale the rules place them at.
 */
function addOrganSamples(
  add: (
    type: string,
    parent: PlantNodeData | null,
    direction: THREE.Vector3,
    attachFraction?: number,
  ) => PlantNodeData,
  seed: PlantNodeData,
): void {
  // A specimen row, not a plant: a runner grown along the soil in three
  // segments, with one organ standing on each so every part reads on its own.
  // A single 50 cm runner put all of them on top of each other.
  const runnerA = add('rhizome', seed, new THREE.Vector3(1, 0.02, 0));
  add('tuber', runnerA, new THREE.Vector3(0.2, -0.5, -0.8), 0.5);
  const runnerB = add('rhizome', runnerA, new THREE.Vector3(1, 0.01, 0.06));
  add('pneumatophore', runnerB, new THREE.Vector3(0.05, 1, -0.2), 0.35);
  const trunk = add('trunk', runnerB, new THREE.Vector3(0.2, 1, 0.1), 0.8);
  add('thorn', trunk, new THREE.Vector3(0.75, 0.1, 0.55), 0.5);
  add('vine', trunk, new THREE.Vector3(-0.6, 0.7, 0.35), 0.8);
  add('spore_sac', trunk, new THREE.Vector3(0.1, 1, 0.15));
  const runnerC = add('rhizome', runnerB, new THREE.Vector3(1, 0.01, -0.04));
  add('stolon', runnerC, new THREE.Vector3(0.95, 0.02, 0.3), 0.6);
  // The culm stands at the head of the row, so its pad reads above the rest.
  const culm = add('culm', seed, new THREE.Vector3(0.05, 1, 0.1));
  add('floating_leaf', culm, new THREE.Vector3(0.92, 0.05, 0.2));
}

// ---------- a real plant, from the server ----------

/** The subset of a wire node the lab draws. `nodeWireFields` sends more. */
interface WireNode {
  id: string;
  type: string;
  layer?: 'root' | 'canopy';
  x: number;
  y: number;
  z: number;
  biomass: number;
  health?: number;
  age?: number;
  parentId: string | null;
  children?: string[];
  radius?: number;
  growthProgress?: number;
  growthTimeSeconds?: number;
  isSeed?: boolean;
  mutationFlags?: number;
  parentAttachX?: number;
  parentAttachY?: number;
  parentAttachZ?: number;
  attachFraction?: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
}

interface PlantInspection {
  plantId: string;
  nodeCount: number;
  nodes: WireNode[];
}

/**
 * One live plant's node array, from `/dev/plant`.
 *
 * The route is the server's own dev-only read of `PlantWorld` and serializes
 * with `nodeWireFields`, so this is the geometry `PLANT_SYNC` would carry - not
 * a second description of a plant that only the lab believes in.
 */
async function loadRealPlant(plantId: string): Promise<PlantInspection | null> {
  try {
    const response = await fetch(`/dev/plant?id=${encodeURIComponent(plantId)}`);
    if (!response.ok) return null;
    const body = (await response.json()) as {
      ok?: boolean;
      plant?: { id: string; nodeCount: number; nodes: WireNode[] };
    };
    if (!body.ok || !body.plant) return null;
    return {
      plantId: body.plant.id,
      nodeCount: body.plant.nodeCount,
      nodes: body.plant.nodes,
    };
  } catch {
    return null;
  }
}

/**
 * The biggest plant the server currently holds, if there is a grown one.
 *
 * The lab's own specimen is a stand-in: fine for checking a colour, useless for
 * checking a joint, because it is not geometry the game grew. When the world has
 * a real plant - a bot, the gallery, a live player - the lab shows that instead
 * and only falls back to the specimen for an empty world.
 */
async function loadGrownServerPlant(): Promise<PlantInspection | null> {
  try {
    const response = await fetch('/dev/plant');
    if (!response.ok) return null;
    const body = (await response.json()) as {
      ok?: boolean;
      plants?: Array<{ id: string; nodeCount: number }>;
    };
    if (!body.ok || !body.plants || body.plants.length === 0) return null;
    const grown = [...body.plants].sort((a, b) => b.nodeCount - a.nodeCount)[0];
    // A seed is not a plant: a one- or two-node body shows no joint either.
    if (!grown || grown.nodeCount < 6) return null;
    return await loadRealPlant(grown.id);
  } catch {
    return null;
  }
}

interface Bounds {
  centerX: number;
  centerZ: number;
  baseY: number;
  height: number;
  width: number;
  depth: number;
}

/** The part of a node the draw-space bounds need, for both wire and built nodes. */
interface BoundsItem {
  id: string;
  parentId: string | null;
  type: string;
  x: number;
  y: number;
  z: number;
  radius?: number;
  biomass: number;
}

/**
 * The drawn extent of a plant, in its own metres.
 *
 * A plant is framed by its body above the soil: the ground is drawn and hides
 * the rest, in the game and in the lab alike.
 */
function measureBounds(items: readonly BoundsItem[]): Bounds {
  const byId = new Map(items.map((node) => [node.id, node]));
  // The soil is where the seed sits, not the deepest root tip. The server's root
  // node is the seed's base contact point, so taking the lowest drawn point as
  // the floor lifted the whole root system — hairs, fissures and all — above the
  // lab's ground plane, where nothing hid it the way soil does in the game.
  const soilY = items.find((node) => node.type === 'seed')?.y ?? Number.POSITIVE_INFINITY;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  for (const node of items) {
    // Underground parts are drawn but not framed: the camera fits the plant the
    // game shows, standing on the soil.
    if (node.y < soilY) continue;
    // A plant is more than its node positions. A blade is drawn out from the tip
    // and reaches a whole blade length past it, and a seed is a body around its
    // base, so fitting positions alone cropped the canopy off the top of the
    // frame. The reach is the drawn organ's own size, from the rules that draw it.
    const drawnRadius = node.radius ?? nodeRenderRadius(node.type, node.biomass);
    const parent = node.parentId === null ? undefined : byId.get(node.parentId);
    const parentRadius = parent
      ? (parent.radius ?? nodeRenderRadius(parent.type, parent.biomass))
      : 0;
    const blade = bladeSizeFor(
      node.type,
      { radius: node.radius, biomass: node.biomass },
      parentRadius,
      DEFAULT_MAX_LEAF_SIZE,
    );
    const reach = Math.max(
      drawnRadius,
      blade?.length ?? 0,
      node.type === 'seed' ? seedBodyHalfHeight(drawnRadius) : 0,
    );
    minX = Math.min(minX, node.x - reach);
    maxX = Math.max(maxX, node.x + reach);
    minY = Math.min(minY, node.y - reach);
    maxY = Math.max(maxY, node.y + reach);
    minZ = Math.min(minZ, node.z - reach);
    maxZ = Math.max(maxZ, node.z + reach);
  }
  const floor = Number.isFinite(soilY) ? soilY : minY;
  return {
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
    baseY: floor,
    height: maxY - floor,
    width: maxX - minX,
    depth: maxZ - minZ,
  };
}

/** A live plant's bounds: the body above its soil line. */
const boundsOf = (nodes: readonly WireNode[]): Bounds => measureBounds(nodes);

/**
 * The lab's own specimen. Above ground by default - a plant in soil is framed
 * the way the game frames one - or whole, roots included, when the ground is
 * hidden.
 */
const boundsOfSkeleton = (nodes: readonly PlantNodeData[]): Bounds =>
  measureBounds(
    nodes.map((node) => ({
      id: node.id,
      parentId: node.parentId,
      type: node.nodeType ?? '',
      x: node.position.x,
      y: node.position.y,
      z: node.position.z,
      radius: node.radius,
      biomass: node.biomass,
    })),
  );

/**
 * Map one live plant into draw space at `offsetX`.
 *
 * Positions are simulation-frame metres; the lab has no planet transform, so
 * the only change is the recentring and the side offset that puts two copies
 * side by side. Ids carry the copy's plant id so both can live in one renderer.
 */
function nodesFromWire(
  wire: WireNode[],
  plantId: string,
  offsetX: number,
  bounds: Bounds,
  growthSeconds: Map<string, number>,
): PlantNodeData[] {
  const idOf = (id: string) => `${plantId}:${id}`;
  const placeX = (x: number) => x - bounds.centerX + offsetX;
  const placeY = (y: number) => y - bounds.baseY;
  const placeZ = (z: number) => z - bounds.centerZ;
  return wire.map((node) => {
    const attach =
      node.parentAttachX !== undefined &&
      node.parentAttachY !== undefined &&
      node.parentAttachZ !== undefined
        ? {
            parentAttachX: placeX(node.parentAttachX),
            parentAttachY: placeY(node.parentAttachY),
            parentAttachZ: placeZ(node.parentAttachZ),
            attachFraction: node.attachFraction,
          }
        : {};
    const target =
      node.targetX !== undefined && node.targetY !== undefined && node.targetZ !== undefined
        ? {
            targetX: placeX(node.targetX),
            targetY: placeY(node.targetY),
            targetZ: placeZ(node.targetZ),
          }
        : {};
    // The SDF and WebGPU paths animate emergence from `now - spawnTime`, so 0
    // would draw a growing part as if it appeared at epoch zero. The duration is
    // the server's, and the arithmetic matches `main.ts`'s live packet.
    const progress = node.growthProgress ?? 1;
    const seconds = node.growthTimeSeconds ?? 0;
    const spawnTime = seconds > 0 ? performance.now() - progress * seconds * 1000 : 0;
    if (seconds > 0) growthSeconds.set(idOf(node.id), seconds);
    return {
      id: idOf(node.id),
      plantId,
      position: new THREE.Vector3(placeX(node.x), placeY(node.y), placeZ(node.z)),
      type: wireNodeClass(node.type),
      nodeType: node.type,
      radius: node.radius ?? nodeRenderRadius(node.type, node.biomass),
      parentId: node.parentId === null ? null : idOf(node.parentId),
      children: (node.children ?? []).map(idOf),
      age: node.age ?? 0,
      health: node.health ?? 1,
      mutationFlags: node.mutationFlags ?? 0,
      biomass: node.biomass,
      isOwnPlant: false,
      growthProgress: progress,
      spawnTime,
      isSeed: node.isSeed ?? node.type === 'seed',
      // `WireNode.layer` is already `'root' | 'canopy' | undefined`, and an
      // absent layer must stay absent rather than defaulting into the root pass.
      layer: node.layer,
      ...attach,
      ...target,
    };
  });
}

/**
 * Fit the camera, fog, ground and shadow box to a plant of real size.
 *
 * `floorY` is the bottom of the framed body in draw space: the soil (0) for a
 * live plant, which is shifted to stand on it, or the deepest root tip for the
 * lab's own specimen, which is shown whole.
 */
function frameRealPlant(bounds: Bounds, spacing: number, floorY = 0): void {
  // Headroom for what the bounds still cannot see: a mutation's leaf scale, and
  // a blade that points straight at the camera and leaves its own frame.
  const HEADROOM = 1.12;
  // Two copies stand `spacing` apart, so the frame has to hold both of them and
  // not just one plant's own width - a wide specimen leaned out of the shot.
  const span = Math.max(bounds.width + spacing, bounds.depth, bounds.height, 0.6) * HEADROOM;
  const height = Math.max(bounds.height, 0.2) * HEADROOM;
  // Centring on the bottom of what is framed keeps a specimen with its roots in
  // frame instead of pushing them under the bottom edge.
  const centreY = floorY + height * 0.45;
  camera.position.set(spacing * 0.8, centreY + height * 0.17, span * 1.5);
  camera.near = Math.max(0.01, span / 2000);
  camera.far = Math.max(60, span * 40);
  camera.updateProjectionMatrix();
  controls.target.set(0, centreY, 0);
  controls.minDistance = Math.max(0.05, span * 0.12);
  controls.maxDistance = Math.max(12, span * 8);
  controls.update();
  scene.fog = new THREE.Fog('#8fb6c9', Math.max(6, span * 1.8), Math.max(16, span * 5));
  const groundScale = Math.max(1, (span * 2.4) / 5);
  ground.scale.setScalar(groundScale);
  grid.scale.setScalar(groundScale);
  const extent = Math.max(span, height) * 1.1;
  sun.shadow.camera.left = -extent;
  sun.shadow.camera.right = extent;
  sun.shadow.camera.top = extent;
  sun.shadow.camera.bottom = -extent;
  sun.shadow.camera.far = extent * 6;
  sun.shadow.camera.updateProjectionMatrix();
}

/** The mutation-preview calls both renderers answer, so the lab can hold either. */
interface MutationPreviewRenderer {
  setPlantLook(plantId: string, look: MutationLookStack): void;
  setPlantAppearance(
    plantId: string,
    appearance: { petalCount: number; leafScale: number; seedScale: number },
  ): void;
}

/**
 * The game's WebGPU path on a transparent canvas over the lab.
 *
 * Called only for `?renderer=webgpu`. The pass clears to `alpha: 0`, so it
 * composites over the lab's ground rather than replacing the scene, and the
 * geometry comes from the same `PlantMeshBuilder` the game's WebGPU path uses.
 * Returns null when the browser or the adapter cannot provide a device, and the
 * caller falls back to the mesh renderer and says so.
 */
async function startWebGPU(
  nodes: PlantNodeData[],
  sunDir: THREE.Vector3,
): Promise<WebGPURenderer | null> {
  const canvas = document.createElement('canvas');
  canvas.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
  document.body.appendChild(canvas);

  const device = new WebGPUDevice(canvas);
  if (!(await device.initialize()) || !device.getDevice() || !device.getContext()) {
    device.destroy();
    canvas.remove();
    return null;
  }
  // `rainParticleCount` defaults to 1,500 and the pass keeps drawing them with
  // no weather to justify it: in the lab that read as white streaks over a clear
  // sky. The lab shows a plant, not a forecast.
  const geometry = getPlantRendererConfig();
  const renderer = new WebGPURenderer(device, {
    maxPlants: 4,
    rainParticleCount: 0,
    // The keys `main.ts` hands the game's pass. `leafSize` and
    // `leafCountPerNode` are the served values, and the sides are the mesh
    // path's, so a stem is the same prism in both renderers.
    leafSize: geometry.leafSize,
    leafCountPerNode: geometry.leafCountPerNode,
    tubeSides: geometry.meshTubeRadialSegments,
    rootSides: geometry.rootSides,
    chainRingSpacingM: geometry.chainRingSpacingM,
    chainSagittaTolM: geometry.chainSagittaTolM,
    windStrength: geometry.windStrength,
    windSpeed: geometry.windSpeed,
    healthTintStrength: geometry.healthTintStrength,
    mutation0Param: geometry.mutation0Param,
    mutation1Param: geometry.mutation1Param,
    mutation2Param: geometry.mutation2Param,
    mutationBioluminescence: geometry.mutationBioluminescenceStrength,
    mutationBarkThicknessScale: geometry.mutationBarkThicknessScale,
    mutationVariegation: geometry.mutationVariegationStrength,
  });
  if (!(await renderer.initialize())) {
    renderer.destroy();
    device.destroy();
    canvas.remove();
    return null;
  }
  renderer.setCamera(camera);
  renderer.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio));
  renderer.setSunDirection(sunDir);
  // The lab's ground is flat. The pass discards everything below a plant's
  // ground height, which is how the game keeps roots under the soil; `G` hides
  // the ground and tells the pass to draw them.
  renderer.setGroundHeightAt(() => 0);
  renderer.updatePlants(nodes, performance.now());
  return renderer;
}

// ---------- HUD ----------
const hud = document.createElement('div');
hud.style.cssText =
  'position:fixed;left:12px;top:12px;z-index:2;padding:10px 12px;border-radius:8px;background:rgba(20,16,12,0.82);color:#e7dcc7;font:12px/1.55 ui-monospace,monospace;white-space:pre;pointer-events:none';
document.body.appendChild(hud);

const setHud = (lines: string[]) => {
  hud.textContent = lines.join('\n');
};

interface MutationEffects {
  petal_count?: number;
  leaf_scale_multiplier?: number;
  seed_scale_multiplier?: number;
}

interface MutationsPayload {
  [key: string]: unknown;
}

/** Read one mutation's shape effects exactly as the server reads them. */
function effectsFor(doc: MutationsPayload, id: string): MutationEffects {
  const entry = doc[`mutation_${id}`] as { effects?: MutationEffects } | undefined;
  return entry?.effects ?? {};
}

function appearanceFrom(effects: MutationEffects): {
  petalCount: number;
  leafScale: number;
  seedScale: number;
} {
  return {
    petalCount: Math.round(effects.petal_count ?? 6),
    leafScale: effects.leaf_scale_multiplier ?? 1,
    seedScale: effects.seed_scale_multiplier ?? 1,
  };
}

// ---------- config and renderer ----------
async function main(): Promise<void> {
  setHud(['PLANT LAB — loading config…']);

  const [growthDoc, palette, visualsDoc, mutationsDoc] = await Promise.all([
    fetchConfigDocument('', '/config/growth')
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null),
    loadPaletteConfig('').catch(() => ({ ramps: [], roles: [] })),
    fetchConfigDocument('', '/config/mutation_visuals')
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null),
    fetchConfigDocument('', '/config/mutations')
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null),
  ]);

  // The same document the game builds its WebGPU pass from: the lab used to
  // construct the renderer from defaults alone, so it drew 8-sided tubes with
  // its own wind and mutation params while the game drew 12 with the served
  // ones. `loadPlantRendererConfig` keeps the served values or its defaults.
  await loadPlantRendererConfig('');

  const growth = (growthDoc ?? {}) as GrowthPayload;
  applyGrowthGeometry(growth);

  const parsedVisuals = visualsDoc
    ? parseMutationVisuals(visualsDoc as Record<string, unknown>)
    : null;
  if (parsedVisuals) configureMutationVisuals(parsedVisuals.styles, parsedVisuals.caps);
  const styles: MutationVisualStyle[] = parsedVisuals?.styles ?? [];
  const mutations = (mutationsDoc ?? {}) as MutationsPayload;

  // The palette must be installed before the renderer exists: the constructor
  // refuses to build organs with no colours rather than drawing grey plants.
  applyOrganPalette(palette);

  const lengths = growth.node_lengths ?? {};
  const costs = growth.node_costs ?? {};
  const branchFraction = resolveAttachFraction('branch', undefined);

  // `?plant=<id>` draws a live plant from the server. Without it (or when the
  // id is unknown) the lab falls back to its skeleton and says so, because a
  // hand-built plant is fine for checking a colour and useless for checking a
  // joint: it is not the geometry the game ships.
  const requestedPlantId = new URLSearchParams(window.location.search).get('plant');
  // A named plant is drawn even if it is unborn; otherwise the lab prefers a
  // plant the server actually grew to the hand-built specimen.
  const inspection = requestedPlantId
    ? await loadRealPlant(requestedPlantId)
    : await loadGrownServerPlant();
  /** Part id → the duration the server gave it, for parts still growing. */
  const growthSeconds = new Map<string, number>();
  let plain: PlantNodeData[];
  let mutant: PlantNodeData[];
  /** The mutation-only organs, on their own small display. Empty for a live plant. */
  let samples: PlantNodeData[] = [];
  let sourceLine: string;

  if (inspection) {
    const bounds = boundsOf(inspection.nodes);
    const spacing = Math.max(bounds.width, bounds.depth, 0.6) * 0.7 + 0.4;
    plain = nodesFromWire(
      inspection.nodes,
      `${inspection.plantId}:neutral`,
      -spacing / 2,
      bounds,
      growthSeconds,
    );
    mutant = nodesFromWire(
      inspection.nodes,
      `${inspection.plantId}:mutant`,
      spacing / 2,
      bounds,
      growthSeconds,
    );
    frameRealPlant(bounds, spacing);
    sourceLine = `plant ${inspection.plantId} · ${inspection.nodeCount} nodes from the server`;
  } else {
    // The grown body is laid out at the origin first: its own extent decides how
    // far apart the two copies stand.
    const specimen = buildPlant(lengths, costs, 'measure', new THREE.Vector3(), branchFraction);
    const bounds = boundsOfSkeleton(specimen);
    const spacing = Math.max(bounds.width, bounds.depth, 0.6) + 0.45;
    plain = buildPlant(
      lengths,
      costs,
      'plain',
      new THREE.Vector3(-spacing / 2, 0, 0),
      branchFraction,
    );
    mutant = buildPlant(
      lengths,
      costs,
      'mutant',
      new THREE.Vector3(spacing / 2, 0, 0),
      branchFraction,
    );
    // The rare organs stand on their own sample, in front of the pair, at two
    // thirds of the plant's size: a display of parts, not a second plant.
    // Full size and on the near side, so the row stands in front of the pair
    // instead of between them, where it crowded the mutation compare.
    samples = buildPlant(
      lengths,
      costs,
      'samples',
      new THREE.Vector3(0, 0.02, Math.max(0.9, (bounds.depth + 0.4) * 0.5 + 0.9)),
      branchFraction,
      'samples',
    );
    // Framed above the soil, like a live plant, over everything that is drawn.
    frameRealPlant(boundsOfSkeleton([...plain, ...mutant, ...samples]), 0);
    const organTypes = new Set([...plain, ...samples].map((node) => node.nodeType));
    sourceLine = requestedPlantId
      ? `plant ${requestedPlantId} not found — synthetic skeleton`
      : `no grown plant on the server — specimen · ${organTypes.size} organ types · G for the roots`;
  }

  const allNodes = [...plain, ...mutant, ...samples];
  // `?renderer=webgpu` draws through the game's WebGPU pass instead. The mesh
  // path stays the default: it is the one every device has, and it carries the
  // lab's ink, shadows and mutation looks.
  const requestedRenderer = new URLSearchParams(window.location.search).get('renderer');
  const gpu =
    requestedRenderer === 'webgpu'
      ? await startWebGPU(allNodes, sun.position.clone().normalize())
      : null;
  let plantRenderer: MeshPlantRenderer | null = null;
  if (!gpu) {
    plantRenderer = new MeshPlantRenderer(scene);
    plantRenderer.setGroundMesh(ground);
    plantRenderer.setGroundQuery(() => 0);
    plantRenderer.setSunLight(
      sun.position.clone().normalize(),
      new THREE.Color('#fff3d6'),
      sun.intensity,
    );
    plantRenderer.updatePlantData(allNodes);
  }
  // Exactly one of the two exists: `plantRenderer` is built only when WebGPU is
  // not in use, and `gpu` only when it is.
  const activeRenderer: MutationPreviewRenderer = gpu ?? (plantRenderer as MeshPlantRenderer);
  const rendererName = gpu
    ? 'WebGPU renderer'
    : requestedRenderer === 'webgpu'
      ? 'WebGPU unavailable — mesh renderer'
      : 'shipping mesh renderer';
  /** The mutant copy's own plant id, which is what a look is filed under. */
  const mutantPlantId = mutant[0]?.plantId ?? 'mutant';

  // The guard that made the fixed-offset bug visible, narrowed to the joints it
  // can occur at. A whole-plant gap is not enough: the seed-coat children sit
  // ~5 mm from their recomputed point by construction (a short cotyledon gives
  // the seed-to-child direction a wider angle than a long stem does), and that
  // baseline would swallow a 5 mm lateral drift. A bud's expected point is
  // exactly `branchFraction` along its parent's own segment, so laterals are
  // measured on their own against the shared rule the server ships.
  const isBud = (node: PlantNodeData, parent: PlantNodeData): boolean =>
    node.attachFraction !== undefined &&
    node.attachFraction < 1 &&
    (parent.nodeType ?? '').toLowerCase() !== 'seed';

  const budReport = (): { buds: number; gap: number; fractionError: number } => {
    const metrics = measureDrawnPlant(allNodes, { include: isBud });
    let fractionError = 0;
    for (const node of allNodes) {
      const fraction = node.attachFraction;
      // The sample row deliberately spaces its parts along its runner, so its
      // fractions are not the plant's branch fraction and are not a mistake.
      if (fraction === undefined || fraction >= 1 || node.plantId === 'samples') continue;
      // The guard is about laterals and branches. Foliage attaches wherever the
      // shoot puts it - a leaf at 0.45 of an internode is how a column of
      // alternating leaves grows, not a stale attach point.
      const type = node.nodeType;
      if (type === 'leaf' || type === 'cotyledon' || type === 'floating_leaf') continue;
      fractionError = Math.max(fractionError, Math.abs(fraction - branchFraction));
    }
    // `maxAnchorGap` is the drawn start against the rule, and a lateral's drawn
    // start is recomputed from its parent's segment, so it reports the socket
    // inset no matter what the data says. The shipped attach is what this guard
    // is about.
    return { buds: metrics.segmentCount, gap: metrics.maxShippedAttachGap, fractionError };
  };
  const report = budReport();
  const gapText =
    `buds ${report.buds} · budGap ${report.gap.toFixed(4)} m · fraction ${branchFraction.toFixed(2)}` +
    (report.gap > 0.0005 || report.fractionError > 1e-9
      ? '  ⚠ lateral off the parent segment'
      : '');

  let index = -1;
  let level = 1;

  const lookFor = (style: MutationVisualStyle | null): MutationLookStack =>
    lookFromMutations(style ? [{ id: style.id, level }] : []);

  const describe = (look: MutationLookStack): string => {
    const family = look.looks;
    const summarise = (name: string, l: (typeof family)[keyof typeof family]) =>
      `${name.padEnd(7)} tint=${l.tintStrength.toFixed(2)} glow=${l.glow.toFixed(2)} ` +
      `varieg=${l.variegation.toFixed(2)} bark=${l.barkScale.toFixed(2)} spines=${l.spines.toFixed(2)}`;
    return [
      summarise('foliage', family.foliage),
      summarise('woody', family.woody),
      summarise('seed', family.seed),
      summarise('bloom', family.bloom),
    ].join('\n');
  };

  const shapeOf = (style: MutationVisualStyle): string => {
    const effects = effectsFor(mutations, style.id);
    return [
      effects.petal_count !== undefined ? `petals=${effects.petal_count}` : '',
      effects.leaf_scale_multiplier !== undefined ? `leaf×=${effects.leaf_scale_multiplier}` : '',
      effects.seed_scale_multiplier !== undefined ? `seed×=${effects.seed_scale_multiplier}` : '',
    ]
      .filter(Boolean)
      .join('  ');
  };

  /**
   * What the server's growth clock is doing right now.
   *
   * A renderer draws the `growthProgress` in the last data it was handed, so one
   * snapshot would freeze every part where the packet caught it. `advanceGrowth`
   * keeps those progress values moving instead, and this line reports the part
   * furthest behind.
   */
  const growthText = (): string | null => {
    if (growthSeconds.size === 0) return null;
    const active = allNodes.filter((node) => (node.growthProgress ?? 1) < 0.999);
    if (active.length === 0) return 'growth complete · server spawn timing';
    let part = active[0];
    for (const node of active) {
      if ((node.growthProgress ?? 1) < (part.growthProgress ?? 1)) part = node;
    }
    return `growing ${part.nodeType} ${Math.round((part.growthProgress ?? 1) * 100)}%`;
  };

  /** One HUD, built from the state that is actually current. */
  const renderHud = (style: MutationVisualStyle | null, look: MutationLookStack): void => {
    const lines = style
      ? [
          `PLANT LAB — ${rendererName}  ·  mutation ${index + 1}/${styles.length}  [${level}] ${style.id}`,
          `target=${style.target}  pattern=${style.pattern}  ${shapeOf(style)}`,
          '',
          describe(look),
        ]
      : [
          `PLANT LAB — ${rendererName}  ·  no mutation`,
          `${plain.length} vs ${mutant.length} nodes · LEFT: neutral  ·  [ / ] pick a mutation`,
        ];
    lines.splice(2, 0, sourceLine);
    const growthLine = growthText();
    setHud([
      ...lines.map((line) => line.trimEnd()),
      gapText,
      ...(growthLine ? [growthLine] : []),
      '',
      '[ / ] step · 1-3 level · 0 clear · G ground · drag to orbit',
    ]);
  };

  /**
   * Show style `next`, or neutral when it is negative.
   *
   * The states are neutral plus one per style, so stepping has to wrap over
   * `styles.length + 1` positions; a plain modulo over the styles themselves
   * skips whichever style sits next to neutral.
   */
  const apply = (next: number): void => {
    index = styles.length === 0 ? -1 : Math.max(-1, Math.min(styles.length - 1, next));
    const style = index >= 0 ? styles[index] : null;
    const look = lookFor(style);
    activeRenderer.setPlantLook(mutantPlantId, look);
    activeRenderer.setPlantAppearance(
      mutantPlantId,
      appearanceFrom(style ? effectsFor(mutations, style.id) : {}),
    );
    renderHud(style, look);
  };

  apply(-1);

  /**
   * Play the rest of each growing part at the pace the server gave it.
   *
   * `spawnTime` is the part's start, so `(now - spawnTime) / duration` is the
   * same progress the game would see on a later packet. The lab has one packet,
   * so it advances the targets itself; without this a half-grown stem would be
   * drawn finished at the percentage it happened to arrive with. No renderer
   * reads `spawnTime` directly - the SDF shader packs it and reads only the
   * progress beside it, and the WebGPU mesh shader never reads its attribute - so
   * feeding progress forward is the only way the timing becomes visible.
   */
  let growthDueMs = 0;
  const advanceGrowth = (nowMs: number): void => {
    if (nowMs < growthDueMs) return;
    growthDueMs = nowMs + 100;
    let changed = false;
    for (const node of allNodes) {
      const seconds = growthSeconds.get(node.id);
      if (seconds === undefined) continue;
      const progress = Math.min(1, (nowMs - (node.spawnTime ?? 0)) / (seconds * 1000));
      if (progress > (node.growthProgress ?? 1)) {
        node.growthProgress = progress;
        changed = true;
      }
    }
    // No latch: the first tick lands milliseconds after the fetch and moves a
    // part by less than a pixel, but the next one compares against that move.
    // Latching "finished" here switched the replay off before it began.
    if (!changed) return;
    if (gpu) gpu.updatePlants(allNodes, nowMs);
    else plantRenderer?.updatePlantData(allNodes);
    const style = index >= 0 ? (styles[index] ?? null) : null;
    renderHud(style, lookFor(style));
  };

  const step = (delta: number): void => {
    if (styles.length === 0) return;
    const states = styles.length + 1;
    const current = index + 1;
    apply(((((current + delta) % states) + states) % states) - 1);
  };

  window.addEventListener('keydown', (event) => {
    if (event.key === '[') step(-1);
    else if (event.key === ']') step(1);
    else if (event.key === '0') apply(-1);
    else if (event.key === '1' || event.key === '2' || event.key === '3') {
      level = Number(event.key);
      apply(index);
    } else if (event.key === 'g' || event.key === 'G') {
      ground.visible = !ground.visible;
      grid.visible = ground.visible;
      // The WebGPU pass discards every fragment under a plant's ground height,
      // which is how the game hides roots. With the ground hidden the viewer is
      // looking at the root organs, so the pass is told the ground is far below -
      // and the pass re-uploads every plant against it.
      gpu?.setGroundHeightAt(() => (ground.visible ? 0 : -1000));
    }
  });

  // `THREE.Clock` is deprecated in three (r180+); the frame delta is one
  // subtraction and does not need a helper that warns on every load.
  let lastFrameMs = performance.now();
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    canvasRenderer.setSize(window.innerWidth, window.innerHeight);
    gpu?.resize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio));
  });

  const frame = (): void => {
    const nowMs = performance.now();
    const delta = Math.min(0.05, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;
    controls.update();
    advanceGrowth(nowMs);
    // The mesh pass also runs the growth/emergence animation, so the lab shows
    // the same 0.9 s emergence the game does instead of a materialised plant.
    if (gpu) {
      gpu.update(delta);
      gpu.render();
    } else {
      plantRenderer?.render(delta);
    }
    canvasRenderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  frame();

  (window as unknown as { plantLab: unknown }).plantLab = {
    scene,
    camera,
    renderer: gpu ?? plantRenderer,
    rendererName,
    styles,
    select: apply,
    /** The growth replay: the durations it knows, and a way to step it by hand. */
    growth: { seconds: growthSeconds, advance: advanceGrowth },
    budReport,
    source: { requestedPlantId, inspection },
    plants: { plain, mutant },
  };
}

void main();
