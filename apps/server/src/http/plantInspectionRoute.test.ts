import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, it } from 'node:test';
import type { Plant } from '@plant-legacy/shared/growth';
import { handlePlantInspection, type PlantInspectionSource } from './plantInspectionRoute.ts';

const node = (overrides: Record<string, unknown> & { id: string }) => ({
  plantId: 'p_test',
  type: 'stem',
  layer: 'canopy',
  x: 0,
  y: 0,
  z: 0,
  biomass: 1,
  age: 0,
  parentId: null,
  children: [],
  radius: 0.04,
  ...overrides,
});

const seed = node({ id: 'a:seed', type: 'seed', children: ['a:stem'] });
const stem = node({
  id: 'a:stem',
  parentId: 'a:seed',
  attachFraction: 0.6,
  parentAttachX: 0,
  parentAttachY: 0.1,
  parentAttachZ: 0,
});

const plant = {
  id: 'p_test',
  archetype: { id: 'verdant', name: 'Verdant' },
  rootNodeId: 'a:seed',
  totalBiomass: 2,
  nodes: new Map([
    [seed.id, seed],
    [stem.id, stem],
  ]),
} as unknown as Plant;

const source: PlantInspectionSource = {
  getPlant: (id) => (id === 'p_test' ? plant : undefined),
  getAllPlants: () => [plant],
};

function fakeResponse() {
  let status = 0;
  let payload = '';
  const res = {
    writeHead: (code: number) => {
      status = code;
      return res;
    },
    end: (chunk: string) => {
      payload += chunk;
    },
  } as unknown as ServerResponse;
  return {
    res,
    status: () => status,
    body: <T = Record<string, unknown>>(): T => JSON.parse(payload || '{}') as T,
  };
}

const request = (path: string) => ({ url: path }) as IncomingMessage;

describe('handlePlantInspection', () => {
  it('lists the ids that exist so a plant is findable', async () => {
    const { res, status, body } = fakeResponse();
    await handlePlantInspection(request('/dev/plant'), res, source, 'local', ['local']);
    assert.equal(status(), 200);
    const listed = body<{ plants: Array<{ id: string }> }>();
    assert.deepEqual(
      listed.plants.map((entry) => entry.id),
      ['p_test'],
    );
  });

  it('serves the node fields the socket paths carry, not a lab-only shape', async () => {
    const { res, status, body } = fakeResponse();
    await handlePlantInspection(request('/dev/plant?id=p_test'), res, source, 'local', ['local']);
    assert.equal(status(), 200);
    const inspected = body<{ plant: { nodes: Array<Record<string, unknown>> } }>();
    const stem = inspected.plant.nodes.find((n) => n.id === 'a:stem');
    assert.ok(stem, 'the stem node should be served');
    assert.equal(stem.attachFraction, 0.6);
    assert.equal(stem.parentAttachY, 0.1);
    assert.equal(stem.radius, 0.04, 'the drawn radius must come from the server node');
    assert.deepEqual(stem.parentId, 'a:seed');
  });

  it('answers 404 for an id that does not exist', async () => {
    const { res, status, body } = fakeResponse();
    await handlePlantInspection(request('/dev/plant?id=p_missing'), res, source, 'local', [
      'local',
    ]);
    assert.equal(status(), 404);
    assert.equal(body<{ error: string }>().error, 'not_found');
  });

  it('is closed outside the allowed environments', async () => {
    const { res, status } = fakeResponse();
    await handlePlantInspection(request('/dev/plant'), res, source, 'production', ['local']);
    assert.equal(status(), 404, 'production must not hand out plant geometry');
  });
});
