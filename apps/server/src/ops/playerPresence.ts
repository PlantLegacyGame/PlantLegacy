/**
 * Who is connected right now, for the `/metrics` route and the HUD.
 *
 * The world already knows this — `players` is the map of live sockets — but the
 * number was only ever visible in the join/leave log lines, which meant reading
 * logs to answer "is anyone playing". This keeps the count and the session's
 * high-water mark beside the tick metrics, which are already served publicly.
 *
 * Deliberately dumb: callers say how many sockets are connected and the peak is
 * the largest number ever said. No timers and no per-tick work, so the snapshot
 * can be read as often as a dashboard likes.
 */

export interface PlayerPresenceSnapshot {
  /** Sockets holding a player right now. */
  online: number;
  /** Slots the world will admit (`max_players_per_world`). */
  capacity: number;
  /** Most players online at once since this process started. */
  peak: number;
}

export class PlayerPresence {
  private online = 0;
  private peak = 0;
  private readonly capacity: number;

  // Written out rather than a parameter property: the tests run this file
  // through Node's strip-only TypeScript, which rejects that shorthand.
  constructor(capacity: number) {
    this.capacity = capacity;
  }

  /** Record the current count; the peak only ever goes up. */
  note(online: number): void {
    this.online = Number.isFinite(online) ? Math.max(0, Math.trunc(online)) : 0;
    if (this.online > this.peak) this.peak = this.online;
  }

  snapshot(): PlayerPresenceSnapshot {
    return { online: this.online, capacity: this.capacity, peak: this.peak };
  }
}
