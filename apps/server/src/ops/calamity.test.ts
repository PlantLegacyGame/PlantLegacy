import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ConfigFile } from '@plant-legacy/shared/config';
import {
  type CalamityConfig,
  calamityDamageAt,
  calamityExposure,
  craterForThreat,
  defaultCalamityConfig,
  loadCalamityConfig,
  rollSeasonCalamity,
} from './calamity.ts';

/** The body radius this game runs (`config/render.json` planet_radius_m). */
const PLANET_RADIUS_M = 100_000;

function rollAt(random: number, config: CalamityConfig = defaultCalamityConfig()) {
  return rollSeasonCalamity({
    config,
    random: () => random,
    centre: { x: 10, z: -4 },
    planetRadiusM: PLANET_RADIUS_M,
  });
}

describe('rollSeasonCalamity', () => {
  it('maps the roll onto the threat table in order', () => {
    // 45 / 33 / 17 / 5 out of 100.
    assert.equal(rollAt(0.01).threat, 'minor');
    assert.equal(rollAt(0.5).threat, 'moderate');
    assert.equal(rollAt(0.8).threat, 'severe');
    assert.equal(rollAt(0.99).threat, 'catastrophic');
  });

  it('gives each level its own radius and magnitude', () => {
    const minor = rollAt(0.01);
    const catastrophic = rollAt(0.99);
    assert.ok(minor.radiusM > catastrophic.radiusM, 'the worst event is the tightest');
    assert.ok(catastrophic.damage > minor.damage, 'the worst event bites harder');
    assert.deepEqual(minor.centre, { x: 10, z: -4 });
  });

  it('keeps the event at the centre it was given', () => {
    const event = rollSeasonCalamity({
      config: defaultCalamityConfig(),
      random: () => 0.5,
      centre: { x: -120.5, z: 88 },
      planetRadiusM: PLANET_RADIUS_M,
    });
    assert.deepEqual(event.centre, { x: -120.5, z: 88 });
  });

  it('skips a level whose weight is zero', () => {
    const config = defaultCalamityConfig();
    config.threats.severe.weight = 0;
    assert.equal(
      rollSeasonCalamity({
        config,
        random: () => 0.99,
        centre: { x: 0, z: 0 },
        planetRadiusM: PLANET_RADIUS_M,
      }).threat,
      'catastrophic',
    );
    // Turning a level off edits this config only: the defaults are copies.
    assert.ok(defaultCalamityConfig().threats.severe.weight > 0);
  });
});

describe('calamityExposure', () => {
  it('is full at the centre, half at half the radius, and nothing at the rim', () => {
    const event = { ...rollAt(0.01), radiusM: 100, centre: { x: 0, z: 0 } };
    assert.equal(calamityExposure(event, 0, 0), 1);
    assert.equal(calamityExposure(event, 50, 0), 0.5);
    assert.equal(calamityExposure(event, 100, 0), 0);
    assert.equal(calamityExposure(event, 400, 400), 0);
  });

  it('rounds a graze at the edge to nothing below the floor', () => {
    const event = { ...rollAt(0.01), radiusM: 100, centre: { x: 0, z: 0 } };
    assert.ok(calamityExposure(event, 99, 0) > 0);
    assert.equal(calamityExposure(event, 99, 0, 0.12), 0);
    assert.ok(calamityExposure(event, 80, 0, 0.12) > 0);
  });
});

describe('calamityDamageAt', () => {
  const config = defaultCalamityConfig();

  it('bills nothing to a plant outside the zone', () => {
    const event = { ...rollAt(0.99), radiusM: 40, centre: { x: 0, z: 0 } };
    assert.equal(calamityDamageAt(event, config, { x: 80, z: 0, biomass: 500 }), 0);
  });

  it('bills a plant at the centre the event damage or its own share, whichever is less', () => {
    const event = { ...rollAt(0.99), radiusM: 40, damage: 80, centre: { x: 0, z: 0 } };
    // A big plant pays the full 80.
    assert.equal(calamityDamageAt(event, config, { x: 0, z: 0, biomass: 400 }), 80);
    // A 20-biomass plant pays half of itself, not all of it.
    assert.equal(calamityDamageAt(event, config, { x: 0, z: 0, biomass: 20 }), 10);
  });

  it('leaves a one-biomass seed alive under the worst roll', () => {
    // The point of the cap: a seed on the epicentre must not be executed by the
    // calendar, or no plant ever reaches a second season and no second ring.
    const event = { ...rollAt(0.99), radiusM: 40, damage: 80, centre: { x: 0, z: 0 } };
    const damage = calamityDamageAt(event, config, { x: 0, z: 0, biomass: 1 });
    assert.ok(damage > 0, 'it is still a wound');
    assert.ok(damage < 1, `the seed keeps tissue, took ${damage}`);
  });
});

describe('loadCalamityConfig', () => {
  function configsWith(threats: unknown, minExposure?: number): Map<string, ConfigFile> {
    const values: Record<string, unknown> = { season_end_threats: { value: threats } };
    if (minExposure !== undefined) values.season_end_min_exposure = { value: minExposure };
    return new Map([['calamities', { values } as unknown as ConfigFile]]);
  }

  it('reads the table from the file', () => {
    const config = loadCalamityConfig(
      configsWith({
        minor: { weight: 1, radius_m: 10, damage: 2 },
        moderate: { weight: 1, radius_m: 20, damage: 4 },
        severe: { weight: 1, radius_m: 30, damage: 6 },
        catastrophic: { weight: 1, radius_m: 40, damage: 8 },
      }),
    );
    assert.equal(config.threats.catastrophic.damage, 8);
    assert.equal(config.threats.minor.radiusM, 10);
  });

  it('falls back to the default table rather than dropping a level', () => {
    const config = loadCalamityConfig(
      configsWith({ minor: { weight: 1, radius_m: 10, damage: 2 } }),
    );
    // A missing level must not mean "no calamity ever" or "no damage from this
    // one": the remaining levels keep their defaults.
    assert.equal(config.threats.severe.damage, defaultCalamityConfig().threats.severe.damage);
    assert.equal(config.threats.minor.damage, 2);
  });

  it('has a usable table with no file at all', () => {
    const config = loadCalamityConfig(new Map());
    assert.deepEqual(config, defaultCalamityConfig());
  });
});

describe('crater sizes come from the class table', () => {
  it('sizes each rolled class with craterShape', () => {
    // The §6 rows of docs/design/diggable-planet.md, by class rather than by
    // impactor diameter: 10 m -> 1.05 km, 100 m -> 6.31 km, 300 m -> 14.9 km.
    const minor = rollAt(0.01);
    const moderate = rollAt(0.5);
    const severe = rollAt(0.8);
    const catastrophic = rollAt(0.99);
    const km = (event: { crater: { rimDiameterM: number } }) => event.crater.rimDiameterM / 1000;
    assert.ok(Math.abs(km(minor) - 1.05) < 0.02, `minor ${km(minor)}`);
    assert.ok(Math.abs(km(moderate) - 6.31) < 0.08, `moderate ${km(moderate)}`);
    assert.ok(Math.abs(km(severe) - 14.9) < 0.2, `severe ${km(severe)}`);
    assert.ok(Math.abs(km(catastrophic) - 38.0) < 0.6, `catastrophic ${km(catastrophic)}`);
    // The worst class leaves a bowl 38 % of the radius across, which the scaling
    // law cannot answer; it says so instead of inventing a number.
    assert.equal(minor.crater.inScalingRegime, true);
    assert.equal(catastrophic.crater.inScalingRegime, false);
  });

  it('reads the shipped table as the one source, not a second copy', () => {
    const path = fileURLToPath(new URL('../../../../config/calamities.json', import.meta.url));
    const values = JSON.parse(readFileSync(path, 'utf8')).values as unknown;
    const config = loadCalamityConfig(
      new Map([['calamities', { values } as unknown as ConfigFile]]),
    );
    assert.equal(config.threats.minor.impactorDiameterM, 10);
    assert.equal(config.threats.moderate.impactorDiameterM, 100);
    assert.equal(config.threats.severe.impactorDiameterM, 300);
    assert.equal(config.threats.catastrophic.impactorDiameterM, 1_000);
    const crater = craterForThreat(config.threats.moderate, PLANET_RADIUS_M);
    assert.ok(Math.abs(crater.rimDiameterM / 1000 - 6.31) < 0.08);
    assert.ok(Math.abs(crater.depthM - 1_260) / 1_260 < 0.02);
  });

  it('still rolls a file written before impacts existed', () => {
    const values = {
      season_end_threats: { value: { minor: { weight: 1, radius_m: 90, damage: 4 } } },
    };
    const config = loadCalamityConfig(
      new Map([['calamities', { values } as unknown as ConfigFile]]),
    );
    assert.equal(config.threats.minor.radiusM, 90);
    assert.equal(
      config.threats.minor.impactorDiameterM,
      defaultCalamityConfig().threats.minor.impactorDiameterM,
    );
  });
});
