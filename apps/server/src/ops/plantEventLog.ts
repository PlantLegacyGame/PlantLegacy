import type { PlantEvent } from './persistence/plantPersistence.ts';
import type { PlantSeasonRings, SeasonRing } from './plantSeasonRings.ts';

/**
 * In-memory per-plant event log (INV-PR-07).
 *
 * The log is written to `world_plants.event_log` on every save, so it survives
 * restarts and stays a real audit trail rather than a placeholder. It is bounded
 * by `world.event_log_compaction_threshold`: when a plant exceeds the limit the
 * oldest entries are dropped, keeping the newest history instead of growing a
 * JSONB column without limit for the life of the plant.
 *
 * Every appended event is also folded into the plant's season rings, when the
 * world supplies an accumulator. That is the one place the fold happens: the log
 * is the only door events enter through, so a ring can never disagree with the
 * log about an event it can still see, and nothing polls.
 */
export class PlantEventLog {
  private readonly events = new Map<string, PlantEvent[]>();
  private readonly limit: number;
  private readonly rings: PlantSeasonRings | undefined;
  /** Current season number, read at append time. Zero when the world has none. */
  private readonly readSeason: () => number;

  constructor(
    compactionThreshold: number,
    rings?: PlantSeasonRings,
    readSeason: () => number = () => 0,
  ) {
    this.limit = Math.max(1, Math.floor(compactionThreshold));
    this.rings = rings;
    this.readSeason = readSeason;
  }

  /** Append one event, trimming the oldest entries past the threshold. */
  append(plantId: string, event: PlantEvent): void {
    let list = this.events.get(plantId);
    if (!list) {
      list = [];
      this.events.set(plantId, list);
    }
    list.push(event);
    if (list.length > this.limit) {
      list.splice(0, list.length - this.limit);
    }
    this.rings?.record(plantId, this.readSeason(), event);
  }

  /** Events for a plant, oldest first. Never returns the internal array. */
  get(plantId: string): PlantEvent[] {
    return this.events.get(plantId)?.slice() ?? [];
  }

  /** Adopt events loaded from the database, applying the same bound. */
  seed(plantId: string, events: PlantEvent[]): void {
    if (events.length === 0) return;
    this.events.set(plantId, events.slice(-this.limit));
  }

  /**
   * The plant's season rings, oldest first. Empty when no accumulator is wired.
   *
   * These are what a ring is drawn from, and they are deliberately kept outside
   * `event_log`: compaction and the death row deletion both destroy the log, and
   * the rings have to outlive both.
   */
  ringsFor(plantId: string): SeasonRing[] {
    return this.rings?.get(plantId) ?? [];
  }

  /** Adopt rings read back from `world_plants.season_rings`. */
  seedRings(plantId: string, rings: SeasonRing[]): void {
    this.rings?.seed(plantId, rings);
  }

  /** Drop a plant's history once its row is deleted from persistence. */
  delete(plantId: string): void {
    this.events.delete(plantId);
    this.rings?.delete(plantId);
  }

  size(plantId: string): number {
    return this.events.get(plantId)?.length ?? 0;
  }

  get plantCount(): number {
    return this.events.size;
  }
}
