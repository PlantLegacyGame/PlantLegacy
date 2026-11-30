import type { PlantEvent } from './persistence/plantPersistence.ts';

/**
 * One season of a plant's life, counted rather than remembered.
 *
 * This exists because the per-plant event log cannot be the record of a life:
 * it is bounded by `world.event_log_compaction_threshold` (oldest entries are
 * dropped), and it is deleted with the plant's row when the plant dies. A ring
 * that was "a render of the log" would therefore lose its oldest years exactly
 * when a legacy plant has them.
 *
 * So the rings are a summary of the same stream, not a second event system: the
 * log appends an event and hands that same event here, once. Nothing polls,
 * nothing re-reads the log, and an event that never reaches the log never
 * reaches a ring.
 *
 * A ring has no close marker: it simply stops receiving events when an event
 * arrives with a later season number, at which point the next ring opens. So the
 * last ring in the list is the season the plant is in now, and a plant that is
 * alive is still growing it.
 */
export interface SeasonRing {
  season: number;
  startedTick: number;
  lastTick: number;
  /** Nodes grown this season, and how many of each type. */
  growths: number;
  growthsByType: Record<string, number>;
  /** Damage events, the biomass they took and the nodes they destroyed. */
  damageEvents: number;
  biomassLost: number;
  nodesLost: number;
  uproots: number;
  reroots: number;
  tierChanges: number;
}

/**
 * Per-plant season rings, fed by `PlantEventLog.append`.
 *
 * Bounded by `world.season_rings_max` seasons per plant: the oldest ring is
 * dropped when a new one opens. That bound is deliberately much larger than a
 * log's, because a ring is a fixed handful of counters and a log entry is not,
 * and because the point of the rings is a life, not a session.
 *
 * A ring exists only if something happened in that season: a plant that spent a
 * whole season dormant gets no ring for it, because the rings are events and not
 * a calendar. Drawing one would need a ticker, which is exactly the second
 * system this module exists to avoid.
 */
export class PlantSeasonRings {
  private readonly byPlant = new Map<string, SeasonRing[]>();
  private readonly maxSeasons: number;

  constructor(maxSeasons: number) {
    const limit = Number.isFinite(maxSeasons) ? Math.floor(maxSeasons) : 1;
    this.maxSeasons = Math.max(1, limit);
  }

  /** Fold one event into the plant's open ring, opening a new one if the season changed. */
  record(plantId: string, season: number, event: PlantEvent): void {
    const key = Number.isFinite(season) ? Math.floor(season) : 0;
    let list = this.byPlant.get(plantId);
    if (!list) {
      list = [];
      this.byPlant.set(plantId, list);
    }

    let ring = list[list.length - 1];
    // An event from a season older than the newest ring is not ring material.
    // A real plant only moves forward, but rings can be seeded or inherited, and
    // an event stamped with a stale season would otherwise open a ring labelled
    // with a season the plant already has, out of order and counted twice.
    if (ring && key < ring.season) return;
    if (!ring || ring.season !== key) {
      ring = {
        season: key,
        startedTick: event.tick,
        lastTick: event.tick,
        growths: 0,
        growthsByType: {},
        damageEvents: 0,
        biomassLost: 0,
        nodesLost: 0,
        uproots: 0,
        reroots: 0,
        tierChanges: 0,
      };
      list.push(ring);
      if (list.length > this.maxSeasons) {
        list.splice(0, list.length - this.maxSeasons);
      }
    }

    if (Number.isFinite(event.tick)) ring.lastTick = Math.max(ring.lastTick, event.tick);

    switch (event.type) {
      case 'growth': {
        ring.growths += 1;
        const nodeType = event.data?.nodeType;
        if (typeof nodeType === 'string' && nodeType.length > 0) {
          ring.growthsByType[nodeType] = (ring.growthsByType[nodeType] ?? 0) + 1;
        }
        break;
      }
      case 'damage': {
        ring.damageEvents += 1;
        const amount = event.data?.amount;
        if (typeof amount === 'number' && Number.isFinite(amount) && amount > 0) {
          ring.biomassLost += amount;
        }
        const destroyed = event.data?.destroyedNodeIds;
        if (Array.isArray(destroyed)) ring.nodesLost += destroyed.length;
        break;
      }
      case 'uproot':
        ring.uproots += 1;
        break;
      case 'reroot':
        ring.reroots += 1;
        break;
      case 'tier_change':
        ring.tierChanges += 1;
        break;
      default:
        // `upkeep` and `removal` are logged but are not ring material: upkeep
        // fires twice a second and would drown the ring in a number nobody reads.
        break;
    }
  }

  /** The plant's rings, oldest first. Never returns the internal arrays. */
  get(plantId: string): SeasonRing[] {
    const list = this.byPlant.get(plantId);
    if (!list) return [];
    return list.map((ring) => ({ ...ring, growthsByType: { ...ring.growthsByType } }));
  }

  /** Adopt rings read back from `world_plants.season_rings`, applying the same bound. */
  seed(plantId: string, rings: SeasonRing[]): void {
    if (!Array.isArray(rings) || rings.length === 0) return;
    const clean: SeasonRing[] = [];
    for (const raw of rings) {
      const ring = sanitizeRing(raw);
      if (ring) clean.push(ring);
    }
    if (clean.length === 0) return;
    this.byPlant.set(plantId, clean.slice(-this.maxSeasons));
  }

  /** Drop a plant's rings once its row is deleted from persistence. */
  delete(plantId: string): void {
    this.byPlant.delete(plantId);
  }
}

/** One stored ring, or null when the row is too damaged to count. */
function sanitizeRing(raw: unknown): SeasonRing | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const season = count(value.season);
  if (season === null) return null;
  const growthsByType: Record<string, number> = {};
  const rawTypes = value.growthsByType;
  if (rawTypes && typeof rawTypes === 'object') {
    for (const [type, rawCount] of Object.entries(rawTypes as Record<string, unknown>)) {
      const n = count(rawCount);
      if (n !== null && n > 0) growthsByType[type] = n;
    }
  }
  return {
    season,
    startedTick: count(value.startedTick) ?? 0,
    lastTick: count(value.lastTick) ?? 0,
    growths: count(value.growths) ?? 0,
    growthsByType,
    damageEvents: count(value.damageEvents) ?? 0,
    biomassLost: numeric(value.biomassLost) ?? 0,
    nodesLost: count(value.nodesLost) ?? 0,
    uproots: count(value.uproots) ?? 0,
    reroots: count(value.reroots) ?? 0,
    tierChanges: count(value.tierChanges) ?? 0,
  };
}

function numeric(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function count(value: unknown): number | null {
  const n = numeric(value);
  return n === null ? null : Math.max(0, Math.floor(n));
}
