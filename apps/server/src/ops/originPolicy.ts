/**
 * One origin policy for both transports (INV-AU-12).
 *
 * The WebSocket handshake refused a disallowed origin while HTTP answered it and
 * merely withheld the CORS header, so the two boundaries disagreed: a state
 * changing `POST` was still executed, just without a readable response. Both
 * callers now ask this function, and HTTP turns a refusal into a 403.
 *
 * A request with no `Origin` is a non-browser client (curl, a bot, a health
 * probe) and is allowed: the header is a browser control, not authentication.
 *
 * An entry is either an exact origin or one carrying a single `*` label:
 * `https://*-production.patchusercontent.com`. Patch serves a release from
 * `<project-id>-production.patchusercontent.com`, and the id belongs to Patch, so
 * no deploy can name it in advance. The wildcard matches exactly one label: a
 * dot in the match, another scheme, another port or a longer suffix are all
 * refused, so this cannot be widened into "any host that ends with the same
 * words".
 */

const DEFAULT_PORTS: Record<string, string> = { http: '80', https: '443' };
const ORIGIN_PATTERN = /^([a-z][a-z0-9+.-]*):\/\/([^/:]+)(?::(\d+))?$/i;

function effectivePort(url: URL): string {
  return url.port || DEFAULT_PORTS[url.protocol.slice(0, -1)] || '';
}

function matchesEntry(entry: string, origin: URL): boolean {
  const match = ORIGIN_PATTERN.exec(entry.trim());
  if (!match) return false;

  const scheme = match[1].toLowerCase();
  if (scheme !== origin.protocol.slice(0, -1)) return false;

  const port = match[3] ?? DEFAULT_PORTS[scheme] ?? '';
  if (port !== effectivePort(origin)) return false;

  const patternHost = match[2].toLowerCase();
  const host = origin.hostname.toLowerCase();
  const star = patternHost.indexOf('*');
  if (star === -1) return patternHost === host;

  // One wildcard only: two would let an attacker's own subdomain take part.
  if (patternHost.indexOf('*', star + 1) !== -1) return false;

  const before = patternHost.slice(0, star);
  const after = patternHost.slice(star + 1);
  if (!host.startsWith(before) || !host.endsWith(after)) return false;

  const label = host.slice(before.length, host.length - after.length);
  return label.length > 0 && !label.includes('.');
}

export function isAllowedOrigin(
  origin: string | undefined,
  allowedOrigins: readonly string[],
  nodeEnv = 'local',
): boolean {
  if (!origin) return true;
  if (allowedOrigins.includes(origin)) return true;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  for (const entry of allowedOrigins) {
    if (entry.includes('*') && matchesEntry(entry, parsed)) return true;
  }

  // Local development serves the client from whatever Vite picked, including
  // ports not listed in the config, so loopback itself is the allowance.
  if (nodeEnv === 'local') {
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return true;
    }
  }
  return false;
}
