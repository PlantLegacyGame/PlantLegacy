/**
 * Every config loader's fallback is the shipped defaults, not an older game.
 *
 * Each loader answers a 404 by drawing from a built-in object (or its own default
 * table), and nothing compared those to `config/*.json` - so the fallbacks had
 * drifted from the files they stand in for. Measured on 2026-11-29: 31 render
 * values (the camera mode, the zoom range, the play radius, the sky palette), 11
 * plant-renderer values (16 raymarch steps against 128, a 1000-node cap against
 * 2000), 8 terrain values (6 m of relief against 26, and a river in a different
 * place), 6 water values, 2 UI values, and a day that was half daylight instead of
 * two thirds. A client that could not read the config rendered a different world
 * with no way to tell.
 *
 * This walks every system, loads it through a 404, and compares every primitive
 * the file and the fallback share. Numbers compare with a small relative tolerance
 * because `config/physics.json` stores `0.0166666667` for a sixtieth of a second
 * while the code keeps the exact double. Tables and lists (quality tiers, size
 * classes, the extinction triple, palette ramps) have no single value to compare
 * and are skipped; a key the loader does not read is not the fallback's business.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import {
  loadChatConfig,
  loadControlsConfig,
  loadDayNightConfig,
  loadDevSettings,
  loadGeneticLegibilityConfig,
  loadGrowthSegmentConfig,
  loadNetworkConfig,
  loadPhysicsConfig,
  loadRenderConfig,
  loadReportsConfig,
  loadResourceTileConfig,
  loadRootSightConfig,
  loadShopConfig,
  loadTerrainConfig,
  loadTerrainVolumeConfig,
  loadUIConfig,
} from './clientConfig.ts';
import { loadEmotesConfig } from './emotesConfig.ts';
import { loadMutationVisualsConfig } from './mutationVisuals.ts';
import { loadPlantRendererConfig } from './plantRendererConfig.ts';
import { loadWaterTuning } from './waterConfig.ts';

const ORIGIN = 'http://127.0.0.1:8080';

/**
 * Systems whose file keys do not carry the loader's field name, so the camel-case
 * map cannot find them. `shop_currency_name` was here as `''` against the file's
 * `spores`, which is why a config-less shop had no currency at all.
 */
const ALIASES: Record<string, Record<string, string>> = {
  network: { client_slow_rtt_ms: 'slowRttMs', client_stall_ms: 'stallMs' },
  shop: { shop_enabled: 'enabled', shop_title: 'title', shop_currency_name: 'currencyName' },
  growth: { root_growth_speed: 'rootSegmentLength', canopy_growth_speed: 'canopySegmentLength' },
};

/** Config system -> the loader that answers 404 for it. */
const SYSTEMS: Array<[string, (origin: string) => Promise<unknown>]> = [
  ['render', loadRenderConfig],
  ['controls', loadControlsConfig],
  ['physics', loadPhysicsConfig],
  ['network', loadNetworkConfig],
  ['chat', loadChatConfig],
  ['daynight', loadDayNightConfig],
  ['resources', loadResourceTileConfig],
  ['reports', loadReportsConfig],
  ['dev', loadDevSettings],
  ['shop', loadShopConfig],
  ['genetic_legibility', loadGeneticLegibilityConfig],
  ['growth', loadGrowthSegmentConfig],
  ['root_sight', loadRootSightConfig],
  ['terrain', loadTerrainConfig],
  ['terrain_volume', loadTerrainVolumeConfig],
  ['ui', loadUIConfig],
  ['emotes', loadEmotesConfig],
  ['mutation_visuals', loadMutationVisualsConfig],
  ['plant_renderer', loadPlantRendererConfig],
  ['water', loadWaterTuning],
];

/** `sky_zenith_day` -> `skyZenithDay`, the loaders' own field name. */
const camel = (key: string): string =>
  key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());

const sameNumber = (a: number, b: number): boolean =>
  Math.abs(a - b) <= Math.max(Math.abs(b), 1) * 1e-8;

const originalFetch = globalThis.fetch;

before(() => {
  globalThis.fetch = (async () => ({
    ok: false,
    status: 404,
    statusText: 'Not Found',
    json: async () => ({ error: 'not_found' }),
  })) as unknown as typeof fetch;
});

after(() => {
  globalThis.fetch = originalFetch;
});

test('every shipped config default is also its loader fallback', async () => {
  const mismatched: string[] = [];
  let compared = 0;
  for (const [system, load] of SYSTEMS) {
    const document = JSON.parse(
      readFileSync(new URL(`../../../../config/${system}.json`, import.meta.url), 'utf8'),
    ) as { values?: Record<string, { value: unknown }> };
    const loaded = (await load(ORIGIN)) as Record<string, unknown> | undefined;
    if (!loaded) continue;
    for (const [key, entry] of Object.entries(document.values ?? {})) {
      const field = ALIASES[system]?.[key] ?? camel(key);
      if (!(field in loaded)) continue;
      const shipped = entry.value;
      const actual = loaded[field];
      if (typeof shipped === 'number' && typeof actual === 'number') {
        compared += 1;
        if (!sameNumber(actual, shipped)) {
          mismatched.push(`${system}.${key}: fallback ${actual}, config ${shipped}`);
        }
        continue;
      }
      if (typeof shipped !== 'string' && typeof shipped !== 'boolean') continue;
      if (typeof actual !== typeof shipped) continue;
      compared += 1;
      if (actual !== shipped) {
        mismatched.push(
          `${system}.${key}: fallback ${JSON.stringify(actual)}, config ${JSON.stringify(shipped)}`,
        );
      }
    }
  }
  assert.ok(compared > 300, `only ${compared} defaults were comparable, so this pinned nothing`);
  assert.deepEqual(mismatched, []);
});

/** A config file's `values` table, as the server bakes it. */
const values = (system: string): Record<string, { value: unknown }> =>
  (
    JSON.parse(
      readFileSync(new URL(`../../../../config/${system}.json`, import.meta.url), 'utf8'),
    ) as {
      values: Record<string, { value: unknown }>;
    }
  ).values;

test('a 404 keeps the shipped emote wheel', async () => {
  const shipped = values('emotes').emote_definitions.value as Array<{ id: string; label: string }>;
  assert.ok(shipped.length > 0, 'config/emotes.json ships no definitions');
  const fallback = await loadEmotesConfig(ORIGIN);
  assert.deepEqual(
    fallback,
    shipped.map(({ id, label }) => ({ id, label })),
    'the hard-coded wheel no longer matches the file',
  );
});

test('a 404 paints no mutations and no shop stock, and the files hold both', async () => {
  // The answer is empty on purpose: nothing here may invent a colour. Pinning the
  // emptiness alone would also pass on a file that lost its table, so the file's
  // own contents are checked alongside it.
  const styles = values('mutation_visuals').styles.value as Record<string, unknown>;
  assert.ok(Object.keys(styles).length > 0, 'config/mutation_visuals.json ships no styles');
  assert.deepEqual(await loadMutationVisualsConfig(ORIGIN), { styles: [], caps: {} });

  const sections = values('shop').shop_sections.value as unknown[];
  assert.ok(sections.length > 0, 'config/shop.json ships no sections');
  assert.deepEqual((await loadShopConfig(ORIGIN)).sections, []);
});
