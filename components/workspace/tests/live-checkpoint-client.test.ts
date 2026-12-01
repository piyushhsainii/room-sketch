import { CheckpointFollower } from '@/lib/live-agent/checkpoint-client';
import { checkpointFixture } from '@/lib/live-agent/checkpoint-fixtures';
import { checkpointFloor, reconcileCheckpoint, type CheckpointRead } from '@/lib/live-agent/checkpoint-types';
import { validateCheckpointDocument } from '@/lib/live-agent/checkpoint-validation';

const flush = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };

test('slow downloads skip superseded checkpoints and use only one active request', async () => {
  const pending: ((value: CheckpointRead) => void)[] = [];
  const apply = jest.fn();
  const read = jest.fn(() => new Promise<CheckpointRead>(resolve => pending.push(resolve)));
  const follower = new CheckpointFollower({ read, apply });
  follower.refresh(1); follower.refresh(3); follower.refresh(2);
  expect(read).toHaveBeenCalledTimes(1);
  pending.shift()!({ version: 1, checkpoint: checkpointFixture(1) });
  await flush();
  expect(apply).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(2);
  pending.shift()!({ version: 3, checkpoint: checkpointFixture(3) });
  await flush();
  expect(apply).toHaveBeenCalledTimes(1);
  expect(apply.mock.calls[0][0].version).toBe(3);
  follower.stop();
});

test('hidden tabs abort downloads, defer polling and reconcile on return', async () => {
  let finish!: (value: CheckpointRead) => void;
  let signal!: AbortSignal;
  const apply = jest.fn();
  const read = jest.fn((_after, nextSignal) => { signal = nextSignal; return new Promise<CheckpointRead>(resolve => { finish = resolve; }); });
  const follower = new CheckpointFollower({ read, apply });
  follower.refresh(); follower.setHidden(true); follower.refresh(3);
  expect(signal.aborted).toBe(true);
  finish({ version: 1, checkpoint: checkpointFixture(1) }); await flush();
  expect(apply).not.toHaveBeenCalled(); expect(read).toHaveBeenCalledTimes(1);
  follower.setHidden(false); expect(read).toHaveBeenCalledTimes(2);
  finish({ version: 3, checkpoint: checkpointFixture(3) }); await flush();
  expect(apply).toHaveBeenCalledTimes(1);
  follower.stop();
});

test('out-of-order versions never replace current geometry; focus refresh works without a hint', async () => {
  const apply = jest.fn();
  const read = jest.fn().mockResolvedValueOnce({ version: 1, checkpoint: checkpointFixture(1) })
    .mockResolvedValueOnce({ version: 3, checkpoint: checkpointFixture(3) });
  const follower = new CheckpointFollower({ read, apply, initial: checkpointFixture(2) });
  follower.refresh(); await flush(); expect(apply).not.toHaveBeenCalled();
  follower.refresh(); await flush(); expect(apply.mock.calls[0][0].version).toBe(3);
  follower.stop();
});

test('reconnect recovers after failed read; stop suppresses late responses', async () => {
  const error = jest.fn(); const apply = jest.fn();
  const read = jest.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ version: 2, checkpoint: checkpointFixture(2) });
  const follower = new CheckpointFollower({ read, apply, error });
  follower.refresh(); await flush(); expect(error).toHaveBeenCalledTimes(1);
  follower.refresh(); follower.stop(); await flush(); expect(apply).not.toHaveBeenCalled();
});

test('unchanged floors retain identity and paused floor selection survives two-floor checkpoints', () => {
  const before = checkpointFixture(1, true); const next = reconcileCheckpoint(before, checkpointFixture(2, true));
  expect(next.document.projectFloorPlan.floors[0]).toBe(before.document.projectFloorPlan.floors[0]);
  expect(checkpointFloor(next, 'ground', false).id).toBe('ground');
  expect(checkpointFloor(next, 'ground', true).id).toBe('upper');
  expect(checkpointFloor(next, 'deleted-floor', false).id).toBe('ground');
});

test('missing batch affected IDs are derived from the completed geometry diff', () => {
  const before = checkpointFixture(2);
  const next = checkpointFixture(3); next.affectedEntityIds = [];
  expect(reconcileCheckpoint(before, next).affectedEntityIds).toContain('side-room');
});

test('snapshots detach from mutable builds and enforce size, entity and floor limits', () => {
  const source = checkpointFixture().document;
  const snapshot = validateCheckpointDocument(source);
  source.projectFloorPlan.floors[0].state.rooms[0].width = 10;
  expect(snapshot.projectFloorPlan.floors[0].state.rooms[0].width).toBe(6);
  const large = checkpointFixture().document;
  large.projectFloorPlan.floors[0].state.rooms[0].label = 'x'.repeat(4 * 1024 * 1024);
  expect(() => validateCheckpointDocument(large)).toThrow(/size limit/);
  const bad = checkpointFixture().document;
  bad.projectFloorPlan.activeFloorId = 'missing';
  expect(() => validateCheckpointDocument(bad)).toThrow(/floors/);
  bad.projectFloorPlan.floors[0].state.roomHeight = Infinity;
  expect(() => validateCheckpointDocument(bad)).toThrow(/non-finite/);
});
