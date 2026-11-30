import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const source = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`./${name}`, import.meta.url)), 'utf8');

/**
 * One cloud number, or none.
 *
 * The dome, the deck shell, the orbital veil, the soil's cloud shadow and the
 * rain gate all cut the same cloud field. They had drifted to different laws -
 * the dome's own `0.5 + 0.45 * storm` against the renderer's
 * `0.2 + 0.72 * (1 - light)` - so a clear sky read as 0.2 everywhere except
 * under the player's feet, where the dome painted a deck at 0.5. The failure is
 * invisible in any single file and obvious in the sky.
 */
describe('cloud coverage is one number', () => {
  it('the dome reads the shared coverage instead of deriving its own', () => {
    const dome = source('skyDome.ts');
    assert.match(dome, /uniform float uCloudCoverage/, 'the dome has no coverage uniform');
    assert.ok(
      !/0\.5 \+ 0\.45 \* storm/.test(dome),
      'the dome is still deriving its own coverage from the storm number',
    );
    assert.match(
      dome,
      /float deckCoverage = clamp\(uCloudCoverage, 0\.0, 1\.0\)/,
      'the deck threshold is not reading the shared number',
    );
  });

  it('precipitation thickens the deck for rain and for snow', () => {
    const renderer = source('../EnvironmentRenderer.ts');
    assert.match(
      renderer,
      /this\.weatherMachine\.isRaining\(\) \|\| this\.weatherMachine\.isSnowing\(\)/,
      'the deck no longer thickens for both kinds of precipitation',
    );
  });

  it('the weather state decides precipitation, not the deck number', () => {
    const renderer = source('../EnvironmentRenderer.ts');
    assert.ok(
      !/skyAllowsPrecipitation/.test(renderer),
      'the deck is gating precipitation again (S48/S51)',
    );
    assert.match(
      renderer,
      /if \(precipitating && skyHadCloud\) \{/,
      'the precipitation branch is not driven by the weather state',
    );
    // The thin-sky guard has to subtract the shower's own thickening, or it is
    // the shower grading its own paper (S51).
    assert.match(
      renderer,
      /deckBeforeThisWeather = this\.cloudCoverage\(\) - \(precipitating \? 0\.28 : 0\)/,
      'the thin-sky guard reads the deck the shower itself thickened',
    );
  });

  it('the renderer feeds that uniform from cloudCoverage()', () => {
    const renderer = source('../EnvironmentRenderer.ts');
    assert.match(
      renderer,
      /uCloudCoverage\.value = this\.cloudCoverage\(\)/,
      'the dome uniform is not driven by cloudCoverage()',
    );
    // And the other consumers still read the same function, not a copy of it.
    for (const consumer of [
      /uCloudCover\.value = this\.cloudCoverage\(\)/,
      /setCoverage\(this\.cloudCoverage\(\)\)/,
      /setCloudCover\(this\.cloudCoverage\(\)\)/,
      /uCloudCoverage\.value = this\.cloudCoverage\(\)/,
    ]) {
      assert.match(renderer, consumer, `a consumer stopped reading cloudCoverage(): ${consumer}`);
    }
  });
});
