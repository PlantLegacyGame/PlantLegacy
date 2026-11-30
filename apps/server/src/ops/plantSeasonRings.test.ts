import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { PlantEvent } from './persistence/plantPersistence.ts';
import { PlantEventLog } from './plantEventLog.ts';
import { PlantSeasonRings, type SeasonRing } from './plantSeasonRings.ts';

let tick = 0;

function growth(nodeType: string): PlantEvent {
  tick += 1;
  // Shaped like the real event, including the field the rings ignore.
  return { type: 'growth', tick, data: { nodeId: `n${tick}`, nodeType, totalBiomass: 10 } };
}

function damage(amount: number, destroyed = 0): PlantEvent {
  tick += 1;
  return {
    type: 'damage',
    tick,
    data: {
      source: 'weather',
      amount,
      nodeId: `n${tick}`,
      destroyedNodeIds: Array.from({ length: destroyed }, (_, i) => `d${tick}_${i}`),
      totalBiomass: 100,
    },
  };
}

/** Rings as they would come back from a row or from an heirloom seed. */
function demoRings(count: number): SeasonRing[] {
  return Array.from({ length: count }, (_, i) => ({
    season: i + 1,
    startedTick: i * 10,
    lastTick: i * 10 + 5,
    growths: 4,
    growthsByType: { leaf: 4 },
    damageEvents: 0,
    biomassLost: 0,
    nodesLost: 0,
    uproots: 0,
    reroots: 0,
    tierChanges: 0,
  }));
}

describe('PlantSeasonRings', () => {
  it('counts one season of growth, damage, uproot, reroot and tiers', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    rings.record('p1', 1, growth('leaf'));
    rings.record('p1', 1, growth('leaf'));
    rings.record('p1', 1, growth('root'));
    rings.record('p1', 1, damage(2.5, 2));
    rings.record('p1', 1, damage(1, 0));
    rings.record('p1', 1, { type: 'uproot', tick: 90, data: { cause: 'saturation' } });
    rings.record('p1', 1, { type: 'reroot', tick: 95, data: { x: 1, y: 2, z: 3 } });
    rings.record('p1', 1, { type: 'tier_change', tick: 99, data: { from: 'near', to: 'active' } });

    const [ring] = rings.get('p1');
    assert.ok(ring);
    assert.equal(ring.season, 1);
    assert.equal(ring.growths, 3);
    assert.deepEqual(ring.growthsByType, { leaf: 2, root: 1 });
    assert.equal(ring.damageEvents, 2);
    assert.equal(ring.biomassLost, 3.5);
    assert.equal(ring.nodesLost, 2);
    assert.equal(ring.uproots, 1);
    assert.equal(ring.reroots, 1);
    assert.equal(ring.tierChanges, 1);
    assert.equal(ring.lastTick, 99);
  });

  it('opens a new ring when the season changes and leaves the old one alone', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    rings.record('p1', 1, growth('stem'));
    rings.record('p1', 2, growth('stem'));
    rings.record('p1', 2, growth('leaf'));

    const list = rings.get('p1');
    assert.equal(list.length, 2);
    assert.equal(list[0]?.season, 1);
    assert.equal(list[0]?.growths, 1);
    assert.equal(list[1]?.season, 2);
    assert.equal(list[1]?.growths, 2);
  });

  it('keeps counting after the event log has compacted away the same events', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    // A log that only holds three entries, and ten events that pass through it.
    const log = new PlantEventLog(3, rings, () => 4);
    for (let i = 0; i < 10; i += 1) log.append('p1', growth('leaf'));

    assert.equal(log.size('p1'), 3, 'the log is bounded');
    const [ring] = log.ringsFor('p1');
    assert.ok(ring);
    assert.equal(ring.season, 4, 'the season came from the world, not the log');
    assert.equal(ring.growths, 10, 'the ring counted every event, including the compacted ones');
  });

  it('ignores an event stamped with a season older than the newest ring', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    // Rings that came from elsewhere (an heirloom seed, a dev seeding) end at a
    // later season than the clock a stale event carries. Appending it would open a
    // duplicate ring, out of order and counted twice.
    rings.seed('p1', demoRings(3));
    rings.record('p1', 1, growth('leaf'));

    const seasons = rings.get('p1').map((ring) => ring.season);
    assert.deepEqual(seasons, [1, 2, 3]);
    assert.equal(rings.get('p1')[2]?.growths, 4, 'the newest ring was not touched');
  });

  it('drops the oldest ring past its bound', () => {
    tick = 0;
    const rings = new PlantSeasonRings(2);
    for (const season of [1, 2, 3, 4]) rings.record('p1', season, growth('leaf'));

    const seasons = rings.get('p1').map((ring) => ring.season);
    assert.deepEqual(seasons, [3, 4]);
  });

  it('does not turn upkeep or removal into ring material', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    rings.record('p1', 1, { type: 'upkeep', tick: 1, data: { amount: 0.8 } });
    rings.record('p1', 1, { type: 'upkeep', tick: 2, data: { amount: 0.8 } });
    rings.record('p1', 1, { type: 'removal', tick: 3, data: {} });

    const [ring] = rings.get('p1');
    assert.ok(ring);
    assert.equal(ring.growths, 0);
    assert.equal(ring.damageEvents, 0);
    assert.equal(ring.startedTick, 1, 'the ring still records when the season first saw the plant');
  });

  it('ignores a damage amount that is not a positive number', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    rings.record('p1', 1, { type: 'damage', tick: 1, data: { amount: -4 } });
    rings.record('p1', 1, { type: 'damage', tick: 2, data: {} });
    rings.record('p1', 1, { type: 'damage', tick: 3, data: { amount: 2 } });

    const [ring] = rings.get('p1');
    assert.ok(ring);
    assert.equal(ring.damageEvents, 3);
    assert.equal(ring.biomassLost, 2);
  });

  it('adopts stored rings, dropping damaged ones and honouring the bound', () => {
    const rings = new PlantSeasonRings(2);
    rings.seed('p1', [
      { season: 1, startedTick: 0, lastTick: 10, growths: 4, growthsByType: { leaf: 4 } } as never,
      { season: 'x' } as never,
      { season: 2, startedTick: 10, lastTick: 20, growths: 1 } as never,
      { season: 3, startedTick: 20, lastTick: 30, growths: 2 } as never,
    ]);

    assert.deepEqual(
      rings.get('p1').map((ring) => ring.season),
      [2, 3],
    );
    assert.equal(rings.get('p1')[0]?.damageEvents, 0, 'a missing counter reads as zero');
  });

  it('hands out copies, so a caller cannot edit a ring in place', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    rings.record('p1', 1, growth('leaf'));

    const first = rings.get('p1');
    assert.ok(first[0]);
    first[0].growths = 99;
    first[0].growthsByType.leaf = 99;

    assert.equal(rings.get('p1')[0]?.growths, 1);
    assert.equal(rings.get('p1')[0]?.growthsByType.leaf, 1);
  });

  it('forgets a plant with the rest of its history', () => {
    tick = 0;
    const rings = new PlantSeasonRings(40);
    const log = new PlantEventLog(10, rings, () => 1);
    log.append('p1', growth('leaf'));

    log.delete('p1');

    assert.deepEqual(log.ringsFor('p1'), []);
  });
});
