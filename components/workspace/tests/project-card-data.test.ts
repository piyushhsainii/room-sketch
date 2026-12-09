import { projectMeasurements, projectMetrics, relativeEdited } from '@/components/dashboard/project-card.data';
import { DEFAULT_FP } from '../lib/constants';
import { migrateToMultiFloor } from '../lib/migrateToMultiFloor';

test('gallery measurements combine rectangular rooms and drawn shapes across floors, excluding cutouts', () => {
  const state = { ...DEFAULT_FP,
    rooms: [{ id: 'room', label: 'Room', x: 0, z: 0, width: 6, depth: 4 }, { id: 'void', label: 'Void', x: 0, z: 0, width: 2, depth: 2, cutout: { enabled: true } }],
    lineNodes: [{ id: 'a', x: 0, z: 0 }, { id: 'b', x: 4, z: 0 }, { id: 'c', x: 0, z: 3 }],
    closedShapes: [{ id: 'triangle', nodeIds: ['a', 'b', 'c'] }],
  } as typeof DEFAULT_FP;
  const plan = migrateToMultiFloor(state);
  plan.floors.push({ ...plan.floors[0], id: 'upper', state: { ...DEFAULT_FP, rooms: [{ id: 'upper-room', label: 'Room', x: 0, z: 0, width: 3, depth: 4 }] } });
  expect(projectMeasurements({ id: 'measured', floorplan_editor_state: { projectFloorPlan: plan } })).toEqual({ rooms: 3, area: 42 });
});

test('incomplete polygon data never produces NaN or a fabricated area', () => {
  const state = { ...DEFAULT_FP, closedShapes: [{ id: 'broken', nodeIds: ['missing', 'missing2', 'missing3'] }] } as typeof DEFAULT_FP;
  expect(projectMeasurements({ id: 'broken', floorplan_editor_state: { floorPlanState: state } })).toEqual({ rooms: 0, area: 0 });
});

test('public aggregate measurements match owner metadata and distinguish unknown from empty', () => {
  expect(projectMetrics({ id: 'public', room_count: 1, area_m2: 22.44 })).toBe('1 room · 22.4 m²');
  expect(projectMetrics({ id: 'upload' })).toBe('Rooms not measured · Area not measured');
  expect(projectMetrics({ id: 'draft', floorplan_editor_state: { floorPlanState: DEFAULT_FP } })).toBe('0 rooms · 0 m²');
});

test('relative edit metadata handles invalid and future dates safely', () => {
  const now = new Date('2026-12-08T12:00:00Z').getTime();
  expect(relativeEdited('2026-12-08T10:00:00Z', now)).toBe('Edited 2 hours ago');
  expect(relativeEdited('2026-12-09T10:00:00Z', now)).toBe('Edited just now');
  expect(relativeEdited('invalid', now)).toBe('Edit date unavailable');
});
