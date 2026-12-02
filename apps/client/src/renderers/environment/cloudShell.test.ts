import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLOUD_SHELL_FRAGMENT } from './cloudShell.ts';

test('the deck is shaded per fragment, not by the play area clock', () => {
  // The deck used to be gated on sun.y - the sun's elevation over the play area,
  // which is the pole - so whenever it was night at the play area every cloud on
  // the planet took one flat tone, the day hemisphere included: "the clouds are
  // globally all the same colour" (2026-12-01). The deck is only ever drawn from
  // above, so the fragment's own angle to the sun is the honest answer.
  assert.doesNotMatch(CLOUD_SHELL_FRAGMENT, /sunUp|smoothstep\(-0\.06, 0\.14, sun\.y\)/);
  // The same window as the orbital face's body band, so a lit cloud top cannot
  // sit over ground that has already gone dark at the line.
  assert.match(CLOUD_SHELL_FRAGMENT, /float day = smoothstep\(-0\.18, 0\.35, dot\(n, sun\)\);/);
});

test('the deck keeps a day tone, a night tone and lit tops', () => {
  // The tone must depend on the day term: a constant mix here is the flat grey
  // deck the report describes.
  assert.match(CLOUD_SHELL_FRAGMENT, /vec3 color = mix\(uHorizonColor \* 0\.32, lit, day\);/);
  assert.match(CLOUD_SHELL_FRAGMENT, /color = mix\(color, shade, \(1\.0 - day\) \* 0\.5\);/);
  // Cloud tops near the terminator keep a little day light on their edges.
  assert.match(CLOUD_SHELL_FRAGMENT, /pow\(clamp\(dot\(n, sun\), 0\.0, 1\.0\), 4\.0\)/);
});
