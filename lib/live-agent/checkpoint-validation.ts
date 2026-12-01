import { z } from 'zod';
import type { DesignDocument } from '@/mcp/document';
import { MAX_CHECKPOINT_BYTES, MAX_CHECKPOINT_ENTITIES } from './checkpoint-types';

const entities = z.array(z.object({ id: z.string().min(1).max(200) }).passthrough()).max(MAX_CHECKPOINT_ENTITIES);
const floorState = z.object({
  roomHeight: z.number().positive().max(1000), rooms: entities, openings: entities, lineNodes: entities,
  lineSegments: entities, closedShapes: entities, annotations: entities, furniture: entities,
  stairs: entities, wallDecor: entities, lights: entities, outdoorObjects: entities, savedViews: z.array(z.unknown()).max(100),
}).passthrough();
const documentSchema = z.object({
  revision: z.string().nullable(),
  projectFloorPlan: z.object({
    floors: z.array(z.object({ id: z.string().min(1).max(200), label: z.string().max(200), order: z.number().int(),
      elevation: z.number().finite(), visible: z.boolean(), state: floorState })).min(1).max(20),
    activeFloorId: z.string(), viewMode: z.enum(['single', 'stacked', 'stacked-full']), showUnderlay: z.boolean(),
    roof: z.object({ type: z.enum(['none', 'flat', 'gable', 'hip', 'shed']), visible: z.boolean() }).passthrough(),
  }).passthrough(),
  sceneConfig: z.object({}).passthrough(),
});

export function validateCheckpointDocument(input: DesignDocument): DesignDocument {
  const json = JSON.stringify(input, (_key, value) => {
    if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('Checkpoint has non-finite geometry.');
    return value;
  });
  if (new TextEncoder().encode(json).length > MAX_CHECKPOINT_BYTES) throw new Error('Checkpoint exceeds size limit.');
  // Round trip detaches the completed document from subsequent agent edits.
  const document = documentSchema.parse(JSON.parse(json));
  const floors = document.projectFloorPlan.floors;
  if (new Set(floors.map(floor => floor.id)).size !== floors.length ||
      !floors.some(floor => floor.id === document.projectFloorPlan.activeFloorId)) throw new Error('Invalid checkpoint floors.');
  let count = 0;
  for (const floor of floors) for (const value of Object.values(floor.state)) if (Array.isArray(value)) count += value.length;
  if (count > MAX_CHECKPOINT_ENTITIES) throw new Error('Checkpoint exceeds entity limit.');
  return document as unknown as DesignDocument;
}
