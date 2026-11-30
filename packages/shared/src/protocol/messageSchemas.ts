/**
 * Wire-message schemas used at `onmessage` boundaries (Phase 2 of the
 * state-machine audit).
 *
 * Every message that crosses a trust boundary is validated against a schema
 * before it is acted on. Malformed messages are rejected with an `ERROR`
 * (server) or skipped with a warning (client) instead of being silently
 * dropped or `as`-cast into shape (INV-NET-08).
 *
 * These are pure, dependency-free validators: they check presence, type and
 * shape only — they never touch simulation state.
 */

export interface MessageSchemaIssue {
  path: string;
  code: string;
  message: string;
}

export interface MessageValidationResult {
  ok: boolean;
  issues: MessageSchemaIssue[];
}

type FieldType = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array';

interface FieldRule {
  type: FieldType;
  required?: boolean;
  nullable?: boolean;
  items?: FieldRule;
  fields?: Record<string, FieldRule>;
  enum?: string[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function push(issues: MessageSchemaIssue[], path: string, code: string, message: string): void {
  issues.push({ path, code, message });
}

function checkValue(
  issues: MessageSchemaIssue[],
  path: string,
  value: unknown,
  rule: FieldRule,
): void {
  // Allow null for nullable fields
  if (value === null && rule.nullable === true) {
    return;
  }
  // An optional field present as `undefined` is how an in-memory payload
  // omits it; JSON would drop the key. Do not fail the whole message for it.
  if (value === undefined && !rule.required) {
    return;
  }

  switch (rule.type) {
    case 'string':
      if (typeof value !== 'string') {
        push(issues, path, 'message.field_type', `expected string, got ${typeof value}`);
      } else if (rule.enum && !rule.enum.includes(value)) {
        push(issues, path, 'message.field_enum', `value not in ${rule.enum.join(', ')}`);
      }
      break;
    case 'number':
      if (!isFiniteNumber(value)) {
        push(issues, path, 'message.field_type', `expected finite number, got ${typeof value}`);
      }
      break;
    case 'integer':
      if (!Number.isInteger(value)) {
        push(issues, path, 'message.field_type', `expected integer, got ${typeof value}`);
      }
      break;
    case 'boolean':
      if (typeof value !== 'boolean') {
        push(issues, path, 'message.field_type', `expected boolean, got ${typeof value}`);
      }
      break;
    case 'object':
      if (!isRecord(value)) {
        push(issues, path, 'message.field_type', `expected object, got ${typeof value}`);
      } else if (rule.fields) {
        validateObject(value, rule.fields, path, issues);
      }
      break;
    case 'array':
      if (!Array.isArray(value)) {
        push(issues, path, 'message.field_type', `expected array, got ${typeof value}`);
      } else if (rule.items) {
        const items = rule.items;
        value.forEach((item, index) => {
          const itemPath = `${path}[${index}]`;
          if (items.fields) {
            if (!isRecord(item)) {
              push(issues, itemPath, 'message.field_type', `expected object, got ${typeof item}`);
            } else {
              validateObject(item, items.fields, itemPath, issues);
            }
          } else {
            checkValue(issues, itemPath, item, items);
          }
        });
      }
      break;
  }
}

function validateObject(
  value: Record<string, unknown>,
  schema: Record<string, FieldRule>,
  path: string,
  issues: MessageSchemaIssue[],
): void {
  for (const [key, rule] of Object.entries(schema)) {
    const fullPath = path ? `${path}.${key}` : key;
    if (!(key in value)) {
      if (rule.required) {
        push(issues, fullPath, 'message.field_missing', `required field "${key}" is absent`);
      }
      continue;
    }
    checkValue(issues, fullPath, value[key], rule);
  }
}

/**
 * Validates a decoded wire message payload against the schema for its type.
 * Returns `{ ok, issues }`. Callers decide what to do on `ok === false`
 * (server: send `ERROR`; client: warn + skip).
 */
export function validateMessage(type: number, payload: unknown): MessageValidationResult {
  const issues: MessageSchemaIssue[] = [];
  const schema = MESSAGE_SCHEMAS[type];
  if (!schema) {
    // Unknown message type: still require a payload object so consumers can
    // read it safely.
    if (!isRecord(payload)) {
      push(issues, '', 'message.payload_type', `payload for type ${type} must be an object`);
    }
    return { ok: issues.length === 0, issues };
  }
  if (!isRecord(payload)) {
    push(issues, '', 'message.payload_type', `payload for type ${type} must be an object`);
    return { ok: false, issues };
  }
  validateObject(payload, schema, '', issues);
  return { ok: issues.length === 0, issues };
}

/** Human-readable rendering of one validation issue. */
export function formatMessageIssue(issue: MessageSchemaIssue): string {
  const location = issue.path ? `${issue.path}` : '(root)';
  return `${location}  [${issue.code}] ${issue.message}`;
}

/* ------------------------------------------------------------------ */
/* Schemas                                                            */
/* ------------------------------------------------------------------ */

const vec3: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    x: { type: 'number', required: true },
    y: { type: 'number', required: true },
    z: { type: 'number', required: true },
  },
};

const nodeType: FieldRule = { type: 'string', required: true };

// Simplified root node (what server sends in WELCOME.rootNode)
const simpleRootNode: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    id: { type: 'string', required: false }, // empty string when no root node yet
    x: { type: 'number', required: true },
    y: { type: 'number', required: true },
    z: { type: 'number', required: true },
    type: nodeType,
    biomass: { type: 'number', required: true },
  },
};

// Full node schema (what server sends in WELCOME.nodes, PLANT_SYNC, PLANT_CREATED, GROWTH_EVENT)
const fullNode: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    id: { type: 'string', required: true },
    plantId: { type: 'string', required: true },
    type: nodeType,
    layer: { type: 'string', required: true },
    x: { type: 'number', required: true },
    y: { type: 'number', required: true },
    z: { type: 'number', required: true },
    biomass: { type: 'number', required: true },
    age: { type: 'number', required: true },
    parentId: { type: 'string', required: false, nullable: true }, // null for root node
    children: { type: 'array', required: true },
    statModifiers: { type: 'object', required: true },
    resourceDrawWater: { type: 'number', required: true },
    resourceDrawNutrients: { type: 'number', required: true },
    upkeepBiomassPerSecond: { type: 'number', required: true },
    growthDirectionBias: { type: 'string', required: true },
    lastGrowthTick: { type: 'number', required: true },
    growthProgress: { type: 'number', required: true },
    isSeed: { type: 'boolean', required: true },
  },
};

// Plant summary (what server sends in STATE/KEYFRAME)
const plantSummary: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    id: { type: 'string', required: true },
    totalBiomass: { type: 'number', required: true },
    totalEnergy: { type: 'number', required: true },
    totalUpkeep: { type: 'number', required: true },
  },
};

// Plant summary for keyframe (no totalEnergy)
const keyframePlantSummary: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    id: { type: 'string', required: true },
    totalBiomass: { type: 'number', required: true },
    totalUpkeep: { type: 'number', required: true },
  },
};

const worldBounds: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    minX: { type: 'number', required: true },
    maxX: { type: 'number', required: true },
    minZ: { type: 'number', required: true },
    maxZ: { type: 'number', required: true },
  },
};

const tile: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    tileX: { type: 'number' },
    tileZ: { type: 'number' },
    light: { type: 'number', required: true },
    moisture: { type: 'number', required: true },
    minerals: { type: 'number', required: true },
  },
};

const spawnSelection: FieldRule = {
  type: 'object',
  required: false,
  fields: {
    archetypeId: { type: 'string' },
    areaId: { type: 'string' },
    latitudeDeg: { type: 'number' },
    longitudeDeg: { type: 'number' },
  },
};

/** The archetype wire shape; optional on WELCOME and PLANT_CREATED. */
/**
 * One season of a plant's life, as the growth rings draw it.
 *
 * Counters only: the client draws a band per season and a lesion per damaged
 * part, and a part it can see already carries its own health in `fullNode`. A
 * season the plant sat out has no ring at all, because rings are events, not a
 * calendar.
 */
const ringFields = {
  season: { type: 'number', required: true },
  growths: { type: 'number', required: true },
  damageEvents: { type: 'number', required: true },
  biomassLost: { type: 'number', required: true },
  nodesLost: { type: 'number', required: true },
  startedTick: { type: 'number' },
  lastTick: { type: 'number' },
  uproots: { type: 'number' },
  reroots: { type: 'number' },
  tierChanges: { type: 'number' },
};

const archetypeWire: FieldRule = {
  type: 'object',
  required: false,
  fields: {
    id: { type: 'string', required: true },
    name: { type: 'string', required: true },
    // WELCOME and PLANT_CREATED carry the plant-owned trait subset, not the
    // spawn scene's cosmetic card fields.
    description: { type: 'string' },
    color: { type: 'string' },
    seedScale: { type: 'number' },
    growthSpeed: { type: 'number', required: true },
    waterCapacity: { type: 'number', required: true },
    mineralCapacity: { type: 'number', required: true },
    photosynthesis: { type: 'number', required: true },
    upkeep: { type: 'number', required: true },
    mutationBias: { type: 'string', required: true },
  },
};

/** Where the seed landed, in the user-facing geodetic frame. */
const spawnWire: FieldRule = {
  type: 'object',
  required: false,
  fields: {
    latitudeDeg: { type: 'number', required: true },
    longitudeDeg: { type: 'number', required: true },
    altitudeM: { type: 'number', required: true },
    label: { type: 'string', required: true },
    areaId: { type: 'string', required: false, nullable: true },
  },
};

// T60: one held mutation row. `effectTags` is optional for a client paired with
// an older server; when present it must be an array of strings, because the
// client formats each tag with string methods.
const mutationRow: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    id: { type: 'string', required: true },
    name: { type: 'string', required: true },
    kind: { type: 'string', required: true },
    visualSignature: { type: 'number', required: true },
    visualParams: { type: 'array', required: false, items: { type: 'number' } },
    visualTarget: { type: 'string', required: false },
    energyPerSecond: { type: 'number', required: true },
    biomassPerSecond: { type: 'number', required: true },
    effectTags: { type: 'array', required: false, items: { type: 'string' } },
    level: { type: 'integer', required: true },
    maxLevel: { type: 'integer', required: true },
    levelCostEnergy: { type: 'number', required: true },
    levelCostBiomass: { type: 'number', required: true },
    levelBlocked: { type: 'string', required: false },
  },
};

const mutationCardPreview: FieldRule = {
  type: 'object',
  required: false,
  fields: {
    key: { type: 'string', required: true },
    before: { type: 'number', required: true },
    after: { type: 'number', required: true },
    capped: { type: 'boolean', required: true },
    upkeepBeforeEnergyPerSecond: { type: 'number', required: true },
    upkeepAfterEnergyPerSecond: { type: 'number', required: true },
    upkeepBeforeBiomassPerSecond: { type: 'number', required: true },
    upkeepAfterBiomassPerSecond: { type: 'number', required: true },
  },
};

const mutationCard: FieldRule = {
  type: 'object',
  required: true,
  fields: {
    id: { type: 'string', required: true },
    label: { type: 'string', required: true },
    step: { type: 'number', required: true },
    preview: mutationCardPreview,
  },
};

const mutationLevelOffer: FieldRule = {
  type: 'object',
  required: false,
  nullable: true,
  fields: {
    mutationId: { type: 'string', required: true },
    level: { type: 'integer', required: true },
    targetLevel: { type: 'integer', required: false },
    cards: { type: 'array', required: true, items: mutationCard },
  },
};

export const MESSAGE_SCHEMAS: Record<number, Record<string, FieldRule>> = {
  // Client -> Server
  1: {
    // HELLO
    clientVersion: { type: 'number', required: true },
    accessToken: { type: 'string' },
    plantId: { type: 'string' },
    reconnectToken: { type: 'string' },
    // The name other players see. Optional so an old client still connects;
    // the server sanitizes it and falls back to 'Player'.
    displayName: { type: 'string' },
    // T12 seed selection. Absent means free random spawn, which is what every
    // pre-spawn-scene client sends.
    spawn: spawnSelection,
  },
  2: {
    // INPUT
    input: {
      type: 'object',
      required: true,
      fields: {
        moveForward: { type: 'boolean', required: true },
        moveBackward: { type: 'boolean', required: true },
        moveLeft: { type: 'boolean', required: true },
        moveRight: { type: 'boolean', required: true },
        tick: { type: 'number', required: true },
      },
    },
  },
  3: {
    // PING (empty payload)
  },
  4: {
    // GROWTH_INTENT (wrapped in { intent: GrowthIntent } like INPUT)
    intent: {
      type: 'object',
      required: true,
      fields: {
        plantId: { type: 'string', required: true },
        nodeId: { type: 'string', required: true },
        direction: vec3,
        nodeType,
        tick: { type: 'number', required: true },
        growthMode: { type: 'string' },
        attachFraction: { type: 'number' },
      },
    },
  },
  5: {
    // RESOURCE_QUERY — tile or world coordinates
    tileX: { type: 'number' },
    tileZ: { type: 'number' },
    worldX: { type: 'number' },
    worldZ: { type: 'number' },
  },
  6: {
    // PLANT_SYNC_REQUEST (empty payload)
  },
  7: {
    // GROWTH_OPTIONS_REQUEST
    plantId: { type: 'string', required: true },
    nodeId: { type: 'string', required: true },
  },
  24: {
    // INVENTORY_REQUEST (empty payload)
  },
  25: {
    // INVENTORY_SLOT_USE
    slotIndex: { type: 'integer', required: true },
  },
  26: {
    // INVENTORY_SLOT_SWAP
    fromIndex: { type: 'integer', required: true },
    toIndex: { type: 'integer', required: true },
  },
  30: {
    // BLOCK (client -> server): mute or unmute another player's chat.
    targetPlayerId: { type: 'string', required: true },
    blocked: { type: 'boolean', required: true },
  },
  29: {
    // REPORT (client -> server). Must stay on its own type number: 10 is WELCOME.
    targetPlayerId: { type: 'string', required: true },
    targetPlayerName: { type: 'string' },
    reason: { type: 'string', required: true },
    freeText: { type: 'string' },
    block: { type: 'boolean' },
    contextSnapshot: { type: 'array' },
    timestamp: { type: 'number', required: true },
  },

  // Server -> Client
  10: {
    // WELCOME
    playerId: { type: 'string', required: true },
    plantId: { type: 'string', required: true },
    tick: { type: 'number', required: true },
    rootNode: simpleRootNode,
    totalBiomass: { type: 'number', required: true },
    totalEnergy: { type: 'number', required: true },
    nodes: {
      type: 'array',
      items: { type: 'object', fields: fullNode.fields as Record<string, FieldRule> },
    },
    archetype: archetypeWire,
    spawn: spawnWire,
  },
  11: {
    // STATE
    tick: { type: 'number', required: true },
    plants: {
      type: 'array',
      items: { type: 'object', fields: plantSummary.fields as Record<string, FieldRule> },
    },
    worldBounds: worldBounds,
    tileSize: { type: 'number', required: true },
  },
  12: {
    // KEYFRAME
    tick: { type: 'number', required: true },
    plants: {
      type: 'array',
      items: { type: 'object', fields: keyframePlantSummary.fields as Record<string, FieldRule> },
    },
    worldBounds: worldBounds,
    tileSize: { type: 'number', required: true },
  },
  13: {
    // REJECT
    reason: { type: 'string', required: true },
    originalType: { type: 'number', required: true },
  },
  14: {
    // PONG
    tick: { type: 'number' },
  },
  15: {
    // ERROR
    code: { type: 'string', required: true },
    message: { type: 'string', required: true },
  },
  16: {
    // GROWTH_EVENT
    plantId: { type: 'string', required: true },
    // Normal growth sends newNode; germination sends newNodes plus a replaced
    // parent node, so neither is individually required.
    newNode: { ...fullNode, required: false },
    newNodes: { type: 'array', items: { ...fullNode, required: false } },
    updatedParentNode: { ...fullNode, required: false },
    totalBiomass: { type: 'number' },
    totalEnergy: { type: 'number' },
  },
  17: {
    // RESOURCE_UPDATE
    tick: { type: 'number', required: true },
    tiles: {
      type: 'array',
      items: { type: 'object', fields: tile.fields as Record<string, FieldRule> },
    },
    width: { type: 'number', required: true },
    height: { type: 'number', required: true },
    tileSize: { type: 'number', required: true },
    totalEnergy: { type: 'number', required: false },
    totalBiomass: { type: 'number', required: false },
    storedWater: { type: 'number', required: false },
    storedMinerals: { type: 'number', required: false },
    // Capacity comes from the plant's own biomass; the HUD shows the ratio so a
    // plant that is waiting for water looks different from one that is idle.
    waterCapacity: { type: 'number', required: false },
    mineralCapacity: { type: 'number', required: false },
    rootTileCount: { type: 'number', required: false },
    // Large (whole-grid) updates arrive as a base64 buffer of 3 quantised
    // channels per tile instead of tens of thousands of tile objects.
    gridBase64: { type: 'string', required: false },
  },
  18: {
    // PLANT_SYNC
    plants: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        fields: {
          id: { type: 'string', required: true },
          ownerId: { type: 'string', required: true },
          // The owner's display name for the tag over their plant, when they
          // are connected. Optional: an offline plant has only its id.
          ownerName: { type: 'string', required: false },
          // Whether the owner is at the keyboard. The tag used to answer this
          // only by omission - a nameless plant was an absent player - which is
          // a rule a reader cannot see; the panel says it in words instead.
          ownerOnline: { type: 'boolean', required: false },
          rootNodeId: { type: 'string', required: false, nullable: true }, // null for ungerminated plants
          totalBiomass: { type: 'number', required: true },
          totalEnergy: { type: 'number', required: true },
          totalUpkeep: { type: 'number', required: true },
          // One ring per season, for the growth rings on the ground. Optional so
          // a client paired with an older server simply draws none.
          seasonRings: {
            type: 'array',
            required: false,
            items: { type: 'object', fields: ringFields as Record<string, FieldRule> },
          },
          nodes: {
            type: 'array',
            items: { type: 'object', fields: fullNode.fields as Record<string, FieldRule> },
          },
        },
      },
    },
  },
  19: {
    // PLANT_CREATED
    plant: {
      type: 'object',
      required: true,
      fields: {
        id: { type: 'string', required: true },
        ownerId: { type: 'string', required: true },
        // Same display name as PLANT_SYNC, so a rival that sprouts next to the
        // player is tagged without waiting for the next full sync.
        ownerName: { type: 'string', required: false },
        ownerOnline: { type: 'boolean', required: false },
        rootNodeId: { type: 'string', required: false, nullable: true }, // null for ungerminated plants
        totalBiomass: { type: 'number', required: true },
        totalEnergy: { type: 'number', required: true },
        totalUpkeep: { type: 'number', required: true },
        nodes: {
          type: 'array',
          items: { type: 'object', fields: fullNode.fields as Record<string, FieldRule> },
        },
        archetype: archetypeWire,
        spawn: spawnWire,
        seasonRings: {
          type: 'array',
          required: false,
          items: { type: 'object', fields: ringFields as Record<string, FieldRule> },
        },
      },
    },
  },
  20: {
    // PLANT_REMOVED
    plantId: { type: 'string', required: true },
    // Why it died. Optional so an older server's removal still validates.
    cause: { type: 'string' },
    // What did it, when the cause is too coarse: 'tool', 'weather', 'uprooted',
    // 'thirst', 'minerals', 'no_energy'. Optional for the same reason.
    source: { type: 'string' },
    // The death record's own numbers, so the card reports what actually died
    // rather than the client's last mirror packet.
    biomass: { type: 'number' },
    nodeCount: { type: 'integer' },
  },
  31: {
    // SEASON_UPDATE
    season: { type: 'number', required: true },
    remainingSeconds: { type: 'number', required: true },
    lengthTicks: { type: 'number', required: true },
    calamity: { type: 'boolean', required: true },
    // Present only on the update that announces a rollover.
    threat: { type: 'string' },
  },
  21: {
    // WEATHER_UPDATE
    tick: { type: 'number', required: true },
    timeOfDay: { type: 'number', required: true },
    isDay: { type: 'boolean', required: true },
    sunIntensity: { type: 'number', required: true },
    // Grade for the parts of the sky `sunIntensity` does not reach: the direct
    // beam and its disk. A storm used to dim only the ambient.
    lightMultiplier: { type: 'number', required: true },
    weatherState: { type: 'string', required: true },
    conditionToken: { type: 'string', required: true },
    stateTimeRemainingS: { type: 'number', required: true },
    forecast: {
      type: 'object',
      required: true,
      fields: {
        nextWeatherState: { type: 'string', required: true },
        timeUntilNextStateS: { type: 'number', required: true },
      },
    },
  },
  44: {
    // WEATHER_STRIKE: the bolt the client draws. The server owns the timing,
    // because the same strike is what damages the plants in range.
    tick: { type: 'number', required: true },
    x: { type: 'number', required: true },
    z: { type: 'number', required: true },
    radiusM: { type: 'number', required: true },
  },
  22: {
    // GROWTH_OPTIONS_RESULT
    nodeId: { type: 'string', required: true },
    nodeType,
    isSeed: { type: 'boolean', required: true },
    energy: { type: 'number', required: true },
    biomass: { type: 'number', required: true },
    options: { type: 'array' },
  },
  8: {
    // DEV_ACTION (client -> server)
    type: { type: 'string', required: true },
  },
  9: {
    // CHAT_MESSAGE (client -> server). `mode` is the channel the player picked
    // (world/local/party); `resolveChatIntent` reads it, so it is typed here and
    // not just left to the handler's cast.
    message: { type: 'string', required: true },
    mode: { type: 'string' },
  },
  23: {
    // CHAT_BROADCAST (server -> client). A chat line carries `message`; an
    // emote carries `emoteId` + `type: 'emote'` and deliberately has no message
    // text. Requiring `message` here made every emote fail validation and the
    // client dropped the broadcast as malformed.
    playerId: { type: 'string', required: true },
    playerName: { type: 'string', required: true },
    message: { type: 'string' },
    emoteId: { type: 'string' },
    type: { type: 'string' },
    timestamp: { type: 'number', required: true },
  },
  27: {
    // INVENTORY_SYNC
    slots: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        required: true,
        fields: {
          itemId: { type: 'string', required: false, nullable: true },
          count: { type: 'integer', required: false, nullable: true },
        },
      },
    },
    maxSlots: { type: 'integer', required: true },
    // Item definitions travel with the slots so the panel can show the name,
    // description and the exact use the server will perform.
    definitions: { type: 'array', required: false },
  },
  32: {
    // TERRAIN_REGION_REQUEST (client -> server)
    worldX: { type: 'number', required: true },
    worldZ: { type: 'number', required: true },
    radiusM: { type: 'number', required: true },
    revision: { type: 'number' },
  },
  33: {
    // TERRAIN_REGION (server -> client)
    originX: { type: 'number', required: true },
    originZ: { type: 'number', required: true },
    cellSizeM: { type: 'number', required: true },
    cols: { type: 'integer', required: true },
    rows: { type: 'integer', required: true },
    revision: { type: 'number', required: true },
    heightsBase64: { type: 'string', required: true },
    materialBase64: { type: 'string', required: true },
  },
  34: {
    // TERRAIN_EDITS (server -> client)
    revision: { type: 'number', required: true },
    edits: { type: 'array', required: true },
  },
  35: {
    // MUTATION_STATE (server -> client): the held set, billed per-mutation
    // upkeep, level/cost fields and the optional level-up preview. Both totals
    // are required: the client no longer reconstructs one from the rows, and a
    // payload without them is not the v5 contract.
    plantId: { type: 'string', required: true },
    mutations: { type: 'array', required: true, items: mutationRow },
    totalUpkeepEnergyPerSecond: { type: 'number', required: true },
    totalUpkeepBiomassPerSecond: { type: 'number', required: true },
    appearance: {
      type: 'object',
      required: false,
      fields: {
        petalCount: { type: 'number', required: true },
        leafScale: { type: 'number', required: true },
        seedScale: { type: 'number', required: true },
      },
    },
    pressure: { type: 'object', required: false },
    shedCooldownRemainingS: { type: 'number', required: true },
    levelOffer: mutationLevelOffer,
  },
  28: {
    // INVENTORY_SLOT_UPDATE
    slotIndex: { type: 'integer', required: true },
    itemId: { type: 'string', required: false, nullable: true },
    count: { type: 'integer', required: false, nullable: true },
  },
  46: {
    // SHOP_PURCHASE (client -> server)
    itemId: { type: 'string', required: true },
  },
  48: {
    // LEDGER_ENTRY (server -> client): one purse change, and why.
    kind: { type: 'string', required: true, enum: ['purchase', 'use', 'award', 'drop'] },
    label: { type: 'string', required: true },
    itemId: { type: 'string', required: false, nullable: true },
    count: { type: 'integer', required: true },
    amount: { type: 'number', required: true },
    balance: { type: 'number', required: true },
  },
  47: {
    // DROP_COLLECT (client -> server)
    id: { type: 'string', required: true },
  },
  49: {
    // RESPAWN (client -> server). `spawn` is the same optional selection HELLO
    // accepts; absent keeps the free random seed.
    spawn: spawnSelection,
  },
  36: {
    // MUTATION_SHED (client -> server). `plantId` must be the caller's own plant;
    // the handler refuses anything else, and the schema refuses the shape it
    // would have to guess at.
    plantId: { type: 'string', required: true },
    mutationId: { type: 'string', required: true },
  },
  37: {
    // REROOT_INTENT (client -> server): the direction to throw the root plate.
    dirX: { type: 'number', required: true },
    dirZ: { type: 'number', required: true },
  },
  45: {
    // MUTATION_LEVEL (client -> server). Without `cardId` the server deals the
    // cards; with it, the card must come from that deal.
    plantId: { type: 'string', required: true },
    mutationId: { type: 'string', required: true },
    cardId: { type: 'string' },
  },
};
