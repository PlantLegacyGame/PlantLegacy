/**
 * The golden replay: one seed, one script, a fixed number of ticks, one digest.
 *
 * This is the post's best process idea applied to this game. A change that moves
 * a growth number, a mutation roll, a soil rate or a damage rule moves the digest,
 * and moving it has to be deliberate. It is a regression guard, not a feature:
 * DESIGN's "replayable time-lapse" is a viewer of deep-time transformation, and
 * the save is a snapshot plus an event log on purpose (ADR-039), so this run is
 * built in-process rather than reconstructed from a save.
 *
 * The world here is the simulation only: no sockets, no Postgres, no weather
 * service. Weather is a scripted function of the tick, and photosynthesis uses the
 * same bounded span the server uses, so the things that can differ between two
 * servers - arrival order, wall-clock time, the route a packet took - are absent
 * by construction.
 *
 * Regenerate the stored digest with:
 *
 *   node apps/server/src/sim/goldenRun.ts --write
 */
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfigDir } from '@plant-legacy/shared/config';
import type { NodeType, Plant } from '@plant-legacy/shared/growth';
import { rngFor } from '@plant-legacy/shared/math';
import { loadDamageConfig, loadTumblingConfig, loadUprootConfig } from '../ops/damage/config.ts';
import { DamagePipeline } from '../ops/damage/damagePipeline.ts';
import { loadGrowthConfig } from '../ops/growth.ts';
import { loadMutationsConfig } from '../ops/mutations/config.ts';
import { computePlantCapacity } from '../ops/plantCapacity.ts';
import { PlantWorld } from '../ops/plantWorld.ts';
import { loadResourcesConfig, type PlantForResource, ResourceWorld } from '../ops/resourceWorld.ts';
import { loadWorldConfig } from '../ops/world.ts';
import { worldFingerprint } from './worldFingerprint.ts';

/** The simulation rate the run is built at; `net_proto.tick_rate_hz` in game. */
const TICK_RATE_HZ = 20;
/** Long enough for growth, a storm, a swarm and a dormant step at 30 s. */
const DEFAULT_TICKS = 600;

export interface GoldenOptions {
  seed?: number;
  ticks?: number;
  configDir?: string;
}

export interface GoldenResult {
  digest: string;
  fingerprint: string;
  ticks: number;
  plants: number;
  totals: {
    moisture: number;
    minerals: number;
    groundwater: number;
    mineralsDiscarded: number;
  };
}

/** The scripted weather. Two fronts, so rain and a strike both land in the run. */
function scriptedWeather(tick: number): 'clear' | 'rain' | 'thunderstorm_active' {
  if (tick >= 200 && tick < 260) return 'thunderstorm_active';
  if (tick >= 100 && tick < 160) return 'rain';
  return 'clear';
}

/**
 * The scripted growth. Every twenty ticks each living plant is asked for the next
 * part in its rotation; a refusal is part of the script, not a failure, because a
 * gene clamp or an energy shortfall is a real outcome the digest should cover.
 */
const GROWTH_ROTATION: NodeType[] = [
  'radicle',
  'stem',
  'lateral_root',
  'cotyledon',
  'branch',
  'lateral_root',
  'stem',
];

function scriptedDirection(index: number, step: number): { x: number; y: number; z: number } {
  // Alternating lean, never zero: a downhill root then an upward shoot, both
  // inside a normal gene cone.
  const root = step % 2 === 0;
  const sign = index % 2 === 0 ? 1 : -1;
  return root
    ? { x: 0.25 * sign, y: -1, z: 0.15 * sign }
    : { x: 0.2 * sign, y: 1, z: -0.15 * sign };
}

function resourceView(
  plant: Plant,
  growthConfig: ReturnType<typeof loadGrowthConfig>,
): PlantForResource {
  const capacity = computePlantCapacity(plant, growthConfig);
  return {
    id: plant.id,
    ownerId: plant.ownerId,
    worldId: plant.worldId,
    nodes: plant.nodes,
    totalBiomass: plant.totalBiomass,
    totalUpkeep: plant.totalUpkeep,
    rootNodeId: plant.rootNodeId ?? '',
    storedWater: plant.storedWater,
    storedMinerals: plant.storedMinerals,
    waterCapacity: capacity.water,
    mineralCapacity: capacity.minerals,
  };
}

export async function runGoldenWorld(options: GoldenOptions = {}): Promise<GoldenResult> {
  const configDir =
    options.configDir ?? fileURLToPath(new URL('../../../../config/', import.meta.url));
  const loaded = await loadConfigDir(configDir);
  if (!loaded.ok) {
    const issues = loaded.issues.map((issue) => `${issue.file}${issue.path}: ${issue.message}`);
    throw new Error(`golden run: config/ is invalid\n${issues.join('\n')}`);
  }
  const configs = loaded.configs;
  const worldConfig = loadWorldConfig(configs);
  const resourcesConfig = loadResourcesConfig(configs);
  const growthConfig = loadGrowthConfig(configs);
  const seed = options.seed ?? worldConfig.seed;
  const ticks = options.ticks ?? DEFAULT_TICKS;

  const plantWorld = new PlantWorld(
    growthConfig,
    { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000, minY: -100, maxY: 100 },
    {
      activeTickRateHz: TICK_RATE_HZ,
      nearTickRateHz: worldConfig.nearTickRateHz,
      dormantStepIntervalSec: worldConfig.dormantStepIntervalSec,
      tickBudgetActiveShare: worldConfig.tickBudgetActiveShare,
      tickBudgetWarnThresholdMs: worldConfig.tickBudgetWarnThresholdMs,
    },
    resourcesConfig,
  );
  plantWorld.setWorldSeed(seed);
  plantWorld.setMutations(loadMutationsConfig(configs));

  const spanX = resourcesConfig.gridWidth * resourcesConfig.tileSize;
  const spanZ = resourcesConfig.gridHeight * resourcesConfig.tileSize;
  const resourceWorld = new ResourceWorld(resourcesConfig, {
    minX: -spanX / 2,
    maxX: spanX / 2,
    minZ: -spanZ / 2,
    maxZ: spanZ / 2,
  });
  // A flat bed keeps the run independent of the terrain field build.
  resourceWorld.setSurfaceHeightProvider(() => 0);
  resourceWorld.setBaseHeightProvider(() => 0);

  plantWorld.setResourceProvider((x, z) => resourceWorld.getTileResources(x, z));
  plantWorld.setResourceSink({
    takeResources: (x, z, water, minerals, allowGroundwater) =>
      resourceWorld.takeFromTile(x, z, water, minerals, allowGroundwater),
  });

  // Offline (near/dormant) plants, credited through the same bounded span the
  // server uses, so the tier schedule and the catch-up agree.
  plantWorld.setPhotosynthesis((plant, seconds) => {
    const result = resourceWorld.photosynthesisOverSpan(resourceView(plant, growthConfig), seconds);
    if (result.energyGain > 0) plantWorld.addPhotosynthesisEnergy(plant.id, result.energyGain);
    const waterSpent = result.waterCost + result.transpiration;
    if (waterSpent > 0) plant.storedWater = Math.max(0, plant.storedWater - waterSpent);
    if (result.mineralCost > 0) {
      plant.storedMinerals = Math.max(0, plant.storedMinerals - result.mineralCost);
    }
  });

  // The pipeline reads its weather port every tick, so it is a view of the same
  // scripted function the loop uses rather than a value captured at boot.
  let currentTick = 0;
  const damage = new DamagePipeline({
    plantWorld,
    resourceWorld,
    terrain: null,
    damage: loadDamageConfig(configs),
    uproot: loadUprootConfig(configs),
    tumbling: loadTumblingConfig(configs),
    tickRateHz: TICK_RATE_HZ,
    getWeatherState: () => scriptedWeather(currentTick),
    lightningFrequencyPerMinute: 6,
    lightningRadiusM: 8,
    randomFor: (salt, ...parts) => rngFor(seed, 'damage', salt, ...parts),
  });
  const scriptedPlants = [0, 1, 2].map((index) =>
    plantWorld.createPlant(`script_${index}`, 'world_0', index * 30, 0),
  );
  for (const plant of scriptedPlants) {
    plant.totalEnergy = 4000;
    plant.storedWater = 4000;
    plant.storedMinerals = 4000;
  }

  const dt = 1 / TICK_RATE_HZ;
  for (let tick = 1; tick <= ticks; tick += 1) {
    currentTick = tick;

    // Two dev stress plants, placed from the seed. They are the run's only
    // always-drawn keyed decision, so a seed that changed nothing else still
    // shows up in the digest.
    if (tick === 30) {
      plantWorld.createRandomPlant();
      plantWorld.createRandomPlant();
    }

    if (tick % 20 === 0) {
      const step = tick / 20;
      for (const [index, planted] of scriptedPlants.entries()) {
        const live = plantWorld.getPlant(planted.id);
        if (!live) continue;
        const nodeId = live.rootNodeId ?? Array.from(live.nodes.keys())[0];
        if (!nodeId) continue;
        const nodeType = GROWTH_ROTATION[step % GROWTH_ROTATION.length];
        if (!nodeType) continue;
        plantWorld.tryGrow(
          {
            plantId: live.id,
            nodeId,
            direction: scriptedDirection(index, step),
            nodeType,
            tick,
          },
          tick,
        );
      }
    }
    // Keep the script alive to the end: the run is about the rules, not about
    // whether a 20 m plant can live off a 256 m grid for thirty seconds.
    if (tick % 120 === 0) {
      for (const planted of scriptedPlants) {
        const live = plantWorld.getPlant(planted.id);
        if (!live) continue;
        live.totalEnergy = Math.max(live.totalEnergy, 2000);
        live.storedWater = Math.max(live.storedWater, 1500);
        live.storedMinerals = Math.max(live.storedMinerals, 800);
      }
    }
    if (tick === 300) damage.forceSwarm(0, 0, tick);

    // The third plant is nobody's: it runs near or dormant while the first two
    // are active, so the tier schedule is part of the digest.
    const online = new Set(
      scriptedPlants
        .slice(0, 2)
        .map((plant) => plant.id)
        .filter((id) => plantWorld.getPlant(id) !== null),
    );
    plantWorld.step(dt, online, tick);

    const views = new Map<string, PlantForResource>();
    for (const planted of scriptedPlants) {
      const live = plantWorld.getPlant(planted.id);
      if (live) views.set(live.id, resourceView(live, growthConfig));
    }
    const weather = scriptedWeather(tick);
    const wet = weather === 'clear' ? 0 : 1;
    resourceWorld.step(
      dt,
      views,
      wet,
      weather === 'thunderstorm_active' ? 0.6 : 1,
      (tick / (60 * 60 * TICK_RATE_HZ)) % 1,
    );

    damage.tick(dt, tick);
  }

  const living = plantWorld.getAllPlants();
  const fingerprint = worldFingerprint(living);
  const totals = resourceWorld.getTileTotals();
  const digest = createHash('sha256')
    .update(fingerprint)
    .update(
      `\n${totals.moisture.toFixed(6)}|${totals.minerals.toFixed(6)}|${totals.groundwater.toFixed(6)}|${totals.mineralsDiscarded.toFixed(6)}`,
    )
    .digest('hex');

  return { digest, fingerprint, ticks, plants: living.length, totals };
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (invokedDirectly) {
  const write = process.argv.includes('--write');
  const result = await runGoldenWorld();
  process.stdout.write(
    `golden: ${result.ticks} ticks, ${result.plants} plants, digest ${result.digest}\n`,
  );
  process.stdout.write(
    `totals: moisture ${result.totals.moisture.toFixed(3)}, minerals ${result.totals.minerals.toFixed(3)}, groundwater ${result.totals.groundwater.toFixed(3)}, discarded ${result.totals.mineralsDiscarded.toFixed(3)}\n`,
  );
  if (write) {
    const target = fileURLToPath(new URL('./goldenDigest.ts', import.meta.url));
    const body = `/**\n * The stored result of the golden replay. Regenerate deliberately:\n *\n *   node apps/server/src/sim/goldenRun.ts --write\n *\n * A change here is a change to what the simulation decides. Say why in the\n * commit, and in the task record that moved it.\n */\nexport const GOLDEN_TICKS = ${result.ticks};\nexport const GOLDEN_DIGEST = '${result.digest}';\n`;
    await writeFile(target, body, 'utf8');
    process.stdout.write(`wrote ${target}\n`);
  }
}
