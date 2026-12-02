import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PlayerPresence } from './playerPresence.ts';

describe('player presence', () => {
  it('reports the last count with the world capacity', () => {
    const presence = new PlayerPresence(32);
    presence.note(3);
    assert.deepEqual(presence.snapshot(), { online: 3, capacity: 32, peak: 3 });
  });

  it('keeps the peak after players leave', () => {
    const presence = new PlayerPresence(32);
    presence.note(1);
    presence.note(5);
    presence.note(2);
    assert.deepEqual(presence.snapshot(), { online: 2, capacity: 32, peak: 5 });
  });

  it('starts at zero and stays there when nobody has joined', () => {
    const presence = new PlayerPresence(32);
    assert.deepEqual(presence.snapshot(), { online: 0, capacity: 32, peak: 0 });
  });

  it('does not let a bad count lower the peak or go negative', () => {
    const presence = new PlayerPresence(8);
    presence.note(4);
    presence.note(-2);
    assert.deepEqual(presence.snapshot(), { online: 0, capacity: 8, peak: 4 });
    presence.note(Number.NaN);
    assert.deepEqual(presence.snapshot(), { online: 0, capacity: 8, peak: 4 });
  });

  it('truncates a fractional count to whole sockets', () => {
    const presence = new PlayerPresence(8);
    presence.note(2.9);
    assert.equal(presence.snapshot().online, 2);
  });
});
