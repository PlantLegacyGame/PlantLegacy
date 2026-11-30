/**
 * Where a plant's season rings and its scars go.
 *
 * Kept apart from the Three renderer so the arithmetic can be tested without a
 * scene: this file never imports `three`.
 *
 * A ring is a season, drawn as a band on the ground around the plant's base,
 * widening outward as the plant gets older. Its thickness carries how much the
 * plant grew that season and its darkness carries how much it lost, so a bad
 * season reads as a thin, dark band without any label. A plant's first season is
 * the innermost ring.
 */

export interface SeasonRingView {
  season: number;
  growths: number;
  damageEvents: number;
  biomassLost: number;
  nodesLost: number;
}

export interface ScarNodeView {
  id: string;
  x: number;
  y: number;
  z: number;
  /** Drawn radius, metres. Absent on an older payload. */
  radius?: number;
  /** 0..1 tissue health against the part's own quota. */
  health?: number;
  /** The plant's seed, which is where a new plant's rings belong. */
  isSeed?: boolean;
}

export interface RingBand {
  season: number;
  innerRadius: number;
  outerRadius: number;
  /** 0 = healthy, 1 = the season's damage swamped its growth. */
  damage: number;
  opacity: number;
}

export interface ScarMark {
  id: string;
  x: number;
  y: number;
  z: number;
  size: number;
  /** 0..1, how far below full health the part is. */
  severity: number;
}

export interface RingLayoutOptions {
  /** Widest a ring may reach, so a giant's oldest season stays on screen. */
  maxRadiusM?: number;
  /** Width of a healthy season's band, metres. */
  baseBandM?: number;
  /** Extra width per unit of growth, metres. */
  growthBandM?: number;
}

const DEFAULT_MAX_RADIUS_M = 2.4;
/**
 * A season's band, in metres, before its growth is added.
 *
 * The first draft used 18 mm, which is a truthful growth ring and an invisible
 * one: at the gameplay camera's twenty metres a three-season plant drew a ring
 * three pixels across. The band is a readout of a life, not a dendrology
 * specimen, so it is sized to be seen and the growth term still makes a busy
 * season wider than an idle one.
 */
const DEFAULT_BASE_BAND_M = 0.035;
const DEFAULT_GROWTH_BAND_M = 0.004;
/** A season with more damage than this per growth reads as fully damaged. */
const DAMAGE_SATURATION = 6;

/**
 * The plant's base: the seed if it is in the payload, else the node nearest the
 * soil surface. Roots sit below ground, and a ring drawn around one would be a
 * ring drawn in a tunnel; a shoot tip is above ground but can lean a metre away
 * from the crown, and a ring drawn around it floats beside the plant.
 *
 * The seed is found by its flag, not by its name: node ids are opaque, and one
 * that merely contains "seed" is not the seed. A payload from a server that
 * predates the flag has none, which is why the ground fallback exists at all
 * (the highest node was the earlier guess, and it put the rings on the stem tip).
 */
export function plantBase(
  nodes: ScarNodeView[],
  groundY?: (x: number, z: number) => number,
): { x: number; z: number; radiusM: number } | null {
  if (nodes.length === 0) return null;
  const seed = nodes.find((node) => node.isSeed === true);
  const distanceToGround = (node: ScarNodeView) =>
    groundY ? Math.abs(node.y - groundY(node.x, node.z)) : -node.y;
  const candidate =
    seed ??
    nodes.reduce(
      (best, node) => (distanceToGround(node) < distanceToGround(best) ? node : best),
      nodes[0] as ScarNodeView,
    );
  return {
    x: candidate.x,
    z: candidate.z,
    // A ring has to have somewhere to be: a seed payload can carry no radius.
    radiusM: Math.max(0.04, candidate.radius ?? 0.04),
  };
}

/**
 * One band per season, innermost first.
 *
 * The outer radius of a ring is the inner radius of the next, so seasons read as
 * a single growing record rather than a set of separate circles. A plant with
 * more seasons than the radius budget allows keeps its oldest rings at the same
 * width: the record stays complete and the newest ring is still the widest.
 */
export function ringLayout(
  rings: SeasonRingView[],
  baseRadiusM: number,
  options: RingLayoutOptions = {},
): RingBand[] {
  // A ring records a season that happened. The server keeps a ring for the season
  // in progress from the moment a plant is planted, so every brand-new seed was
  // wearing a pale 35 mm hoop it had not earned - on screen that reads as a halo
  // sitting on the soil around the seed, not as history. An empty season draws
  // nothing; a season that lost biomass without growing anything still does.
  const recorded = rings.filter(
    (ring) =>
      Math.max(0, ring.growths) > 0 ||
      Math.max(0, ring.damageEvents) > 0 ||
      Math.max(0, ring.biomassLost) > 0 ||
      Math.max(0, ring.nodesLost) > 0,
  );
  if (recorded.length === 0) return [];
  const maxRadius = Math.max(0.1, options.maxRadiusM ?? DEFAULT_MAX_RADIUS_M);
  const baseBand = Math.max(0.001, options.baseBandM ?? DEFAULT_BASE_BAND_M);
  const growthBand = Math.max(0, options.growthBandM ?? DEFAULT_GROWTH_BAND_M);

  const bands = recorded.map((ring) => {
    const growths = Math.max(0, ring.growths);
    const lost = Math.max(0, ring.biomassLost);
    const width = baseBand + growthBand * Math.min(40, growths);
    const damage = Math.min(1, lost / Math.max(1, growths * DAMAGE_SATURATION));
    return { ring, width, damage };
  });

  const total = bands.reduce((sum, band) => sum + band.width, 0);
  const available = Math.max(0.05, maxRadius - Math.max(0.02, baseRadiusM));
  const scale = total > available ? available / total : 1;

  let radius = Math.max(0.02, baseRadiusM);
  const layout: RingBand[] = [];
  for (const band of bands) {
    const width = band.width * scale;
    layout.push({
      season: band.ring.season,
      innerRadius: radius,
      outerRadius: radius + width,
      damage: band.damage,
      // A band has to read as wood on sand, which the first 0.35 base did not;
      // a ring that lost most of its biomass in a season is darker still, so
      // damage raises opacity on top of the colour.
      opacity: 0.55 + 0.4 * band.damage,
    });
    radius += width;
  }
  return layout;
}

export interface ScarOptions {
  /** Health below this counts as a scar. A part filling in is not damaged. */
  damagedBelow?: number;
  /** Most scars drawn for one plant, strongest first. */
  maxScars?: number;
  /** Smallest radius worth marking, metres. */
  minRadiusM?: number;
}

const DEFAULT_DAMAGED_BELOW = 0.995;
const DEFAULT_MAX_SCARS = 48;
const DEFAULT_MIN_RADIUS_M = 0.006;

/**
 * One mark per damaged part, strongest first and capped.
 *
 * A plant can lose hundreds of parts in a bad season, and a mark per lost part
 * over the whole body is a black plant, not a readable one: the cap keeps the
 * worst of it. Parts that were destroyed are gone from the payload and are
 * remembered by the ring's `nodesLost` count, not by a mark.
 */
export function scarMarks(nodes: ScarNodeView[], options: ScarOptions = {}): ScarMark[] {
  const damagedBelow = options.damagedBelow ?? DEFAULT_DAMAGED_BELOW;
  const maxScars = Math.max(0, options.maxScars ?? DEFAULT_MAX_SCARS);
  const minRadius = Math.max(0, options.minRadiusM ?? DEFAULT_MIN_RADIUS_M);

  const marks: ScarMark[] = [];
  for (const node of nodes) {
    const health = node.health;
    if (typeof health !== 'number' || !Number.isFinite(health)) continue;
    if (health >= damagedBelow) continue;
    const radius = node.radius ?? 0;
    if (radius < minRadius) continue;
    const severity = Math.min(1, Math.max(0, 1 - health));
    // The cap is applied to the part, not to the mark, so severity still reads
    // on a thick branch: a lesion that maxed out at the cap made a 0.2-health
    // trunk and a 0.6-health twig draw the same size.
    const baseSize = Math.min(0.09, radius * 1.15);
    marks.push({
      id: node.id,
      x: node.x,
      y: node.y,
      z: node.z,
      size: baseSize * (0.55 + 0.45 * severity),
      severity,
    });
  }

  marks.sort((a, b) => b.severity - a.severity || a.id.localeCompare(b.id));
  return marks.slice(0, maxScars);
}
