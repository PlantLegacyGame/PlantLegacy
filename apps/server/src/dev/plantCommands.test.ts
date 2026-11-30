import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  demoSeasonRings,
  handlePlantCommand,
  type PlantCommandContext,
  type PlantCommandPorts,
  type RootGrowth,
} from './plantCommands.ts';

const both: PlantCommandContext = { hasPlant: true, hasPlayer: true };

/** The dev grant answers after its locked write settles, which is one microtask batch. */
function flush(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function createPorts(overrides: Partial<PlantCommandPorts> = {}) {
  const calls: string[] = [];
  const responses: Array<{ action: string; payload: Record<string, unknown> }> = [];
  const broadcasts: RootGrowth[] = [];
  const ports: PlantCommandPorts = {
    setGrowthCooldown: (seconds) => calls.push(`cooldown:${seconds}`),
    setGerminationMins: (patch) => calls.push(`germination:${JSON.stringify(patch)}`),
    crownPosition: () => ({ x: 2, z: 5 }),
    mutationGallery: (center) => {
      calls.push(`gallery:${center.x},${center.z}`);
      return { plants: 8 };
    },
    grantMutation: (mutationId) => {
      calls.push(`grant:${mutationId}`);
      return { ok: true };
    },
    clearMutations: () => {
      calls.push('clear');
      return 3;
    },
    syncMutationState: () => calls.push('syncMutations'),
    fillEnergy: () => calls.push('energy'),
    fillTissue: () => {
      calls.push('tissue');
      return 42;
    },
    fillStoredResources: () => {
      calls.push('stored');
      return { water: 10, minerals: 5 };
    },
    setStoredResource: (resource, value) => {
      calls.push(`${resource}:${value}`);
      return Math.min(value, 10);
    },
    grantItem: async (itemId, count) => {
      calls.push(`item:${itemId}:${count}`);
      return 1;
    },
    endSeason: () => {
      calls.push('season');
      return { season: 'summer' };
    },
    seedSeasonRings: (rings) => {
      calls.push(`rings:${rings.length}`);
      return rings.length;
    },
    prepareRootGrowth: () => {
      calls.push('prepare');
      return true;
    },
    rootParent: () => ({ id: 'root-1', hasRoots: true }),
    growRoot: (parentId, angle, nodeType) => {
      calls.push(`grow:${parentId}:${nodeType}:${Math.round(angle * 1000) / 1000}`);
      return {
        ok: true,
        growth: { payload: { newNode: { id: `n${angle}` } }, x: 1, z: 2, newNodeId: `n${angle}` },
      };
    },
    broadcastGrowth: (growth) => broadcasts.push(growth),
    regenerate: () => {
      calls.push('regenerate');
      return 'plant-2';
    },
    sendWelcome: () => calls.push('welcome'),
    settleDeaths: () => calls.push('deaths'),
    respond: (action, payload) => responses.push({ action, payload }),
    ...overrides,
  };
  return { ports, calls, responses, broadcasts };
}

describe('demoSeasonRings', () => {
  it('numbers the seasons and tapers the growth', () => {
    const rings = demoSeasonRings(3);
    assert.deepEqual(
      rings.map((ring) => ring.season),
      [1, 2, 3],
    );
    assert.ok((rings[0]?.growths ?? 0) > (rings[2]?.growths ?? 0));
  });

  it('damages exactly one season, so a band is drawn dark', () => {
    const rings = demoSeasonRings(3);
    assert.equal(rings.filter((ring) => ring.damageEvents > 0).length, 1);
    assert.ok(rings.some((ring) => ring.biomassLost > 0));
  });
});

describe('handlePlantCommand', () => {
  it('seeds the demo history and clamps how many seasons it will write', () => {
    const { ports, calls, responses } = createPorts();
    handlePlantCommand(ports, { type: 'dev_seed_rings' }, both);
    handlePlantCommand(ports, { type: 'dev_seed_rings', seasons: 99 }, both);
    assert.deepEqual(calls, ['rings:3', 'rings:12']);
    assert.deepEqual(responses[0]?.payload, { ok: true, seasons: 3 });
  });
  it('claims only plant writes', () => {
    const { ports, calls } = createPorts();
    assert.equal(handlePlantCommand(ports, { type: 'dev_damage_plant' }, both), false);
    assert.equal(handlePlantCommand(ports, { type: 'dev_fill_energy' }, both), true);
    assert.deepEqual(calls, ['energy']);
  });

  it('answers no_plant for the commands that need one', () => {
    const { ports, responses } = createPorts();
    const plantOnly = [
      'dev_set_growth',
      'dev_mutation_gallery',
      'dev_fill_energy',
      'dev_fill_biomass',
      'dev_fill_resources',
      'dev_set_stored_water',
      'dev_set_stored_resource',
      'dev_regenerate_plant',
      'dev_seed_rings',
    ];
    for (const type of plantOnly) {
      handlePlantCommand(ports, { type }, { hasPlant: false, hasPlayer: true });
    }
    assert.equal(responses.length, plantOnly.length);
    for (const r of responses) assert.deepEqual(r.payload, { ok: false, error: 'no_plant' });
  });

  it('needs a player row for mutations, roots and items', () => {
    const { ports, responses } = createPorts();
    for (const type of [
      'dev_grant_mutation',
      'dev_clear_mutations',
      'dev_grow_roots',
      'dev_grant_item',
    ]) {
      handlePlantCommand(ports, { type }, { hasPlant: true, hasPlayer: false });
    }
    assert.equal(
      responses.every((r) => r.payload.error === 'no_plant'),
      true,
    );
  });

  it('sets the growth cooldown and the germination minimums', () => {
    const { ports, calls } = createPorts();
    handlePlantCommand(
      ports,
      { type: 'dev_set_growth', growth_cooldown: 5, germination_min_moisture: 0.2 },
      both,
    );
    assert.deepEqual(calls, ['cooldown:5', 'germination:{"moisture":0.2}']);
  });

  it('ignores a cooldown that is not a number, which used to block growth for good', () => {
    const { ports, calls } = createPorts();
    handlePlantCommand(ports, { type: 'dev_set_growth', growth_cooldown: 'soon' }, both);
    assert.deepEqual(calls, ['germination:{}']);
  });

  it('puts the mutation gallery behind the plant', () => {
    const { ports, responses } = createPorts();
    handlePlantCommand(ports, { type: 'dev_mutation_gallery' }, both);
    assert.deepEqual(responses[0]?.payload, { ok: true, plants: 8 });
  });

  it('falls back to the origin when the plant has no crown', () => {
    const { ports, calls } = createPorts({ crownPosition: () => null });
    handlePlantCommand(ports, { type: 'dev_mutation_gallery' }, both);
    assert.deepEqual(calls, ['gallery:0,-16']);
  });

  it('syncs mutations after a grant and after a clear', () => {
    const { ports, calls } = createPorts();
    handlePlantCommand(ports, { type: 'dev_grant_mutation', mutationId: 'glow' }, both);
    handlePlantCommand(ports, { type: 'dev_clear_mutations' }, both);
    assert.deepEqual(calls, ['grant:glow', 'syncMutations', 'clear', 'syncMutations']);
  });

  it('does not push a mutation state that was refused', () => {
    const { ports, calls, responses } = createPorts({
      grantMutation: () => ({ ok: false, reason: 'unknown_mutation' }),
    });
    handlePlantCommand(ports, { type: 'dev_grant_mutation', mutationId: 'nope' }, both);
    assert.deepEqual(calls, []);
    assert.deepEqual(responses[0]?.payload, {
      ok: false,
      reason: 'unknown_mutation',
      mutationId: 'nope',
    });
  });

  it('sets stored water directly and reports the value the plant kept', () => {
    const { ports, responses, calls } = createPorts();
    handlePlantCommand(ports, { type: 'dev_set_stored_water', water: 0 }, both);
    handlePlantCommand(ports, { type: 'dev_set_stored_water', water: 99 }, both);
    handlePlantCommand(ports, { type: 'dev_set_stored_water', water: -4 }, both);
    assert.deepEqual(calls, ['water:0', 'water:99', 'water:0']);
    assert.deepEqual(
      responses.map((r) => r.payload),
      [
        { ok: true, resource: 'water', value: 0 },
        { ok: true, resource: 'water', value: 10 },
        { ok: true, resource: 'water', value: 0 },
      ],
    );
  });

  it('sets minerals and energy through the same stored-resource action', () => {
    const { ports, responses, calls } = createPorts();
    handlePlantCommand(
      ports,
      { type: 'dev_set_stored_resource', resource: 'minerals', value: 4 },
      both,
    );
    handlePlantCommand(
      ports,
      { type: 'dev_set_stored_resource', resource: 'energy', value: 99 },
      both,
    );
    assert.deepEqual(calls, ['minerals:4', 'energy:99']);
    assert.deepEqual(
      responses.map((r) => r.payload),
      [
        { ok: true, resource: 'minerals', value: 4 },
        { ok: true, resource: 'energy', value: 10 },
      ],
    );
  });

  it('refuses a stored-resource write with no resource or no number', () => {
    const { ports, responses, calls } = createPorts();
    handlePlantCommand(ports, { type: 'dev_set_stored_water', water: 'dry' }, both);
    handlePlantCommand(
      ports,
      { type: 'dev_set_stored_resource', resource: 'spores', value: 1 },
      both,
    );
    handlePlantCommand(
      ports,
      { type: 'dev_set_stored_resource', resource: 'minerals', value: 'lots' },
      both,
    );
    assert.deepEqual(calls, []);
    assert.deepEqual(
      responses.map((r) => r.payload),
      [
        { ok: false, reason: 'bad_water' },
        { ok: false, reason: 'bad_resource' },
        { ok: false, reason: 'bad_minerals' },
      ],
    );
  });

  it('fills energy, biomass and stored resources through one port each', () => {
    const { ports, responses } = createPorts();
    handlePlantCommand(ports, { type: 'dev_fill_energy' }, both);
    handlePlantCommand(ports, { type: 'dev_fill_biomass' }, both);
    handlePlantCommand(ports, { type: 'dev_fill_resources' }, both);
    assert.deepEqual(
      responses.map((r) => r.payload),
      [{ ok: true }, { ok: true, totalBiomass: 42 }, { ok: true, water: 10, minerals: 5 }],
    );
  });

  it('grows a chain of roots, broadcasting each step', () => {
    const { ports, calls, responses, broadcasts } = createPorts();
    handlePlantCommand(ports, { type: 'dev_grow_roots', count: 3 }, both);
    assert.equal(calls.filter((c) => c === 'prepare').length, 3);
    assert.equal(calls.filter((c) => c.startsWith('grow:')).length, 3);
    assert.equal(broadcasts.length, 3);
    assert.equal((responses[0]?.payload.grown as string[] | undefined)?.length, 3);
    assert.deepEqual(responses[0]?.payload.rejected, []);
  });

  it('chains each new root to the root it just grew, not back to the radicle', () => {
    const { ports, calls } = createPorts();
    handlePlantCommand(ports, { type: 'dev_grow_roots', count: 3 }, both);
    const growCalls = calls.filter((c) => c.startsWith('grow:'));
    // The first step asks the plant; every later step starts where the last
    // node ended, so the chain descends instead of fanning out of one point.
    assert.deepEqual(growCalls, [
      'grow:root-1:lateral_root:0',
      'grow:n0:lateral_root:2.399',
      'grow:n2.399:lateral_root:4.798',
    ]);
  });

  it('keeps one heading when an angle is given, so the chain runs straight', () => {
    const { ports, calls } = createPorts();
    handlePlantCommand(ports, { type: 'dev_grow_roots', count: 4, angle: 0.75 }, both);
    const growCalls = calls.filter((c) => c.startsWith('grow:'));
    assert.deepEqual(growCalls, [
      'grow:root-1:lateral_root:0.75',
      'grow:n0.75:lateral_root:0.75',
      'grow:n0.75:lateral_root:0.75',
      'grow:n0.75:lateral_root:0.75',
    ]);
  });

  it('clamps the root count and stops at the first refusal', () => {
    const { ports, calls, responses } = createPorts({
      rootParent: () => null,
    });
    handlePlantCommand(ports, { type: 'dev_grow_roots', count: 999 }, both);
    assert.equal(calls.filter((c) => c === 'prepare').length, 1);
    assert.deepEqual(responses[0]?.payload.rejected, ['no_parent']);
  });

  it('stops with plant_gone when the plant disappears mid-chain', () => {
    const { ports, responses } = createPorts({ prepareRootGrowth: () => false });
    handlePlantCommand(ports, { type: 'dev_grow_roots' }, both);
    assert.deepEqual(responses[0]?.payload.rejected, ['plant_gone']);
  });

  it('grants items with a whole count and answers with what the row took', async () => {
    const { ports, calls, responses } = createPorts();
    assert.equal(
      handlePlantCommand(ports, { type: 'dev_grant_item', itemId: 'seed', count: 2.7 }, both),
      true,
    );
    assert.deepEqual(calls, ['item:seed:2']);
    await flush();
    assert.deepEqual(responses[0]?.payload, { ok: true, itemId: 'seed', added: 1 });
  });

  it('reports a refused item grant as not added', async () => {
    const { ports, responses } = createPorts({ grantItem: async () => 0 });
    handlePlantCommand(ports, { type: 'dev_grant_item', itemId: 'ghost' }, both);
    await flush();
    assert.equal(responses[0]?.payload.ok, false);
  });

  it('tells the dev panel a failed grant failed, instead of the count it might have added', async () => {
    const { ports, responses } = createPorts({
      grantItem: async () => {
        throw new Error('the row is gone');
      },
    });
    handlePlantCommand(ports, { type: 'dev_grant_item', itemId: 'seed' }, both);
    await flush();
    assert.deepEqual(responses[0]?.payload, {
      ok: false,
      error: 'grant_failed',
      itemId: 'seed',
    });
  });

  it('ends the season whether or not there is a plant', () => {
    const { ports, responses } = createPorts();
    handlePlantCommand(ports, { type: 'dev_end_season' }, { hasPlant: false, hasPlayer: false });
    assert.deepEqual(responses[0]?.payload, { ok: true, season: 'summer' });
  });

  it('regenerates in the order the client needs: welcome, deaths, answer', () => {
    const { ports, calls, responses } = createPorts();
    handlePlantCommand(ports, { type: 'dev_regenerate_plant' }, both);
    assert.deepEqual(calls, ['regenerate', 'welcome', 'deaths']);
    assert.deepEqual(responses[0]?.payload, { ok: true, newPlantId: 'plant-2' });
  });

  it('answers no_plant when regeneration produced nothing', () => {
    const { ports, responses } = createPorts({ regenerate: () => null });
    handlePlantCommand(ports, { type: 'dev_regenerate_plant' }, both);
    assert.deepEqual(responses[0]?.payload, { ok: false, error: 'no_plant' });
  });
});
