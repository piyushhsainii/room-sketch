jest.mock('../auth', () => ({ ...jest.requireActual('../auth'), adminClient: jest.fn() }));
jest.mock('../project-export', () => ({ ...jest.requireActual('../project-export'), buildProjectExport: jest.fn() }));

import { adminClient } from '../auth';
import { advanceExportJob } from '../export-jobs';
import { buildProjectExport } from '../project-export';
import { emptyDocument } from '../document';
import type { ProjectService } from '../service';
import { GET } from '../../app/api/internal/mcp-export-worker/route';

test('scheduled recovery requires its own secret before accessing the queue', async () => {
  const original = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'worker-test-secret';
  const db = jest.mocked(adminClient);
  db.mockClear();
  expect((await GET(new Request('https://roomsketch.example/api/internal/mcp-export-worker'))).status).toBe(401);
  expect((await GET(new Request('https://roomsketch.example/api/internal/mcp-export-worker', {
    headers: { authorization: 'Bearer wrong' },
  }))).status).toBe(401);
  expect(db).not.toHaveBeenCalled();
  if (original === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = original;
});

test('worker renders the queued snapshot and name after the saved project advances', async () => {
  process.env.MCP_EXPORT_SIGNING_KEY = 'worker-test-signing-secret-32-bytes';
  const snapshot = emptyDocument(); snapshot.revision = 'old-revision';
  const document = structuredClone(snapshot); document.revision = 'new-revision';
  let job = { id: 'job', project_id: 'project', revision: snapshot.revision, format: 'json', floor_id: null,
    snapshot, project_name: 'Original name', status: 'queued', attempts: 0, lease_until: null,
    error_code: null, expires_at: new Date(Date.now() + 60_000).toISOString() };
  let claims = 0;
  const database = {
    from: jest.fn(() => {
      let update: object | undefined;
      const query = {
        select: () => query, eq: () => query, gt: () => query,
        update: (patch: object) => { update = patch; return query; },
        maybeSingle: async () => ({ data: { ...job }, error: null }),
        then: (resolve: (value: unknown) => void) => {
          if (update) job = { ...job, ...update };
          return Promise.resolve({ error: null }).then(resolve);
        },
      };
      return query;
    }),
    rpc: jest.fn(async () => ({ data: ++claims === 1 ? { lease: 'claimed' } : null, error: null })),
  };
  jest.mocked(adminClient).mockReturnValue(database as never);
  jest.mocked(buildProjectExport).mockResolvedValue(Buffer.from('{}'));
  const service = { get: async () => ({ name: 'Renamed', document }), revision: jest.fn() } as unknown as ProjectService;
  const result = await advanceExportJob('job', service, {
    userId: 'owner', tokenId: 'worker', scopes: ['projects:read'], projectIds: ['project'],
  }, 'https://roomsketch.example');
  expect(result.structuredContent.result.status).toBe('completed');
  expect(buildProjectExport).toHaveBeenCalledWith(expect.objectContaining({ revision: 'old-revision' }), 'Original name', 'json', undefined);
  expect(service.revision).not.toHaveBeenCalled();
});
