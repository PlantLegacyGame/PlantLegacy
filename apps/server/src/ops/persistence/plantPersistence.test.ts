import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { NodeType, Plant, PlantNode } from '@plant-legacy/shared/growth';
import { newId } from '@plant-legacy/shared/ids';
import { hash01, hash32, mulberry32 } from '@plant-legacy/shared/math';
import type { Pool } from 'pg';
import { deserializePlant, PlantPersistence, serializePlant } from './plantPersistence.ts';

function makePlant(nodeCount: number, idPrefix = 'p_'): Plant {
  const plantId = `${idPrefix}${newId('plant')}`;
  const nodes = new Map<string, PlantNode>();

  for (let i = 0; i < nodeCount; i++) {
    const nodeId = `${idPrefix}node_${i}`;
    const parentId = i === 0 ? null : `${idPrefix}node_${i - 1}`;
    const children = i < nodeCount - 1 ? [`${idPrefix}node_${i + 1}`] : [];

    const node: PlantNode = {
      id: nodeId,
      plantId,
      type: (i === 0 ? 'seed' : i === 1 ? 'radicle' : i % 3 === 0 ? 'leaf' : 'stem') as NodeType,
      layer: i <= 1 ? 'root' : 'canopy',
      x: i * 0.5,
      y: i * 0.3,
      z: i * 0.2,
      biomass: 1.0 + i * 0.1,
      age: 100 + i * 10,
      parentId,
      children,
      statModifiers: {},
      resourceDrawWater: 0.1,
      resourceDrawNutrients: 0.1,
      resourceDrawMinerals: 0.1,
      upkeepBiomassPerSecond: 0.01,
      growthDirectionBias: i <= 1 ? 'downward' : 'upward',
      lastGrowthTick: 1000 + i,
      growthProgress: 1.0,
      isSeed: i === 0,
    };
    nodes.set(nodeId, node);
  }

  return {
    id: plantId,
    ownerId: `acct_${newId('account')}`,
    worldId: `world_${newId('world')}`,
    nodes,
    rootNodeId: `${idPrefix}node_1`,
    totalBiomass: 100.5,
    totalEnergy: 500.25,
    totalUpkeep: 1.5,
    storedWater: 200.0,
    storedMinerals: 150.0,
    lastGrowthTick: 2000,
    growthCooldownUntil: 2010,
    tier: 'active',
    lastTick: 10000,
    maxNodesPerPlant: 2000,
    growthSeq: 5,
  };
}

describe('hash32', () => {
  it('produces consistent output for same input', () => {
    assert.strictEqual(hash32('test'), hash32('test'));
    assert.strictEqual(hash32('hello world'), hash32('hello world'));
  });

  it('produces different output for different inputs', () => {
    assert.notStrictEqual(hash32('a'), hash32('b'));
    assert.notStrictEqual(hash32('test1'), hash32('test2'));
  });

  it('returns unsigned 32-bit integer', () => {
    const h = hash32('anything');
    assert.ok(h >= 0 && h <= 0xffffffff);
    assert.strictEqual(h, h >>> 0);
  });
});

describe('hash01', () => {
  it('returns value in [0, 1)', () => {
    for (let i = 0; i < 100; i++) {
      const v = hash01(`id_${i}`, 'salt');
      assert.ok(v >= 0 && v < 1);
    }
  });

  it('is deterministic for same id and salt', () => {
    assert.strictEqual(hash01('node_123', 'bend'), hash01('node_123', 'bend'));
    assert.strictEqual(hash01('node_456', 'leafNormalX'), hash01('node_456', 'leafNormalX'));
  });

  it('differs with different salt', () => {
    assert.notStrictEqual(hash01('same', 'salt1'), hash01('same', 'salt2'));
  });
});

describe('mulberry32', () => {
  it('produces deterministic sequence from seed', () => {
    const rng1 = mulberry32(42);
    const rng2 = mulberry32(42);
    for (let i = 0; i < 10; i++) {
      assert.strictEqual(rng1(), rng2());
    }
  });

  it('different seeds produce different sequences', () => {
    const rng1 = mulberry32(1);
    const rng2 = mulberry32(2);
    let same = true;
    for (let i = 0; i < 10; i++) {
      if (rng1() !== rng2()) {
        same = false;
        break;
      }
    }
    assert.ok(!same);
  });

  it('returns values in [0, 1)', () => {
    const rng = mulberry32(12345);
    for (let i = 0; i < 100; i++) {
      const v = rng();
      assert.ok(v >= 0 && v < 1);
    }
  });
});

describe('serializePlant / deserializePlant round-trip', () => {
  it('round-trips a 1-node plant', () => {
    const plant = makePlant(1);
    const serialized = serializePlant(plant);
    const snapshot = deserializePlant(serialized);

    assert.strictEqual(snapshot.id, plant.id);
    assert.strictEqual(snapshot.worldId, plant.worldId);
    assert.strictEqual(snapshot.ownerId, plant.ownerId);
    assert.strictEqual(snapshot.rootNodeId, plant.rootNodeId);
    assert.strictEqual(snapshot.totalBiomass, plant.totalBiomass);
    assert.strictEqual(snapshot.totalEnergy, plant.totalEnergy);
    assert.strictEqual(snapshot.totalUpkeep, plant.totalUpkeep);
    assert.strictEqual(snapshot.storedWater, plant.storedWater);
    assert.strictEqual(snapshot.storedMinerals, plant.storedMinerals);
    assert.strictEqual(snapshot.lastGrowthTick, plant.lastGrowthTick);
    assert.strictEqual(snapshot.growthCooldownUntil, plant.growthCooldownUntil);
    assert.strictEqual(snapshot.tier, plant.tier);
    assert.strictEqual(snapshot.lastTick, plant.lastTick);
    assert.strictEqual(snapshot.nodes.size, 1);
  });

  it('round-trips a 10-node plant', () => {
    const plant = makePlant(10);
    const serialized = serializePlant(plant);
    const snapshot = deserializePlant(serialized);

    assert.strictEqual(snapshot.nodes.size, 10);
    for (const [id, node] of plant.nodes) {
      const loaded = snapshot.nodes.get(id);
      assert.ok(loaded, `missing node ${id}`);
      assert.strictEqual(loaded.type, node.type);
      assert.strictEqual(loaded.layer, node.layer);
      assert.strictEqual(loaded.x, node.x);
      assert.strictEqual(loaded.y, node.y);
      assert.strictEqual(loaded.z, node.z);
      assert.strictEqual(loaded.biomass, node.biomass);
      assert.strictEqual(loaded.age, node.age);
      assert.strictEqual(loaded.parentId, node.parentId);
      assert.deepStrictEqual(loaded.children, node.children);
      assert.strictEqual(loaded.resourceDrawWater, node.resourceDrawWater);
      assert.strictEqual(loaded.resourceDrawNutrients, node.resourceDrawNutrients);
      assert.strictEqual(loaded.upkeepBiomassPerSecond, node.upkeepBiomassPerSecond);
      assert.strictEqual(loaded.growthDirectionBias, node.growthDirectionBias);
      assert.strictEqual(loaded.lastGrowthTick, node.lastGrowthTick);
      assert.strictEqual(loaded.growthProgress, node.growthProgress);
      assert.strictEqual(loaded.isSeed, node.isSeed);
    }
  });

  it('round-trips a 100-node plant', () => {
    const plant = makePlant(100, 'p_big_');
    const serialized = serializePlant(plant);
    const snapshot = deserializePlant(serialized);

    assert.strictEqual(snapshot.nodes.size, 100);
    assert.strictEqual(snapshot.totalBiomass, plant.totalBiomass);
  });

  it('round-trips a 2000-node plant', () => {
    const plant = makePlant(2000, 'p_huge_');
    const serialized = serializePlant(plant);
    const snapshot = deserializePlant(serialized);

    assert.strictEqual(snapshot.nodes.size, 2000);
  });

  it('rejects corrupted data (wrong magic)', () => {
    const plant = makePlant(1);
    const serialized = serializePlant(plant);
    const corrupted = new Uint8Array(serialized);
    corrupted[0] = 0xff; // corrupt magic
    assert.throws(() => deserializePlant(corrupted), /Invalid snapshot magic/);
  });

  it('rejects corrupted data (wrong CRC)', () => {
    const plant = makePlant(1);
    const serialized = serializePlant(plant);
    const corrupted = new Uint8Array(serialized);
    corrupted[corrupted.length - 1] ^= 0xff; // flip last byte
    assert.throws(() => deserializePlant(corrupted), /CRC32 mismatch/);
  });

  it('rejects truncated data', () => {
    const plant = makePlant(1);
    const serialized = serializePlant(plant);
    const truncated = serialized.slice(0, serialized.length - 10);
    assert.throws(() => deserializePlant(truncated), /Snapshot truncated/);
  });

  it('preserves fractional age values', () => {
    const plant = makePlant(1);
    const node = plant.nodes.values().next().value;
    if (node) {
      node.age = 123.456; // fractional age
    }
    const serialized = serializePlant(plant);
    const snapshot = deserializePlant(serialized);
    const loadedNode = snapshot.nodes.values().next().value;
    assert.ok(loadedNode);
    assert.strictEqual(loadedNode.age, 123.456);
  });
});

describe('serializePlant with UUID-style IDs', () => {
  it('handles long UUID-like node IDs without overflow', () => {
    const plantId = `p_${'a'.repeat(36)}`;
    const nodes = new Map<string, PlantNode>();
    const nodeId = `node_${'b'.repeat(60)}`; // ~60 char UUID-style ID

    const node: PlantNode = {
      id: nodeId,
      plantId,
      type: 'stem',
      layer: 'canopy',
      x: 1,
      y: 2,
      z: 3,
      biomass: 1.5,
      age: 0,
      parentId: null,
      children: [],
      statModifiers: {},
      resourceDrawWater: 0.1,
      resourceDrawNutrients: 0.1,
      resourceDrawMinerals: 0.1,
      upkeepBiomassPerSecond: 0.01,
      growthDirectionBias: 'upward',
      lastGrowthTick: 100,
      growthProgress: 1.0,
      isSeed: false,
    };
    nodes.set(nodeId, node);

    const plant: Plant = {
      id: plantId,
      ownerId: `acct_${'c'.repeat(20)}`,
      worldId: `world_${'d'.repeat(20)}`,
      nodes,
      rootNodeId: nodeId,
      totalBiomass: 1.5,
      totalEnergy: 100,
      totalUpkeep: 0.01,
      storedWater: 50,
      storedMinerals: 30,
      lastGrowthTick: 100,
      growthCooldownUntil: 110,
      tier: 'active',
      lastTick: 5000,
      maxNodesPerPlant: 2000,
      growthSeq: 0,
    };

    const serialized = serializePlant(plant);
    const snapshot = deserializePlant(serialized);

    assert.strictEqual(snapshot.nodes.size, 1);
    const loaded = snapshot.nodes.get(nodeId);
    assert.ok(loaded);
    assert.strictEqual(loaded.id, nodeId);
  });
});

describe('season calendar persistence', () => {
  /** A pool that answers one query, so the row mapping can be tested without pg. */
  function fakePool(
    query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>,
  ): Pool {
    return { query } as unknown as Pool;
  }

  it('reads pg BIGINT strings and timestamps into a usable snapshot', async () => {
    const seen: unknown[][] = [];
    const pool = fakePool(async (_sql, params) => {
      seen.push(params ?? []);
      return {
        rows: [
          {
            season: '7',
            season_remaining_ticks: '123456789',
            last_calamity_at: new Date('2026-01-02T03:04:05.000Z'),
          },
        ],
      };
    });

    const state = await new PlantPersistence(pool, 'world_0').loadSeasonState();
    assert.deepEqual(state, {
      season: 7,
      remainingTicks: 123_456_789,
      lastCalamityAt: Date.parse('2026-01-02T03:04:05.000Z'),
    });
    assert.deepEqual(seen[0], ['world_0']);
  });

  it('returns null when this world has no calendar row yet', async () => {
    const pool = fakePool(async () => ({ rows: [] }));
    assert.equal(await new PlantPersistence(pool, 'world_0').loadSeasonState(), null);
  });

  it('writes the calendar as a timestamp and keeps a missing calamity null', async () => {
    const seen: unknown[][] = [];
    const pool = fakePool(async (_sql, params) => {
      seen.push(params ?? []);
      return { rows: [] };
    });
    const persistence = new PlantPersistence(pool, 'world_0');

    const at = Date.parse('2026-02-03T04:05:06.000Z');
    await persistence.saveSeasonState({ season: 4, remainingTicks: 900, lastCalamityAt: at });
    await persistence.saveSeasonState({ season: 5, remainingTicks: 10, lastCalamityAt: null });

    assert.deepEqual(seen[0], ['world_0', 4, 900, new Date(at)]);
    assert.deepEqual(seen[1], ['world_0', 5, 10, null]);
  });
});

describe('T04 mutation block (PLNT v2, levels in v4)', () => {
  it('restores mutations, levels, cards, pressure and the shed cooldown', () => {
    const plant = makePlant(3);
    plant.mutations = [
      { id: 'thickened_bark', acquiredTick: 4242, nodeId: null, level: 1, cards: [] },
      {
        id: 'spined_epidermis',
        acquiredTick: 9001,
        nodeId: 'p_node_2',
        level: 3,
        cards: ['sizeMultiplier', 'energyUpkeepMultiplier'],
      },
    ];
    plant.mutationPressure = {
      root: 1.5,
      stem: 2.5,
      leaf: 0.25,
      flower: 0,
      spore_sac: 0,
      vine: 0,
      defense: 0,
      storage: 3,
    };
    plant.mutationShedCooldownUntil = 9000;
    plant.mutationSignature = 12;

    const restored = deserializePlant(serializePlant(plant));

    assert.deepEqual(restored.mutations, plant.mutations);
    assert.equal(restored.mutations?.[1].level, 3);
    assert.deepEqual(restored.mutations?.[1].cards, ['sizeMultiplier', 'energyUpkeepMultiplier']);
    assert.equal(restored.mutationPressure?.stem, 2.5);
    assert.equal(restored.mutationPressure?.storage, 3);
    assert.equal(restored.mutationShedCooldownUntil, 9000);
    assert.equal(restored.mutationSignature, 12);
  });

  it('restores a plant with no mutations as an empty set', () => {
    const restored = deserializePlant(serializePlant(makePlant(2)));
    assert.deepEqual(restored.mutations, []);
    assert.equal(restored.mutationSignature, 0);
  });
});

describe('event log persistence (INV-PR-07)', () => {
  it('loads snapshots together with their saved event logs', async () => {
    const plant = makePlant(2);
    const events = [{ type: 'growth' as const, tick: 7, data: { nodeId: 'n1' } }];
    const pool = {
      query: async () => ({ rows: [{ snapshot: serializePlant(plant), event_log: events }] }),
    } as unknown as Pool;
    const persistence = new PlantPersistence(pool, 'w1');

    const loaded = await persistence.loadAllPlantsWithEvents();

    assert.equal(loaded.length, 1);
    assert.equal(loaded[0]?.snapshot.id, plant.id);
    assert.deepEqual(loaded[0]?.events, events);
  });

  it('round-trips season rings in their own column', async () => {
    const plant = makePlant(2);
    const rings = [
      {
        season: 3,
        startedTick: 10,
        lastTick: 40,
        growths: 7,
        growthsByType: { leaf: 7 },
        damageEvents: 1,
        biomassLost: 4,
        nodesLost: 2,
        uproots: 0,
        reroots: 1,
        tierChanges: 1,
      },
    ];
    const saved: unknown[][] = [];
    const writePool = {
      connect: async () => ({
        query: async (sql: string, params?: unknown[]) => {
          if (sql.includes('INSERT INTO world_plants')) saved.push(params ?? []);
          return { rows: [] };
        },
        release: () => {},
      }),
    } as unknown as Pool;
    await new PlantPersistence(writePool, 'w1').savePlant(plant, [], rings);

    assert.equal(saved.length, 1);
    assert.match(String(saved[0]?.[4]), /\[\]/, 'the event log is still written empty');
    assert.deepEqual(
      JSON.parse(String(saved[0]?.[14])),
      rings,
      'the fifteenth parameter is the rings',
    );

    const readPool = {
      query: async () => ({
        rows: [{ snapshot: serializePlant(plant), event_log: [], season_rings: rings }],
      }),
    } as unknown as Pool;
    const loaded = await new PlantPersistence(readPool, 'w1').loadAllPlantsWithEvents();
    assert.deepEqual(loaded[0]?.rings, rings);

    // The single-plant loader returns the same shape, so a future caller cannot
    // restore a plant without its rings and not notice.
    const single = await new PlantPersistence(readPool, 'w1').loadPlantWithEvents(plant.id);
    assert.deepEqual(single?.rings, rings);
  });

  it('keeps the plant when only its season rings are malformed', async () => {
    const plant = makePlant(2);
    const errors: unknown[] = [];
    const pool = {
      query: async () => ({
        rows: [{ snapshot: serializePlant(plant), event_log: [], season_rings: '{not json' }],
      }),
    } as unknown as Pool;

    const loaded = await new PlantPersistence(pool, 'w1', (error) =>
      errors.push(error),
    ).loadAllPlantsWithEvents();

    assert.equal(loaded.length, 1);
    assert.deepEqual(loaded[0]?.rings, []);
  });

  it('keeps the plant when only its event log is malformed', async () => {
    const plant = makePlant(2);
    const errors: unknown[] = [];
    const pool = {
      query: async () => ({ rows: [{ snapshot: serializePlant(plant), event_log: '{not json' }] }),
    } as unknown as Pool;
    const persistence = new PlantPersistence(pool, 'w1', (error) => errors.push(error));

    const loaded = await persistence.loadAllPlantsWithEvents();

    assert.equal(loaded.length, 1);
    assert.deepEqual(loaded[0]?.events, []);
    assert.equal(errors.length, 1);
  });

  it('skips a corrupt snapshot without losing the other rows', async () => {
    const good = makePlant(2);
    const pool = {
      query: async () => ({
        rows: [
          { snapshot: Buffer.from('not-a-snapshot'), event_log: '[]' },
          { snapshot: serializePlant(good), event_log: '[]' },
        ],
      }),
    } as unknown as Pool;
    const persistence = new PlantPersistence(pool, 'w1');

    const loaded = await persistence.loadAllPlantsWithEvents();

    assert.equal(loaded.length, 1);
    assert.equal(loaded[0]?.snapshot.id, good.id);
  });

  it('writes world events with the world id and tick', async () => {
    const calls: unknown[][] = [];
    const pool = {
      query: async (...args: unknown[]) => {
        calls.push(args);
        return { rows: [] };
      },
    } as unknown as Pool;
    const persistence = new PlantPersistence(pool, 'w1');

    await persistence.saveWorldEvent('plant_death', 42, { plantId: 'p1', cause: 'damage' });

    assert.equal(calls.length, 1);
    const params = calls[0]?.[1] as unknown[];
    assert.deepEqual(params, [
      'w1',
      'plant_death',
      JSON.stringify({ plantId: 'p1', cause: 'damage' }),
      42,
    ]);
  });
});

describe('PlantPersistence save ordering', () => {
  it('serialises saves for one plant so the older snapshot cannot commit last', async () => {
    const events: string[] = [];
    let releaseFirst: () => void = () => {};
    const firstInsert = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let inserts = 0;

    const client = {
      query: async (sql: string) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') events.push(sql);
        else if (sql.includes('INSERT INTO world_plants')) {
          inserts += 1;
          events.push(`INSERT#${inserts}`);
          if (inserts === 1) await firstInsert;
        }
        return { rows: [] };
      },
      release: () => events.push('release'),
    };
    const pool = {
      connect: async () => client,
      query: async () => ({ rows: [] }),
    } as unknown as Pool;

    const persistence = new PlantPersistence(pool, 'w1');
    const plantA = makePlant(3, 'a_');
    plantA.id = 'p_same';

    const first = persistence.savePlant(plantA);
    const second = persistence.savePlant(plantA);
    // Give the second save every chance to start its own transaction.
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(events, ['BEGIN', 'INSERT#1'], 'second save waited for the first');

    releaseFirst();
    await Promise.all([first, second]);

    assert.deepEqual(events, [
      'BEGIN',
      'INSERT#1',
      'COMMIT',
      'release',
      'BEGIN',
      'INSERT#2',
      'COMMIT',
      'release',
    ]);
  });

  it('keeps saving after a failed one', async () => {
    let calls = 0;
    const client = {
      query: async (sql: string) => {
        if (sql.includes('INSERT INTO world_plants')) {
          calls += 1;
          if (calls === 1) throw new Error('boom');
        }
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = {
      connect: async () => client,
      query: async () => ({ rows: [] }),
    } as unknown as Pool;
    const persistence = new PlantPersistence(pool, 'w1');
    const plant = makePlant(3, 'b_');

    await assert.rejects(() => persistence.savePlant(plant));
    await persistence.savePlant(plant);
    assert.equal(calls, 2);
  });
});

describe('inherited rings from the death log', () => {
  it('reads the newest deaths and folds the newest one per owner', async () => {
    const seen: Array<{ sql: string; params?: unknown[] }> = [];
    const pool = {
      query: async (sql: string, params?: unknown[]) => {
        seen.push({ sql, params });
        return {
          rows: [
            { payload: { ownerId: 'acct_a', seasonRings: [{ season: 2 }] } },
            { payload: { ownerId: 'acct_a', seasonRings: [{ season: 1 }] } },
            { payload: { ownerId: 'acct_b', seasonRings: [] } },
          ],
        };
      },
    } as unknown as Pool;

    const lineages = await new PlantPersistence(pool, 'world_1').loadLastDeathRings(5);

    assert.deepEqual(lineages.get('acct_a'), [{ season: 2 }]);
    assert.equal(lineages.has('acct_b'), false);
    assert.match(seen[0]?.sql ?? '', /FROM world_events/);
    assert.deepEqual(seen[0]?.params, ['world_1', 40]);
  });

  it('reads back nothing when the world has no deaths yet', async () => {
    const pool = { query: async () => ({ rows: [] }) } as unknown as Pool;
    assert.equal((await new PlantPersistence(pool, 'world_1').loadLastDeathRings()).size, 0);
  });
});
