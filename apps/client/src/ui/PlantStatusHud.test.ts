import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Window } from 'happy-dom';
import {
  createPlantStatusHud,
  formatClock,
  formatCountdown,
  phaseLabel,
  structureFraction,
  weatherLabel,
} from './PlantStatusHud.ts';

const dom = new Window();
Object.defineProperty(globalThis, 'document', { configurable: true, value: dom.document });
Object.defineProperty(globalThis, 'window', { configurable: true, value: dom });

describe('plant status HUD rules', () => {
  it('names every phase', () => {
    assert.equal(phaseLabel('rooted'), 'Rooted');
    assert.equal(phaseLabel('uprooted'), 'Uprooted');
    assert.equal(phaseLabel('tumbling'), 'Tumbling');
    assert.equal(phaseLabel('rerooting'), 'Rerooting');
  });

  it('reads the day fraction as a 24-hour clock', () => {
    assert.equal(formatClock(0), '00:00');
    assert.equal(formatClock(0.5), '12:00');
    assert.equal(formatClock(0.25), '06:00');
    assert.equal(formatClock(0.99999), '23:59');
    assert.equal(formatClock(Number.NaN), '00:00');
  });

  it('formats the reroot window as m:ss and never goes negative', () => {
    assert.equal(formatCountdown(45), '0:45');
    assert.equal(formatCountdown(9.2), '0:10');
    assert.equal(formatCountdown(-3), '0:00');
    assert.equal(formatCountdown(Number.NaN), '0:00');
  });

  it('measures structure against the uproot ceiling', () => {
    assert.equal(structureFraction({ damageHp: 0, threshold: 120 }), 1);
    assert.equal(structureFraction({ damageHp: 60, threshold: 120 }), 0.5);
    assert.equal(structureFraction({ damageHp: 240, threshold: 120 }), 0);
    assert.equal(structureFraction({ damageHp: -5, threshold: 120 }), 1);
  });

  it('treats an unusable threshold as intact rather than dividing by zero', () => {
    assert.equal(structureFraction({ damageHp: 10, threshold: 0 }), 1);
    assert.equal(structureFraction({ damageHp: 10, threshold: Number.NaN }), 1);
  });

  it('uses plain words for weather states', () => {
    assert.equal(weatherLabel('clear'), 'Clear');
    assert.equal(weatherLabel('thunderstorm_telegraph'), 'Storm approaching');
    assert.equal(weatherLabel('something_new'), 'something new');
  });

  it('renders the server mutation totals in the HUD line without waiting on a clock', () => {
    let nowMs = 0;
    const hud = createPlantStatusHud({
      updateIntervalMs: 50,
      now: () => nowMs,
    });
    hud.update({
      biomass: 1,
      biomassRatePerSecond: 0,
      phase: 'rooted',
      mutationCount: 2,
      mutationUpkeepPerSecond: 0.4,
      mutationBiomassUpkeepPerSecond: 0.07,
      rerootWindowRemainingS: null,
    });
    // The first update is never skipped, so the test reads the real painted DOM
    // instead of sleeping 60 ms and hoping the interval fired.
    const spans = hud.element.querySelectorAll('span');
    assert.equal(spans[1]?.textContent, '2 mutations \u00B7 0.40 E/s \u00B7 0.07 B/s');

    // A second sample inside the 50 ms window is coalesced, then the next one
    // lands; the clock is the only thing that decides.
    hud.update({
      biomass: 1,
      biomassRatePerSecond: 0,
      phase: 'rooted',
      mutationCount: 1,
      mutationUpkeepPerSecond: 9,
      mutationBiomassUpkeepPerSecond: 9,
      rerootWindowRemainingS: null,
    });
    assert.equal(spans[1]?.textContent, '2 mutations \u00B7 0.40 E/s \u00B7 0.07 B/s');
    nowMs = 51;
    hud.update({
      biomass: 1,
      biomassRatePerSecond: 0,
      phase: 'rooted',
      mutationCount: 1,
      mutationUpkeepPerSecond: 9,
      mutationBiomassUpkeepPerSecond: 9,
      rerootWindowRemainingS: null,
    });
    assert.equal(spans[1]?.textContent, '1 mutation \u00B7 9.00 E/s \u00B7 9.00 B/s');
    hud.dispose();
  });
});
