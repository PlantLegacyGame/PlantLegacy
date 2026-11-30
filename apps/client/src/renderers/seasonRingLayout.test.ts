import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  plantBase,
  ringLayout,
  type ScarNodeView,
  type SeasonRingView,
  scarMarks,
} from './seasonRingLayout.ts';

function ring(season: number, growths = 10, biomassLost = 0): SeasonRingView {
  return { season, growths, damageEvents: biomassLost > 0 ? 1 : 0, biomassLost, nodesLost: 0 };
}

function node(over: Partial<ScarNodeView> & { id: string }): ScarNodeView {
  return { x: 0, y: 1, z: 0, radius: 0.05, health: 1, ...over };
}

describe('plantBase', () => {
  it('takes the seed when the payload marks one', () => {
    const base = plantBase([
      node({ id: 'p1-node-7', isSeed: true, x: 2, z: 3, y: 0.1, radius: 0.08 }),
      node({ id: 'root0', x: 9, z: 9, y: -1.2 }),
    ]);
    assert.deepEqual(base, { x: 2, z: 3, radiusM: 0.08 });
  });

  it('ignores a node whose id merely looks like a seed', () => {
    const base = plantBase([
      node({ id: 'seedbank-branch', x: 9, z: 9, y: -1.2, radius: 0.3 }),
      node({ id: 'stem0', x: 1, z: 1, y: 0.4, radius: 0.05 }),
    ]);
    assert.deepEqual(base, { x: 1, z: 1, radiusM: 0.05 });
  });

  it('falls back to the highest node, never a root below ground', () => {
    const base = plantBase([
      node({ id: 'root0', x: 0, z: 0, y: -1.2, radius: 0.3 }),
      node({ id: 'stem0', x: 1, z: 1, y: 0.4, radius: 0.05 }),
    ]);
    assert.deepEqual(base, { x: 1, z: 1, radiusM: 0.05 });
  });

  it('falls back to the node standing on the soil, not a shoot tip leaning away', () => {
    // The highest-node rule put a three-season plant's rings a metre beside its
    // stem, floating on the sand (play-test 2026-11-28).
    const base = plantBase(
      [
        node({ id: 'root0', x: 0, z: 0, y: -1.2 }),
        node({ id: 'crown', x: 1, z: 1, y: 0.08, radius: 0.06 }),
        node({ id: 'tip', x: 2.3, z: -4, y: 2.2, radius: 0.02 }),
      ],
      () => 0,
    );
    assert.deepEqual(base, { x: 1, z: 1, radiusM: 0.06 });
  });

  it('gives a radius of last resort when the payload carries none', () => {
    const base = plantBase([{ id: 'seed0', isSeed: true, x: 0, y: 0, z: 0 }]);
    assert.equal(base?.radiusM, 0.04);
  });

  it('has no base for no nodes', () => {
    assert.equal(plantBase([]), null);
  });
});

describe('ringLayout', () => {
  it('draws one band per season, contiguously outward from the base', () => {
    const bands = ringLayout([ring(1), ring(2), ring(3)], 0.1);
    assert.equal(bands.length, 3);
    assert.deepEqual(
      bands.map((band) => band.season),
      [1, 2, 3],
    );
    assert.equal(bands[0]?.innerRadius, 0.1);
    for (let i = 1; i < bands.length; i += 1) {
      assert.equal(bands[i]?.innerRadius, bands[i - 1]?.outerRadius, 'no gap between seasons');
    }
    assert.ok((bands[2]?.outerRadius ?? 0) > (bands[0]?.outerRadius ?? 0));
  });

  it('makes a growing season wider than an idle one', () => {
    const [idle, busy] = ringLayout([ring(1, 1), ring(2, 30)], 0.1);
    assert.ok(busy && idle);
    assert.ok(
      busy.outerRadius - busy.innerRadius > idle.outerRadius - idle.innerRadius,
      'growth has to be visible as width',
    );
  });

  it('reads a season that lost more than it grew as damaged and more opaque', () => {
    const [healthy, damaged] = ringLayout([ring(1, 20, 0), ring(2, 2, 20)], 0.1);
    assert.ok(healthy && damaged);
    assert.equal(healthy.damage, 0);
    assert.ok(damaged.damage > 0.5, `damage ${damaged.damage}`);
    assert.ok(damaged.opacity > healthy.opacity);
  });

  it('keeps every band inside the radius budget however long the plant lives', () => {
    const many = Array.from({ length: 40 }, (_, i) => ring(i + 1, 40));
    const bands = ringLayout(many, 0.1, { maxRadiusM: 1 });
    assert.equal(bands.length, 40);
    assert.ok((bands[39]?.outerRadius ?? 0) <= 1.0001);
  });

  it('draws nothing for a plant with no seasons yet', () => {
    assert.deepEqual(ringLayout([], 0.1), []);
  });

  it('draws nothing for a season that has recorded nothing yet', () => {
    // The live server keeps a ring for the season in progress from planting, so a
    // fresh seed arrived with a pale hoop around it before it had lived a day.
    assert.deepEqual(ringLayout([ring(1, 0)], 0.1), []);
  });

  it('still draws a season that only took damage, and starts at the base', () => {
    const bands = ringLayout([ring(1, 0), ring(2, 0, 12)], 0.1);
    assert.equal(bands.length, 1);
    assert.equal(bands[0]?.season, 2);
    assert.equal(bands[0]?.innerRadius, 0.1, 'the first drawn ring must still sit on the seed');
  });
});

describe('scarMarks', () => {
  it('marks only parts below full health, and sizes the mark by severity', () => {
    const marks = scarMarks([
      node({ id: 'a', health: 1 }),
      node({ id: 'b', health: 0.6, radius: 0.1 }),
      node({ id: 'c', health: 0.2, radius: 0.1 }),
    ]);
    assert.deepEqual(
      marks.map((mark) => mark.id),
      ['c', 'b'],
    );
    assert.ok((marks[0]?.size ?? 0) > (marks[1]?.size ?? 0));
    assert.ok((marks[0]?.severity ?? 0) > (marks[1]?.severity ?? 0));
  });

  it('marks a leaf, a stem and a root alike: every damaged part can carry a lesion', () => {
    // The layout knows a part's health and size, not its type, and that is the
    // point: a wound on a leaf is as much a lesion as one on the trunk.
    const marks = scarMarks([
      node({ id: 'p:leaf0', health: 0.7, radius: 0.05, y: 2 }),
      node({ id: 'p:stem0', health: 0.7, radius: 0.012, y: 1 }),
      node({ id: 'p:root0', health: 0.7, radius: 0.03, y: -0.8 }),
    ]);
    assert.deepEqual(marks.map((mark) => mark.id).sort(), ['p:leaf0', 'p:root0', 'p:stem0']);
    // A thick part gets a bigger mark than a thin one at the same health.
    const size = (id: string) => marks.find((mark) => mark.id === id)?.size ?? 0;
    assert.ok(size('p:leaf0') > size('p:stem0'));
  });

  it('skips hair-thin parts and parts with no health reading', () => {
    const marks = scarMarks([
      node({ id: 'thin', health: 0.5, radius: 0.001 }),
      { id: 'unknown', x: 0, y: 1, z: 0, radius: 0.1 },
    ]);
    assert.deepEqual(marks, []);
  });

  it('caps the marks, worst first, so a bad season does not blacken the plant', () => {
    const nodes = Array.from({ length: 120 }, (_, i) =>
      node({ id: `n${i}`, health: 1 - (i + 1) / 200, radius: 0.05 }),
    );
    const marks = scarMarks(nodes, { maxScars: 10 });
    assert.equal(marks.length, 10);
    assert.equal(marks[0]?.id, 'n119', 'the most damaged part survives the cap');
  });

  it('respects a raised damage threshold', () => {
    const nodes = [node({ id: 'a', health: 0.9 }), node({ id: 'b', health: 0.4 })];
    assert.equal(scarMarks(nodes, { damagedBelow: 0.5 }).length, 1);
  });
});
