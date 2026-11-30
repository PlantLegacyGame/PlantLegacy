import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ItemDefinition } from '@plant-legacy/shared/schemas';
import type { Pool } from 'pg';
import { createInventory } from '../inventory.ts';
import {
  type PersistedPlayerState,
  PlayerStateStore,
  sanitizeSlots,
  toInventory,
  toPersistedState,
} from './playerStatePersistence.ts';

const definitions = new Map<string, ItemDefinition>([
  [
    'dung',
    {
      id: 'dung',
      name: 'Dung',
      description: 'A heap.',
      category: 'dung',
      stack_limit: 5,
      account_bound: false,
      tradeable: true,
      mailable: true,
      listable: true,
      use: { kind: 'resources', water: 0, minerals: 0, energy: 0 },
    } as ItemDefinition,
  ],
  [
    'seed',
    {
      id: 'seed',
      name: 'Seed',
      description: 'A seed.',
      category: 'heirloom_seed',
      stack_limit: 1,
      account_bound: true,
      tradeable: false,
      mailable: false,
      listable: false,
      use: { kind: 'unavailable', reason: 'not usable in this test' },
    } as ItemDefinition,
  ],
]);

const options = { itemDefinitions: definitions, maxSlots: 4, maxSpores: 1000 };

describe('sanitizeSlots', () => {
  it('keeps valid slots and drops unknown or malformed ones', () => {
    const slots = sanitizeSlots(
      [
        { itemId: 'dung', count: 3 },
        { itemId: 'missing', count: 1 },
        { itemId: 'seed', count: 9 },
        { itemId: 'dung', count: 0 },
        { itemId: 'dung', count: 1 },
      ],
      options,
    );
    assert.deepEqual(slots, [
      { itemId: 'dung', count: 3 },
      null,
      { itemId: 'seed', count: 1 },
      null,
    ]);
  });

  it('fills a short or missing array to the configured slot count', () => {
    assert.deepEqual(sanitizeSlots(null, options), [null, null, null, null]);
    assert.deepEqual(sanitizeSlots([{ itemId: 'dung', count: 2 }], options), [
      { itemId: 'dung', count: 2 },
      null,
      null,
      null,
    ]);
  });

  it('reports a repair instead of silently dropping a row', () => {
    const repairs: string[] = [];
    sanitizeSlots([{ itemId: 'missing', count: 1 }], {
      ...options,
      onRepair: (message) => repairs.push(message),
    });
    assert.equal(repairs.length, 1);
    assert.match(repairs[0] ?? '', /no longer exists/);
  });
});

describe('persisted state conversion', () => {
  it('round-trips a pouch and a purse', () => {
    const inventory = createInventory(4);
    inventory.slots[1] = { itemId: 'dung', count: 4 };
    inventory.slots[2] = { itemId: 'seed', count: 1 };
    const state = toPersistedState(inventory, 42);
    const loaded = toInventory(state, options);
    assert.deepEqual(loaded.slots, [
      null,
      { itemId: 'dung', count: 4 },
      { itemId: 'seed', count: 1 },
      null,
    ]);
  });
});

describe('PlayerStateStore', () => {
  it('returns null when the owner has no row', async () => {
    const pool = {
      query: async () => ({ rows: [] }),
    } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    assert.equal(await store.load('acct_none'), null);
  });

  it('loads a row through the same sanitiser as a write', async () => {
    const pool = {
      query: async () => ({
        rows: [
          {
            slots: [
              { itemId: 'dung', count: 99 },
              { itemId: 'missing', count: 1 },
            ],
            // pg returns BIGINT as a string, not a JavaScript number.
            spores: '5000',
          },
        ],
      }),
    } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    const state = await store.load('acct_one');
    assert.deepEqual(state, {
      slots: [{ itemId: 'dung', count: 5 }, null, null, null],
      spores: 1000,
    });
  });

  it('writes in a transaction that locks the row first', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const client = {
      query: async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    await store.save('acct_one', {
      slots: [
        { itemId: 'dung', count: 2 },
        { itemId: 'dung', count: 99 },
      ],
      spores: 77,
    });

    assert.deepEqual(
      queries.map((query) => query.sql.split(/\s+/)[0]),
      ['BEGIN', 'SELECT', 'INSERT', 'COMMIT'],
    );
    const upsert = queries.find((query) => query.sql.startsWith('INSERT'));
    assert.ok(upsert);
    assert.equal(upsert.params[0], 'acct_one');
    assert.equal(
      upsert.params[1],
      JSON.stringify([{ itemId: 'dung', count: 2 }, { itemId: 'dung', count: 5 }, null, null]),
    );
    assert.equal(upsert.params[2], 77);
  });

  it('reads inside the row lock and writes the next state', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const client = {
      query: async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });
        if (sql.startsWith('SELECT')) {
          return { rows: [{ slots: [{ itemId: 'dung', count: 1 }], spores: '10' }] };
        }
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    const result = await store.mutate(
      'acct_one',
      { slots: [null, null, null, null], spores: 5 },
      (current) => ({
        next: { slots: [{ itemId: 'dung', count: 2 }], spores: current.spores + 1 },
        result: current.spores,
      }),
    );

    assert.equal(result, 10);
    assert.deepEqual(
      queries.map((query) => query.sql.split(/\s+/)[0]),
      ['BEGIN', 'INSERT', 'SELECT', 'INSERT', 'INSERT', 'COMMIT'],
    );
    const writes = queries.filter((query) => query.sql.startsWith('INSERT'));
    assert.equal(writes.length, 3);
    assert.equal(writes[0]?.params[2], 5);
    assert.equal(writes[1]?.params[2], 11);
    // A purse that moved writes its ledger row in the same transaction.
    assert.match(writes[2]?.sql ?? '', /INSERT INTO spore_ledger/);
  });

  it('hands the sanitised committed state back after COMMIT', async () => {
    const queries: string[] = [];
    let adopted: PersistedPlayerState | null = null;
    const client = {
      query: async (sql: string) => {
        queries.push(sql.split(/\s+/)[0] ?? sql);
        if (sql.startsWith('SELECT')) {
          return { rows: [{ slots: [], spores: 900 }] };
        }
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);

    await store.mutate(
      'acct_one',
      { slots: [], spores: 900 },
      () => ({
        // The plan is wider than the row allows: 99 dung against a limit of 5,
        // 5000 spores against a maximum of 1000.
        next: { slots: [{ itemId: 'dung', count: 99 }], spores: 5000 },
        result: 'planned' as const,
      }),
      (state) => {
        assert.equal(queries.at(-1), 'COMMIT', 'adoption must follow the commit');
        adopted = state;
      },
    );

    assert.notEqual(adopted, null);
    assert.deepEqual(adopted, {
      slots: [{ itemId: 'dung', count: 5 }, null, null, null],
      spores: 1000,
    });
  });

  it('does not fail a committed write when the adoption hook throws', async () => {
    const repairs: string[] = [];
    const client = {
      query: async (sql: string) => {
        if (sql.startsWith('SELECT')) return { rows: [{ slots: [], spores: 900 }] };
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, {
      ...options,
      onRepair: (message) => repairs.push(message),
    });

    const result = await store.mutate(
      'acct_one',
      { slots: [], spores: 900 },
      () => ({ next: { slots: [], spores: 901 }, result: 'committed' as const }),
      () => {
        throw new Error('the live copy could not be rebuilt');
      },
    );

    assert.equal(result, 'committed', 'a post-commit hook must not fail the write');
    assert.equal(repairs.length, 1);
    assert.match(repairs[0] ?? '', /could not be adopted/);
  });

  it('does not hand back a state for a refused mutation', async () => {
    const client = {
      query: async (sql: string) => {
        if (sql.startsWith('SELECT')) return { rows: [{ slots: [], spores: 0 }] };
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);

    const result = await store.mutate(
      'acct_one',
      { slots: [], spores: 0 },
      () => ({ result: 'refused' as const }),
      () => assert.fail('a refused change must not be adopted'),
    );

    assert.equal(result, 'refused');
  });

  it('rolls back a refused mutation without writing the change', async () => {
    const queries: string[] = [];
    const client = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.startsWith('SELECT')) return { rows: [{ slots: [], spores: 0 }] };
        return { rows: [] };
      },
      release: () => {},
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    const result = await store.mutate('acct_one', { slots: [], spores: 0 }, () => ({
      result: 'refused' as const,
    }));

    assert.equal(result, 'refused');
    assert.equal(queries.filter((sql) => sql.startsWith('INSERT')).length, 1);
    assert.equal(queries.at(-1), 'ROLLBACK');
  });

  it('serialises writes for one owner so commits follow call order', async () => {
    const order: string[] = [];
    let started = 0;
    const pool = {
      connect: async () => ({
        query: async (sql: string) => {
          if (sql === 'BEGIN') {
            started += 1;
            order.push(`begin${started}`);
            await new Promise((resolve) => setTimeout(resolve, 5));
          }
          if (sql === 'COMMIT') {
            order.push(`commit${started}`);
          }
          return { rows: [] };
        },
        release: () => {},
      }),
    } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    await Promise.all([
      store.save('acct_one', { slots: [], spores: 1 }),
      store.save('acct_one', { slots: [], spores: 2 }),
    ]);
    assert.deepEqual(order, ['begin1', 'commit1', 'begin2', 'commit2']);
  });

  it('rolls back and releases the connection when the write fails', async () => {
    const queries: string[] = [];
    let released = false;
    const client = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.startsWith('INSERT')) throw new Error('write failed');
        return { rows: [] };
      },
      release: () => {
        released = true;
      },
    };
    const pool = { connect: async () => client } as unknown as Pool;
    const store = new PlayerStateStore(pool, options);
    await assert.rejects(
      store.save('acct_one', { slots: [null, null, null, null], spores: 1 }),
      /write failed/,
    );
    assert.equal(queries[0], 'BEGIN');
    assert.equal(queries.at(-1), 'ROLLBACK');
    assert.equal(released, true);
  });
});

/**
 * Spores are the currency, so a balance has to be explainable. The client keeps
 * the last fourteen entries to draw; these rows are the record, and they are
 * written by the same transaction that moved the purse.
 */
describe('spore ledger', () => {
  function ledgerStore(queries: Array<{ sql: string; params: unknown[] }>, purse: number) {
    const client = {
      query: async (sql: string, params: unknown[] = []) => {
        queries.push({ sql, params });
        if (sql.startsWith('SELECT')) return { rows: [{ slots: [], spores: String(purse) }] };
        return { rows: [] };
      },
      release: () => {},
    };
    return new PlayerStateStore({ connect: async () => client } as unknown as Pool, options);
  }

  it('writes the signed delta inside the purse transaction', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const store = ledgerStore(queries, 10);

    await store.mutate(
      'acct_one',
      { slots: [], spores: 10 },
      (current) => ({
        next: { slots: current.slots, spores: current.spores - 3 },
        result: current.spores,
      }),
      undefined,
      { reason: 'purchase:dung', worldId: 'world_0' },
    );

    const ledgerRow = queries.findIndex((query) => query.sql.includes('INSERT INTO spore_ledger'));
    const commit = queries.findIndex((query) => query.sql === 'COMMIT');
    assert.ok(ledgerRow > 0, 'a purse change must be recorded');
    assert.ok(ledgerRow < commit, 'the row and the purse commit together');
    assert.deepEqual(queries[ledgerRow]?.params, ['acct_one', 'world_0', 'purchase:dung', -3, 7]);
  });

  it('writes nothing when the purse did not move', async () => {
    const queries: Array<{ sql: string; params: unknown[] }> = [];
    const store = ledgerStore(queries, 10);

    await store.mutate(
      'acct_one',
      { slots: [], spores: 10 },
      (current) => ({ next: { slots: current.slots, spores: current.spores }, result: 'noop' }),
      undefined,
      { reason: 'award:dung', worldId: 'world_0' },
    );

    assert.equal(
      queries.filter((query) => query.sql.includes('INSERT INTO spore_ledger')).length,
      0,
    );
  });
});
