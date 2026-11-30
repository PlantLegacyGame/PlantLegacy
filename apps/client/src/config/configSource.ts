/**
 * Where a config document comes from.
 *
 * A build serves the documents baked into the bundle (`pnpm bake:config`,
 * `./generated/bakedConfig.ts`): a Patch release is served from Patch's host,
 * which has no game server of its own, so there is nothing to fetch and no
 * origin that could answer. `vite` dev and the tests still fetch `/config/*`, so
 * editing `config/*.json` needs no rebuild while working.
 *
 * Loaders use this in place of `fetch` and keep their own `ok` / `json()`
 * handling, which is the same shape either way.
 */

import { BAKED_CONFIG } from './generated/bakedConfig.ts';

/** What a loader needs from a response, and all it should touch. */
export interface ConfigDocument {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

/**
 * True only in a `vite build`, where `PL_BAKED_CONFIG` is defined as `true`.
 * `typeof` keeps this from throwing where the identifier does not exist, which
 * is every dev server and every `node --test` run.
 */
function servesBakedConfig(): boolean {
  return typeof __PL_BAKED_CONFIG__ !== 'undefined' && __PL_BAKED_CONFIG__;
}

/**
 * A production build answers from the bundle. Anything the bake did not include
 * answers not-ok, so the loader falls back to its documented defaults instead
 * of throwing: a stale bundle degrades, it does not break.
 */
export async function fetchConfigDocument(
  serverOrigin: string,
  path: string,
): Promise<ConfigDocument> {
  if (servesBakedConfig()) {
    const body = BAKED_CONFIG[path];
    if (body === undefined) return { ok: false, status: 404, json: async () => null };
    return { ok: true, status: 200, json: async () => body };
  }
  return fetch(`${serverOrigin}${path}`, { cache: 'no-store' });
}
