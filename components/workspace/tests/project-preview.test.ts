import { DEFAULT_FP } from '../lib/constants';
import { migrateToMultiFloor } from '../lib/migrateToMultiFloor';
import { isWorkspaceDraft, projectPreviewUrl } from '@/lib/workspace/project-preview';

const project = (state = DEFAULT_FP) => ({
  id: 'project', updated_at: 'today',
  floorplan_editor_state: { revision: 'revision', projectFloorPlan: migrateToMultiFloor(state) },
  render_url: '/unrelated-render.jpg', floorplan_url: '/original-upload.jpg',
});

test('an empty agent-created workspace stays visible as a draft until its layout is saved', () => {
  expect(isWorkspaceDraft(project())).toBe(true);
  const saved = project({ ...DEFAULT_FP, rooms: [{ id: 'room', label: 'Room', x: 0, z: 0, width: 6, depth: 4 }] });
  expect(isWorkspaceDraft(saved)).toBe(false);
  saved.floorplan_editor_state.projectFloorPlan.floors.unshift({
    ...saved.floorplan_editor_state.projectFloorPlan.floors[0], id: 'empty', state: DEFAULT_FP,
  });
  expect(isWorkspaceDraft(saved)).toBe(false);
});

test('saved layouts use a revision-specific snapshot instead of uploads or unversioned thumbnails', () => {
  const saved = { ...project(), thumbnail_url: '/old-thumbnail.jpg' };
  expect(projectPreviewUrl(saved)).toBe('/api/projects/project/snapshot?v=revision');
  saved.thumbnail_url = 'https://storage.test/project/revision/image.jpg';
  expect(projectPreviewUrl(saved)).toBe(saved.thumbnail_url);
  saved.floorplan_editor_state.revision = 'new-revision';
  expect(projectPreviewUrl(saved)).toBe('/api/projects/project/snapshot?v=new-revision');
});

test('projects without an editable workspace retain their original image', () => {
  expect(isWorkspaceDraft({ id: 'upload' })).toBe(false);
  expect(projectPreviewUrl({ id: 'upload', floorplan_url: '/upload.jpg' })).toBe('/upload.jpg');
});
