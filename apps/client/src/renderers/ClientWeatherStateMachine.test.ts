import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  type ClientWeatherConfig,
  type ClientWeatherState,
  createClientWeatherStateMachine,
} from './ClientWeatherStateMachine.ts';

const SKY = { zenithColor: '#101010', horizonColor: '#202020', fogNear: 10, fogFar: 100 };

const CONFIG: ClientWeatherConfig = {
  clear: { ...SKY, soilMoisture: 0.2 },
  rain: { ...SKY, soilMoisture: 0.8 },
  snow: { ...SKY, soilMoisture: 0.5 },
  thunderstorm_telegraph: { ...SKY, soilMoisture: 0.6 },
  thunderstorm_active: { ...SKY, soilMoisture: 1 },
  thunderstorm_aftermath: { ...SKY, soilMoisture: 0.7 },
  transitionDuration: 6000,
  lightning: { flashDuration: 0.12, maxIntensity: 1 },
};

const machine = (state: ClientWeatherState = 'thunderstorm_active') => {
  const created = createClientWeatherStateMachine(CONFIG);
  created.requestStateChange(state);
  return created;
};

/** Feed `seconds` of frames at 60 fps and return the peak seen. */
function run(m: ReturnType<typeof machine>, seconds: number): number {
  let peak = 0;
  const frames = Math.round(seconds * 60);
  for (let frame = 0; frame < frames; frame += 1) {
    m.update(1000 / 60, 0.5, 1);
    peak = Math.max(peak, m.getLightningIntensity());
  }
  return peak;
}

describe('cloud-water rain', () => {
  /**
   * Feed `seconds` of frames under a sky of the given intensity, and report when
   * rain started and when it stopped again (seconds into this run, or -1).
   *
   * A column does not just fill and stay full: it rains, spends itself, and fills
   * again while the sky is still overcast. Sampling `isRaining()` at an arbitrary
   * end point therefore proves nothing - the sequence is the observable.
   */
  const feed = (
    m: ReturnType<typeof machine>,
    seconds: number,
    sunIntensity: number,
  ): { startedAt: number; stoppedAt: number } => {
    const stepMs = 1000 / 60;
    const frames = Math.round((seconds * 1000) / stepMs);
    let startedAt = -1;
    let stoppedAt = -1;
    for (let frame = 0; frame < frames; frame += 1) {
      m.update(stepMs, 0.5, sunIntensity);
      const secondsIn = (frame + 1) * (stepMs / 1000);
      if (startedAt < 0 && m.isRaining()) startedAt = secondsIn;
      else if (startedAt >= 0 && stoppedAt < 0 && !m.isRaining()) stoppedAt = secondsIn;
    }
    return { startedAt, stoppedAt };
  };

  /** A machine that is definitely clear, whatever it starts as. */
  const clearSky = (): ReturnType<typeof machine> => {
    const created = createClientWeatherStateMachine(CONFIG);
    created.requestStateChange('clear');
    return created;
  };

  it('builds from an overcast sky and starts raining on its own', () => {
    const { startedAt } = feed(clearSky(), 90, 0.2);
    // Not on a timer: a clear sky is not dry for a duration, it is dry until the
    // cloud has actually piled up, which takes tens of seconds here.
    assert.ok(startedAt > 20, `rain started after ${startedAt}s, too early to be cloud`);
    assert.ok(startedAt < 90, 'a full column rains by itself');
  });

  it('rains itself out and clears again', () => {
    const { startedAt, stoppedAt } = feed(clearSky(), 90, 0.2);
    assert.ok(startedAt >= 0, 'the sky had to rain first');
    assert.ok(stoppedAt > startedAt, 'and then rained itself out, under a sky still overcast');
  });

  it('never reverts a state that was asked for explicitly', () => {
    const m = createClientWeatherStateMachine(CONFIG);
    m.requestStateChange('rain');
    // Bone dry air for a minute: the column drains to nothing, and a rain the
    // caller asked for is still not the accumulator's to cancel.
    feed(m, 60, 1);
    assert.equal(m.isRaining(), true, 'a requested rain is not cancelled by a dry sky');
  });
});

describe('client lightning', () => {
  it('never strikes on its own, however long a storm runs', () => {
    // The client used to roll its own bolts every 3.5-9 s while the server
    // rolled damage on a separate schedule, so a flash rarely matched a hit.
    const storm = machine();
    assert.equal(run(storm, 60), 0, 'a storm with no WEATHER_STRIKE must stay dark');
  });

  it('flashes when the server strike arrives', () => {
    const storm = machine();
    storm.triggerLightning();
    assert.equal(storm.getLightningIntensity(), CONFIG.lightning.maxIntensity);
  });

  it('fades one flash to nothing within the configured duration', () => {
    const storm = machine();
    storm.triggerLightning();
    storm.update(1000 / 60, 0.5, 1);
    const afterOneFrame = storm.getLightningIntensity();
    assert.ok(afterOneFrame < CONFIG.lightning.maxIntensity);
    assert.ok(afterOneFrame > 0);

    run(storm, CONFIG.lightning.flashDuration + 0.1);
    assert.equal(storm.getLightningIntensity(), 0);
  });

  it('does not restart a transition when the same state is requested again', () => {
    // A broadcast about once a second repeats the state; restarting the fade on
    // each one kept progress below the point where rain flips on.
    const sky = machine('clear');
    sky.requestStateChange('rain');
    sky.update(3000, 0.5, 1);
    sky.requestStateChange('rain');
    sky.update(3001, 0.5, 1);
    assert.equal(sky.isTransitioning(), false, 'the fade ran to the end, not back to zero');
  });

  it('carries no lightning copy in the interpolated targets', () => {
    // The renderer used to read `targets.lightningIntensity`, a field initialised
    // to 0 and never written: every strike was drawn as clear sky. The getter is
    // the only source, and a target copy must not come back.
    const storm = machine();
    storm.triggerLightning();
    const targets = storm.update(1000 / 60, 0.5, 1);
    assert.equal('lightningIntensity' in targets, false);
    assert.ok(storm.getLightningIntensity() > 0);
  });

  it('does not flash when the weather changes state', () => {
    const clear = createClientWeatherStateMachine(CONFIG);
    clear.requestStateChange('thunderstorm_active');
    assert.equal(clear.getLightningIntensity(), 0);
  });
});
