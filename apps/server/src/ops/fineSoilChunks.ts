/**
 * A fine soil layer near plants, over the coarse grid that covers the disc.
 *
 * The coarse grid is 5 m (2026-11-28) because that is the resolution at which
 * the *whole* 620 m play disc fits in the same cell count the old 256 m patch
 * used. Detail near a plant is a different question: a root competing for the
 * tile it stands on does not want a 25 m² bucket shared with its neighbour.
 *
 * This is the half of the two-layer idea worth taking, and it is deliberately
 * small. A **chunk is exactly one coarse cell**, cut into `cellsPerSide²` fine
 * tiles, and it owns that cell's stores for as long as it is awake: waking takes
 * the cell's store and spreads it over the fine tiles, sleeping sums the fine
 * tiles back into the cell. Nothing is created and nothing is dropped on either
 * move, so the coarse grid remains the account of record and a chunk is a window
 * onto it, not a second world.
 *
 * `ResourceWorld` drives it: every soil step it sleeps every chunk, runs the
 * coarse passes (rain, diffusion, minerals, groundwater) on the authoritative
 * cells, then wakes the chunks under the plants it just stepped. Uptake between
 * soil steps debits fine tiles, and the next sleep returns those debits to the
 * coarse cell, so the totals close on every step.
 *
 * The fine tiles are therefore a *projection*: within a chunk, detail is what
 * uptake and deposits did since the last step, not an independent simulation.
 * Once chunks have their own weather and flow this doc comment is the thing that
 * has to change.
 */

export interface SoilStores {
  moisture: number;
  minerals: number;
  groundwater: number;
}

/** The coarse grid, as this layer needs to see it. */
export interface CoarseSoilPort {
  /** Edge of a coarse cell in metres. */
  readonly cellSizeM: number;
  /** World position of a coarse cell's minimum corner. */
  cellOrigin(tileX: number, tileZ: number): { x: number; z: number };
  /** The lattice tile that contains a world point. */
  tileAt(worldX: number, worldZ: number): { tileX: number; tileZ: number };
  /**
   * The tile this layer keys a chunk by, given any tile of the same coarse cell.
   *
   * Near a pole several lattice tiles sample one cell, and two plants in that cell
   * must reach the same chunk, so identity is the cell's, not the point's.
   */
  canonicalCell(tileX: number, tileZ: number): { tileX: number; tileZ: number };
  /** The cell's current stores. */
  read(tileX: number, tileZ: number): SoilStores | null;
  /**
   * Add stores back to a cell. What the cell's cap refuses is the caller's to
   * count: the world already keeps that number, so this returns nothing.
   */
  add(tileX: number, tileZ: number, stores: SoilStores): void;
  /** Empty a cell, returning what it held (the wake side of the move). */
  take(tileX: number, tileZ: number): SoilStores | null;
}

export interface FineSoilOptions {
  /** Fine tiles per chunk side. A chunk is one coarse cell. */
  cellsPerSide: number;
  /** Most chunks that may be awake at once. */
  maxChunks: number;
}

export interface FineSoilChunk {
  /** The coarse cell this chunk is, and borrowed its store from. */
  cx: number;
  cz: number;
  origin: { x: number; z: number };
  /** Fine tiles, row-major, `cellsPerSide ** 2` entries each. */
  moisture: Float64Array;
  minerals: Float64Array;
  groundwater: Float64Array;
}

export interface FineTile {
  moisture: number;
  minerals: number;
  groundwater: number;
}

const DEFAULT_OPTIONS: FineSoilOptions = {
  cellsPerSide: 5,
  maxChunks: 64,
};

export class FineSoilLayer {
  readonly #coarse: CoarseSoilPort;
  readonly #options: FineSoilOptions;
  readonly #chunks = new Map<string, FineSoilChunk>();
  /** Chunks woken and slept since construction, for the dev panel and tests. */
  #wakes = 0;
  #sleeps = 0;

  constructor(coarse: CoarseSoilPort, options: Partial<FineSoilOptions> = {}) {
    this.#coarse = coarse;
    this.#options = { ...DEFAULT_OPTIONS, ...options };
  }

  get fineTileSizeM(): number {
    return this.#coarse.cellSizeM / this.#options.cellsPerSide;
  }

  get stats(): { awake: number; wakes: number; sleeps: number } {
    return { awake: this.#chunks.size, wakes: this.#wakes, sleeps: this.#sleeps };
  }

  /** Everything the awake chunks are holding, for the conservation totals. */
  get totals(): SoilStores {
    let moisture = 0;
    let minerals = 0;
    let groundwater = 0;
    for (const chunk of this.#chunks.values()) {
      for (let index = 0; index < chunk.minerals.length; index += 1) {
        moisture += chunk.moisture[index] ?? 0;
        minerals += chunk.minerals[index] ?? 0;
        groundwater += chunk.groundwater[index] ?? 0;
      }
    }
    return { moisture, minerals, groundwater };
  }

  #key(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  #cellIndex(ix: number, iz: number): number {
    return iz * this.#options.cellsPerSide + ix;
  }

  /** The chunk under a world point. A chunk is a coarse cell, so this is its id. */
  chunkAt(worldX: number, worldZ: number): { cx: number; cz: number } {
    const tile = this.#coarse.tileAt(worldX, worldZ);
    const canonical = this.#coarse.canonicalCell(tile.tileX, tile.tileZ);
    return { cx: canonical.tileX, cz: canonical.tileZ };
  }

  /**
   * Wake the chunk under a point, borrowing its coarse cell's stores.
   *
   * Returns false when the chunk is already awake or the cap is reached; a
   * caller that needs the chunk should treat false as "the coarse grid is still
   * the answer here".
   */
  wakeAt(worldX: number, worldZ: number): boolean {
    const { cx, cz } = this.chunkAt(worldX, worldZ);
    return this.wake(cx, cz);
  }

  wake(cx: number, cz: number): boolean {
    const key = this.#key(cx, cz);
    if (this.#chunks.has(key)) return true;
    if (this.#chunks.size >= this.#options.maxChunks) return false;

    const stores = this.#coarse.read(cx, cz);
    if (!stores) return false;
    // The coarse cell is emptied as it is borrowed: while the chunk is awake the
    // fine tiles are the only copy, so the two layers can never both count it.
    this.#coarse.take(cx, cz);

    const count = this.#options.cellsPerSide ** 2;
    const chunk: FineSoilChunk = {
      cx,
      cz,
      origin: this.#coarse.cellOrigin(cx, cz),
      moisture: new Float64Array(count).fill(stores.moisture / count),
      minerals: new Float64Array(count).fill(stores.minerals / count),
      groundwater: new Float64Array(count).fill(stores.groundwater / count),
    };
    this.#chunks.set(key, chunk);
    this.#wakes += 1;
    return true;
  }

  /**
   * Sleep a chunk, returning its stores to the coarse cell it borrowed from.
   *
   * The minerals that do not fit under the cell's cap are counted by the port,
   * not dropped silently: this is the same rule `ResourceWorld.addMineralsAtCell`
   * follows, and the world keeps the one counter for both.
   */
  sleep(cx: number, cz: number): boolean {
    const key = this.#key(cx, cz);
    const chunk = this.#chunks.get(key);
    if (!chunk) return false;

    let moisture = 0;
    let minerals = 0;
    let groundwater = 0;
    for (let index = 0; index < chunk.minerals.length; index += 1) {
      moisture += chunk.moisture[index] ?? 0;
      minerals += chunk.minerals[index] ?? 0;
      groundwater += chunk.groundwater[index] ?? 0;
    }

    this.#coarse.add(chunk.cx, chunk.cz, { moisture, minerals, groundwater });
    this.#chunks.delete(key);
    this.#sleeps += 1;
    return true;
  }

  /** Sleep every chunk: the coarse pass is about to run on the authoritative cells. */
  sleepAll(): void {
    for (const key of [...this.#chunks.keys()]) {
      const [cx, cz] = key.split(':').map(Number);
      if (cx !== undefined && cz !== undefined) this.sleep(cx, cz);
    }
  }

  /**
   * Keep chunks awake for the given points and sleep the rest.
   *
   * Sleeping before waking matters when the cap is tight: a plant that moved out
   * of a chunk has already given up its tile, so a plant that moved in must not
   * be refused the space.
   */
  setActivePoints(points: ReadonlyArray<{ x: number; z: number }>): void {
    const wanted = new Set<string>();
    for (const point of points) {
      const { cx, cz } = this.chunkAt(point.x, point.z);
      wanted.add(this.#key(cx, cz));
    }
    for (const key of [...this.#chunks.keys()]) {
      if (wanted.has(key)) continue;
      const [cx, cz] = key.split(':').map(Number);
      if (cx !== undefined && cz !== undefined) this.sleep(cx, cz);
    }
    // Waking is best-effort: past the cap the coarse grid still answers.
    for (const key of wanted) {
      const [cx, cz] = key.split(':').map(Number);
      if (cx !== undefined && cz !== undefined) this.wake(cx, cz);
    }
  }

  #localIndex(chunk: FineSoilChunk, worldX: number, worldZ: number): number {
    const size = this.fineTileSizeM;
    const ix = Math.min(
      this.#options.cellsPerSide - 1,
      Math.max(0, Math.floor((worldX - chunk.origin.x) / size)),
    );
    const iz = Math.min(
      this.#options.cellsPerSide - 1,
      Math.max(0, Math.floor((worldZ - chunk.origin.z) / size)),
    );
    return this.#cellIndex(ix, iz);
  }

  /** The fine tile under a world point, or null when its chunk is asleep. */
  sampleAt(worldX: number, worldZ: number): FineTile | null {
    const { cx, cz } = this.chunkAt(worldX, worldZ);
    const chunk = this.#chunks.get(this.#key(cx, cz));
    if (!chunk) return null;

    const index = this.#localIndex(chunk, worldX, worldZ);
    return {
      moisture: chunk.moisture[index] ?? 0,
      minerals: chunk.minerals[index] ?? 0,
      groundwater: chunk.groundwater[index] ?? 0,
    };
  }

  /**
   * Everything an awake chunk is holding for its coarse cell, or null when the
   * cell has no awake chunk.
   *
   * This is what keeps the broadcast honest: the coarse cell reads empty while
   * its chunk is awake, so anything that publishes the cell has to add this back.
   */
  storesForCell(tileX: number, tileZ: number): SoilStores | null {
    const chunk = this.#chunks.get(this.#key(tileX, tileZ));
    if (!chunk) return null;
    let moisture = 0;
    let minerals = 0;
    let groundwater = 0;
    for (let index = 0; index < chunk.minerals.length; index += 1) {
      moisture += chunk.moisture[index] ?? 0;
      minerals += chunk.minerals[index] ?? 0;
      groundwater += chunk.groundwater[index] ?? 0;
    }
    return { moisture, minerals, groundwater };
  }

  /**
   * Add minerals to the fine tile under a point.
   *
   * No cap is applied here: a fine tile has a share of the cell, not a cap of its
   * own, and the cell's cap is enforced when the chunk sleeps (which counts what
   * it could not fit). Returns false when the chunk is asleep, so the caller
   * credits the coarse cell instead.
   */
  addMineralsAt(worldX: number, worldZ: number, amount: number): boolean {
    const { cx, cz } = this.chunkAt(worldX, worldZ);
    const chunk = this.#chunks.get(this.#key(cx, cz));
    if (!chunk) return false;
    const index = this.#localIndex(chunk, worldX, worldZ);
    chunk.minerals[index] = (chunk.minerals[index] ?? 0) + Math.max(0, amount);
    return true;
  }

  /**
   * Take stores for a root standing at a point.
   *
   * Its own fine tile first, then the rest of its cell. A root plate is five
   * metres across, so the whole cell is in reach; the split only decides which
   * square metre dries first. Draining the one tile alone was measured at 1/25 of
   * the cell (0.57 units where a sleeping chunk gave 10.00), which starved a
   * plant that was standing in water.
   *
   * `reachableGroundwater` is how much of the cell's groundwater the caller may
   * take at all (its reserve and per-step fraction rule, which belongs to the
   * coarse grid's config, not to this layer); 0 means the tap is closed.
   */
  takeFrom(
    worldX: number,
    worldZ: number,
    water: number,
    minerals: number,
    reachableGroundwater = 0,
  ): { water: number; minerals: number } {
    const { cx, cz } = this.chunkAt(worldX, worldZ);
    const chunk = this.#chunks.get(this.#key(cx, cz));
    if (!chunk) return { water: 0, minerals: 0 };

    const count = chunk.moisture.length;
    const start = this.#localIndex(chunk, worldX, worldZ);
    let waterLeft = Math.max(0, water);
    let mineralsLeft = Math.max(0, minerals);
    let groundwaterLeft = Math.max(0, reachableGroundwater);
    let takenWater = 0;
    let takenMinerals = 0;

    for (let step = 0; step < count; step += 1) {
      if (waterLeft <= 0 && mineralsLeft <= 0) break;
      const index = (start + step) % count;

      const moisture = chunk.moisture[index] ?? 0;
      const groundwater = chunk.groundwater[index] ?? 0;
      const reachable = Math.min(groundwater, groundwaterLeft);
      const take = Math.min(waterLeft, moisture + reachable);
      if (take > 0) {
        const fromMoisture = Math.min(moisture, take);
        const fromGroundwater = take - fromMoisture;
        chunk.moisture[index] = moisture - fromMoisture;
        chunk.groundwater[index] = groundwater - fromGroundwater;
        groundwaterLeft -= fromGroundwater;
        waterLeft -= take;
        takenWater += take;
      }

      const held = chunk.minerals[index] ?? 0;
      const takeMinerals = Math.min(mineralsLeft, held);
      if (takeMinerals > 0) {
        chunk.minerals[index] = held - takeMinerals;
        mineralsLeft -= takeMinerals;
        takenMinerals += takeMinerals;
      }
    }

    return { water: takenWater, minerals: takenMinerals };
  }
}
