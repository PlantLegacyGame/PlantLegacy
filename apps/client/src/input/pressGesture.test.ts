import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pressInsideTapSlop, pressWasDrag } from './pressGesture.ts';

const SLOP = 8;

describe('press travel', () => {
  it('tells a mouse camera drag from a mouse tap', () => {
    // The tilt that reframed the camera: 140 px of travel, then the click the
    // browser sends at the release, is a drag and must not count as a click.
    assert.equal(pressWasDrag('mouse', 140, SLOP), true);
    assert.equal(pressWasDrag('mouse', 12, SLOP), true);
    assert.equal(pressWasDrag('mouse', 0, SLOP), false);
    assert.equal(pressWasDrag('mouse', SLOP, SLOP), false, 'exactly the slop is still a tap');
  });

  it('never calls a touch press a drag, however far it drifted', () => {
    // A finger's tap drifts past any mouse slop; the browser already withholds
    // click after a touch drag, so the travel rule must not touch these - it was
    // selecting a part and placing a growth joint that paid for it.
    assert.equal(pressWasDrag('touch', 0, SLOP), false);
    assert.equal(pressWasDrag('touch', 12, SLOP), false);
    assert.equal(pressWasDrag('touch', 140, SLOP), false);
  });

  it('reads an unidentified pointer as a mouse', () => {
    // Synthetic events may omit pointerType; an unidentified press gets the
    // stricter rule rather than a free pass.
    assert.equal(pressWasDrag('', 140, SLOP), true);
    assert.equal(pressWasDrag('', 0, SLOP), false);
    assert.equal(pressWasDrag('pen', 140, SLOP), false, 'a stylus is a pointing tap, not a mouse');
  });
});

describe('tap dead zone', () => {
  it('holds the view still while a finger is still a possible tap', () => {
    // A twelve-pixel wobble turned the camera four degrees, and the part slid out
    // from under the finger before the click landed: the tap found nothing.
    assert.equal(pressInsideTapSlop('touch', 0, 10), true);
    assert.equal(pressInsideTapSlop('touch', 9, 10), true);
    assert.equal(pressInsideTapSlop('touch', 10, 10), true, 'the slop itself is still a tap');
    assert.equal(pressInsideTapSlop('touch', 11, 10), false);
    assert.equal(pressInsideTapSlop('touch', 140, 10), false);
  });

  it('lets the mouse orbit from the first pixel', () => {
    // The mouse has no dead zone: a drag that starts at once is what a mouse
    // drag is, and a mouse tap does not drift.
    assert.equal(pressInsideTapSlop('mouse', 0, 10), false);
    assert.equal(pressInsideTapSlop('', 0, 10), false);
  });
});
