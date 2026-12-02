#!/usr/bin/env node
/**
 * Golden vectors for the Summer growth data core.
 *
 * The expected numbers are produced by the shipping TypeScript rules, not by a
 * second hand-written implementation. `summer/tests/golden_runner.gd` runs the
 * GDScript port against this file, so a drift in either side is visible.
 *
 * Usage:
 *   node tools/summer-golden/build.mjs --write
 *   node tools/summer-golden/build.mjs --check
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canGrow,
  computeGrowthCostQuote,
  roundMass,
  scaleGrowthQuote,
} from '../../apps/server/src/ops/growth/rules.ts';
import { loadGrowthConfig } from '../../apps/server/src/ops/growth.ts';
import { loadConfigDir } from '../../packages/shared/src/config/index.ts';
import { NODE_GROWTH_CONSTRAINTS } from '../../packages/shared/src/growth/constraints.ts';
import { getAvailableGrowthTypes } from '../../packages/shared/src/growth/nodeTypes.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TARGET = join(ROOT, 'summer', 'tests', 'golden_growth.json');

const loaded = await loadConfigDir(join(ROOT, 'config'));
if (!loaded.ok) {
  for (const issue of loaded.issues) {
    process.stderr.write(`golden: ${issue.file}${issue.path}: ${issue.message}\n`);
  }
  process.exit(1);
}
const config = loadGrowthConfig(loaded.configs);

const quoteCases = [
  {
    name: 'radicle-neutral',
    type: 'radicle',
    massScale: 1,
    energyMultiplier: 1,
    timeMultiplier: 1,
  },
  { name: 'stem-neutral', type: 'stem', massScale: 1, energyMultiplier: 1, timeMultiplier: 1 },
  { name: 'leaf-large', type: 'leaf', massScale: 1.25, energyMultiplier: 1, timeMultiplier: 1 },
  { name: 'root-compact', type: 'root', massScale: 1, energyMultiplier: 1.2, timeMultiplier: 1.1 },
  {
    name: 'branch-slow',
    type: 'branch',
    massScale: 1.5,
    energyMultiplier: 1,
    timeMultiplier: 1.25,
  },
  {
    name: 'cotyledon-small',
    type: 'cotyledon',
    massScale: 0.8,
    energyMultiplier: 1,
    timeMultiplier: 1,
  },
  { name: 'flower-neutral', type: 'flower', massScale: 1, energyMultiplier: 1, timeMultiplier: 1 },
  { name: 'tuber-large', type: 'tuber', massScale: 2, energyMultiplier: 1, timeMultiplier: 1 },
  {
    name: 'stolon-compact',
    type: 'stolon',
    massScale: 1.1,
    energyMultiplier: 1.15,
    timeMultiplier: 1,
  },
  { name: 'trunk-slow', type: 'trunk', massScale: 1.75, energyMultiplier: 1, timeMultiplier: 1.4 },
];

const definitionFor = (type) => {
  const key = {
    radicle: 'radicleNode',
    stem: 'stemNode',
    leaf: 'leafNode',
    root: 'rootNode',
    branch: 'branchNode',
    cotyledon: 'cotyledonNode',
    flower: 'flowerNode',
    tuber: 'tuberNode',
    stolon: 'stolonNode',
    trunk: 'trunkNode',
  }[type];
  return config[key];
};

const quotes = quoteCases.map((entry) => {
  const quote = scaleGrowthQuote(
    computeGrowthCostQuote(config, definitionFor(entry.type), entry.massScale),
    {
      resistance: 1,
      energyMultiplier: entry.energyMultiplier,
      timeMultiplier: entry.timeMultiplier,
    },
  );
  return {
    ...entry,
    expected: {
      energy: quote.energyCost,
      biomass: roundMass(quote.biomassGain),
      seconds: Number(quote.growthTimeSeconds.toFixed(6)),
      water: Number(quote.waterCost.toFixed(6)),
      minerals: Number(quote.mineralCost.toFixed(6)),
      nutrients: Number(quote.nutrientCost.toFixed(6)),
    },
  };
});

function plantFor({ water, minerals, health }) {
  const quota = config.stemNode.biomass_cost * (config.growthBiomassYield ?? 1);
  return {
    id: 'gate-plant',
    ownerId: 'gate-owner',
    worldId: 'gate-world',
    nodes: new Map([
      [
        'n_1',
        {
          id: 'n_1',
          type: 'stem',
          isSeed: false,
          biomass: Math.max(0.000001, quota * health),
          growthProgress: 1,
        },
      ],
    ]),
    rootNodeId: null,
    totalBiomass: quota * health,
    totalEnergy: 0,
    storedWater: water,
    storedMinerals: minerals,
    totalUpkeep: 0,
    lastGrowthTick: 0,
    growthCooldownUntil: 0,
    growthSeq: 0,
  };
}

const gateCases = [
  { name: 'enough', water: 40, minerals: 40, health: 1, sharing: 0 },
  { name: 'dry', water: 0, minerals: 40, health: 1, sharing: 0 },
  { name: 'starved', water: 40, minerals: 0, health: 1, sharing: 0 },
  { name: 'wilted', water: 40, minerals: 40, health: 0.1, sharing: 0 },
  { name: 'clonal-subsidy', water: 7, minerals: 8, health: 1, sharing: 0.5 },
  { name: 'just-enough', water: 12, minerals: 14, health: 1, sharing: 0 },
];

const gates = gateCases.map((entry) => {
  const result = canGrow(plantFor(entry), config, entry.sharing);
  return {
    ...entry,
    expected: { ok: result.ok, reason: result.reason ?? '' },
  };
});

// The GDScript port carries two hand-written tables that are not in config/:
// the node-type list/key mapping and the direction sectors. Publish the
// authoritative tables in the same vector file so the runner fails on drift
// instead of discovering it when a player's branch is refused.
const nodeTypes = Object.keys(NODE_GROWTH_CONSTRAINTS);
const contract = {
  nodeTypes,
  nodeKeys: Object.fromEntries(nodeTypes.map((type) => [type, `${type}_node`])),
  constraints: Object.fromEntries(
    nodeTypes.map((type) => {
      const value = NODE_GROWTH_CONSTRAINTS[type];
      return [
        type,
        {
          minY: value.minY,
          maxY: value.maxY,
          minHorizontal: value.minHorizontal,
          maxHorizontal: value.maxHorizontal,
        },
      ];
    }),
  ),
  available: Object.fromEntries(
    nodeTypes.map((type) => [type, getAvailableGrowthTypes(type, config)]),
  ),
};

const document = {
  schema: 'plant-legacy.summer-growth-golden.v1',
  source:
    'apps/server/src/ops/growth/rules.ts + packages/shared/src/growth/constraints.ts + config/growth.json',
  note: 'Generated by tools/summer-golden/build.mjs. Do not edit by hand.',
  contract,
  quotes,
  gates,
};
const text = `${JSON.stringify(document, null, 2)}\n`;

if (process.argv[2] === '--write') {
  await writeFile(TARGET, text, 'utf8');
  process.stdout.write(`summer golden: wrote ${quotes.length} quotes and ${gates.length} gates\n`);
} else if (process.argv[2] === '--check') {
  let current;
  try {
    current = await readFile(TARGET, 'utf8');
  } catch {
    process.stderr.write('summer golden: summer/tests/golden_growth.json is missing\n');
    process.exit(1);
  }
  if (current !== text) {
    process.stderr.write(
      'summer golden: vectors drifted; run node tools/summer-golden/build.mjs --write\n',
    );
    process.exit(1);
  }
  process.stdout.write(
    `summer golden: ${quotes.length} quotes and ${gates.length} gates match the TypeScript rules\n`,
  );
} else {
  process.stderr.write('usage: node tools/summer-golden/build.mjs --write|--check\n');
  process.exit(2);
}
