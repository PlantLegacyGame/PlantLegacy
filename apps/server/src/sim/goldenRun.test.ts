import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { GOLDEN_DIGEST, GOLDEN_TICKS } from './goldenDigest.ts';
import { runGoldenWorld } from './goldenRun.ts';

/**
 * The golden replay's job is to make a change to what the simulation decides
 * visible in a test, so it can be deliberate.
 *
 * If this fails and the change was intended: rerun
 * `node apps/server/src/sim/goldenRun.ts --write`, and say in the commit and the
 * task record which rule moved and why. Do not edit the digest to silence a
 * change nobody checked.
 */
describe('golden replay', () => {
  it('replays the scripted world to the stored digest', async () => {
    const result = await runGoldenWorld({ ticks: GOLDEN_TICKS });
    assert.equal(
      result.digest,
      GOLDEN_DIGEST,
      'the simulation changed; regenerate the digest only if that was intended',
    );
  });

  it('takes its randomness from the seed, not from the run', async () => {
    // A digest that ignored the seed would pass the test above while measuring
    // nothing about randomness at all.
    // Past the storm and the swarm: before those, no scripted decision draws a
    // random number, so two seeds would rightly agree.
    const base = await runGoldenWorld({ ticks: 320 });
    const other = await runGoldenWorld({ ticks: 320, seed: 7 });
    assert.notEqual(base.digest, other.digest);
    assert.notEqual(base.fingerprint, other.fingerprint);
  });
});
