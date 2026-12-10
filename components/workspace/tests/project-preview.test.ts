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

test('saved layouts always use the same revision-specific snapshot, including camera thumbnails for that revision', () => {
  const saved = { ...project(), thumbnail_url: '/old-thumbnail.jpg' };
  expect(projectPreviewUrl(saved)).toBe('/api/projects/project/snapshot?v=revision');
  saved.thumbnail_url = 'https://storage.test/project/revision/image.jpg';
  expect(projectPreviewUrl(saved)).toBe('/api/projects/project/snapshot?v=revision');
  saved.floorplan_editor_state.revision = 'new-revision';
  expect(projectPreviewUrl(saved)).toBe('/api/projects/project/snapshot?v=new-revision');
});

test('upload-only projects also use the authorized preview endpoint', () => {
  expect(isWorkspaceDraft({ id: 'upload' })).toBe(false);
  expect(projectPreviewUrl({ id: 'upload', floorplan_url: '/upload.jpg' })).toBe('/api/projects/upload/snapshot?v=');
});

test('owner, published and shared previews differ only by their access credentials', () => {
  const saved = project();
  expect(projectPreviewUrl(saved, { public: true })).toBe('/api/projects/project/snapshot?public=1&v=revision');
  const shared = new URL(projectPreviewUrl(saved, { token: 'share/token?&' }), 'https://example.test');
  expect(shared.searchParams.get('token')).toBe('share/token?&');
  expect(shared.searchParams.get('v')).toBe('revision');
  expect(shared.searchParams.has('public')).toBe(false);
});
