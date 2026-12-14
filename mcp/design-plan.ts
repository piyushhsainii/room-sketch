import { z } from 'zod';
import { containsPoint, spaceTopology } from '@/components/workspace/lib/space-topology';
import type { DesignDocument } from './document';
import { stairLandings } from './stairs';

const text = z.string().trim().min(1).max(240);
const room = z.object({ floor_id: text, room_id: text }).strict();
export const designPlanSchema = z.object({
  source: z.enum(['text', 'exterior_photo', 'floor_plan', 'mixed']),
  observations: z.array(text).max(16),
  assumptions: z.array(text).max(16),
  rooms: z.array(room.extend({ purpose: text })).min(1).max(40),
  connections: z.array(room.extend({ target_room_id: text })).max(60),
  stairs: z.array(z.object({ entity_id: text, from: room, to: room }).strict()).max(20),
}).strict();

export const designPreferences = {
  architecture: ['Match reference', 'Contemporary', 'Traditional', 'Industrial', 'Suggest a style'],
  setting: ['Urban', 'Suburban', 'Rural', 'Match reference'],
  detail: ['Layout and circulation', 'Furnished', 'Fully styled'],
  lighting: ['Natural daylight', 'Warm evening', 'Layered day and night'],
  mood: ['Warm and relaxed', 'Clean and minimal', 'Bold and expressive', 'Match reference'],
} as const;

export function reviewDesignPlan(document: DesignDocument, plan: z.infer<typeof designPlanSchema>) {
  const floors = new Map(document.projectFloorPlan.floors.map(floor => [floor.id, {
    floor, topology: spaceTopology(floor.state),
  }]));
  const findRoom = ({ floor_id, room_id }: z.infer<typeof room>) =>
    floors.get(floor_id)?.topology.spaces.find(space => space.id === room_id);
  const findings: { code: string; entity_ids: string[]; message: string }[] = [];
  const assignedRooms = new Set<string>();
  for (const entry of plan.rooms) {
    if (assignedRooms.has(entry.room_id)) findings.push({ code: 'duplicate_planned_room', entity_ids: [entry.room_id],
      message: 'Give each planned room its own space. Describe intentional open-plan functions together.' });
    assignedRooms.add(entry.room_id);
    if (!findRoom(entry)) findings.push({ code: 'missing_planned_room', entity_ids: [entry.room_id],
      message: 'Create a distinct space for ' + entry.purpose + ' on its planned floor.' });
  }
  for (const { floor } of floors.values()) {
    const planned = floor.state.rooms.filter(candidate => assignedRooms.has(candidate.id) && candidate.wallType !== 'open');
    for (const [index, a] of planned.entries()) {
      for (const b of planned.slice(index + 1)) {
        const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
        const depth = Math.min(a.z + a.depth, b.z + b.depth) - Math.max(a.z, b.z);
        if (width > .05 && depth > .05) findings.push({ code: 'overlapping_planned_rooms', entity_ids: [a.id, b.id],
          message: 'Separate the enclosed room footprints so one room cannot occupy the other.' });
      }
    }
  }
  for (const link of plan.connections) {
    if (!floors.get(link.floor_id)?.topology.adjacency.get(link.room_id)?.has(link.target_room_id))
      findings.push({ code: 'missing_planned_doorway', entity_ids: [link.room_id, link.target_room_id],
        message: 'Add an effective door or passage directly between these spaces.' });
  }
  for (const entry of plan.stairs) {
    const stair = floors.get(entry.from.floor_id)?.floor.state.stairs.find(candidate => candidate.id === entry.entity_id);
    const from = findRoom(entry.from), to = findRoom(entry.to);
    const landings = stair && stairLandings(stair, .41);
    if (!stair || stair.toLevel !== entry.to.floor_id || !landings || !from || !to ||
        !containsPoint(landings.entry, from.polygon) || !containsPoint(landings.exit, to.polygon))
      findings.push({ code: 'wrong_planned_stair_landings', entity_ids: [entry.entity_id, entry.from.room_id, entry.to.room_id],
        message: 'Align the stair entry and exit with the planned circulation spaces on both levels.' });
  }
  return { observations: plan.observations, assumptions: plan.assumptions, findings };
}
