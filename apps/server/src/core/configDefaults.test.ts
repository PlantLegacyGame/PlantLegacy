/**
 * Every default the server carries for a config key is the value the file ships.
 *
 * The client guard covers what a 404 serves; the server never 404s. It reads the
 * config directory itself and its `read*` helpers throw on a missing key, so a
 * reader's only fallback is the inline `?? <literal>` it keeps per key - just as
 * silent as the client's, and able to serve a 1000-node cap, or a fertilizer that
 * feeds nothing, long after the file moved on.
 *
 * The defaults live in the source, so the guard reads the source: loading the
 * shipped files would only ever take the branch that already works.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SERVER_SRC = fileURLToPath(new URL('..', import.meta.url));
const CONFIG_DIR = fileURLToPath(new URL('../../../../config/', import.meta.url));

/** A literal default as TypeScript writes it; undefined for a computed one. */
function literal(raw: string): unknown {
  const text = raw.trim().replace(/[,)]$/, '');
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (text === 'true' || text === 'false') return text === 'true';
  if (/^(['"]).*\1$/.test(text)) return text.slice(1, -1);
  return undefined;
}

test('every server default for a config key is the shipped value', () => {
  let compared = 0;
  const mismatched: string[] = [];

  for (const name of readdirSync(SERVER_SRC, { recursive: true }) as string[]) {
    if (!name.endsWith('.ts') || name.endsWith('.test.ts')) continue;
    const file = path.join(SERVER_SRC, name);
    let system: string | null = null;

    for (const [index, line] of readFileSync(file, 'utf8').split('\n').entries()) {
      // Which config file this block reads: `/config/<system>`, `configs.get('<system>')`
      // or the `'<system>.json'` a route throws over.
      const read =
        line.match(/readConfigValues\([^,]+,\s*'([a-z_0-9]+)'\)/) ??
        line.match(/configs\.get\('([a-z_0-9]+)'\)/) ??
        line.match(/'([a-z_0-9]+)\.json'/);
      if (read) system = read[1];
      if (!system) continue;

      // `values.key?.value ?? 5` and `(values.key?.value as number) ?? 5`.
      const hit = line.match(/([a-z_0-9]+)\??\.value(?:\s+as\s+[A-Za-z[\]|]+\))?\s*\?\?\s*(.+)$/);
      if (!hit) continue;
      const fallback = literal(hit[2]);
      if (fallback === undefined) continue;

      let values: Record<string, { value: unknown }>;
      try {
        values = JSON.parse(readFileSync(path.join(CONFIG_DIR, `${system}.json`), 'utf8')).values;
      } catch {
        continue;
      }
      const key = hit[1];
      const entry = values[key];
      if (!entry) continue;

      compared += 1;
      const shipped = entry.value;
      const same =
        typeof shipped === 'number' && typeof fallback === 'number'
          ? Math.abs(shipped - fallback) <= Math.max(Math.abs(shipped), 1) * 1e-8
          : shipped === fallback;
      if (!same) {
        mismatched.push(
          `${path.relative(SERVER_SRC, file)}:${index + 1} ${system}.${key}: default ${JSON.stringify(fallback)}, config ${JSON.stringify(shipped)}`,
        );
      }
    }
  }

  // If a reader changes shape the count falls, and the guard would otherwise pass
  // while comparing nothing.
  assert.ok(compared > 30, `only ${compared} server defaults were comparable`);
  assert.deepEqual(mismatched, []);
});
