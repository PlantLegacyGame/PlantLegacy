import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { type CoarseSoilPort, FineSoilLayer, type SoilStores } from './fineSoilChunks.ts';

/**
 * A 5 m coarse grid with a mineral cap, small enough to read in a test.
 *
 * It is deliberately a separate implementation from `ResourceWorld`: what is
 * being checked is that the fine layer neither creates nor loses stores across a
 * wake and a sleep, and that property has to hold whatever the coarse grid does.
 */
function makePort(cap = 100): CoarseSoilPort & { cells: Map<string, SoilStores> } {
  const cells = new Map<string, SoilStores>();
  const key = (tileX: number, tileZ: number) => `${tileX}:${tileZ}`;
  return {
    cellSizeM: 5,
    cells,
    cellOrigin(tileX, tileZ) {
      return { x: tileX * 5, z: tileZ * 5 };
    },
    tileAt(worldX, worldZ) {
      return { tileX: Math.floor(worldX / 5), tileZ: Math.floor(worldZ / 5) };
    },
    // One tile per cell in this fixture: the pole case has its own test in
    // `resourceWorld.test.ts`.
    canonicalCell(tileX, tileZ) {
      return { tileX, tileZ };
    },
    read(tileX, tileZ) {
      const cell = cells.get(key(tileX, tileZ));
      return cell ? { ...cell } : { moisture: 0, minerals: 0, groundwater: 0 };
    },
    take(tileX, tileZ) {
      const cell = cells.get(key(tileX, tileZ)) ?? {
        moisture: 0,
        minerals: 0,
        groundwater: 0,
      };
      cells.set(key(tileX, tileZ), { moisture: 0, minerals: 0, groundwater: 0 });
      return { ...cell };
    },
    add(tileX, tileZ, stores) {
      const cell = cells.get(key(tileX, tileZ)) ?? {
        moisture: 0,
        minerals: 0,
        groundwater: 0,
      };
      const minerals = cell.minerals + stores.minerals;
      cells.set(key(tileX, tileZ), {
        moisture: cell.moisture + stores.moisture,
        minerals: Math.min(cap, minerals),
        groundwater: cell.groundwater + stores.groundwater,
      });
    },
  };
}

describe('fine soil chunks', () => {
  it('wakes by borrowing its coarse cell, not by copying it', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 400, minerals: 64, groundwater: 8 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 8 });

    assert.equal(layer.wakeAt(2, 2), true);

    const chunk = layer.sampleAt(2, 2);
    assert.ok(chunk, 'the awake chunk answers for its tiles');
    // The whole store is in the fine tiles now, so the cell reads empty: the two
    // layers must never both count the same water at once.
    const coarse = port.cells.get('0:0');
    assert.deepEqual(coarse, { moisture: 0, minerals: 0, groundwater: 0 });
    assert.equal(layer.stats.awake, 1);
    assert.equal(layer.fineTileSizeM, 5 / 8, 'a chunk is one coarse cell, cut finer');

    // 8 x 8 fine tiles, evenly seeded from the one cell.
    assert.equal(chunk.moisture, 400 / 64);
    assert.equal(chunk.minerals, 1);
    assert.equal(chunk.groundwater, 8 / 64);
  });

  it('sleeps its stores back into the cell it borrowed from', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 400, minerals: 64, groundwater: 8 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 8 });

    layer.wakeAt(2, 2);
    assert.equal(layer.sleep(0, 0), true);

    const returned = port.cells.get('0:0');
    assert.ok(returned);
    assert.equal(returned.moisture.toFixed(9), '400.000000000');
    assert.equal(returned.minerals.toFixed(9), '64.000000000');
    assert.equal(returned.groundwater.toFixed(9), '8.000000000');
    assert.equal(layer.stats.awake, 0);
  });

  it('conserves what a plant took while the chunk was awake', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 400, minerals: 64, groundwater: 8 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 8 });
    layer.wakeAt(2, 2);

    // A root reaches the whole cell, so a take larger than one tile's share comes
    // out of the neighbouring tiles rather than stopping at the first.
    const taken = layer.takeFrom(2.4, 2.4, 2, 3);
    assert.equal(taken.water, 2);
    assert.equal(taken.minerals, 3);

    layer.sleep(0, 0);
    const returned = port.cells.get('0:0');
    assert.ok(returned);
    assert.equal(returned.moisture.toFixed(9), '398.000000000');
    assert.equal(returned.minerals.toFixed(9), '61.000000000');
  });

  it('reports the whole cell while a chunk holds part of it as fine tiles', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 40, minerals: 8, groundwater: 0 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 4 });
    layer.wakeAt(1, 1);

    // 4 x 4 tiles: the one under (2, 2) holds 2.5 water and 0.5 minerals; the
    // rest of the demand comes from the neighbouring tiles of the same cell.
    layer.takeFrom(2, 2, 4, 2);
    const stores = layer.storesForCell(0, 0);
    assert.ok(stores);
    assert.equal(stores.moisture, 36);
    assert.equal(stores.minerals, 6);
    assert.equal(layer.storesForCell(1, 1), null, 'a sleeping cell has no fine store');
  });

  it('adds a deposit to the fine tile under it', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 0, minerals: 0, groundwater: 0 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 4 });
    assert.equal(layer.addMineralsAt(1, 1, 5), false, 'asleep: the coarse cell takes it');
    layer.wakeAt(1, 1);
    assert.equal(layer.addMineralsAt(1, 1, 5), true);
    assert.equal(layer.sampleAt(1, 1)?.minerals, 5);
    assert.equal(layer.sampleAt(2, 2)?.minerals, 0, 'only the tile under the deposit gains');
  });

  it('caps groundwater at what the caller says is reachable', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 0, minerals: 0, groundwater: 64 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 4 });
    layer.wakeAt(1, 1);

    // One tile of 16 holds 4 groundwater; the caller allows 1 of it.
    const taken = layer.takeFrom(1, 1, 10, 0, 1);
    assert.equal(taken.water, 1);
    assert.equal(layer.sampleAt(1, 1)?.groundwater, 3);
  });

  it('caps the minerals a sleep cannot fit, rather than overfilling the cell', () => {
    const port = makePort(50);
    const layer = new FineSoilLayer(port, { cellsPerSide: 4 });
    // A cell already at its cap takes the borrowed store back and overflows.
    port.cells.set('0:0', { moisture: 0, minerals: 40, groundwater: 0 });
    layer.wakeAt(1, 1);
    port.cells.set('0:0', { moisture: 0, minerals: 45, groundwater: 0 });

    layer.sleep(0, 0);

    // 5 borrowed back onto 45 under a cap of 50: the cell holds the cap. The
    // overflow is the world's counter to keep (`mineralsDiscarded`), not the
    // layer's, so this asserts the cap and no second set of books.
    const returned = port.cells.get('0:0');
    assert.equal(returned?.minerals, 50);
  });

  it('sleeps a chunk a plant left before waking the one it arrived in', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 10, minerals: 10, groundwater: 0 });
    port.cells.set('4:0', { moisture: 20, minerals: 20, groundwater: 0 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 8, maxChunks: 1 });

    layer.setActivePoints([{ x: 1, z: 1 }]);
    assert.equal(layer.stats.awake, 1);
    // 20 m away is four coarse cells over, so the cap has to be freed first.
    layer.setActivePoints([{ x: 20, z: 1 }]);

    assert.equal(layer.stats.awake, 1, 'the cap holds, and the new chunk got the slot');
    assert.equal(
      port.cells.get('0:0')?.moisture,
      10,
      'the abandoned chunk returned its store before the new one woke',
    );
  });

  it('drains its own tile before it reaches across the cell', () => {
    const port = makePort();
    port.cells.set('0:0', { moisture: 0, minerals: 0, groundwater: 0 });
    const layer = new FineSoilLayer(port, { cellsPerSide: 4 });
    layer.wakeAt(1, 1);
    // Tiles are 1.25 m here: (1.5, 1.5) is tile 5 and (2.5, 1.5) is tile 9.
    layer.addMineralsAt(1.5, 1.5, 1);
    layer.addMineralsAt(2.5, 1.5, 1);

    const taken = layer.takeFrom(1.5, 1.5, 0, 1);
    assert.equal(taken.minerals, 1);
    assert.equal(layer.sampleAt(1.5, 1.5)?.minerals, 0, 'the root dries under itself first');
    assert.equal(layer.sampleAt(2.5, 1.5)?.minerals, 1, 'the neighbour is untouched');
  });

  it('answers null when the chunk is asleep, so the coarse grid is the fallback', () => {
    const port = makePort();
    const layer = new FineSoilLayer(port);
    assert.equal(layer.sampleAt(0, 0), null);
    assert.deepEqual(layer.takeFrom(0, 0, 1, 1), { water: 0, minerals: 0 });
  });
});
