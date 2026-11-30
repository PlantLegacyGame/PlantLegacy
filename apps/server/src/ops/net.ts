export interface NetProtoConfig {
  protocolVersion: number;
  maxMessageSizeBytes: number;
  /** Unsent-socket backlog above which tick broadcasts are skipped. */
  maxBufferedBytes: number;
  /** Sustained inbound messages allowed per connection per second. */
  maxMessagesPerSecond: number;
  /** Short inbound burst a connection may spend before the sustained rate applies. */
  messageBurst: number;
  /** Open sockets allowed from one client address before HELLO. */
  maxConnectionsPerIp: number;
  /** Minimum interval between expensive full-grid replies to one player. */
  fullGridMinIntervalMs: number;
  /** Minimum interval between full visible-plant sync replies. */
  plantSyncMinIntervalMs: number;
  /** Minimum interval between terrain-region replies. */
  terrainRegionMinIntervalMs: number;
  /** Sustained state-changing actions allowed per player per second. */
  actionRatePerSecond: number;
  /** Short state-changing action burst. */
  actionBurst: number;
  tickRateHz: number;
  keyframeIntervalTicks: number;
  worldBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  clientSendRateHz: number;
  /** Broadcast cadence for weather/day-night, independent of the tick rate. */
  weatherSendRateHz: number;
  helloTimeoutMs: number;
  /** Interval between ping/pong sweeps (`socket_heartbeat_ms`). */
  socketHeartbeatMs: number;
  reconnectWindowMs: number;
}

import type { ConfigFile } from '@plant-legacy/shared/config';
import { readInteger, readObject } from '@plant-legacy/shared/config';
import type {
  Layer,
  NodeStatModifiers,
  NodeType,
  PlantArchetypeTraits,
  PlantNode,
  PlantSpawnPoint,
} from '@plant-legacy/shared/growth';
import type { SpawnSelection } from '@plant-legacy/shared/world';
import type { MutationCardPreview } from './mutations/service.ts';

// One table for the wire, owned by the shared package. This module re-exports it
// so existing server call sites keep importing from here.
export { MESSAGE_TYPE } from '@plant-legacy/shared/protocol';

import { type MESSAGE_TYPE, PROTOCOL_VERSION } from '@plant-legacy/shared/protocol';

export function loadNetProtoConfig(configs: Map<string, ConfigFile>): NetProtoConfig {
  const rawWorldBounds = readObject<{
    min_x: number;
    max_x: number;
    min_z: number;
    max_z: number;
  }>(configs, 'net_proto', 'world_bounds');

  // One protocol version, in code. `protocol_version` stays in the config so
  // docs/tasks and the config validator keep describing it, but the two used to
  // be independent: editing only the JSON changed the server's handshake while
  // the client kept the constant, and everyone got a version mismatch. The boot
  // check makes the config agree with the code instead of overriding it.
  const configuredProtocolVersion = readInteger(configs, 'net_proto', 'protocol_version');
  if (configuredProtocolVersion !== PROTOCOL_VERSION) {
    throw new Error(
      `net_proto.json: protocol_version ${configuredProtocolVersion} must equal PROTOCOL_VERSION ${PROTOCOL_VERSION}; bump both together in @plant-legacy/shared/protocol`,
    );
  }

  return {
    protocolVersion: PROTOCOL_VERSION,
    maxMessageSizeBytes: readInteger(configs, 'net_proto', 'max_message_size_bytes'),
    maxBufferedBytes: readInteger(configs, 'net_proto', 'max_buffered_bytes'),
    maxMessagesPerSecond: readInteger(configs, 'net_proto', 'max_messages_per_second'),
    messageBurst: readInteger(configs, 'net_proto', 'message_burst'),
    maxConnectionsPerIp: readInteger(configs, 'net_proto', 'max_connections_per_ip'),
    fullGridMinIntervalMs: readInteger(configs, 'net_proto', 'full_grid_min_interval_ms'),
    plantSyncMinIntervalMs: readInteger(configs, 'net_proto', 'plant_sync_min_interval_ms'),
    terrainRegionMinIntervalMs: readInteger(configs, 'net_proto', 'terrain_region_min_interval_ms'),
    actionRatePerSecond: readInteger(configs, 'net_proto', 'action_rate_per_second'),
    actionBurst: readInteger(configs, 'net_proto', 'action_burst'),
    tickRateHz: readInteger(configs, 'net_proto', 'tick_rate_hz'),
    keyframeIntervalTicks: readInteger(configs, 'net_proto', 'keyframe_interval_ticks'),
    worldBounds: {
      minX: rawWorldBounds.min_x,
      maxX: rawWorldBounds.max_x,
      minZ: rawWorldBounds.min_z,
      maxZ: rawWorldBounds.max_z,
    },
    clientSendRateHz: readInteger(configs, 'net_proto', 'client_send_rate_hz'),
    weatherSendRateHz: readInteger(configs, 'net_proto', 'weather_send_rate_hz'),
    helloTimeoutMs: readInteger(configs, 'net_proto', 'hello_timeout_ms'),
    socketHeartbeatMs: readInteger(configs, 'net_proto', 'socket_heartbeat_ms'),
    reconnectWindowMs: readInteger(configs, 'net_proto', 'reconnect_window_ms'),
  };
}

// The message table itself lives in `@plant-legacy/shared/protocol` (imported and
// re-exported at the top of this file). Two copies of the wire numbers is how
// REPORT once shared WELCOME's number 10 and every report was silently dropped.
export type MessageType = (typeof MESSAGE_TYPE)[keyof typeof MESSAGE_TYPE];

export interface PlayerInput {
  moveForward: boolean;
  moveBackward: boolean;
  moveLeft: boolean;
  moveRight: boolean;
  tick: number;
}

export interface HelloPayload {
  clientVersion: number;
  accessToken?: string;
  plantId?: string;
  reconnectToken?: string;
  /** Display name from the menu; sanitized and length-capped before use. */
  displayName?: string;
  /** T12 selection from the spawn scene. Absent means free random spawn. */
  spawn?: SpawnSelection;
}

export interface SeasonUpdatePayload {
  season: number;
  /** Whole seconds left before the calamity, as of the sending tick. */
  remainingSeconds: number;
  lengthTicks: number;
  /** True only on the update that announces a rollover. */
  calamity: boolean;
  /**
   * How big the rollover's calamity was, when one just happened.
   *
   * A season used to end by killing every plant, so "a calamity passed" meant
   * only one thing. It is a placed natural event now (ADR-078) and the level is
   * the difference between a graze and a lost limb, so the client is told which
   * one it was.
   */
  threat?: 'minor' | 'moderate' | 'severe' | 'catastrophic';
}

export interface MutationStatePayload {
  plantId: string;
  mutations: Array<{
    id: string;
    name: string;
    kind: string;
    visualSignature: number;
    energyPerSecond: number;
    biomassPerSecond: number;
    /** Effect-key-derived presentation tags; never a new effect. */
    effectTags: string[];
    level: number;
    maxLevel: number;
    levelCostEnergy: number;
    levelCostBiomass: number;
    levelBlocked?: string;
  }>;
  totalUpkeepEnergyPerSecond: number;
  /** Authoritative biomass total; the per-mutation rows sum to it. */
  totalUpkeepBiomassPerSecond: number;
  /** Plant-wide look parameters (petal count, leaf and seed scale). */
  appearance: { petalCount: number; leafScale: number; seedScale: number };
  /** Adaptive pressure per growth category; the readout, never a rule. */
  pressure: Record<string, number>;
  /** Strongest visual signature held (0 = none). */
  signature: number;
  shedCooldownRemainingS: number;
  /**
   * Cards laid out for a pending level-up. Null unless the player asked, so the
   * panel only shows a deal that came from the server.
   */
  levelOffer: {
    mutationId: string;
    level: number;
    targetLevel: number;
    cards: Array<{
      id: string;
      label: string;
      step: number;
      preview?: MutationCardPreview;
    }>;
  } | null;
}

export interface MutationShedPayload {
  plantId: string;
  mutationId: string;
}

/**
 * Level a mutation: no `cardId` deals the cards, a `cardId` takes one of them.
 */
export interface MutationLevelPayload {
  plantId: string;
  mutationId: string;
  cardId?: string;
}

export interface RerootIntentPayload {
  /** World XZ direction the player is steering the crawl. Normalised server-side. */
  dirX: number;
  dirZ: number;
}

export interface PlantDamagePayload {
  plantId: string;
  nodeId: string | null;
  destroyedNodeIds: string[];
  source: 'weather' | 'tool' | 'herbivore' | 'terrain';
  amount: number;
  totalBiomass: number;
  /**
   * The hit part's health after the hit, 0..1 of its own quota.
   *
   * Without it the client had to wait for a full sync to learn that a part was
   * hurt, so a scar appeared seconds after the wound at best and never at all
   * between syncs. Absent when the hit destroyed the part (there is no health
   * left to report and the node leaves the graph) or when the loss was shed
   * biomass rather than damage to a named part.
   */
  nodeHealth?: number;
}

export interface PlantUprootPayload {
  plantId: string;
  phase: 'rooted' | 'uprooted' | 'tumbling' | 'rerooting';
  cause?: 'saturation' | 'gust' | 'collapse' | 'structural_damage';
  x: number;
  y: number;
  z: number;
  tiltRad: number;
  headingRad: number;
  /** Seconds left to reach soil before settling is refused. */
  windowRemainingS: number;
  /** Node positions after the rigid uproot transform, for immediate redraw. */
  nodes?: Array<{ id: string; x: number; y: number; z: number }>;
}

export interface DropSpawnPayload {
  id: string;
  kind: 'fragment' | 'remains' | 'dung';
  x: number;
  y: number;
  z: number;
  sourcePlantId: string | null;
  expiresAtMs: number;
}

export interface FaunaEventPayload {
  phase: 'start' | 'end';
  x: number;
  z: number;
  radiusM: number;
}

export interface KillCreditPayload {
  plantId: string;
  credit: {
    kind: 'player' | 'plant' | 'none';
    playerId: string | null;
    plantId: string | null;
    amount: number;
  };
}

export interface WelcomePayload {
  playerId: string;
  plantId: string;
  /** Secret that authorises reclaiming this plant after a disconnect. */
  reconnectToken: string;
  tick: number;
  rootNode: { id: string; x: number; y: number; z: number; type: string; biomass: number };
  totalBiomass: number;
  totalEnergy: number;
  /**
   * What changed while the player was away, filled on a reconnect or reclaim.
   * Deltas are after-minus-before over the time the plant spent offline.
   */
  away?: {
    seconds: number;
    nodesBefore: number;
    nodesAfter: number;
    biomass: number;
    energy: number;
    water: number;
    minerals: number;
  };
  /**
   * Set when this player's previous plant died while they were away and the
   * server has just handed them a replacement seed.
   */
  previousPlantDied?: { cause: string; source?: string; secondsAgo: number };
  /** T12 seed identity and where it landed, for the HUD and Inspect. */
  archetype?: PlantArchetypeTraits;
  spawn?: PlantSpawnPoint;
  /**
   * The seasons this plant carries, oldest first: its own, or its ancestor's when
   * it was planted from an heirloom or offspring seed.
   *
   * On WELCOME rather than only on PLANT_SYNC because a descendant is adopted
   * from WELCOME, and a respawn never asks for a sync: without this field a
   * lineage plant stood bare until something else triggered one.
   */
  seasonRings?: PlantSeasonRingPayload[];
  // Full node set for immediate client render (ADR-021)
  nodes?: Array<{
    id: string;
    plantId: string;
    type: NodeType;
    layer: Layer;
    x: number;
    y: number;
    z: number;
    biomass: number;
    /** 0..1 tissue health against this part's own quota. */
    health?: number;
    age: number;
    parentId: string | null;
    children: string[];
    statModifiers: NodeStatModifiers;
    resourceDrawWater: number;
    resourceDrawNutrients: number;
    upkeepBiomassPerSecond: number;
    growthDirectionBias: string;
    lastGrowthTick: number;
    growthProgress: number;
    isSeed: boolean;
    /** T04: signature index this node draws (0 = none). */
    mutationFlags?: number;
    // Server-authoritative target position for connected growth rendering
    targetX?: number;
    targetY?: number;
    targetZ?: number;
    // Server-authoritative parent attachment position for client sync
    parentAttachX?: number;
    parentAttachY?: number;
    parentAttachZ?: number;
    /** Where along the parent's segment this node leaves it (1 = its end). */
    attachFraction?: number;
  }>;
}

export interface InputPayload {
  input: PlayerInput;
}

export interface StatePayload {
  tick: number;
  plants: Array<{
    id: string;
    totalBiomass: number;
    totalEnergy: number;
    totalUpkeep: number;
    /** T06: unhealed structural damage against the uproot threshold (E23). */
    structure?: { damageHp: number; threshold: number };
  }>;
  worldBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  tileSize: number;
}

export interface KeyframePayload {
  tick: number;
  plants: Array<{ id: string; totalBiomass: number; totalUpkeep: number }>;
  worldBounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  tileSize: number;
}

export interface ReportPayload {
  targetPlayerId: string;
  targetPlayerName?: string;
  reason: string;
  freeText?: string;
  block?: boolean;
  contextSnapshot?: Array<{ playerName: string; message: string; timestamp: number }>;
  timestamp: number;
}

export interface RejectPayload {
  reason: string;
  originalType: number;
}

export interface ErrorPayload {
  code: string;
  message: string;
}

export interface ResourceUpdatePayload {
  tick: number;
  /**
   * Changed tiles, or absent on a whole-grid answer (`fullGrid`), which carries
   * the grid in `gridBase64` instead (E23: the whole-grid path had no type at
   * all and the client's parser carried the only description of it).
   */
  tiles?: Array<{
    tileX?: number;
    tileZ?: number;
    light: number;
    moisture: number;
    minerals: number;
  }>;
  width: number;
  height: number;
  tileSize: number;
  /** Base64 of the full resource grid; only with `fullGrid: true`. */
  gridBase64?: string;
  fullGrid?: boolean;
  // ADR-019: Include plant energy/biomass for photosynthesis feedback
  totalEnergy?: number;
  totalBiomass?: number;
  storedWater?: number;
  storedMinerals?: number;
  waterCapacity?: number;
  mineralCapacity?: number;
  /** Tiles the plant's roots actually cover, as the HUD counts them. */
  coveredTileCount?: number;
}

/**
 * What the weather pass broadcasts, written from the sender (`getBroadcast()`
 * in `@plant-legacy/weather`) rather than from memory (E23).
 */
export interface WeatherUpdatePayload {
  tick: number;
  dayNumber: number;
  timeOfDay: number;
  isDay: boolean;
  sunIntensity: number;
  lightMultiplier: number;
  weatherState: string;
  conditionToken: string;
  stateTimeRemainingS: number;
  forecast: { nextWeatherState: string; timeUntilNextStateS: number };
  /** The dev clock: a paused or scaled clock has to read the same everywhere. */
  timePaused: boolean;
  timeScale: number;
}

export interface ResourceQueryPayload {
  tileX?: number;
  tileZ?: number;
  worldX?: number;
  worldZ?: number;
}

export interface GrowthOptionsRequestPayload {
  plantId?: string;
  nodeId?: string;
}

export interface GrowthOptionsResponsePayload {
  nodeId: string;
  result?: unknown;
  error?: string;
}

export interface GrowthEventNode {
  id: string;
  plantId: string;
  type: NodeType;
  layer: Layer;
  x: number;
  y: number;
  z: number;
  biomass: number;
  /** 0..1 tissue health against this part's own quota. */
  health?: number;
  age: number;
  parentId: string | null;
  children: string[];
  statModifiers: NodeStatModifiers;
  resourceDrawWater: number;
  resourceDrawNutrients: number;
  upkeepBiomassPerSecond: number;
  growthDirectionBias: string;
  lastGrowthTick: number;
  growthProgress?: number;
  isSeed?: boolean;
  /** T04: signature index this node draws (0 = none). */
  mutationFlags?: number;
  // Server-authoritative growth timing for client sync
  growthTimeSeconds?: number;
  growthStartTick?: number;
  // Parent attachment position for client sync (Fix 3)
  parentAttachX?: number;
  parentAttachY?: number;
  parentAttachZ?: number;
}

export interface GrowthEventPayload {
  plantId: string;
  /**
   * The plant's growth sequence after this event. The client mirrors nodes by
   * it, so a client that missed an event can tell it has a gap (E23: the sender
   * has always sent it and the type never declared it).
   */
  growthSeq?: number;
  /** Normal single-node growth. */
  newNode?: GrowthEventNode;
  /** Multi-node germination (radicle + cotyledons). */
  newNodes?: GrowthEventNode[];
  /** Replaced node (germination: the seed becomes the root). */
  updatedParentNode?: GrowthEventNode;
  totalBiomass?: number;
  totalEnergy?: number;
}

/**
 * One season of a plant's life, as the client needs it to draw a ring.
 *
 * The same summary the server keeps in `world_plants.season_rings` and in the
 * death record; the client only draws from it, so it carries counters rather
 * than any node ids the server would have to keep alive.
 */
export interface PlantSeasonRingPayload {
  season: number;
  startedTick: number;
  lastTick: number;
  growths: number;
  damageEvents: number;
  biomassLost: number;
  nodesLost: number;
  uproots: number;
  reroots: number;
  tierChanges: number;
}

export interface PlantSyncPayload {
  plants: Array<{
    id: string;
    ownerId: string;
    /**
     * The owner's display name, when the owner is here to have one.
     *
     * Remote clients used to draw `ownerId.slice(0, 6)`, which is a random
     * prefix for a guest and an opaque id for an account: nothing a player can
     * read. An offline plant's row does not carry a name, so the field stays
     * optional and the client falls back to the id.
     */
    ownerName?: string;
    /** True while the owner has a live connection; absent from an older server. */
    ownerOnline?: boolean;
    rootNodeId: string | null;
    totalBiomass: number;
    totalEnergy: number;
    totalUpkeep: number;
    /** T04 look parameters, so a rival draws its own petals and scales. */
    appearance?: { petalCount: number; leafScale: number; seedScale: number };
    /** T12 seed identity, so Inspect names the archetype. */
    archetype?: PlantArchetypeTraits;
    spawn?: PlantSpawnPoint;
    /** Dominant mutation's pigment, so a rival draws its own colours. */
    pigment?: {
      visualSignature: number;
      visualParams: [number, number, number];
      visualTarget: 'foliage' | 'woody' | 'seed' | 'bloom' | 'whole' | 'bark';
    };
    /** One ring per season, oldest first, for the growth rings on the ground. */
    seasonRings?: PlantSeasonRingPayload[];
    nodes: Array<{
      id: string;
      plantId: string;
      type: NodeType;
      layer: Layer;
      x: number;
      y: number;
      z: number;
      biomass: number;
      /** 0..1 tissue health against this part's own quota. */
      health?: number;
      age: number;
      parentId: string | null;
      children: string[];
      statModifiers: NodeStatModifiers;
      resourceDrawWater: number;
      resourceDrawNutrients: number;
      upkeepBiomassPerSecond: number;
      growthDirectionBias: string;
      lastGrowthTick: number;
      growthProgress?: number;
      isSeed?: boolean;
      mutationFlags?: number;
      // Server-authoritative growth timing for client sync
      growthTimeSeconds?: number;
      growthStartTick?: number;
    }>;
  }>;
}

export interface PlantCreatedPayload {
  plant: {
    id: string;
    ownerId: string;
    /** The owner's display name when they are here to have one (E22). */
    ownerName?: string;
    /** Whether they are awake, which the Inspect panel says in words. */
    ownerOnline?: boolean;
    rootNodeId: string | null;
    totalBiomass: number;
    totalEnergy: number;
    totalUpkeep: number;
    /** T04 look parameters, so a rival draws its own petals and scales. */
    appearance?: { petalCount: number; leafScale: number; seedScale: number };
    /** T12 seed identity, so Inspect names the archetype. */
    archetype?: PlantArchetypeTraits;
    spawn?: PlantSpawnPoint;
    /** Dominant mutation's pigment, so a rival draws its own colours. */
    pigment?: {
      visualSignature: number;
      visualParams: [number, number, number];
      visualTarget: 'foliage' | 'woody' | 'seed' | 'bloom' | 'whole' | 'bark';
    };
    /** One ring per season, oldest first, for the growth rings on the ground. */
    seasonRings?: PlantSeasonRingPayload[];
    nodes: Array<{
      id: string;
      plantId: string;
      type: NodeType;
      layer: Layer;
      x: number;
      y: number;
      z: number;
      biomass: number;
      /** 0..1 tissue health against this part's own quota. */
      health?: number;
      age: number;
      parentId: string | null;
      children: string[];
      statModifiers: NodeStatModifiers;
      resourceDrawWater: number;
      resourceDrawNutrients: number;
      upkeepBiomassPerSecond: number;
      growthDirectionBias: string;
      lastGrowthTick: number;
      growthProgress: number;
      isSeed: boolean;
      mutationFlags?: number;
      // Server-authoritative growth timing for client sync
      growthTimeSeconds?: number;
      growthStartTick?: number;
    }>;
  };
}

export interface PlantRemovedPayload {
  plantId: string;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

// `validateMovement` used to live here: it checked INPUT against a velocity
// limit and world bounds, and no message handler ever called it, because there
// is no server-side avatar to move (DESIGN Rule 1 - WASD pans the camera). Its
// tests therefore certified a rule the running game did not have. INPUT is an
// ack-only heartbeat; the server keeps `lastInputTick` and nothing else.

/**
 * The wire form of one plant node.
 *
 * Every payload that carries nodes - WELCOME, PLANT_SYNC, the growth event and
 * PLANT_CREATED - has to carry the same fields. It did not: PLANT_CREATED
 * shipped positions only, so every rival plant (and every body in the mutation
 * gallery) was drawn with guessed joints, and the attach fraction was missing
 * everywhere, so a lateral root or a branch could not be placed part-way down
 * its parent. One builder for all four means a field can no longer be
 * forgotten in one of them.
 */
export function nodeWireFields(node: PlantNode, health?: number) {
  return {
    id: node.id,
    plantId: node.plantId,
    type: node.type,
    layer: node.layer,
    x: node.x,
    y: node.y,
    z: node.z,
    biomass: node.biomass,
    health,
    age: node.age,
    parentId: node.parentId,
    children: node.children,
    statModifiers: node.statModifiers,
    resourceDrawWater: node.resourceDrawWater,
    resourceDrawNutrients: node.resourceDrawNutrients,
    upkeepBiomassPerSecond: node.upkeepBiomassPerSecond,
    growthDirectionBias: node.growthDirectionBias,
    lastGrowthTick: node.lastGrowthTick,
    growthProgress: node.growthProgress ?? 1,
    isSeed: node.isSeed ?? false,
    mutationFlags: node.mutationFlags ?? 0,
    radius: node.radius,
    // Where this part is drawn: the point it left its parent, the point it is
    // growing toward, and how far along its parent segment it leaves.
    parentAttachX: node.parentAttachX,
    parentAttachY: node.parentAttachY,
    parentAttachZ: node.parentAttachZ,
    attachFraction: node.attachFraction,
    targetX: node.targetX,
    targetY: node.targetY,
    targetZ: node.targetZ,
    growthTimeSeconds: node.growthTimeSeconds,
    growthStartTick: node.growthStartTick,
  };
}
