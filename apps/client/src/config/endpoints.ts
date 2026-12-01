/**
 * Where the client talks to the server.
 *
 * Lifted out of `main.ts` because it is pure environment probing: no scene, no
 * socket, no UI. Anything that needs an origin - the socket, the config fetches,
 * the reconnect payload - reads it from here instead of re-deriving it, which is
 * how the dev proxy rules came to be written out more than once.
 */

/**
 * The API origin, resolved once, in this order:
 *
 * 1. `__PL_SERVER_ORIGIN__`, baked in at build time from `PL_PATCH_SERVER_ORIGIN`.
 *    The Patch release has no same-origin server, so the origin has to travel
 *    with the bundle; an empty value is normal for a local dev build.
 * 2. `meta[name="server-origin"]`, a fallback for a host that can rewrite the
 *    page without rebuilding it. The Pages workflow bakes the variable at build
 *    time instead, so this is normally empty.
 * 3. Nothing: local dev, where the Vite proxy answers on the page's own origin.
 */
const buildOrigin = typeof __PL_SERVER_ORIGIN__ === 'string' ? __PL_SERVER_ORIGIN__.trim() : '';
const metaOrigin =
  document.querySelector('meta[name="server-origin"]')?.getAttribute('content')?.trim() ?? '';
const serverOrigin = buildOrigin || metaOrigin;

// Use the meta tag if present. In local
// dev the Vite server proxies /config, /ws, /health -> :8080, so we use the same
// origin as the page (empty string = relative URLs) rather than pointing
// directly at :8080, which breaks when the browser is on a different port or the
// server hasn't started yet.
export const isLocalDev =
  !serverOrigin &&
  (location.hostname === '127.0.0.1' || location.hostname === 'localhost') &&
  location.port !== '8080'; // already on the game server port - no proxy needed

export const httpOrigin = serverOrigin || (isLocalDev ? '' : location.origin);

// WebSocket: in local dev, go through the Vite proxy (/ws path on same port).
// The proxy config in vite.config.ts forwards ws://localhost:4173/ws ->
// ws://127.0.0.1:8080/ws.
const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
export const wsOrigin = serverOrigin
  ? serverOrigin.replace(/^http/, 'ws')
  : isLocalDev
    ? `${wsProtocol}//${location.hostname}:${location.port}`
    : `${wsProtocol}//${location.host}`;

// D01: Dev mode gate - only enable dev features with ?dev=1 query param.
export const isDevMode = new URLSearchParams(location.search).has('dev');

/**
 * Does this server offer dev tools at all?
 *
 * `?dev=1` only asks. The server decides by environment and account, and its
 * `/config/dev` endpoint answers 404 when the answer is no, so the panel can
 * check before drawing controls that could only be refused. A network failure
 * is treated as "no": a panel that silently does nothing is worse than none.
 *
 * The path is `/dev/config`. The dev server has to proxy `/dev` for this to
 * reach the API at all: without that entry every probe returned Vite's 404 and
 * the panel stayed shut for the operators it exists for.
 */
export async function probeDevTools(): Promise<boolean> {
  if (!isDevMode) return false;
  try {
    const response = await fetch(`${httpOrigin}/dev/config`, { credentials: 'omit' });
    return response.ok;
  } catch {
    return false;
  }
}
