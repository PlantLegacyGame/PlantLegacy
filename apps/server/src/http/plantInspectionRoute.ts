import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plant } from '@plant-legacy/shared/growth';
import { devToolsAllowed } from '../ops/dev.ts';
import { nodeWireFields } from '../ops/net.ts';

/**
 * What the Plant Lab needs from the world: a plant by id, and the ids that
 * exist. Both already exist on `PlantWorld`, so this is only the read shape.
 */
export interface PlantInspectionSource {
  getPlant(plantId: string): Plant | undefined;
  getAllPlants(): Plant[];
}

export interface InspectedPlant {
  id: string;
  archetype: Plant['archetype'];
  rootNodeId: string | null;
  nodeCount: number;
  totalBiomass: number;
  /** The same wire fields `PLANT_SYNC` and `WELCOME` carry, so the lab maps one shape. */
  nodes: ReturnType<typeof nodeWireFields>[];
}

export interface InspectedPlantList {
  id: string;
  archetype: Plant['archetype'];
  nodeCount: number;
  totalBiomass: number;
}

/**
 * Turn a live plant into what the lab draws.
 *
 * The node fields are `nodeWireFields`, the mapper the socket paths already use:
 * a second serializer here is exactly how the lab would start judging geometry
 * the game never sends. Health is omitted for the same reason `PLANT_SYNC`
 * omits it - it is a per-observer value the dev reader cannot know.
 */
export function inspectPlant(plant: Plant): InspectedPlant {
  return {
    id: plant.id,
    archetype: plant.archetype,
    rootNodeId: plant.rootNodeId ?? null,
    nodeCount: plant.nodes.size,
    totalBiomass: plant.totalBiomass,
    nodes: Array.from(plant.nodes.values()).map((node) => nodeWireFields(node)),
  };
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

/**
 * GET /dev/plant          -> the ids that exist, so an id is findable
 * GET /dev/plant?id=<id>  -> that plant's node array
 *
 * Dev-only, gated by the same rule as `/dev/config`: the lab is a development
 * page, and this hands out another player's whole geometry.
 */
export async function handlePlantInspection(
  req: IncomingMessage,
  res: ServerResponse,
  source: PlantInspectionSource,
  environment: string,
  allowedEnvironments: readonly string[],
): Promise<void> {
  if (!devToolsAllowed(environment, allowedEnvironments)) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  const url = new URL(req.url ?? '/', 'http://localhost');
  const plantId = url.searchParams.get('id');

  if (!plantId) {
    const plants: InspectedPlantList[] = source.getAllPlants().map((plant) => ({
      id: plant.id,
      archetype: plant.archetype,
      nodeCount: plant.nodes.size,
      totalBiomass: plant.totalBiomass,
    }));
    sendJson(res, 200, { ok: true, plants });
    return;
  }

  const plant = source.getPlant(plantId);
  if (!plant) {
    sendJson(res, 404, { error: 'not_found', plantId });
    return;
  }

  sendJson(res, 200, { ok: true, plant: inspectPlant(plant) });
}
