import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DEFAULT_TERRAIN_FIELD } from '@plant-legacy/shared/world';
import {
  carveSeasonCalamity,
  defaultCalamityConfig,
  rollSeasonCalamity,
  settlePlantsAfterCalamity,
} from './calamity.ts';
import { TerrainService, type TerrainServiceOptions } from './terrain.ts';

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
};

function service(): TerrainService {
  return new TerrainService({ ...DEFAULT_TERRAIN_FIELD, amplitudeM: 2 }, OPTIONS);
}

/** The authored deep region from `config/terrain.json` (D2). */
const DEEP_REGION = { centreX: 21, centreZ: -11, radiusM: 24, depthM: 64 };

function deepService(): TerrainService {
  return new TerrainService(
    { ...DEFAULT_TERRAIN_FIELD, amplitudeM: 2 },
    { ...OPTIONS, deepRegion: DEEP_REGION },
  );
}

describe('server terrain service', () => {
  it('uses the shared base field and has no chunks until soil is edited', () => {
    const terrain = service();
    const base = terrain.baseHeightAt(12, -7);
    assert.ok(base >= 0 && base <= 2);
    assert.equal(base, service().baseHeightAt(12, -7));
    assert.equal(terrain.getChunks().length, 0);
    assert.equal(terrain.getVoids().length, 0);
  });

  it('opens a void and lowers the surface for a shallow root tunnel', () => {
    const terrain = service();
    const x = 4;
    const z = 6;
    const before = terrain.heightAt(x, z);
    const edit = terrain.recordRootTunnel('plant-1', x, -0.2, z, 0.2, 1.2, 7);
    assert.ok(edit);
    assert.equal(edit?.kind, 'root_tunnel');
    assert.ok((edit?.volumeM3 ?? 0) > 0);
    assert.ok(terrain.heightAt(x, z) < before, 'shallow tunnel did not sink the surface');
    assert.equal(terrain.getVoids().length, 1);
    assert.ok(terrain.growthResistanceAt(x, -0.2, z) >= OPTIONS.growthResistanceMin);
  });

  it('leaves the surface alone for a deep tunnel but still records the volume', () => {
    const terrain = service();
    const x = -20;
    const z = 9;
    const before = terrain.heightAt(x, z);
    const edit = terrain.recordRootTunnel('plant-2', x, -5, z, 0.15, 1, 1);
    assert.ok(edit);
    assert.equal(terrain.heightAt(x, z), before);
    assert.equal(terrain.getVoids().length, 1);
    assert.ok((terrain.getVoids()[0]?.volumeM3 ?? 0) > 0);
  });

  it('refuses a tunnel past the 12 m crust outside the authored region (D2)', () => {
    const terrain = deepService();
    // Far enough out that the authored circle does not reach it.
    const x = -30;
    const z = 0;
    assert.equal(terrain.maxDepthAt(x, z), OPTIONS.maxDepthM);
    assert.equal(terrain.recordRootTunnel('plant-8', x, -40, z, 0.2, 1, 1), null);
    // The last metre of the crust is still soil.
    assert.ok(terrain.recordRootTunnel('plant-8', x, -11, z, 0.2, 1, 1));
  });

  it('allows a 40 m tunnel inside the one authored 64 m region (D2)', () => {
    const terrain = deepService();
    const { centreX, centreZ } = DEEP_REGION;
    assert.equal(terrain.maxDepthAt(centreX, centreZ), DEEP_REGION.depthM);
    const edit = terrain.recordRootTunnel('plant-9', centreX, -40, centreZ, 0.2, 1, 1);
    assert.ok(edit, 'a 40 m tunnel should be allowed inside the region');
    assert.equal(edit?.y, -40);
    assert.equal(terrain.getVoids().length, 1);
    assert.equal(terrain.getVoids()[0]?.y, -40);
    // Still no deeper than the region or the law allows.
    assert.equal(terrain.recordRootTunnel('plant-9', centreX, -65, centreZ, 0.2, 1, 1), null);
  });

  it('carves a rolled crater into the stored cells and keeps it in a snapshot (D2)', () => {
    const terrain = service();
    // A chunk far outside the rim first, so "did not touch the rest of the disc"
    // is a real comparison and not an empty map.
    terrain.applyRain(600, 0, 1, 0.1);
    const farBefore = terrain.heightAt(600, 0);

    const event = rollSeasonCalamity({
      config: defaultCalamityConfig(),
      random: () => 0.01,
      centre: { x: 0, z: 0 },
      planetRadiusM: 100_000,
    });
    assert.equal(event.threat, 'minor');
    const surface = terrain.heightAt(0, 0);
    const edit = terrain.applyCrater(event.crater, 0, 0, 4);
    assert.ok(edit, 'the crater was applied');
    assert.equal(edit?.kind, 'crater');
    assert.ok(Math.abs((edit?.radiusM ?? 0) - event.crater.rimDiameterM / 2) < 1e-9);
    assert.ok(Math.abs((edit?.volumeM3 ?? 0) - event.crater.volumeM3) < 1e-6);
    // The client draws from these two, not from the footprint radius.
    assert.equal(edit?.rimDiameterM, event.crater.rimDiameterM);
    assert.equal(edit?.depthM, event.crater.depthM);

    // The record is a 210 m bowl; the crust is 12 m, so the carve stops at the
    // floor and the edit records the floor the soil reached.
    assert.ok(event.crater.depthM > OPTIONS.maxDepthM * 10, 'the record is deeper than the crust');
    const dropped = surface - terrain.heightAt(0, 0);
    assert.ok(
      Math.abs(dropped - OPTIONS.maxDepthM) < 1e-6,
      `dropped ${dropped}, expected the ${OPTIONS.maxDepthM} m floor`,
    );
    assert.ok(Math.abs((edit?.y ?? 0) + OPTIONS.maxDepthM) < 1e-6);
    assert.equal(terrain.heightAt(600, 0), farBefore, 'ground outside the rim moved');
    assert.ok((terrain.getChunk(0, 0, false)?.revision ?? 0) > 1, 'the chunk was marked revised');

    // The cells are what persisted: a snapshot round trip keeps the bowl.
    const restored = service();
    restored.load(terrain.snapshot());
    assert.ok(Math.abs(restored.heightAt(0, 0) - terrain.heightAt(0, 0)) < 1e-6);
  });

  it('carves deeper in the authored region, still stopping at its floor (D2)', () => {
    const terrain = deepService();
    const { centreX, centreZ } = DEEP_REGION;
    const event = rollSeasonCalamity({
      config: defaultCalamityConfig(),
      random: () => 0.01,
      centre: { x: centreX, z: centreZ },
      planetRadiusM: 100_000,
    });
    const before = terrain.heightAt(centreX, centreZ);
    const edit = terrain.applyCrater(event.crater, centreX, centreZ, 1);
    assert.ok(edit);
    // 64 m of soil, so the same 210 m record reaches a deeper floor here.
    assert.ok(
      Math.abs(before - terrain.heightAt(centreX, centreZ) - DEEP_REGION.depthM) < 1e-6,
      `region centre dropped ${before - terrain.heightAt(centreX, centreZ)}`,
    );
  });

  it('settles only the plants whose ground the season-end carve lowered (D2)', () => {
    const terrain = service();
    const event = rollSeasonCalamity({
      config: defaultCalamityConfig(),
      random: () => 0.01,
      centre: { x: 5, z: -3 },
      planetRadiusM: 100_000,
    });
    const inside = { id: 'in', x: 5, z: -3 };
    // 600 m out: outside the minor class's 525 m rim.
    const outside = { id: 'out', x: 600, z: 0 };
    const groundBefore = new Map([
      [inside.id, terrain.heightAt(inside.x, inside.z)],
      [outside.id, terrain.heightAt(outside.x, outside.z)],
    ]);
    carveSeasonCalamity(terrain, event, 1);

    const moved: Array<{ id: string; drop: number }> = [];
    const settled = settlePlantsAfterCalamity(
      terrain,
      [inside, outside],
      groundBefore,
      (id, drop) => {
        moved.push({ id, drop });
        return drop;
      },
    );
    assert.equal(settled, 1, 'only the plant on the pit floor moves');
    assert.deepEqual(
      moved.map((entry) => entry.id),
      ['in'],
    );
    assert.ok(Math.abs((moved[0]?.drop ?? 0) - OPTIONS.maxDepthM) < 1e-6);
  });

  it('a season-end event lowers its centre and leaves the edit clients refetch (D2)', () => {
    const terrain = service();
    const event = rollSeasonCalamity({
      config: defaultCalamityConfig(),
      random: () => 0.01,
      centre: { x: 5, z: -3 },
      planetRadiusM: 100_000,
    });
    const before = terrain.heightAt(5, -3);
    const revisionBefore = terrain.getLatestRevision();

    const edit = carveSeasonCalamity(terrain, event, 7);
    assert.ok(edit, 'the season-end event carved the ground');
    assert.equal(edit?.kind, 'crater');
    // The bowl is 210 m and the crust 12 m: the season end may not delete the
    // play disc, so the centre drops to the floor and no further.
    assert.ok(
      Math.abs(before - terrain.heightAt(5, -3) - OPTIONS.maxDepthM) < 1e-6,
      `centre dropped ${before - terrain.heightAt(5, -3)}, expected ${OPTIONS.maxDepthM}`,
    );

    // What a client does with `TERRAIN_EDITS`: ask for edits past the revision it
    // holds. The crater has to be in that answer, or the region never refetches.
    const refetched = terrain.getEditsSince(revisionBefore);
    assert.deepEqual(
      refetched.map((candidate) => candidate.id),
      [edit?.id],
    );
    assert.ok(terrain.getLatestRevision() > revisionBefore);
  });

  it('answers whether a root fits, by the same floor as the edit (D2)', () => {
    const terrain = deepService();
    const { centreX, centreZ } = DEEP_REGION;
    assert.equal(terrain.rootFitsAt(centreX, -40, centreZ), true);
    assert.equal(terrain.rootFitsAt(centreX, -65, centreZ), false);
    assert.equal(terrain.rootFitsAt(-30, -40, 0), false);
    assert.equal(
      terrain.rootFitsAt(1, 2, 1),
      true,
      'a point above the ground is a shoot, not soil',
    );
  });

  it('reads plant-space y, so ordinary relief does not reject a shallow root', () => {
    // A hill higher than the 12 m crust: the old absolute-height subtraction
    // made a seed at y = 0 look 20 m deep here and refused every root.
    const terrain = new TerrainService({ ...DEFAULT_TERRAIN_FIELD, amplitudeM: 20 }, OPTIONS);
    const x = 0;
    const z = 0;
    const before = terrain.heightAt(x, z);
    assert.ok(before > OPTIONS.maxDepthM);
    assert.equal(terrain.rootFitsAt(x, -0.5, z), true);
    assert.equal(terrain.rootFitsAt(x, -13, z), false);
    const edit = terrain.recordRootTunnel('plant-relief', x, -0.2, z, 0.2, 1, 1);
    assert.ok(edit, 'a shallow root under ordinary relief is a tunnel');
    assert.ok(terrain.heightAt(x, z) < before, 'the shallow tunnel did not sink the surface');
  });

  it('ends the deep region at its radius', () => {
    const terrain = deepService();
    const outside = DEEP_REGION.radiusM + 1;
    assert.equal(terrain.maxDepthAt(DEEP_REGION.centreX + outside, DEEP_REGION.centreZ), 12);
    assert.equal(
      terrain.recordRootTunnel(
        'plant-10',
        DEEP_REGION.centreX + outside,
        -40,
        DEEP_REGION.centreZ,
        0.2,
        1,
        1,
      ),
      null,
    );
  });

  it('caps a single edit at max_edit_volume_m3', () => {
    const terrain = service();
    const edit = terrain.recordRootTunnel('plant-3', 0, -2, 0, 5, 100, 1);
    assert.ok(edit);
    assert.ok((edit?.volumeM3 ?? 0) <= OPTIONS.maxEditVolumeM3 + 1e-9);
  });

  it('collapses a loose dry void and dimples the ground', () => {
    const terrain = service();
    const x = 10;
    const z = 10;
    terrain.recordRootTunnel('plant-4', x, -3, z, 0.3, 1, 1);
    assert.equal(terrain.getVoids().length, 1);
    const startSurface = terrain.heightAt(x, z);
    // Two minutes of simulation at 2 Hz is plenty for a loose cavity.
    for (let i = 0; i < 240; i += 1) terrain.tick(0.5, i);
    assert.equal(terrain.getVoids().length, 0);
    assert.ok(terrain.heightAt(x, z) <= startSurface);
    assert.ok(terrain.getEditsSince(0).some((edit) => edit.kind === 'collapse'));
  });

  it('reports higher resistance in compact, deep, dry soil', () => {
    const terrain = service();
    const shallow = terrain.growthResistanceAt(2, -0.2, 2);
    terrain.recordRootTunnel('plant-5', 2, -0.2, 2, 0.2, 1, 1);
    const compact = terrain.growthResistanceAt(2, -0.2, 2);
    assert.ok(compact >= shallow);
    assert.ok(compact <= OPTIONS.growthResistanceMax);
  });

  it('round-trips a region for the wire', () => {
    const terrain = service();
    const x = 6;
    const z = -3;
    terrain.recordRootTunnel('plant-6', x, -1, z, 0.25, 1, 3);
    const region = terrain.getRegion(x, z, 8);
    assert.ok(region.cols > 0 && region.rows > 0);
    assert.equal(region.heights.length, region.cols * region.rows);
    assert.equal(region.moisture.length, region.cols * region.rows);
    assert.ok(region.revision > 0);
    // The edited cell is inside the envelope.
    assert.ok(region.heights.some((height) => Math.abs(height) > 1e-6));
  });

  it('applies rain and dries soil without touching the base field', () => {
    const terrain = service();
    terrain.applyRain(0, 0, 4, 0.1);
    const chunk = terrain.getChunk(0, 0, false);
    assert.ok(chunk);
    assert.ok((chunk?.moisture[0] ?? 0) > 0.3);
    const wet = terrain.getChunk(0, 0, false)?.moisture[0] ?? 0;
    terrain.dry(10);
    const after = terrain.getChunk(0, 0, false)?.moisture[0] ?? 0;
    assert.ok(after < wet);
    assert.ok(after >= 0);
  });

  it('restores a snapshot including edits and voids', () => {
    const terrain = service();
    terrain.recordRootTunnel('plant-7', 1, -0.3, 1, 0.2, 1, 9);
    const snapshot = terrain.snapshot();
    const restored = service();
    restored.load(snapshot);
    assert.equal(restored.getChunks().length, snapshot.chunks.length);
    assert.equal(restored.getVoids().length, 1);
    assert.equal(restored.getLatestRevision(), terrain.getLatestRevision());
    assert.equal(restored.getEditsSince(0).length, terrain.getEditsSince(0).length);
  });
});
