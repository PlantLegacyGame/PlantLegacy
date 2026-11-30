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
} from '@plant-legacy/shared/growth';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadPaletteConfig } from './config/clientConfig.ts';
import { fetchConfigDocument } from './config/configSource.js';
import { applyGrowthGeometry } from './config/growthGeometryConfig.js';
import { parseMutationVisuals } from './config/mutationVisuals.ts';
import { applyOrganPalette, MeshPlantRenderer } from './renderers/MeshPlantRenderer.ts';
import {
  configureMutationVisuals,
  lookFromMutations,
  type MutationVisualStyle,
} from './renderers/plant/mutations.ts';
import type { PlantNodeData } from './renderers/plant/plantNodeData.ts';
import { measureDrawnPlant } from './renderers/webgpu/PlantMeshBuilder.ts';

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
 * One plant, shaped from the served growth table.
 *
 * The topology is the game's own: seed, radicle, laterals that bud at the
 * configured attach fraction, a two-internode stem, a branch, leaves, a flower
 * and a spore sac. All five organ families are present, because a mutation's
 * target decides which of them it paints (`foliage`, `woody`, `seed`, `bloom`)
 * and a lab missing the family would draw the style as "nothing happened".
 */
function buildPlant(
  lengths: Record<string, number>,
  costs: Record<string, number>,
  plantId: string,
  offsetX: number,
): PlantNodeData[] {
  const length = (type: string) => lengths[type] ?? 0.2;
  const cost = (type: string) => costs[type] ?? 1;
  const visualType = (type: string): number =>
    isRootOrgan(type) ? 0 : ['leaf', 'cotyledon', 'flower', 'spore_sac'].includes(type) ? 2 : 1;

  const nodes: PlantNodeData[] = [];
  const origin = new THREE.Vector3(offsetX, 0, 0);

  const add = (
    type: string,
    parent: PlantNodeData | null,
    direction: THREE.Vector3,
    attachFraction = 1,
  ): PlantNodeData => {
    const dir = direction.clone().normalize();
    // The attach point is the shared rule, not an offset invented here: for a
    // lateral it is `attachFraction` along the parent's **own segment** (its
    // shipped start to its position), and for a seed it is the coat surface.
    // This used to add a fixed 2 cm upward vector, which put every lateral at
    // the parent's tip plus 2 cm whatever the fraction said - the branch sat off
    // the trunk instead of on it, and nothing in the HUD could show it because
    // the lab had stopped measuring the gap.
    const parentPart = parent
      ? {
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
              ? {
                  x: parent.parentAttachX,
                  y: parent.parentAttachY,
                  z: parent.parentAttachZ,
                }
              : undefined,
        }
      : null;
    const attach = parentPart
      ? nodeAttachmentPoint(parentPart, { x: dir.x, y: dir.y, z: dir.z }, attachFraction)
      : origin;
    const start = new THREE.Vector3(attach.x, attach.y, attach.z);
    const position = start.clone().addScaledVector(dir, length(type));
    const node: PlantNodeData = {
      id: `${plantId}:${type}:${nodes.length}`,
      plantId,
      position,
      type: visualType(type),
      nodeType: type,
      radius: nodeRenderRadius(type, cost(type)),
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

  const branchFraction = resolveAttachFraction('branch', undefined);
  const seed = add('seed', null, new THREE.Vector3(0, 1, 0));
  const radicle = add('radicle', seed, new THREE.Vector3(0, -1, 0));
  add('lateral_root', radicle, new THREE.Vector3(1, -0.35, 0.2), branchFraction);
  add('lateral_root', radicle, new THREE.Vector3(-0.9, -0.4, -0.25), branchFraction);

  const stem = add('stem', seed, new THREE.Vector3(0, 1, 0));
  const upper = add('stem', stem, new THREE.Vector3(0.08, 1, 0.04));
  add('cotyledon', stem, new THREE.Vector3(0.75, 1, 0));
  add('leaf', upper, new THREE.Vector3(0.6, 0.9, 0.1));
  add('leaf', upper, new THREE.Vector3(-0.7, 0.8, -0.1));
  const branch = add('branch', upper, new THREE.Vector3(0.9, 0.35, 0.15), branchFraction);
  add('leaf', branch, new THREE.Vector3(0.5, 0.6, 0));
  add('flower', branch, new THREE.Vector3(0.2, 0.9, 0.1));
  add('spore_sac', upper, new THREE.Vector3(-0.3, 0.7, 0.5));

  return nodes;
}

// ---------- HUD ----------
const hud = document.createElement('div');
hud.style.cssText =
  'position:fixed;left:12px;top:12px;padding:10px 12px;border-radius:8px;background:rgba(20,16,12,0.82);color:#e7dcc7;font:12px/1.55 ui-monospace,monospace;white-space:pre;pointer-events:none';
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

  const growth = (growthDoc ?? {}) as GrowthPayload;
  applyGrowthGeometry(growth);

  if (visualsDoc) {
    const parsed = parseMutationVisuals(visualsDoc as Record<string, unknown>);
    configureMutationVisuals(parsed.styles, parsed.caps);
  }
  const styles: MutationVisualStyle[] = visualsDoc
    ? parseMutationVisuals(visualsDoc as Record<string, unknown>).styles
    : [];
  const mutations = (mutationsDoc ?? {}) as MutationsPayload;

  // The palette must be installed before the renderer exists: the constructor
  // refuses to build organs with no colours rather than drawing grey plants.
  applyOrganPalette(palette);

  const lengths = growth.node_lengths ?? {};
  const costs = growth.node_costs ?? {};
  const plain = buildPlant(lengths, costs, 'plain', -0.85);
  const mutant = buildPlant(lengths, costs, 'mutant', 0.85);

  const plantRenderer = new MeshPlantRenderer(scene);
  plantRenderer.setGroundMesh(ground);
  plantRenderer.setGroundQuery(() => 0);
  plantRenderer.setSunLight(
    sun.position.clone().normalize(),
    new THREE.Color('#fff3d6'),
    sun.intensity,
  );
  plantRenderer.updatePlantData([...plain, ...mutant]);

  // The readout that makes the attach rule impossible to drift again: every
  // child's shipped attach point against the start the resolver actually draws
  // from, measured by the renderer's own geometry pass. Zero means the laterals
  // bud on their parent's segment; anything above a millimetre is a bug, and the
  // line says so instead of looking fine.
  const metrics = measureDrawnPlant([...plain, ...mutant]);
  const gapText = `anchorGap ${metrics.maxAnchorGap.toFixed(4)} m${
    metrics.maxAnchorGap > 0.01 ? '  ⚠ attach off the parent segment' : ''
  }`;

  let index = -1;
  let level = 1;

  const describe = (style: MutationVisualStyle): string => {
    const look = lookFromMutations([{ id: style.id, level }]);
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

  /**
   * Show style `next`, or neutral when it is negative.
   *
   * The states are neutral plus one per style, so stepping has to wrap over
   * `styles.length + 1` positions; a plain modulo over the styles themselves
   * skips whichever style sits next to neutral.
   */
  const select = (next: number): void => {
    index = styles.length === 0 ? -1 : Math.max(-1, Math.min(styles.length - 1, next));
    if (index < 0) {
      plantRenderer.setPlantLook('mutant', lookFromMutations([]));
      plantRenderer.setPlantAppearance('mutant', appearanceFrom({}));
      setHud([
        'PLANT LAB — shipping mesh renderer, no mutation',
        `${plain.length} vs ${mutant.length} nodes · palette + growth from the server`,
        gapText,
        '',
        'RIGHT: neutral.  [ / ] pick a mutation',
        `level ${level}  ·  1-3 sets it  ·  0 clears  ·  G ground`,
      ]);
      return;
    }
    const style = styles[index];
    const effects = effectsFor(mutations, style.id);
    plantRenderer.setPlantLook('mutant', lookFromMutations([{ id: style.id, level }]));
    plantRenderer.setPlantAppearance('mutant', appearanceFrom(effects));
    const shape = [
      effects.petal_count !== undefined ? `petals=${effects.petal_count}` : '',
      effects.leaf_scale_multiplier !== undefined ? `leaf×=${effects.leaf_scale_multiplier}` : '',
      effects.seed_scale_multiplier !== undefined ? `seed×=${effects.seed_scale_multiplier}` : '',
    ]
      .filter(Boolean)
      .join('  ');
    setHud([
      `PLANT LAB — shipping mesh renderer`,
      `mutation ${index + 1}/${styles.length}  [${level}] ${style.id}`,
      `target=${style.target}  pattern=${style.pattern}  ${shape}`,
      '',
      describe(style),
      '',
      gapText,
      '',
      '[ / ] step · 1-3 level · 0 clear · G ground · drag to orbit',
    ]);
  };

  select(-1);

  const step = (delta: number): void => {
    if (styles.length === 0) return;
    const states = styles.length + 1;
    const current = index + 1;
    select(((((current + delta) % states) + states) % states) - 1);
  };

  window.addEventListener('keydown', (event) => {
    if (event.key === '[') step(-1);
    else if (event.key === ']') step(1);
    else if (event.key === '0') select(-1);
    else if (event.key === '1' || event.key === '2' || event.key === '3') {
      level = Number(event.key);
      select(index);
    } else if (event.key === 'g' || event.key === 'G') {
      ground.visible = !ground.visible;
      grid.visible = ground.visible;
    }
  });

  // `THREE.Clock` is deprecated in three (r180+); the frame delta is one
  // subtraction and does not need a helper that warns on every load.
  let lastFrameMs = performance.now();
  const frame = (): void => {
    const nowMs = performance.now();
    const delta = Math.min(0.05, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;
    controls.update();
    // `render` also runs the growth/emergence passes, so the lab shows the same
    // 0.9 s emergence the game does instead of a fully-materialised plant.
    plantRenderer.render(delta);
    canvasRenderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  frame();

  (window as unknown as { plantLab: unknown }).plantLab = {
    scene,
    camera,
    renderer: plantRenderer,
    styles,
    select,
    plants: { plain, mutant },
  };
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  canvasRenderer.setSize(window.innerWidth, window.innerHeight);
});

void main();
