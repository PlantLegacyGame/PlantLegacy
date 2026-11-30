/**
 * The cloud drift is a physical quantity, not a magic number.
 *
 * It was 0.0045 per second - about 19 m/s in game time - and read as a gale
 * because the world runs a day per real hour. Nothing in the code objected, and
 * the speed silently quadrupled from its intended value once already. These
 * tests pin the drift to the clock ratio and to the deck's own geometry, so a
 * future edit has to break a named expectation to make the clouds fly again.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  CLOUD_DRIFT,
  CLOUD_FIELD_SCALE,
  CLOUD_SHADOW_CELL_SCALE,
  cloudDriftGameSpeed,
  cloudDriftGroundSpeed,
  GAME_SECONDS_PER_REAL_SECOND,
} from './cloudField.ts';
import { CLOUD_SHELL_ALTITUDE_M } from './cloudShell.ts';

/** The shipped planet radius (config/render.json `planet_radius_m`). */
const PLANET_RADIUS_M = 100_000;
const DECK_RADIUS_M = PLANET_RADIUS_M + CLOUD_SHELL_ALTITUDE_M;
/** The cell count the sky, the deck and the veil read the field at. */
const CELLS = CLOUD_FIELD_SCALE * 2.2;

describe('cloud drift', () => {
  it('crosses the deck at about ten metres per second in game time', () => {
    const speed = cloudDriftGameSpeed(DECK_RADIUS_M);
    assert.ok(
      Math.abs(speed - 10) < 0.5,
      `expected a believable ~10 m/s at the deck, got ${speed.toFixed(2)} m/s`,
    );
  });

  it('is derived from one in-game day per real hour', () => {
    assert.equal(GAME_SECONDS_PER_REAL_SECOND, 24);
    // A day is 86 400 in-game seconds and a real hour is 3 600, so the world runs
    // 24 in-game seconds per real one - and a ground speed in game time is the
    // real speed divided by exactly that.
    const real = cloudDriftGroundSpeed(DECK_RADIUS_M);
    assert.ok(
      Math.abs(real / GAME_SECONDS_PER_REAL_SECOND - cloudDriftGameSpeed(DECK_RADIUS_M)) < 1e-9,
    );
  });

  it('moves the finer shadow field at the cloud’s own ground speed', () => {
    // Ground speed is drift times the deck radius: a cell is deckRadius/cells
    // metres and the field advances drift*cells cells per second, so the cell
    // count cancels. That is why the shadow can sample three times as many cells
    // and still travel with the cloud - and why scaling its drift would leave the
    // shade behind at a third of the cloud's speed.
    // A cell is deckRadius/cells metres and the field advances drift*cells cells
    // per second, so the cell count cancels - spelled out here at both
    // frequencies rather than trusted to the helper's missing argument.
    const atCells = (cells: number): number => CLOUD_DRIFT.x * cells * (DECK_RADIUS_M / cells);
    const cloud = atCells(CELLS);
    const shadow = atCells(CELLS * CLOUD_SHADOW_CELL_SCALE);
    assert.ok(Math.abs(cloud - shadow) < 1e-9, 'the finer field keeps the ground speed');
    assert.ok(Math.abs(cloud - cloudDriftGroundSpeed(DECK_RADIUS_M)) < 1e-9);
    // 1: the shade is the deck's own field, so the ground darkens under the cloud
    // the player can see. It was 3, a finer field that drew a shadow with no cloud
    // above it and, magnified on the soil, a repeated lattice.
    assert.equal(CLOUD_SHADOW_CELL_SCALE, 1);
  });

  it('blows on a bearing rather than sideways or backwards', () => {
    assert.ok(CLOUD_DRIFT.x > 0, 'the field drifts at all');
    assert.ok(CLOUD_DRIFT.y > 0, 'and not along one axis only');
    assert.ok(CLOUD_DRIFT.y < CLOUD_DRIFT.x * 0.5, 'mostly across the wind, not diagonal');
  });
});
