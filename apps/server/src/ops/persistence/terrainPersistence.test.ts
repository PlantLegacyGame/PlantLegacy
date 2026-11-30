import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_TERRAIN_FIELD } from '@plant-legacy/shared/world';
import type { Pool } from 'pg';
import { TerrainService, type TerrainServiceOptions } from '../terrain.ts';
import { TerrainPersistence } from './terrainPersistence.ts';

const OPTIONS: TerrainServiceOptions = {
  cellSizeM: 0.5,
  chunkCells: 16,
  surfaceBreakDepthM: 0.8,
  maxDepthM: 12,
  maxEditVolumeM3: 4,
  maxEditsPerTick: 16,
  collapseCadenceHz: 2,
  displacementRingCells: 2,
  growthResistanceMin: 0.4,
  growthResistanceMax: 2.5,
  maxActiveChunks: 32,
  runoffFraction: 0.15,
  evaporationPerS: 0.002,
  rainAbsorptionPerS: 0.05,
  deepRegion: { centreX: 21, centreZ: -11, radiusM: 24, depthM: 64 },
};

function service(): TerrainService {
  return new TerrainService({ ...DEFAULT_TERRAIN_FIELD, amplitudeM: 2 }, OPTIONS);
}

interface Row {
  [key: string]: unknown;
}

/**
 * A pool that keeps the three terrain tables in memory and speaks the SQL the
 * persistence layer writes. It exists so the save/load round trip is a test
 * without a database — the queries are matched by table, not by string.
 */
function fakePool(): {
  pool: Pool;
  tables: { chunks: Map<string, Row>; edits: Map<number, Row>; voids: Map<number, Row> };
} {
  const tables = {
    chunks: new Map<string, Row>(),
    edits: new Map<number, Row>(),
    voids: new Map<number, Row>(),
  };

  const query = async (sql: string, params: unknown[] = []): Promise<{ rows: Row[] }> => {
    if (sql.includes('FROM terrain_chunks')) {
      return { rows: Array.from(tables.chunks.values()) };
    }
    if (sql.includes('FROM terrain_edits')) {
      return { rows: Array.from(tables.edits.values()) };
    }
    if (sql.includes('FROM terrain_voids')) {
      return { rows: Array.from(tables.voids.values()) };
    }
    if (sql.includes('INTO terrain_chunks')) {
      const [worldId, cx, cz, revision, heights, moisture, compaction] = params;
      tables.chunks.set(`${worldId}:${cx}:${cz}`, {
        cx,
        cz,
        revision,
        heights,
        moisture,
        compaction,
      });
      return { rows: [] };
    }
    if (sql.includes('INTO terrain_edits')) {
      const [id, worldId, tick, actorPlantId, kind, x, y, z, radiusM, volumeM3] = params;
      if (!tables.edits.has(Number(id))) {
        tables.edits.set(Number(id), {
          id,
          world_id: worldId,
          tick,
          actor_plant_id: actorPlantId,
          kind,
          x,
          y,
          z,
          radius_m: radiusM,
          volume_m3: volumeM3,
        });
      }
      return { rows: [] };
    }
    if (sql.includes('DELETE FROM terrain_voids')) {
      tables.voids.clear();
      return { rows: [] };
    }
    if (sql.includes('INTO terrain_voids')) {
      const [worldId, id, x, y, z, radiusM, volumeM3, stability] = params;
      tables.voids.set(Number(id), {
        id,
        world_id: worldId,
        x,
        y,
        z,
        radius_m: radiusM,
        volume_m3: volumeM3,
        stability,
      });
      return { rows: [] };
    }
    return { rows: [] };
  };

  const pool = {
    query,
    connect: async () => ({ query, release: () => {} }),
  } as unknown as Pool;

  return { pool, tables };
}

describe('terrain persistence', () => {
  it('round-trips an edit at 40 m inside the authored deep region (D2)', async () => {
    const terrain = service();
    const { centreX, centreZ } = OPTIONS.deepRegion as {
      centreX: number;
      centreZ: number;
    };
    const surface = terrain.heightAt(centreX, centreZ);
    const edit = terrain.recordRootTunnel('plant-deep', centreX, surface - 40, centreZ, 0.2, 1, 12);
    assert.ok(edit, 'the 40 m edit should be allowed inside the region');

    const { pool, tables } = fakePool();
    const persistence = new TerrainPersistence(pool, 'world_0');
    await persistence.save(terrain.snapshot());
    assert.equal(tables.edits.size, 1, 'the edit row was written');
    assert.equal(tables.chunks.size, 1, 'the chunk holding the edit was written');

    const loaded = await persistence.loadAll();
    assert.ok(loaded, 'loadAll returned a snapshot');

    const restored = service();
    restored.load(loaded);
    const deep = restored.getEditsSince(0).find((candidate) => candidate.kind === 'root_tunnel');
    assert.ok(deep, 'the edit came back');
    assert.ok(Math.abs((deep?.y ?? 0) - (surface - 40)) < 1e-6, 'depth survived the round trip');
    assert.equal(deep?.actorPlantId, 'plant-deep');
    assert.ok((deep?.volumeM3 ?? 0) > 0);

    const voidRestored = restored.getVoids()[0];
    assert.ok(voidRestored, 'the cavity came back');
    assert.ok(Math.abs(voidRestored.y - (surface - 40)) < 1e-6);

    // A deep tunnel does not move the surface; the chunk round trip must not
    // invent a sink either.
    assert.ok(Math.abs(restored.heightAt(centreX, centreZ) - surface) < 1e-6);
    assert.ok((restored.getChunks()[0]?.revision ?? 0) > 1);
  });

  it('refuses to record an edit below the crust outside the region (D2)', () => {
    const terrain = service();
    // (0, 0) is 23.7 m from the region centre, inside its 24 m radius: the
    // outside point has to be chosen, not assumed.
    const x = -30;
    const z = 0;
    const surface = terrain.heightAt(x, z);
    assert.equal(terrain.recordRootTunnel('plant-out', x, surface - 40, z, 0.2, 1, 1), null);
  });
});
