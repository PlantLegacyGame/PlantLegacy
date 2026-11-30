import type { SeasonRing } from './plantSeasonRings.ts';

/**
 * The rings an owner's last dead plant left behind, read back from the world log.
 *
 * The map in `World` is per-process memory, and a lineage that only exists in
 * memory is a lineage a deploy erases: the plant's row is deleted with the
 * plant, so the death event is the only durable place its rings are written.
 * This folds those events back into the shape the respawn path wants, which is
 * what makes an heirloom seed inherit the same seasons before and after a
 * restart.
 */
export const MAX_REMEMBERED_LINEAGES = 1000;

function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function ringsFrom(value: unknown): SeasonRing[] {
  const parsed = parseMaybeJson(value);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(
    (ring): ring is SeasonRing =>
      typeof ring === 'object' &&
      ring !== null &&
      typeof (ring as { season?: unknown }).season === 'number',
  );
}

/**
 * Newest death per owner wins, and only if that death carried rings.
 *
 * `payloads` is ordered newest first (the query says so). An owner whose latest
 * plant died with no rings inherits nothing: an older plant's seasons would be
 * the wrong ancestor, and a lineage that skips a generation is a lie about the
 * family the seed came from. A malformed row costs that one lineage, never the
 * boot.
 */
export function inheritedRingsFromDeaths(
  payloads: unknown[],
  limit: number = MAX_REMEMBERED_LINEAGES,
): Map<string, SeasonRing[]> {
  const out = new Map<string, SeasonRing[]>();
  const cap = Math.max(0, Math.floor(limit));
  if (cap === 0) return out;
  // Owners already seen, ringless or not: a later row is an older death, and the
  // seed descends from the newest one whether or not it left rings.
  const seen = new Set<string>();

  for (const payload of payloads) {
    const entry = parseMaybeJson(payload);
    if (typeof entry !== 'object' || entry === null) continue;
    const { ownerId, seasonRings } = entry as { ownerId?: unknown; seasonRings?: unknown };
    if (typeof ownerId !== 'string' || ownerId.length === 0) continue;
    if (seen.has(ownerId)) continue;
    seen.add(ownerId);
    const rings = ringsFrom(seasonRings);
    if (rings.length === 0) continue;
    out.set(ownerId, rings);
    if (out.size >= cap) break;
  }
  return out;
}
