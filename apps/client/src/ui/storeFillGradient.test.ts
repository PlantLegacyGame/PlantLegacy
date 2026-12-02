import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

/**
 * The store bars are a green ramp, not a white one.
 *
 * The vitals fill and the structure (health) bar used to run from --leaf-700 to
 * --leaf-300. --leaf-300 is the foliage-100 step - a near-white yellow-green -
 * and on a four-pixel bar the light half of the gradient read as a white smear,
 * so a full water bar looked empty rather than healthy. Both bars now read one
 * ramp, `--store-bar-ramp`, declared once in the `:root` block of styles.css.
 */
const read = (name: string): string => readFileSync(new URL(name, import.meta.url), 'utf8');

// Whitespace inside a gradient is not meaningful, so the ramp is compared
// without it: the tokens, their stops and their order have to match exactly.
const RAMP =
  'linear-gradient(90deg,var(--leaf-400)0%,var(--leaf-500)45%,var(--leaf-600)75%,var(--leaf-700)100%)';

const BARS: Record<string, string> = {
  'the vitals store bar': read('../main.ts'),
  'the structure bar': read('./PlantStatusHud.ts'),
};

/** The ramp's one declaration; a second copy is the drift these tests guard. */
function storeRamp(): string {
  // The rules, not the prose that explains them.
  const css = read('../styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const declarations = [...css.matchAll(/--store-bar-ramp:\s*([^;]+);/g)];
  assert.equal(
    declarations.length,
    1,
    `styles.css declares --store-bar-ramp ${declarations.length} times, not once`,
  );
  // In `:root`, so both bars inherit it: a ramp declared on one of them would
  // paint that bar and leave the other with no background at all.
  assert.match(
    css,
    /:root \{[^}]*--store-bar-ramp:/,
    'the ramp is declared outside the :root block, where the bars cannot inherit it',
  );
  return declarations[0][1].replace(/\s+/g, '');
}

describe('the colour of a store bar', () => {
  it('runs pale green to deep green, never through the near-white step', () => {
    assert.equal(storeRamp(), RAMP);
  });

  it('is read by both bars, and neither respells it', () => {
    for (const [name, source] of Object.entries(BARS)) {
      // The rules, not the prose that explains them.
      const rules = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      assert.ok(rules.includes('var(--store-bar-ramp)'), `${name} does not read --store-bar-ramp`);
      assert.equal(
        /linear-gradient\(90deg,/.test(rules),
        false,
        `${name} still carries its own store-bar gradient`,
      );
    }
  });
});
